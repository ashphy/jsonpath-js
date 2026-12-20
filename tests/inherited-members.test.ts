import { describe, expect, it } from "vitest";
import { JSONPathJS } from "../src";
import type { Json } from "../src/types/json";

const select = (query: string, json: Json) => new JSONPathJS(query).find(json);

// RFC 9535 Section 2.3.1.2: a name selector selects at most one member value
// of an object, and nothing if the object has no member with that name. A
// JavaScript object also inherits members such as `toString`. They are not
// part of the JSON value.
describe("members that an object inherits", () => {
	const inherited = [
		"toString",
		"constructor",
		"__proto__",
		"hasOwnProperty",
		"valueOf",
	];

	describe.each(inherited)("%s", (name) => {
		it("is not selected by a name selector", () => {
			expect(select(`$.${name}`, {})).toEqual([]);
			expect(select(`$['${name}']`, { a: 1 })).toEqual([]);
			expect(select(`$.a.${name}`, { a: { b: 1 } })).toEqual([]);
		});

		it("is not selected by a descendant segment", () => {
			expect(select(`$..${name}`, { a: [{ b: {} }] })).toEqual([]);
		});

		it("does not pass an existence test", () => {
			expect(select(`$[?@.${name}]`, [{}, { a: 1 }])).toEqual([]);
			expect(select(`$[?count(@.${name}) == 1]`, [{}, { a: 1 }])).toEqual([]);
		});

		it("is selected when the JSON value has a member with that name", () => {
			const json = JSON.parse(`{"a": {"${name}": {"x": 1}}}`);

			expect(select(`$.a.${name}`, json)).toEqual([{ x: 1 }]);
			expect(select(`$.a.${name}.x`, json)).toEqual([1]);
			expect(new JSONPathJS(`$..${name}`).paths(json)).toEqual([
				{ value: { x: 1 }, path: `$['a']['${name}']` },
			]);
		});
	});

	// Section 2.3.5.2.2: two objects are equal only if they have the same
	// names. `Object.prototype` has no names of its own, so it looks like `{}`.
	describe("in a comparison of two objects", () => {
		const differ = JSON.parse(
			'[{"a": {"__proto__": {}}, "b": {"role": "admin"}}]',
		);
		const same = JSON.parse(
			'[{"a": {"__proto__": {}}, "b": {"__proto__": {}}}]',
		);

		it("does not stand in for a member that an object lacks", () => {
			expect(select("$[?@.a == @.b]", differ)).toEqual([]);
			expect(select("$[?@.b == @.a]", differ)).toEqual([]);
			expect(select("$[?@.a != @.b]", differ)).toEqual(differ);
		});

		it("still compares a member with that name", () => {
			expect(select("$[?@.a == @.b]", same)).toEqual(same);
		});
	});

	it("never returns Object.prototype", () => {
		const result = select("$.a.__proto__", { a: { b: 1 } }) as unknown[];

		expect(result.includes(Object.prototype)).toBe(false);
	});
});
