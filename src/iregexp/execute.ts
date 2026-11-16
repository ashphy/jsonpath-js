// The opcodes are declared here, next to the loops that read them for every
// thread at every code point. A constant of the same module is cheaper to read
// than an imported one when the modules are loaded unbundled, as the test
// runner loads them.

// Consumes one code point equal to `args[pc]`.
export const OP_CHAR = 0;
// Consumes one code point accepted by `sets[args[pc]]`.
export const OP_SET = 1;
// Continues at both `pc + 1` and `args[pc]`.
export const OP_SPLIT = 2;
// Continues at `args[pc]`.
export const OP_JUMP = 3;
// Continues at `pc + 1` only at the start of the input.
export const OP_ASSERT_START = 4;
// Continues at `pc + 1` only at the end of the input.
export const OP_ASSERT_END = 5;
// The pattern has matched.
export const OP_MATCH = 6;

// A Thompson nondeterministic finite automaton (NFA) encoded as instructions.
// Instruction 0 is the entry point.
export type Program = {
	ops: Uint8Array;
	args: Int32Array;
	sets: ((codePoint: number) => boolean)[];
};

export type Executor = (input: string, search: boolean) => boolean;

// Creates a function that runs `program` against an input.
//
// The program is simulated as an NFA: every state reachable after each code
// point is tracked at once, and each instruction is visited at most once per
// code point. Running time is therefore O(input length x program size) for any
// pattern, with no backtracking.
//
// With `search` false the whole input must match; with `search` true a match
// may start and end anywhere.
export const createExecutor = (program: Program): Executor => {
	const { ops, args, sets } = program;
	const size = ops.length;

	// Working memory is shared between calls. Execution is synchronous and
	// never re-entered, so no two runs use it at once.
	let current = new Int32Array(size);
	let next = new Int32Array(size);
	// Each visited instruction pushes at most two successors.
	const stack = new Int32Array(size * 2 + 1);
	// `marks[pc] === generation` means `pc` was already added for the position
	// being processed.
	const marks = new Uint32Array(size);
	// `setMarks[index] === generation` means `setResults[index]` holds the
	// result of that set for the code point being processed.
	const setMarks = new Uint32Array(sets.length);
	const setResults = new Uint8Array(sets.length);
	let generation = 0;

	// State of the thread list currently being filled.
	let count = 0;
	let matched = false;

	const startNewList = (): void => {
		if (generation === 0xffffffff) {
			marks.fill(0);
			setMarks.fill(0);
			generation = 0;
		}
		generation++;
		count = 0;
		matched = false;
	};

	// Adds `start` and every instruction reachable from it without consuming
	// input. Only instructions that consume a code point are stored in `list`.
	const addThread = (
		list: Int32Array,
		start: number,
		position: number,
		length: number,
	): void => {
		let top = 0;
		stack[top++] = start;
		while (top > 0) {
			const pc = stack[--top];
			if (marks[pc] === generation) {
				continue;
			}
			marks[pc] = generation;
			switch (ops[pc]) {
				case OP_JUMP:
					stack[top++] = args[pc];
					break;
				case OP_SPLIT:
					stack[top++] = args[pc];
					stack[top++] = pc + 1;
					break;
				case OP_ASSERT_START:
					if (position === 0) {
						stack[top++] = pc + 1;
					}
					break;
				case OP_ASSERT_END:
					if (position === length) {
						stack[top++] = pc + 1;
					}
					break;
				case OP_MATCH:
					matched = true;
					break;
				default:
					list[count++] = pc;
			}
		}
	};

	const setAccepts = (index: number, codePoint: number): boolean => {
		if (setMarks[index] !== generation) {
			setMarks[index] = generation;
			setResults[index] = sets[index](codePoint) ? 1 : 0;
		}
		return setResults[index] === 1;
	};

	return (input, search) => {
		const length = input.length;
		let position = 0;

		startNewList();
		addThread(current, 0, position, length);
		let currentCount = count;

		for (;;) {
			if (matched && (search || position === length)) {
				return true;
			}
			if (position === length) {
				return false;
			}
			if (currentCount === 0 && !search) {
				return false;
			}

			const codePoint = input.codePointAt(position) ?? 0;
			position += codePoint > 0xffff ? 2 : 1;

			startNewList();
			for (let i = 0; i < currentCount; i++) {
				const pc = current[i];
				const accepted =
					ops[pc] === OP_CHAR
						? args[pc] === codePoint
						: setAccepts(args[pc], codePoint);
				if (accepted) {
					addThread(next, pc + 1, position, length);
				}
			}
			if (search) {
				// A match may start at any position.
				addThread(next, 0, position, length);
			}

			const filled = next;
			next = current;
			current = filled;
			currentCount = count;
		}
	};
};
