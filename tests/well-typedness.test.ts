import { describe, expect, test } from "vitest";
import { JSONPathJS } from "../src";

// RFC 9535 Section 2.4.3: a query whose function expressions are not
// well-typed is invalid, whatever document it is applied to.

describe("the constructor accepts a well-typed query", () => {
	test.each([
		["$[?length(@) < 3]", "a ValueType result in a comparison"],
		["$[?length(@.a) == 1]", "a singular query as a ValueType argument"],
		["$[?length($['a'][0]) == 1]", "an absolute singular query"],
		["$[?length('abc') == 3]", "a literal as a ValueType argument"],
		["$[?count(@.*) == 2]", "a non-singular query as a NodesType argument"],
		["$[?count(@..a) == 2]", "a descendant query as a NodesType argument"],
		["$[?match(@.a, 'x.*')]", "a LogicalType result as a test"],
		["$[?!search(@, 'x')]", "a negated LogicalType result"],
		[
			"$[?length(value(@.*)) == 1]",
			"a ValueType result as a ValueType argument",
		],
		["$[?match(value(@[?@ == 1]), 'x')]", "a filter inside an argument"],
		["$[?length( @.a ) == 1]", "blanks around a singular query argument"],
		["$[?length(@.a [0]) == 1]", "a blank between singular query segments"],
		[
			"$[?count(@[?length(@) == 1]) > 0]",
			"a well-typed function inside an argument",
		],
	])("%s: %s", (query) => {
		expect(() => new JSONPathJS(query)).not.toThrow();
	});
});

describe("the constructor rejects a query that is not well-typed", () => {
	test.each([
		["$[?count(1) > 2]", "a literal as a NodesType argument"],
		["$[?length(@.a)]", "a ValueType result as a test"],
		["$[?value(@.*)]", "another ValueType result as a test"],
		["$[?length(@.*) < 3]", "a non-singular query as a ValueType argument"],
		["$[?length(@['a', 'b']) < 3]", "several name selectors"],
		["$[?length(@[0, 1]) < 3]", "several index selectors"],
		["$[?length(@..a) < 3]", "a descendant segment"],
		["$[?length(@[*]) < 3]", "a wildcard"],
		["$[?length(@[0:1]) < 3]", "a slice"],
		["$[?length(@[ 'a' ]) < 3]", "a blank inside the brackets of a name"],
		["$[?length(@[ 0 ]) < 3]", "a blank inside the brackets of an index"],
		[
			"$[?length(@.a == 1) < 3]",
			"a logical expression as a ValueType argument",
		],
		["$[?match(@.a, 'x') == true]", "a LogicalType result in a comparison"],
		[
			"$[?length(match(@, 'x')) == 1]",
			"a LogicalType result as a ValueType argument",
		],
		["$[?count(length(@)) == 1]", "a ValueType result as a NodesType argument"],
		["$[?length(@, @) == 1]", "too many arguments"],
		["$[?match(@) == 1]", "too few arguments"],
		["$[?foo(@.a) == 1]", "an unknown function"],
		["$[?constructor(@.a) == 1]", "a name that every object inherits"],
		["$[?count(@[?length(@)]) > 0]", "a type error inside an argument"],
		["$..[?length(@.*) == 1]", "a type error in a descendant segment"],
	])("%s: %s", (query) => {
		expect(() => new JSONPathJS(query)).toThrow();
	});
});

test("a function call without arguments is rejected for its arity", () => {
	expect(() => new JSONPathJS("$[?count() == 1]")).toThrow(
		"count() takes 1 argument(s) but was given 0",
	);
});
