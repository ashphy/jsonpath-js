import { describe, expect, test } from "vitest";
import { StringComparator } from "../src/comparator/string-comparator";
import { testJSONPath } from "./utils";

// RFC 9535 counts and orders strings by Unicode scalar value, not by UTF-16
// code unit.
describe("strings outside the Basic Multilingual Plane", () => {
	test("length() counts a supplementary character once", () => {
		testJSONPath({
			json: ["\u{1F600}", "ab", "a\u{1F600}", ""],
			jsonpath: "$[?length(@) == 1]",
			expected: ["\u{1F600}"],
		});
		testJSONPath({
			json: ["a\u{1F600}b", "abc", "\u{1F600}\u{1F600}"],
			jsonpath: "$[?length(@) == 3]",
			expected: ["a\u{1F600}b", "abc"],
		});
	});

	test("a supplementary character is greater than U+E000 and U+FFFF", () => {
		testJSONPath({
			json: ["\u{1F600}", "\uE000", "\uFFFF", "a"],
			jsonpath: "$[?@ > '\\uE000']",
			expected: ["\u{1F600}", "\uFFFF"],
		});
		testJSONPath({
			json: ["\u{10000}", "\uFFFF"],
			jsonpath: "$[?@ < '\\uFFFF']",
			expected: [],
		});
	});

	test("StringComparator orders by scalar value", () => {
		expect(StringComparator[">"]("\u{1F600}", "\uE000")).toBe(true);
		expect(StringComparator["<"]("\uFFFF", "\u{10000}")).toBe(true);
		expect(StringComparator["<="]("\u{10000}", "\u{10000}")).toBe(true);
		expect(StringComparator[">="]("\u{10001}", "\u{10000}")).toBe(true);
		expect(StringComparator["<"]("a", "a\u{1F600}")).toBe(true);
		expect(StringComparator[">"]("b", "a\u{1F600}")).toBe(true);
	});
});
