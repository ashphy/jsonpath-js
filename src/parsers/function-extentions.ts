import { CountFunction } from "../functions/count";
import {
	extractArgs,
	type FunctionArgumentValue,
} from "../functions/function-definitions";
import type { FunctionType } from "../functions/function-types";
import { LengthFunction } from "../functions/length";
import { MatchFunction } from "../functions/match";
import { SearchFunction } from "../functions/search";
import { ValueFunction } from "../functions/value";
import type { FunctionArgument, FunctionExpr } from "../grammar/ast";
import type { Node } from "../types/node";
import { Nothing } from "../types/nothing";
import { applyCurrentNode } from "./filter-selector";
import { applyRoot } from "./root";

export const FunctionDefinitions = {
	length: LengthFunction,
	count: CountFunction,
	match: MatchFunction,
	search: SearchFunction,
	value: ValueFunction,
};

export const applyFunction = (
	func: FunctionExpr,
	rootNode: Node,
	node: Node,
): FunctionType.ValueType | FunctionType.LogicalType => {
	const evaluatedArgs = func.args.map((arg) => {
		return applyFunctionArgument(arg, rootNode, node);
	});

	switch (func.name) {
		case "length": {
			const args = extractArgs(FunctionDefinitions.length, evaluatedArgs);
			return FunctionDefinitions.length.function.call(undefined, ...args);
		}
		case "count": {
			const args = extractArgs(FunctionDefinitions.count, evaluatedArgs);
			return FunctionDefinitions.count.function.call(undefined, ...args);
		}
		case "match": {
			const args = extractArgs(FunctionDefinitions.match, evaluatedArgs);
			return FunctionDefinitions.match.function.call(undefined, ...args);
		}
		case "search": {
			const args = extractArgs(FunctionDefinitions.search, evaluatedArgs);
			return FunctionDefinitions.search.function.call(undefined, ...args);
		}
		case "value": {
			const args = extractArgs(FunctionDefinitions.value, evaluatedArgs);
			return FunctionDefinitions.value.function.call(undefined, ...args);
		}
	}

	return Nothing;
};

const applyFunctionArgument = (
	argument: FunctionArgument,
	rootNode: Node,
	node: Node,
): FunctionArgumentValue => {
	switch (argument.type) {
		case "Literal":
			return { type: "value", value: argument.member };
		case "CurrentNode":
			return {
				type: "nodes",
				nodes: applyCurrentNode(argument, rootNode, [node]),
			};
		case "Root":
			return { type: "nodes", nodes: applyRoot(argument, rootNode) };
		case "FunctionExpr":
			return { type: "value", value: applyFunction(argument, rootNode, node) };
		default:
			// TODO: remove default case
			throw new Error(`Unknown argument type "${argument.type}"`);
	}
};
