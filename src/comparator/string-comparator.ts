import type { ComparisonOperators } from "./comparison-operators";

// a non-empty string compares less than another non-empty string
// if and only if the first string starts with a lower Unicode scalar
// value than the second string or if both strings start with the same
// Unicode scalar value and the remainder of the first string compares
// less than the remainder of the second string.
// JavaScript compares strings by UTF-16 code unit, which puts a surrogate
// (U+D800-U+DFFF) below U+E000-U+FFFF. Unicode scalar value order has it the
// other way round, because the surrogates stand for U+10000 and above. Moving
// the two ranges past each other makes the code unit order match.
const scalarOrderKey = (unit: number): number => {
	if (unit >= 0xe000) return unit - 0x800;
	if (unit >= 0xd800) return unit + 0x2000;
	return unit;
};

const compare = (a: string, b: string): number => {
	const length = Math.min(a.length, b.length);
	for (let i = 0; i < length; i++) {
		const unitA = a.charCodeAt(i);
		const unitB = b.charCodeAt(i);
		if (unitA !== unitB) {
			return scalarOrderKey(unitA) - scalarOrderKey(unitB);
		}
	}
	return a.length - b.length;
};

export const StringComparator: ComparisonOperators<string> = {
	"=="(a, b) {
		return a === b;
	},
	"!="(a, b) {
		return a !== b;
	},
	"<"(a, b) {
		return compare(a, b) < 0;
	},
	"<="(a, b) {
		return compare(a, b) <= 0;
	},
	">"(a, b) {
		return compare(a, b) > 0;
	},
	">="(a, b) {
		return compare(a, b) >= 0;
	},
};
