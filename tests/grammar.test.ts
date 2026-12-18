import { describe, expect, test } from "vitest";
import { JSONPathJS } from "../src";
import { SyntaxError as ParseError, parse } from "../src/grammar/jsonpath-js";

// The grammar parses a function expression through a single alternative at
// each position, so that nested function expressions are parsed in linear
// time. These tests pin queries that this structure must still accept or
// reject in the same way as the grammar before it.

const filterExpression = (query: string): unknown => {
	const [[selector]] = parse(query).segments;
	return selector.type === "FilterSelector" ? selector.expr : undefined;
};

const member = (name: string) => ({
	type: "TestExpr",
	query: {
		type: "CurrentNode",
		segments: [[{ type: "MemberNameShorthand", member: name }]],
	},
});

describe("a function argument that is a logical expression", () => {
	test("starts with a negation", () => {
		expect(filterExpression("$[?a(!@.b)]")).toEqual({
			type: "TestExpr",
			query: {
				type: "FunctionExpr",
				name: "a",
				args: [{ type: "LogicalUnary", operator: "!", expr: member("b") }],
			},
		});
	});

	test("is in parentheses", () => {
		expect(filterExpression("$[?a((@.b))]")).toEqual({
			type: "TestExpr",
			query: { type: "FunctionExpr", name: "a", args: [member("b")] },
		});
	});

	test("starts with an expression in parentheses", () => {
		expect(filterExpression("$[?a((@.b) && @.c)]")).toEqual({
			type: "TestExpr",
			query: {
				type: "FunctionExpr",
				name: "a",
				args: [
					{
						type: "LogicalBinary",
						operator: "&&",
						left: member("b"),
						right: member("c"),
					},
				],
			},
		});
	});

	test("is the left side of a comparison", () => {
		expect(filterExpression("$[?count(!@.b) == 1]")).toEqual({
			type: "ComparisonExpr",
			left: {
				type: "FunctionExpr",
				name: "count",
				args: [{ type: "LogicalUnary", operator: "!", expr: member("b") }],
			},
			operator: "==",
			right: { type: "Literal", member: 1 },
		});
	});
});

// In comparable, literal comes before function-expr, so a function name that
// starts with true, false or null is read as that literal.
describe("a function name that starts with a literal", () => {
	test("is a function expression in a test", () => {
		expect(filterExpression("$[?truex(@.a)]")).toEqual({
			type: "TestExpr",
			query: {
				type: "FunctionExpr",
				name: "truex",
				args: [{ ...member("a").query, singular: true }],
			},
		});
	});

	test.each([
		"$[?truex(@.a) == 1]",
		"$[?falsey(@.a) == 1]",
		"$[?nullable(@.a) == 1]",
	])("is not the left side of a comparison: %s", (query) => {
		expect(() => parse(query)).toThrow(ParseError);
	});
});

test("a filter selector in a function argument selects the right nodes", () => {
	const query = new JSONPathJS("$[?match(value(@[?search(@, 'x')]), 'x.*')]");

	// value() returns a value only when the inner filter selects one node.
	expect(query.find([["xa"], ["b"], ["xa", "xb"]])).toEqual([["xa"]]);
});
