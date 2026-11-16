import type { CharSet, IRegexpNode } from "./ast";
import { IRegexpError } from "./iregexp-error";
import { MAX_GROUP_DEPTH, MAX_REPEAT_COUNT } from "./limits";

// RFC 9485 I-Regexp: An Interoperable Regular Expression Format
// https://www.rfc-editor.org/rfc/rfc9485.html#section-3
//
// This is a checking implementation (Section 3.1): any pattern that does not
// conform to the ABNF is rejected.
//
// One deliberate difference from the ABNF: `^` and `$` outside a character
// class are start-of-input and end-of-input assertions rather than NormalChar.
// The JSONPath Compliance Test Suite requires this behavior, which is what the
// ECMAScript mapping in Section 5.3 produces.

const EOF = -1;

const LF = 0x0a;
const CR = 0x0d;
const DOLLAR = 0x24;
const LEFT_PAREN = 0x28;
const RIGHT_PAREN = 0x29;
const ASTERISK = 0x2a;
const PLUS = 0x2b;
const COMMA = 0x2c;
const HYPHEN = 0x2d;
const DOT = 0x2e;
const DIGIT_ZERO = 0x30;
const DIGIT_NINE = 0x39;
const QUESTION = 0x3f;
const UPPER_P = 0x50;
const LEFT_BRACKET = 0x5b;
const BACKSLASH = 0x5c;
const RIGHT_BRACKET = 0x5d;
const CARET = 0x5e;
const LOWER_P = 0x70;
const LEFT_BRACE = 0x7b;
const PIPE = 0x7c;
const RIGHT_BRACE = 0x7d;

// SingleCharEsc = "\" ( %x28-2B / "-" / "." / "?" / %x5B-5E
//                     / %s"n" / %s"r" / %s"t" / %x7B-7D )
const SINGLE_CHAR_ESCAPES = new Map<number, number>([
	...Array.from("()*+-.?[\\]^{|}", (ch): [number, number] => {
		const codePoint = ch.charCodeAt(0);
		return [codePoint, codePoint];
	}),
	["n".charCodeAt(0), LF],
	["r".charCodeAt(0), CR],
	["t".charCodeAt(0), 0x09],
]);

// IsCategory = Letters / Marks / Numbers / Punctuation / Separators /
//              Symbols / Others
const CATEGORIES = new Set(
	[
		["L", "lmotu"],
		["M", "cen"],
		["N", "dlo"],
		["P", "cdefios"],
		["Z", "lps"],
		["S", "ckmo"],
		["C", "cfno"],
	].flatMap(([major, minors]) => [
		major,
		...Array.from(minors, (minor) => major + minor),
	]),
);

// NormalChar = ( %x00-27 / "," / "-" / %x2F-3E / %x40-5A / %x5E-7A
//              / %x7E-D7FF / %xE000-10FFFF )
const isNormalChar = (c: number): boolean =>
	(c >= 0x00 && c <= 0x27) ||
	c === COMMA ||
	c === HYPHEN ||
	(c >= 0x2f && c <= 0x3e) ||
	(c >= 0x40 && c <= 0x5a) ||
	(c >= 0x5e && c <= 0x7a) ||
	(c >= 0x7e && c <= 0xd7ff) ||
	(c >= 0xe000 && c <= 0x10ffff);

// CCchar = ( %x00-2C / %x2E-5A / %x5E-D7FF / %xE000-10FFFF ) / SingleCharEsc
const isCharClassChar = (c: number): boolean =>
	(c >= 0x00 && c <= 0x2c) ||
	(c >= 0x2e && c <= 0x5a) ||
	(c >= 0x5e && c <= 0xd7ff) ||
	(c >= 0xe000 && c <= 0x10ffff);

// XSD: "." matches any character except newline and return. Every dot shares
// this object, which lets the compiler emit a single set for all of them.
const DOT_SET: CharSet = {
	negated: true,
	ranges: [
		[LF, LF],
		[CR, CR],
	],
	categories: [],
};

type Escape =
	| { type: "char"; codePoint: number }
	| { type: "category"; name: string; negated: boolean };

