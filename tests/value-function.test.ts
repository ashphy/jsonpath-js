import { describe, expect, it } from "vitest";
import { JSONPathJS } from "../src";
import type { Json } from "../src/types/json";

const select = (query: string, json: Json) => new JSONPathJS(query).find(json);

// RFC 9535 Section 2.4.8: value() returns the value of a single node. That
// value can be an array or an object, and the outer function receives it as a
// ValueType argument (Section 2.4.3).
describe("value() as the argument of another function", () => {
	describe.each([
		["an empty array", [], 0],
		["an array", [1, 2], 2],
		["an array of arrays", [[]], 1],
		["an empty object", {}, 0],
		["an object", { x: 1 }, 1],
		["a string", "xyz", 3],
	])("%s", (_, value, length) => {
		const json = [{ a: value }];

		it("has the same length as with a singular query", () => {
			expect(select(`$[?length(value(@.a)) == ${length}]`, json)).toEqual(json);
			expect(select(`$[?length(@.a) == ${length}]`, json)).toEqual(json);
		});
	});

	describe.each([
		["an empty array", []],
		["an array", ["x"]],
		["an object", { x: "x" }],
	])("%s", (_, value) => {
		const json = [{ a: value }];

		// Sections 2.4.6 and 2.4.7: the result is LogicalFalse if the first
		// argument is not a string.
		it.each(["match", "search"])("does not match with %s()", (name) => {
			expect(select(`$[?${name}(value(@.a), 'x')]`, json)).toEqual([]);
			expect(select(`$[?!${name}(value(@.a), 'x')]`, json)).toEqual(json);
		});
	});

	it("passes Nothing on when value() selects no node", () => {
		const json = [{ a: [] }];

		expect(select("$[?length(value(@.b)) >= 0]", json)).toEqual([]);
		expect(select("$[?length(value(@.*)) >= 0]", [{ a: 1, b: 2 }])).toEqual([]);
	});
});
