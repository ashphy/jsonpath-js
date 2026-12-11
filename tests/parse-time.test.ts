import { describe, expect, test } from "vitest";
import { JSONPathJS } from "../src";
import { SyntaxError as ParseError } from "../src/grammar/jsonpath-js";

// The parser does not memoize. If two alternatives of a grammar rule can parse
// the same nested construct at the same position, the construct is parsed
// again at every nesting level, and the parse time grows exponentially with
// the depth. These tests fail when the grammar allows that.

const measure = (query: string): { error: unknown; elapsed: number } => {
	const start = performance.now();
	let error: unknown;
	try {
		new JSONPathJS(query);
	} catch (e) {
		error = e;
	}
	return { error, elapsed: performance.now() - start };
};

describe("queries that an earlier grammar parsed in exponential time", () => {
	// GHSA-rhgx-9ff2-2479: on the grammar before the fix, these queries took
	// seconds at a few dozen characters, or ran out of memory.
	// The limit is far above the few milliseconds a query needs at most.
	const TIME_LIMIT_MS = 1000;

	// The depth rises one level at a time first, so that on a grammar that
	// parses in exponential time the test fails within seconds instead of
	// running until the deepest query is done.
	const DEPTHS = [
		...Array.from({ length: 24 }, (_, i) => i + 1),
		32,
		48,
		64,
		100,
		200,
	];

	const nestFilters = (depth: number): string => {
		let expression = "@.a";
		for (let i = 0; i < depth; i++) {
			expression = `match(value(@[?${expression}]), 'x')`;
		}
		return `$[?${expression}]`;
	};

	test("function calls nested and not closed", () => {
		for (const depth of DEPTHS) {
			const { error, elapsed } = measure(`$[?${"a(".repeat(depth)}`);

			expect(error).toBeInstanceOf(ParseError);
			expect(elapsed, `depth ${depth}`).toBeLessThan(TIME_LIMIT_MS);
		}
	});

	test("filter selectors nested in function arguments", () => {
		for (const depth of DEPTHS) {
			const { error, elapsed } = measure(nestFilters(depth));

			expect(error).toBeUndefined();
			expect(elapsed, `depth ${depth}`).toBeLessThan(TIME_LIMIT_MS);
		}
	});
});

describe("no nested query shape is parsed in exponential time", () => {
	// A shape is `prefix + open * n + middle + close * n`, where open is one or
	// two of the tokens below.
	const PREFIXES = ["$[?", "$[?a("];
	const OPEN_TOKENS = [
		"a(",
		"(",
		"!",
		"!(",
		"[?",
		"@[?",
		"@.a",
		"@.a==",
		"@.a&&",
		"a(1,",
		"true(",
		"!a(",
		"a(@[?",
		"a(!",
	];
	const MIDDLES = ["", "1", "@.a", "a("];
	const CLOSES = ["", ")", "]", "])", ")==1", ", 'x')"];

	// The depth is the number of open tokens in the query, so n is the depth
	// divided by the number of tokens in open. The depth rises in small steps.
	// A shape whose time grows exponentially then exceeds the limit at a depth
	// where it takes seconds, not hours. A shape whose time grows linearly needs
	// less than a millisecond at every depth.
	const DEPTHS = [8, 12, 16, 20, 24, 32, 48];
	const TIME_LIMIT_MS = 200;
	const MAX_REPORTED = 3;

	// Any other error stops the parser before it has parsed the whole query, so
	// the time says nothing.
	const parseTime = (query: string): number => {
		const { error, elapsed } = measure(query);
		if (error !== undefined && !(error instanceof ParseError)) {
			throw new Error(`${query} threw ${error}`);
		}
		return elapsed;
	};

	const isSlow = (query: string): boolean =>
		// The second measurement rules out a pause that the parser did not cause.
		parseTime(query) > TIME_LIMIT_MS && parseTime(query) > TIME_LIMIT_MS;

	test("every combination of the tokens above", () => {
		const opens = [
			...OPEN_TOKENS.map((token) => ({ text: token, tokens: 1 })),
			...OPEN_TOKENS.flatMap((first) =>
				OPEN_TOKENS.map((second) => ({ text: first + second, tokens: 2 })),
			),
		];
		const slow: string[] = [];

		search: for (const prefix of PREFIXES) {
			for (const open of opens) {
				for (const middle of MIDDLES) {
					for (const close of CLOSES) {
						for (const depth of DEPTHS) {
							const n = depth / open.tokens;
							const query =
								prefix + open.text.repeat(n) + middle + close.repeat(n);
							// A call without arguments throws a TypeError instead of a
							// syntax error, so such shapes are left out until that is
							// fixed.
							if (query.includes("()")) break;
							if (isSlow(query)) {
								slow.push(query);
								if (slow.length >= MAX_REPORTED) break search;
								break;
							}
						}
					}
				}
			}
		}

		expect(slow).toEqual([]);
	}, 60_000);
});
