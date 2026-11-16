import type { CharSet, IRegexpNode } from "./ast";
import {
	OP_ASSERT_END,
	OP_ASSERT_START,
	OP_CHAR,
	OP_JUMP,
	OP_MATCH,
	OP_SET,
	OP_SPLIT,
	type Program,
} from "./execute";
import { IRegexpError } from "./iregexp-error";
import { MAX_PROGRAM_SIZE } from "./limits";

const categoryRegExps = new Map<string, RegExp>();

// Unicode general categories are delegated to the host RegExp engine. The
// pattern tests exactly one code point, so it cannot backtrack. `name` has been
// validated by the parser against the fixed list in RFC 9485.
const getCategoryRegExp = (name: string): RegExp => {
	let regExp = categoryRegExps.get(name);
	if (regExp === undefined) {
		regExp = new RegExp(`^\\p{${name}}$`, "u");
		categoryRegExps.set(name, regExp);
	}
	return regExp;
};

// Sorts the ranges and joins those that overlap or touch.
const mergeRanges = (ranges: CharSet["ranges"]): CharSet["ranges"] => {
	const merged: CharSet["ranges"] = [];
	for (const [first, last] of [...ranges].sort((a, b) => a[0] - b[0])) {
		const previous = merged[merged.length - 1];
		if (previous !== undefined && first <= previous[1] + 1) {
			previous[1] = Math.max(previous[1], last);
		} else {
			merged.push([first, last]);
		}
	}
	return merged;
};

// A pattern may list any number of items in a class, repeated or not. Ranges
// are merged and found by bisection, and each category is tested once, so
// listing more items makes a test at most logarithmically slower.
const createSetMatcher = (set: CharSet): ((codePoint: number) => boolean) => {
	const { negated } = set;
	const ranges = mergeRanges(set.ranges);
	const distinct = new Map<string, { regExp: RegExp; negated: boolean }>();
	for (const category of set.categories) {
		distinct.set(`${category.negated}${category.name}`, {
			regExp: getCategoryRegExp(category.name),
			negated: category.negated,
		});
	}
	const categories = [...distinct.values()];

	return (codePoint) => {
		let low = 0;
		let high = ranges.length - 1;
		while (low <= high) {
			const middle = (low + high) >> 1;
			const [first, last] = ranges[middle];
			if (codePoint < first) {
				high = middle - 1;
			} else if (codePoint > last) {
				low = middle + 1;
			} else {
				return !negated;
			}
		}
		if (categories.length > 0) {
			const ch = String.fromCodePoint(codePoint);
			for (const category of categories) {
				if (category.regExp.test(ch) !== category.negated) {
					return !negated;
				}
			}
		}
		return negated;
	};
};

// Compiles an AST into a program. Throws IRegexpError when the program would
// exceed MAX_PROGRAM_SIZE.
export const compileIRegexpNode = (root: IRegexpNode): Program => {
	const ops: number[] = [];
	const args: number[] = [];
	const sets: Program["sets"] = [];
	// Repeating an operand emits the same set many times; sharing one index
	// lets the executor reuse its result for every thread at a position.
	const setIndexes = new Map<CharSet, number>();

	const push = (op: number, arg = 0): number => {
		// The limit counts every instruction, the final OP_MATCH included.
		if (ops.length >= MAX_PROGRAM_SIZE) {
			throw new IRegexpError(
				`Invalid I-Regexp: the pattern compiles to more than ${MAX_PROGRAM_SIZE} instructions.`,
			);
		}
		ops.push(op);
		args.push(arg);
		return ops.length - 1;
	};

	// Appends a copy of the instructions in [first, end). Every jump target in
	// that range lies between `first` and `end`, so it moves by the same
	// distance as the instructions do.
	const copy = (first: number, end: number): void => {
		const distance = ops.length - first;
		for (let pc = first; pc < end; pc++) {
			const op = ops[pc];
			const jumps = op === OP_SPLIT || op === OP_JUMP;
			push(op, jumps ? args[pc] + distance : args[pc]);
		}
	};

	const emit = (node: IRegexpNode): void => {
		switch (node.type) {
			case "char":
				push(OP_CHAR, node.codePoint);
				break;
			case "set": {
				let index = setIndexes.get(node.set);
				if (index === undefined) {
					index = sets.push(createSetMatcher(node.set)) - 1;
					setIndexes.set(node.set, index);
				}
				push(OP_SET, index);
				break;
			}
			case "assertion":
				push(node.kind === "start" ? OP_ASSERT_START : OP_ASSERT_END);
				break;
			case "concatenation":
				for (const piece of node.pieces) {
					emit(piece);
				}
				break;
			case "alternation": {
				// split L2 / branch / jump END / L2: split ... / END:
				const jumps: number[] = [];
				node.branches.forEach((branch, index) => {
					if (index === node.branches.length - 1) {
						emit(branch);
						return;
					}
					const split = push(OP_SPLIT);
					emit(branch);
					jumps.push(push(OP_JUMP));
					args[split] = ops.length;
				});
				for (const jump of jumps) {
					args[jump] = ops.length;
				}
				break;
			}
			case "repetition": {
				// The operand is emitted once and its instructions are copied
				// for each further repetition. Emitting it again every time
				// would repeat the work of the repetitions nested inside it,
				// and the program size does not bound that work when the
				// operand compiles to no instructions, as in `((){1000}){1000}`.
				let first = -1;
				let end = -1;
				const emitOperand = (): void => {
					if (first === -1) {
						first = ops.length;
						emit(node.node);
						end = ops.length;
					} else {
						copy(first, end);
					}
				};
				for (let i = 0; i < node.min; i++) {
					emitOperand();
					if (end === first) {
						// Repeating no instructions adds none.
						break;
					}
				}
				if (node.max === Number.POSITIVE_INFINITY) {
					// LOOP: split END / operand / jump LOOP / END:
					const split = push(OP_SPLIT);
					emitOperand();
					push(OP_JUMP, split);
					args[split] = ops.length;
				} else {
					// Each optional copy can skip straight to END.
					const splits: number[] = [];
					for (let i = node.min; i < node.max; i++) {
						splits.push(push(OP_SPLIT));
						emitOperand();
					}
					for (const split of splits) {
						args[split] = ops.length;
					}
				}
				break;
			}
		}
	};

	emit(root);
	push(OP_MATCH);

	return {
		ops: Uint8Array.from(ops),
		args: Int32Array.from(args),
		sets,
	};
};
