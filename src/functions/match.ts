import { compileIRegexp } from "../iregexp";
import {
	createFunctionDefinition,
	LogicalTypeDef,
	ValueTypeDef,
} from "./function-definitions";
import { convertLogicalType, FunctionType } from "./function-types";

// 2.4.6. match() Function Extension
// Parameters:
//  ValueType (string)
//  ValueType (string conforming to [RFC9485])
// Result:
//  LogicalType
// The match() function extension provides a way to check whether (the entirety of; see Section 2.4.7)
// a given string matches a given regular expression, which is in the form described in [RFC9485].
export const MatchFunction = createFunctionDefinition({
	name: "match",
	args: [ValueTypeDef, ValueTypeDef],
	return: LogicalTypeDef,
	function: (node, iRegexpPattern) => {
		if (typeof node !== "string" || typeof iRegexpPattern !== "string") {
			return FunctionType.LogicalFalse;
		}

		// If the second argument is not a string conforming to RFC 9485, the
		// result is LogicalFalse.
		const iRegexp = compileIRegexp(iRegexpPattern);
		if (iRegexp === undefined) {
			return FunctionType.LogicalFalse;
		}

		return convertLogicalType(iRegexp.match(node));
	},
});
