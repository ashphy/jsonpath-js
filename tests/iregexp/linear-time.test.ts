import { describe, expect, test } from "vitest";
import { compileIRegexp } from "../../src/iregexp";

// Patterns that take time exponential or high-degree polynomial in the input
// length on a backtracking engine. The I-Regexp engine must stay linear, so a
// long input has to finish almost immediately.
//
// The limit is far above the tens of milliseconds a case needs at most, and far
// below what a backtracking engine would take on inputs of this length.
const TIME_LIMIT_MS = 1000;
const INPUT_LENGTH = 20_000;

const measure = (run: () => boolean): { result: boolean; elapsed: number } => {
	const start = performance.now();
	const result = run();
	return { result, elapsed: performance.now() - start };
};

describe("matching time stays linear in the input length", () => {
	test.each([
		["(a+)+b", "nested quantifiers"],
		["(a*)*b", "nested quantifiers that match the empty string"],
		["((a+)+)+b", "quantifiers nested three deep"],
		["(a|a)*b", "overlapping alternatives"],
		["(a|aa)+b", "alternatives of different lengths"],
		["(a|a?)+b", "an optional alternative"],
		["(.*)*b", "a nested dot"],
		["(.*a){20}b", "a repeated dot prefix"],
		["([a-z]+)*0", "a nested character class"],
		["(\\p{L}+)+0", "a nested category escape"],
		["(a+a+)+b", "adjacent quantifiers in a group"],
		["a*a*a*a*a*a*a*a*a*a*b", "adjacent quantifiers"],
		["(a{1,10}){1,10}b", "nested range quantifiers"],
		["^(a+)+$b", "nested quantifiers between assertions"],
	])("%j: %s", (pattern) => {
		const iRegexp = compileIRegexp(pattern);
		const input = "a".repeat(INPUT_LENGTH);

		const matching = measure(() => iRegexp?.match(input) ?? true);
		expect(matching.result).toBe(false);
		expect(matching.elapsed).toBeLessThan(TIME_LIMIT_MS);

		const searching = measure(() => iRegexp?.search(input) ?? true);
		expect(searching.result).toBe(false);
		expect(searching.elapsed).toBeLessThan(TIME_LIMIT_MS);
	});

	test("optional repetitions followed by the same number of required ones", () => {
		const iRegexp = compileIRegexp("(a?){500}a{500}");
		const input = "a".repeat(500);

		const matching = measure(() => iRegexp?.match(input) ?? false);
		expect(matching.result).toBe(true);
		expect(matching.elapsed).toBeLessThan(TIME_LIMIT_MS);
	});

	test("a search that restarts at every position", () => {
		const iRegexp = compileIRegexp("a{100}b");
		const input = "a".repeat(INPUT_LENGTH);

		const searching = measure(() => iRegexp?.search(input) ?? true);
		expect(searching.result).toBe(false);
		expect(searching.elapsed).toBeLessThan(TIME_LIMIT_MS);
	});

	// A class is one instruction however many items it lists, so the time to
	// test one code point must not grow in proportion to that number.
	test.each([
		[
			"separate characters",
			Array.from({ length: 100_000 }, (_, i) =>
				String.fromCodePoint(0x10000 + 2 * i),
			).join(""),
		],
		["one character repeated", "b".repeat(100_000)],
		["one category repeated", "\\p{Lu}".repeat(20_000)],
	])("a character class that lists many items: %s", (_, items) => {
		const iRegexp = compileIRegexp(`[^${items}]*0`);
		const input = "a".repeat(INPUT_LENGTH);

		const matching = measure(() => iRegexp?.match(input) ?? true);
		expect(matching.result).toBe(false);
		expect(matching.elapsed).toBeLessThan(TIME_LIMIT_MS);
	});
});

// The limit on the program size bounds the number of instructions a pattern
// compiles to. The time to compile must stay within the same bound when the
// counts nested in a pattern multiply to a far larger number.
describe("compiling time is bounded by the program size", () => {
	test.each([
		["counts around an empty group", "((((){1000}){1000}){1000}){1000}"],
		["counts around a zero count", "((((a{0}){1000}){1000}){1000}){1000}"],
		["an empty group beside a character", "(a((){1000}){1000}){1000}"],
		[
			"doubling counts around an empty group, nested 50 deep",
			`${"(".repeat(50)}()${"{2})".repeat(50)}`,
		],
		[
			"many empty groups in a repeated group",
			`(${"()".repeat(50_000)}a){1000}`,
		],
	])("%s", (_, pattern) => {
		const compiling = measure(() => compileIRegexp(pattern) !== undefined);
		expect(compiling.result).toBe(true);
		expect(compiling.elapsed).toBeLessThan(TIME_LIMIT_MS);
	});
});
