import { describe, expect, it, test } from "vitest";
import { JSONPathJS } from "../src";
import { testJSONPath } from "./utils";

describe("match() and search() with patterns that are not I-Regexps", () => {
	// RFC 9535 Sections 2.4.6 and 2.4.7: if the second argument is not a string
	// conforming to RFC 9485, the result is LogicalFalse.
	describe.each([
		["an unclosed group", "("],
		["a doubled quantifier", "a**"],
		["a lazy quantifier", "a+?"],
		["a multi-character escape", "\\\\d"],
		["a backreference", "(a)\\\\1"],
		["a lookahead", "a(?=b)"],
		["a non-capturing group", "(?:a)"],
		["an empty character class", "[]"],
		["a trailing backslash", "a\\\\"],
	])("%s", (_, pattern) => {
		const json = ["a", "aa", "ab", "1", ""];

		it("selects nothing with match()", () => {
			testJSONPath({
				json,
				jsonpath: `$[?match(@, '${pattern}')]`,
				expected: [],
			});
		});

		it("selects nothing with search()", () => {
			testJSONPath({
				json,
				jsonpath: `$[?search(@, '${pattern}')]`,
				expected: [],
			});
		});

		it("selects everything when negated", () => {
			testJSONPath({
				json,
				jsonpath: `$[?!match(@, '${pattern}')]`,
				expected: json,
			});
		});
	});

	it("selects nothing when the pattern comes from the document", () => {
		testJSONPath({
			json: [
				{ value: "aa", pattern: "a+" },
				{ value: "aa", pattern: "(a)\\1" },
				{ value: "aa", pattern: "a{" },
			],
			jsonpath: "$[?match(@.value, @.pattern)]",
			expected: [{ value: "aa", pattern: "a+" }],
		});
	});

	it("selects nothing when the pattern exceeds the repetition limit", () => {
		testJSONPath({
			json: ["a", "aa"],
			jsonpath: "$[?search(@, 'a{0,1001}')]",
			expected: [],
		});
	});

	it("selects nothing when nested repetitions exceed the program limit", () => {
		testJSONPath({
			json: ["a", "aa"],
			jsonpath: "$[?search(@, '((a{0,100}){0,100}){0,100}')]",
			expected: [],
		});
	});
});

describe("match() and search() with I-Regexps", () => {
	it("accepts an escaped hyphen outside a character class", () => {
		testJSONPath({
			json: ["a-b", "ab", "a\\-b"],
			jsonpath: "$[?match(@, 'a\\\\-b')]",
			expected: ["a-b"],
		});
	});

	it("matches a range quantifier", () => {
		testJSONPath({
			json: ["1974-05-11", "1974-5-11", "x1974-05-11"],
			jsonpath: "$[?match(@, '[0-9]{4}-[0-9]{2}-[0-9]{2}')]",
			expected: ["1974-05-11"],
		});
	});

	it("searches for a substring", () => {
		testJSONPath({
			json: ["Hi Bob!", "Hi Rob!", "Hi Job!"],
			jsonpath: "$[?search(@, '[BR]ob')]",
			expected: ["Hi Bob!", "Hi Rob!"],
		});
	});

	it("applies one pattern to many nodes", () => {
		const json = Array.from({ length: 1000 }, (_, i) => `item-${i}`);
		testJSONPath({
			json,
			jsonpath: "$[?match(@, 'item-[0-9]*7')]",
			expected: json.filter((value) => value.endsWith("7")),
		});
	});
});

// GHSA-9f5w-6mpg-g279: these queries blocked the event loop for a time that
// grew exponentially with the length of the string.
describe("match() and search() with patterns that defeat backtracking", () => {
	const TIME_LIMIT_MS = 1000;
	const subject = "a".repeat(20_000);

	const measure = (
		run: () => unknown,
	): { result: unknown; elapsed: number } => {
		const start = performance.now();
		const result = run();
		return { result, elapsed: performance.now() - start };
	};

	test.each(["match", "search"])("%s() with a pattern in the query", (name) => {
		const query = `$[?${name}('${subject}', '(a+)+b')]`;
		const { result, elapsed } = measure(() => new JSONPathJS(query).find([1]));
		expect(result).toEqual([]);
		expect(elapsed).toBeLessThan(TIME_LIMIT_MS);
	});

	test.each(["match", "search"])(
		"%s() with a pattern in the document",
		(name) => {
			const query = new JSONPathJS(`$[?${name}(@.value, @.pattern)]`);
			const json = [
				{ value: subject, pattern: "(a+)+b" },
				{ value: subject, pattern: "(a|aa)+b" },
				{ value: subject, pattern: "(a*)*b" },
			];
			const { result, elapsed } = measure(() => query.find(json));
			expect(result).toEqual([]);
			expect(elapsed).toBeLessThan(TIME_LIMIT_MS);
		},
	);
});