const describe = (c: number): string =>
	c === EOF ? "end of pattern" : `"${String.fromCodePoint(c)}"`;

// Parses an I-Regexp into an AST. Throws IRegexpError when the pattern does not
// conform to RFC 9485 or exceeds a resource limit.
export const parseIRegexp = (pattern: string): IRegexpNode => {
	// Iterating a string yields code points; a lone surrogate comes out as
	// itself and is then rejected by the character range checks.
	const input = Array.from(pattern, (ch) => ch.codePointAt(0) ?? 0);
	let pos = 0;
	let depth = 0;

	const peek = (): number => (pos < input.length ? input[pos] : EOF);

	const fail: (message: string) => never = (message) => {
		throw new IRegexpError(`Invalid I-Regexp: ${message} at position ${pos}.`);
	};

	const expect = (c: number): void => {
		if (peek() !== c) {
			fail(`expected ${describe(c)} but found ${describe(peek())}`);
		}
		pos++;
	};

	// i-regexp = branch *( "|" branch )
	const parseAlternation = (): IRegexpNode => {
		const branches = [parseBranch()];
		while (peek() === PIPE) {
			pos++;
			branches.push(parseBranch());
		}
		return branches.length === 1
			? branches[0]
			: { type: "alternation", branches };
	};

	// branch = *piece
	const parseBranch = (): IRegexpNode => {
		const pieces: IRegexpNode[] = [];
		while (peek() !== EOF && peek() !== PIPE && peek() !== RIGHT_PAREN) {
			pieces.push(parsePiece());
		}
		return pieces.length === 1 ? pieces[0] : { type: "concatenation", pieces };
	};

	// piece = atom [ quantifier ]
	const parsePiece = (): IRegexpNode => {
		// A group that holds only an assertion parses to the assertion itself,
		// and unlike a bare assertion it may be quantified.
		const isBareAssertion = peek() === CARET || peek() === DOLLAR;
		const atom = parseAtom();
		const quantifier = parseQuantifier();
		if (quantifier === undefined) {
			return atom;
		}
		if (isBareAssertion) {
			fail("an assertion cannot be quantified");
		}
		return { type: "repetition", node: atom, ...quantifier };
	};

	// quantifier = ( "*" / "+" / "?" ) / range-quantifier
	// range-quantifier = "{" QuantExact [ "," [ QuantExact ] ] "}"
	const parseQuantifier = (): { min: number; max: number } | undefined => {
		switch (peek()) {
			case ASTERISK:
				pos++;
				return { min: 0, max: Number.POSITIVE_INFINITY };
			case PLUS:
				pos++;
				return { min: 1, max: Number.POSITIVE_INFINITY };
			case QUESTION:
				pos++;
				return { min: 0, max: 1 };
			case LEFT_BRACE: {
				pos++;
				const min = parseQuantExact();
				let max = min;
				if (peek() === COMMA) {
					pos++;
					max =
						peek() === RIGHT_BRACE
							? Number.POSITIVE_INFINITY
							: parseQuantExact();
				}
				expect(RIGHT_BRACE);
				if (max < min) {
					fail("range quantifier bounds are out of order");
				}
				return { min, max };
			}
			default:
				return undefined;
		}
	};

	// QuantExact = 1*%x30-39
	const parseQuantExact = (): number => {
		if (peek() < DIGIT_ZERO || peek() > DIGIT_NINE) {
			fail(`expected a digit but found ${describe(peek())}`);
		}
		let value = 0;
		while (peek() >= DIGIT_ZERO && peek() <= DIGIT_NINE) {
			value = value * 10 + (peek() - DIGIT_ZERO);
			if (value > MAX_REPEAT_COUNT) {
				fail(`range quantifier exceeds the limit of ${MAX_REPEAT_COUNT}`);
			}
			pos++;
		}
		return value;
	};

	// atom = NormalChar / charClass / ( "(" i-regexp ")" )
	// charClass = "." / SingleCharEsc / charClassEsc / charClassExpr
	const parseAtom = (): IRegexpNode => {
		const c = peek();
		switch (c) {
			case LEFT_PAREN: {
				pos++;
				if (++depth > MAX_GROUP_DEPTH) {
					fail(`groups are nested deeper than ${MAX_GROUP_DEPTH} levels`);
				}
				const group = parseAlternation();
				expect(RIGHT_PAREN);
				depth--;
				return group;
			}
			case DOT:
				pos++;
				return { type: "set", set: DOT_SET };
			case BACKSLASH: {
				const parsed = parseEscape();
				return parsed.type === "char"
					? parsed
					: {
							type: "set",
							set: { negated: false, ranges: [], categories: [parsed] },
						};
			}
			case LEFT_BRACKET:
				return parseCharClassExpr();
			case CARET:
				pos++;
				return { type: "assertion", kind: "start" };
			case DOLLAR:
				pos++;
				return { type: "assertion", kind: "end" };
			default:
				if (!isNormalChar(c)) {
					fail(`unexpected ${describe(c)}`);
				}
				pos++;
				return { type: "char", codePoint: c };
		}
	};

	// SingleCharEsc / charClassEsc
	// charClassEsc = catEsc / complEsc
	// catEsc = %s"\p{" charProp "}"
	// complEsc = %s"\P{" charProp "}"
	const parseEscape = (): Escape => {
		expect(BACKSLASH);
		const c = peek();
		if (c === LOWER_P || c === UPPER_P) {
			pos++;
			expect(LEFT_BRACE);
			let name = "";
			while (peek() !== EOF && peek() !== RIGHT_BRACE && name.length < 2) {
				name += String.fromCodePoint(peek());
				pos++;
			}
			if (!CATEGORIES.has(name)) {
				fail(`unknown character property "${name}"`);
			}
			expect(RIGHT_BRACE);
			return { type: "category", name, negated: c === UPPER_P };
		}
		const codePoint = SINGLE_CHAR_ESCAPES.get(c);
		if (codePoint === undefined) {
			fail(`unsupported escape of ${describe(c)}`);
		}
		pos++;
		return { type: "char", codePoint };
	};

	// charClassExpr = "[" [ "^" ] ( "-" / CCE1 ) *CCE1 [ "-" ] "]"
	//
	// A leading "^" always negates, so "[^]" is rejected as the RFC requires.
	const parseCharClassExpr = (): IRegexpNode => {
		expect(LEFT_BRACKET);
		const set: CharSet = { negated: false, ranges: [], categories: [] };
		if (peek() === CARET) {
			pos++;
			set.negated = true;
		}
		if (peek() === HYPHEN) {
			pos++;
			set.ranges.push([HYPHEN, HYPHEN]);
		} else {
			parseCharClassItem(set);
		}
		while (peek() !== RIGHT_BRACKET) {
			if (peek() === HYPHEN) {
				// Only reachable for a trailing "-", which must close the class.
				pos++;
				set.ranges.push([HYPHEN, HYPHEN]);
				break;
			}
			parseCharClassItem(set);
		}
		expect(RIGHT_BRACKET);
		return { type: "set", set };
	};

	// CCE1 = ( CCchar [ "-" CCchar ] ) / charClassEsc
	const parseCharClassItem = (set: CharSet): void => {
		const first = parseCharClassChar();
		if (first.type === "category") {
			set.categories.push(first);
			return;
		}
		// A "-" directly before "]" is the trailing hyphen, not a range.
		if (peek() !== HYPHEN || input[pos + 1] === RIGHT_BRACKET) {
			set.ranges.push([first.codePoint, first.codePoint]);
			return;
		}
		pos++;
		const last = parseCharClassChar();
		if (last.type === "category") {
			fail("a character property cannot end a range");
		}
		if (last.codePoint < first.codePoint) {
			fail("character range is out of order");
		}
		set.ranges.push([first.codePoint, last.codePoint]);
	};

	const parseCharClassChar = (): Escape => {
		const c = peek();
		if (c === BACKSLASH) {
			return parseEscape();
		}
		if (!isCharClassChar(c)) {
			fail(`unexpected ${describe(c)} in character class`);
		}
		pos++;
		return { type: "char", codePoint: c };
	};

	const node = parseAlternation();
	if (peek() !== EOF) {
		fail(`unexpected ${describe(peek())}`);
	}
	return node;
};
