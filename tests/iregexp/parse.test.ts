import { describe, expect, test } from "vitest";
import { IRegexpError } from "../../src/iregexp/iregexp-error";
import { MAX_GROUP_DEPTH, MAX_REPEAT_COUNT } from "../../src/iregexp/limits";
import { parseIRegexp } from "../../src/iregexp/parse";

const CATEGORIES = [
	...["L", "Ll", "Lm", "Lo", "Lt", "Lu"],
	...["M", "Mc", "Me", "Mn"],
	...["N", "Nd", "Nl", "No"],
	...["P", "Pc", "Pd", "Pe", "Pf", "Pi", "Po", "Ps"],
	...["Z", "Zl", "Zp", "Zs"],
	...["S", "Sc", "Sk", "Sm", "So"],
	...["C", "Cc", "Cf", "Cn", "Co"],
];

const nest = (depth: number): string =>
	`${"(".repeat(depth)}a${")".repeat(depth)}`;

describe("parseIRegexp", () => {
	describe("accepts patterns that conform to RFC 9485", () => {
		test.each([
			// i-regexp = branch *( "|" branch )
			["", "an empty pattern"],
			["a|b", "alternation"],
			["a||b", "an empty branch in the middle"],
			["|a", "an empty first branch"],
			["a|", "an empty last branch"],
			["|", "only empty branches"],
			// branch = *piece
			["abc", "concatenation"],
			// quantifier = ( "*" / "+" / "?" ) / range-quantifier
			["a*", "zero or more"],
			["a+", "one or more"],
			["a?", "zero or one"],
			["a{2}", "an exact count"],
			["a{2,}", "a minimum count"],
			["a{2,3}", "a count range"],
			["a{0}", "a zero count"],
			["a{0,0}", "a zero count range"],
			["a{007}", "a count with leading zeros"],
			[`a{${MAX_REPEAT_COUNT}}`, "the largest allowed count"],
			// atom = NormalChar / charClass / ( "(" i-regexp ")" )
			["()", "an empty group"],
			["(a)", "a group"],
			["(a|b)c", "a group containing an alternation"],
			["((a))", "nested groups"],
			["(a*)*", "a quantified group containing a quantifier"],
			[nest(MAX_GROUP_DEPTH), "the deepest allowed nesting"],
			// NormalChar
			["-", "a hyphen"],
			[",", "a comma"],
			["a,b", "a comma between characters"],
			["a-b", "a hyphen between characters"],
			[" !\"#%&'/:;<=>@_`~", "ASCII punctuation that is not syntax"],
			["\u0000\u007f", "control characters"],
			["é", "a non-ASCII character"],
			["😀", "a supplementary character"],
			// charClass = "." / SingleCharEsc / charClassEsc / charClassExpr
			[".", "a dot"],
			["\\p{L}", "a category escape"],
			["\\P{Lu}", "a complemented category escape"],
			// charClassExpr = "[" [ "^" ] ( "-" / CCE1 ) *CCE1 [ "-" ] "]"
			["[a]", "a class with one character"],
			["[abc]", "a class with several characters"],
			["[^a]", "a negated class"],
			["[a-z]", "a range"],
			["[a-a]", "a range of one character"],
			["[a-zA-Z0-9]", "several ranges"],
			["[-]", "a class with only a hyphen"],
			["[--]", "a leading and a trailing hyphen"],
			["[-a]", "a leading hyphen"],
			["[a-]", "a trailing hyphen"],
			["[-a-]", "a leading and a trailing hyphen around a character"],
			["[^-a]", "a leading hyphen in a negated class"],
			["[a-c-]", "a trailing hyphen after a range"],
			["[a\\-z]", "an escaped hyphen"],
			["[\\n-\\r]", "a range between escapes"],
			["[a^]", "a caret that is not first"],
			["[^^]", "a negated caret"],
			["[.*+?(){}|$,]", "syntax characters that are literal in a class"],
			["[\\]]", "an escaped right bracket"],
			["[\\[]", "an escaped left bracket"],
			["[\\\\]", "an escaped backslash"],
			["[\\p{L}]", "a category escape in a class"],
			["[\\p{L}\\P{N}x-z]", "category escapes mixed with characters"],
			["[😀-😂]", "a range of supplementary characters"],
			// Assertions
			["^a", "a start assertion"],
			["a$", "an end assertion"],
			["^$", "both assertions"],
			["(^a)*", "an assertion inside a quantified group"],
		])("%j: %s", (pattern) => {
			expect(() => parseIRegexp(pattern)).not.toThrow();
		});

		// SingleCharEsc
		test.each(Array.from("()*+-.?[\\]^nrt{|}"))(
			"the single character escape \\%s",
			(ch) => {
				expect(() => parseIRegexp(`\\${ch}`)).not.toThrow();
				expect(() => parseIRegexp(`[\\${ch}]`)).not.toThrow();
			},
		);

		// IsCategory
		test.each(CATEGORIES)("the category %s", (category) => {
			expect(() => parseIRegexp(`\\p{${category}}`)).not.toThrow();
			expect(() => parseIRegexp(`\\P{${category}}`)).not.toThrow();
			expect(() => parseIRegexp(`[\\p{${category}}]`)).not.toThrow();
		});
	});

	describe("rejects patterns that do not conform to RFC 9485", () => {
		test.each([
			// Groups
			["(", "an unclosed group"],
			[")", "an unopened group"],
			["(a", "an unclosed group with content"],
			["a)", "an unopened group after content"],
			["(?:a)", "a non-capturing group"],
			["(?=a)", "a lookahead"],
			["(?!a)", "a negative lookahead"],
			["(?<=a)", "a lookbehind"],
			["(?<name>a)", "a named group"],
			// Quantifiers
			["*", "a quantifier with nothing to repeat"],
			["+a", "a leading quantifier"],
			["?", "a lone question mark"],
			["a|*", "a quantifier at the start of a branch"],
			["(*)", "a quantifier at the start of a group"],
			["a**", "a doubled quantifier"],
			["a*?", "a lazy zero-or-more quantifier"],
			["a+?", "a lazy one-or-more quantifier"],
			["a??", "a lazy optional quantifier"],
			["a*+", "a possessive quantifier"],
			["a{2}{3}", "a doubled range quantifier"],
			["a{2}?", "a lazy range quantifier"],
			["a{", "an unclosed range quantifier"],
			["a{}", "an empty range quantifier"],
			["a{,2}", "a range quantifier without a minimum"],
			["a{2", "a range quantifier without a closing brace"],
			["a{2,", "a range quantifier ending after the comma"],
			["a{2,3", "a count range without a closing brace"],
			["a{2,1}", "a range quantifier with bounds out of order"],
			["a{x}", "a range quantifier that is not a number"],
			["a{-1}", "a negative count"],
			["a{1.5}", "a fractional count"],
			["a{ 2}", "a count with whitespace"],
			["^*", "a quantified start assertion"],
			["$+", "a quantified end assertion"],
			["^{2}", "a start assertion with a range quantifier"],
			// Characters that are not NormalChar
			["{", "a lone left brace"],
			["}", "a lone right brace"],
			["]", "a lone right bracket"],
			["a{2}}", "a stray right brace"],
			// Character classes
			["[", "an unclosed class"],
			["[]", "an empty class"],
			["[^]", "an empty negated class"],
			["[a", "an unclosed class with content"],
			["[a-", "an unclosed range"],
			["[^", "an unclosed negated class"],
			["[b-a]", "a range out of order"],
			["[a-\\p{L}]", "a range ending in a category escape"],
			["[\\p{L}-a]", "a range starting with a category escape"],
			["[a--]", "a doubled hyphen after a character"],
			["[--a]", "a doubled hyphen before a character"],
			["[a-b-c]", "a hyphen between a range and a character"],
			["[[]", "an unescaped left bracket in a class"],
			["[a[b]]", "a nested class"],
			["[a-z-[aeiou]]", "class subtraction"],
			["[[:alpha:]]", "a POSIX class"],
			["[\\d]", "a multi-character escape in a class"],
			// Escapes
			["\\", "a trailing backslash"],
			["a\\", "a trailing backslash after content"],
			["[\\", "a trailing backslash in a class"],
			["\\d", "the multi-character escape \\d"],
			["\\D", "the multi-character escape \\D"],
			["\\w", "the multi-character escape \\w"],
			["\\W", "the multi-character escape \\W"],
			["\\s", "the multi-character escape \\s"],
			["\\S", "the multi-character escape \\S"],
			["\\i", "the multi-character escape \\i"],
			["\\c", "the multi-character escape \\c"],
			["\\b", "a word boundary"],
			["\\B", "a non-word boundary"],
			["\\A", "a start-of-input escape"],
			["\\z", "an end-of-input escape"],
			["\\$", "an escaped dollar sign"],
			["\\/", "an escaped slash"],
			["\\,", "an escaped comma"],
			["\\a", "an escaped letter"],
			["\\ ", "an escaped space"],
			["\\0", "a null escape"],
			["(a)\\1", "a backreference"],
			["\\k<name>", "a named backreference"],
			["\\u0041", "a Unicode escape"],
			["\\u{41}", "a braced Unicode escape"],
			["\\x41", "a hexadecimal escape"],
			["\\cA", "a control escape"],
			["\\f", "a form feed escape"],
			["\\v", "a vertical tab escape"],
			// Category escapes
			["\\p", "a category escape without braces"],
			["\\pL", "a category escape in the short form"],
			["\\p{", "an unclosed category escape"],
			["\\p{}", "an empty category escape"],
			["\\p{L", "a category escape without a closing brace"],
			["\\p{Lux}", "a category name that is too long"],
			["\\p{Xx}", "an unknown category"],
			["\\p{l}", "a lowercase major category"],
			["\\p{LU}", "an uppercase minor category"],
			["\\p{Cs}", "the surrogate category"],
			["\\p{LC}", "the cased letter category"],
			["\\p{Letter}", "a long category name"],
			["\\p{IsBasicLatin}", "a Unicode block"],
			["\\p{Script=Latin}", "a script property"],
			["\\p{^L}", "a negated category name"],
			// Surrogates
			["\ud800", "a lone high surrogate"],
			["\udc00", "a lone low surrogate"],
			["[\ud800]", "a lone surrogate in a class"],
			["a\ud800b", "a lone surrogate between characters"],
		])("%j: %s", (pattern) => {
			expect(() => parseIRegexp(pattern)).toThrow(IRegexpError);
		});
	});

	describe("rejects patterns that exceed a limit", () => {
		test("a count above the largest allowed count", () => {
			const pattern = `a{${MAX_REPEAT_COUNT + 1}}`;
			expect(() => parseIRegexp(pattern)).toThrow(IRegexpError);
		});

		test("a maximum count above the largest allowed count", () => {
			const pattern = `a{2,${MAX_REPEAT_COUNT + 1}}`;
			expect(() => parseIRegexp(pattern)).toThrow(IRegexpError);
		});

		test("a count too large to represent exactly", () => {
			const pattern = `a{${"9".repeat(400)}}`;
			expect(() => parseIRegexp(pattern)).toThrow(IRegexpError);
		});

		test("nesting deeper than the limit", () => {
			const pattern = nest(MAX_GROUP_DEPTH + 1);
			expect(() => parseIRegexp(pattern)).toThrow(IRegexpError);
		});

		test("nesting deep enough to exhaust the stack if it were followed", () => {
			const pattern = "(".repeat(1_000_000);
			expect(() => parseIRegexp(pattern)).toThrow(IRegexpError);
		});
	});
});
