// A set of characters: the union of code point ranges and Unicode general
// categories, optionally complemented.
export type CharSet = {
	negated: boolean;
	// Inclusive code point ranges.
	ranges: [number, number][];
	categories: { name: string; negated: boolean }[];
};

export type IRegexpNode =
	| { type: "char"; codePoint: number }
	| { type: "set"; set: CharSet }
	| { type: "assertion"; kind: "start" | "end" }
	| { type: "concatenation"; pieces: IRegexpNode[] }
	| { type: "alternation"; branches: IRegexpNode[] }
	// `max` is Infinity for unbounded quantifiers.
	| { type: "repetition"; node: IRegexpNode; min: number; max: number };
