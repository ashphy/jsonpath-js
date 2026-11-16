import type { IRegexpNode } from "../../src/iregexp/ast";
import { parseIRegexp } from "../../src/iregexp/parse";
import { convertIRegexpToJsRegexp } from "./convert-iregexp-to-js-regexp";

// An oracle for the I-Regexp engine: the mapping to ECMAScript regexps given
// in RFC 9485 Section 5.3, run on the host RegExp engine.
//
// The host engine backtracks, so on some patterns it does not finish in any
// reasonable time, and a synchronous RegExp call cannot be interrupted. Before
// each use, `limitInputForOracle` estimates how much the host engine could
// backtrack and shortens the input until the estimate fits a budget.

export type Oracle = {
	match: (input: string) => boolean;
	search: (input: string) => boolean;
};

export const createOracle = (pattern: string): Oracle => {
	const source = convertIRegexpToJsRegexp(pattern);
	const whole = new RegExp(`^(?:${source})$`, "u");
	const part = new RegExp(source, "u");
	return {
		match: (input) => whole.test(input),
		search: (input) => part.test(input),
	};
};

// Paths the oracle may explore from one starting position.
const PATH_BUDGET = 20_000;

// Counts stop growing here so that they stay finite.
const COUNT_CAP = 1e12;

// `ways[n]` is an upper bound on the number of distinct paths through a node
// that consume exactly `n` code points, including paths that a backtracking
// engine abandons partway.
type Ways = number[];

const zeros = (degree: number): Ways => new Array<number>(degree + 1).fill(0);

const unit = (degree: number, consumed: number): Ways => {
	const ways = zeros(degree);
	if (consumed <= degree) {
		ways[consumed] = 1;
	}
	return ways;
};

const add = (x: Ways, y: Ways): Ways =>
	x.map((value, n) => Math.min(value + y[n], COUNT_CAP));

// Paths through `x` followed by `y`.
const concatenate = (x: Ways, y: Ways): Ways => {
	const ways = zeros(x.length - 1);
	for (let i = 0; i < x.length; i++) {
		if (x[i] === 0) {
			continue;
		}
		for (let j = 0; i + j < x.length; j++) {
			ways[i + j] = Math.min(ways[i + j] + x[i] * y[j], COUNT_CAP);
		}
	}
	return ways;
};

const countWays = (node: IRegexpNode, degree: number): Ways => {
	switch (node.type) {
		case "char":
		case "set":
			return unit(degree, 1);
		case "assertion":
			return unit(degree, 0);
		case "concatenation":
			return node.pieces.reduce(
				(ways, piece) => concatenate(ways, countWays(piece, degree)),
				unit(degree, 0),
			);
		case "alternation":
			return node.branches.reduce(
				(ways, branch) => add(ways, countWays(branch, degree)),
				zeros(degree),
			);
		case "repetition": {
			const body = countWays(node.node, degree);
			// Every iteration count up to the maximum is included, because an
			// engine can abandon a path before reaching the minimum.
			let total = zeros(degree);
			let power = unit(degree, 0);
			const bounded =
				node.max === Number.POSITIVE_INFINITY ? node.min : node.max + 1;
			for (let k = 0; k < bounded; k++) {
				total = add(total, power);
				power = concatenate(power, body);
				if (power.every((value) => value === 0)) {
					return total;
				}
			}
			if (node.max !== Number.POSITIVE_INFINITY) {
				return total;
			}
			// Unbounded iterations: each one either consumes input or is an
			// attempt that matched nothing, which an engine tries and rejects.
			const empty = 1 + body[0];
			const unbounded = zeros(degree);
			unbounded[0] = empty;
			for (let n = 1; n <= degree; n++) {
				let count = 0;
				for (let j = 1; j <= n; j++) {
					count += empty * body[j] * unbounded[n - j];
				}
				unbounded[n] = Math.min(count, COUNT_CAP);
			}
			return add(total, concatenate(power, unbounded));
		}
	}
};

// Shortens `input` to a length at which the oracle finishes quickly for
// `pattern`. Returns undefined when no length is short enough, in which case
// the oracle must not be used for this pattern.
export const limitInputForOracle = (
	pattern: string,
	input: string,
): string | undefined => {
	const codePoints = Array.from(input);
	// One extra code point accounts for paths that fail on their last step.
	const ways = countWays(parseIRegexp(pattern), codePoints.length + 1);

	let paths = ways[0];
	if (paths > PATH_BUDGET) {
		return undefined;
	}
	let length = 0;
	while (length < codePoints.length) {
		paths += ways[length + 1];
		if (paths > PATH_BUDGET) {
			break;
		}
		length++;
	}
	return codePoints.slice(0, length).join("");
};
