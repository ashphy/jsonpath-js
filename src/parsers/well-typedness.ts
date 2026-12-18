import type {
	Comparable,
	FilterExpression,
	FunctionArgument,
	FunctionExpr,
	JsonpathQuery,
	RelQuery,
	Segment,
} from "../grammar/ast";
import { FunctionDefinitions } from "./function-extentions";

// RFC 9535 Section 2.4.3: a query is valid only if every function expression
// in it is well-typed. The check runs on the syntax tree, so a query that is
// not well-typed is rejected whatever document it is applied to.

type DeclaredType = "ValueType" | "LogicalType" | "NodesType";

const definitionOf = (func: FunctionExpr) => {
	if (!Object.hasOwn(FunctionDefinitions, func.name)) {
		throw new Error(`Unknown function: ${func.name}`);
	}
	return FunctionDefinitions[func.name as keyof typeof FunctionDefinitions];
};

const resultTypeOf = (func: FunctionExpr): DeclaredType =>
	definitionOf(func).return.type as DeclaredType;

const isQuery = (
	argument: FunctionArgument,
): argument is RelQuery | JsonpathQuery =>
	argument.type === "CurrentNode" || argument.type === "Root";

// A singular query has only name and index segments, each with one selector.
const isSingularQuery = (query: RelQuery | JsonpathQuery): boolean =>
	query.segments.every(
		(segment) =>
			Array.isArray(segment) &&
			segment.length === 1 &&
			(segment[0].type === "NameSelector" ||
				segment[0].type === "MemberNameShorthand" ||
				segment[0].type === "IndexSelector"),
	);

const checkSegments = (segments: Segment[]): void => {
	for (const segment of segments) {
		const selectors = Array.isArray(segment) ? segment : segment.selectors;
		for (const selector of selectors) {
			if (selector.type === "FilterSelector") {
				checkExpression(selector.expr);
			}
		}
	}
};

const checkExpression = (expr: FilterExpression): void => {
	switch (expr.type) {
		case "LogicalBinary":
			checkExpression(expr.left);
			checkExpression(expr.right);
			return;
		case "LogicalUnary":
			checkExpression(expr.expr);
			return;
		case "ComparisonExpr":
			checkComparable(expr.left);
			checkComparable(expr.right);
			return;
		case "TestExpr":
			if (expr.query.type === "FunctionExpr") {
				// A function used as a test must not return a value.
				if (resultTypeOf(expr.query) === "ValueType") {
					throw new Error(
						`The result of ${expr.query.name}() must be compared, not used as a test`,
					);
				}
				checkFunction(expr.query);
			} else {
				checkSegments(expr.query.segments);
			}
			return;
	}
};

const checkComparable = (comparable: Comparable): void => {
	if (comparable.type === "FunctionExpr") {
		if (resultTypeOf(comparable) !== "ValueType") {
			throw new Error(
				`The result of ${comparable.name}() cannot be compared, only used as a test`,
			);
		}
		checkFunction(comparable);
	}
};

const checkFunction = (func: FunctionExpr): void => {
	const parameters = definitionOf(func).args;
	if (func.args.length !== parameters.length) {
		throw new Error(
			`${func.name}() takes ${parameters.length} argument(s) but was given ${func.args.length}`,
		);
	}
	func.args.forEach((argument, index) => {
		checkArgument(
			func,
			index,
			argument,
			parameters[index].type as DeclaredType,
		);
	});
};

const checkArgument = (
	func: FunctionExpr,
	index: number,
	argument: FunctionArgument,
	parameterType: DeclaredType,
): void => {
	const fail = (expected: string): never => {
		throw new Error(
			`Argument ${index + 1} of ${func.name}() must be ${expected}`,
		);
	};

	if (argument.type === "FunctionExpr") {
		const resultType = resultTypeOf(argument);
		const accepted =
			parameterType === "LogicalType"
				? resultType !== "ValueType"
				: resultType === parameterType;
		if (!accepted) {
			fail(`of ${parameterType}, but ${argument.name}() returns ${resultType}`);
		}
		checkFunction(argument);
		return;
	}

	switch (parameterType) {
		case "ValueType":
			if (argument.type === "Literal") return;
			if (isQuery(argument) && isSingularQuery(argument)) {
				checkSegments(argument.segments);
				return;
			}
			fail("a literal, a singular query or a function returning a value");
			return;
		case "NodesType":
			if (isQuery(argument)) {
				checkSegments(argument.segments);
				return;
			}
			fail("a query or a function returning nodes");
			return;
		case "LogicalType":
			if (argument.type === "Literal") {
				fail("a logical expression");
			} else if (isQuery(argument)) {
				checkSegments(argument.segments);
			} else {
				checkExpression(argument);
			}
			return;
	}
};

/**
 * Throws an error if a function expression in the query is not well-typed.
 */
export const checkWellTypedness = (query: JsonpathQuery): void => {
	checkSegments(query.segments);
};
