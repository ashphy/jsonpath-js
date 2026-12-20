import { FunctionType, isLogicalType } from "../functions/function-types";
import type { NodeList } from "../types/node";
import { Nothing } from "../types/nothing";

// An evaluated function argument. A query produces a nodelist. A literal or a
// function expression produces a value. The origin is recorded because the
// shape cannot tell them apart: a JSON array looks like a nodelist.
export type FunctionArgumentValue =
	| { type: "nodes"; nodes: NodeList }
	| {
			type: "value";
			value: FunctionType.ValueType | FunctionType.LogicalType;
	  };

export type FunctionTypeDef<T> = {
	type: string;
	convert: (arg: FunctionArgumentValue) => T;
};

const invalidArgument = (arg: FunctionArgumentValue, type: string): Error => {
	const value = arg.type === "nodes" ? arg.nodes : arg.value;
	return new Error(
		`Invalid argument type "${JSON.stringify(value)}" is not a ${type}`,
	);
};

// When the declared type of the parameter is ValueType and the argument is one of the following:
//  A value expressed as a literal.
//  A singular query. In this case:
//    If the query results in a nodelist consisting of a single node, the argument is the value of the node.
//    If the query results in an empty nodelist, the argument is the special result Nothing.
export const ValueTypeDef: FunctionTypeDef<FunctionType.ValueType> = {
	type: "ValueType",
	convert: (arg) => {
		if (arg.type === "value") {
			if (!isLogicalType(arg.value)) return arg.value;
		} else {
			if (arg.nodes.length === 0) return Nothing;
			if (arg.nodes.length === 1) return arg.nodes[0].value;
		}

		throw invalidArgument(arg, "ValueType");
	},
};

export const NodesTypeDef: FunctionTypeDef<FunctionType.NodesType> = {
	type: "NodesType",
	convert: (arg) => {
		if (arg.type === "nodes") return arg.nodes;

		throw invalidArgument(arg, "NodesType");
	},
};

export const LogicalTypeDef: FunctionTypeDef<FunctionType.LogicalType> = {
	type: "LogicalType",
	convert: (arg) => {
		if (arg.type === "nodes") {
			return arg.nodes.length === 0
				? FunctionType.LogicalFalse
				: FunctionType.LogicalTrue;
		}
		if (isLogicalType(arg.value)) return arg.value;

		throw invalidArgument(arg, "LogicalType");
	},
};

export type FunctionDefinition<
	Args extends Array<FunctionTypeDef<unknown>>,
	Return extends FunctionTypeDef<unknown>,
> = {
	name: string;
	args: Args;
	return: Return;
	function: (
		...args: ArgTypesFromDefinition<Args>
	) => TypeFromDefinition<Return>;
};

export const createFunctionDefinition = <
	Args extends Array<FunctionTypeDef<unknown>>,
	Return extends FunctionTypeDef<unknown>,
>(
	def: FunctionDefinition<Args, Return>,
): FunctionDefinition<Args, Return> => {
	return def;
};

type TypeFromDefinition<D extends FunctionTypeDef<unknown>> =
	D extends FunctionTypeDef<infer R> ? R : never;

type ArgTypesFromDefinition<T extends Array<FunctionTypeDef<unknown>>> = {
	[K in keyof T]: T[K] extends FunctionTypeDef<infer R> ? R : never;
};

/**
 * Extracts arguments and converts them to the expected types
 * @param functionDefinition Function Definition
 * @param args Arguments
 * @returns Function Definition expected arguments
 */
export const extractArgs = <
	Args extends Array<FunctionTypeDef<unknown>>,
	Return extends FunctionTypeDef<unknown>,
>(
	functionDefinition: FunctionDefinition<Args, Return>,
	args: FunctionArgumentValue[],
) => {
	const argDefs = functionDefinition.args;
	if (args.length !== argDefs.length) {
		throw new Error(
			`Invalid number of arguments: ${functionDefinition.name} function requires ${argDefs.length} arguments but received ${args.length}`,
		);
	}

	const convertedArgs = argDefs.map((def, index) => def.convert(args[index]));

	type ReturnType = ArgTypesFromDefinition<typeof argDefs>;
	return convertedArgs as ReturnType;
};
