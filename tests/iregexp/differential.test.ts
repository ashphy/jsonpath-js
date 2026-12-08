import fc from "fast-check";
import { describe, expect, test } from "vitest";
import { compileIRegexp, type IRegexp } from "../../src/iregexp";
import { parseIRegexp } from "../../src/iregexp/parse";
import { createOracle, limitInputForOracle } from "./oracle";

// These properties compare the I-Regexp engine with the mapping to ECMAScript
// regexps given in RFC 9485 Section 5.3. For a conforming pattern the two must
// agree, so the host RegExp engine serves as the oracle.
//
// One conforming construct is left to the example-based tests: "\-" outside a
// character class, which an ECMAScript Unicode pattern rejects.

// The oracle is only as good as the host RegExp engine. On Bun 1.2.5, the
// version CI uses, that engine gives wrong answers in Unicode mode:
// /$(^)*/u.test("B") is false. The properties that use the oracle therefore
// do not run on Bun.
//
// The I-Regexp engine uses the host RegExp engine for one thing only: testing
// a single code point against a Unicode category. The example-based tests
// cover that, and they still run on Bun.
const testWithOracle = test.skipIf(process.versions.bun !== undefined);

// Compiles a pattern that conforms to RFC 9485. Throws when the parser rejects
// it. Nested quantifiers can make a generated pattern compile to more than
// MAX_PROGRAM_SIZE instructions; such a run is discarded.
const compileConforming = (pattern: string): IRegexp => {
	parseIRegexp(pattern);
	const iRegexp = compileIRegexp(pattern);
	fc.pre(iRegexp !== undefined);
	return iRegexp;
};

// Checks that the engine and the oracle give the same results for `pattern`,
// on as much of `input` as the oracle can handle quickly.
const expectAgreement = (pattern: string, input: string): void => {
	const iRegexp = compileConforming(pattern);
	const limited = limitInputForOracle(pattern, input);
	fc.pre(limited !== undefined);
	// Throws if the oracle rejects a pattern the engine accepted.
	const oracle = createOracle(pattern);
	expect(iRegexp.match(limited)).toBe(oracle.match(limited));
	expect(iRegexp.search(limited)).toBe(oracle.search(limited));
};

const codePointOf = (ch: string): number => ch.codePointAt(0) ?? 0;

const CATEGORIES = [
	...["L", "Ll", "Lm", "Lo", "Lt", "Lu"],
	...["M", "Mc", "Me", "Mn"],
	...["N", "Nd", "Nl", "No"],
	...["P", "Pc", "Pd", "Pe", "Pf", "Pi", "Po", "Ps"],
	...["Z", "Zl", "Zp", "Zs"],
	...["S", "Sc", "Sk", "Sm", "So"],
	...["C", "Cc", "Cf", "Cn", "Co"],
];

// A character that belongs to a category, where one is easy to name.
const CATEGORY_MEMBERS: Record<string, string> = {
	L: "a",
	Ll: "b",
	Lu: "A",
	Lo: "あ",
	N: "1",
	Nd: "0",
	P: "!",
	Pd: "-",
	Po: ",",
	Z: " ",
	Zs: " ",
	S: "+",
	Sm: "+",
	So: "😀",
	C: "\n",
	Cc: "\r",
};

// Characters for inputs. They cover every kind of character the patterns
// below can require, plus the characters that "." must not match.
const INPUT_CHARS = [
	..."abcABC01 ,-!+.*?()[]{}|\\^$",
	"\n",
	"\r",
	"\t",
	"é",
	"あ",
	"😀",
	"\ud83d",
];

// A pattern together with an input built to match it. `exact` is false when
// the pattern contains a construct whose matching input is not derived here,
// in which case `sample` is only a likely match.
type Fragment = { pattern: string; sample: string; exact: boolean };

const literal = (ch: string, pattern = ch): Fragment => ({
	pattern,
	sample: ch,
	exact: true,
});

// NormalChar
const normalChar = fc
	.constantFrom(..."abcABC01 ,-!", "é", "あ", "😀")
	.map((ch) => literal(ch));

// "."
const dot = fc
	.constantFrom(..."abc0 .", "é", "😀", "\t")
	.map((ch) => literal(ch, "."));

// SingleCharEsc, without "\-"
const ESCAPED_CHARS: Record<string, string> = { n: "\n", r: "\r", t: "\t" };
const singleCharEscape = fc
	.constantFrom(..."()*+.?[\\]^{|}nrt")
	.map((ch) => literal(ESCAPED_CHARS[ch] ?? ch, `\\${ch}`));

// charClassEsc
const categoryEscape = fc
	.tuple(fc.boolean(), fc.constantFrom(...CATEGORIES))
	.map(([negated, category]): Fragment => {
		const member = CATEGORY_MEMBERS[category];
		return {
			pattern: `\\${negated ? "P" : "p"}{${category}}`,
			sample: member ?? "a",
			exact: !negated && member !== undefined,
		};
	});

// CCE1 = ( CCchar [ "-" CCchar ] ) / charClassEsc
const classChar = fc.constantFrom(..."abcABC01 ,!.*+?(){}|$", "é", "あ", "😀");
const classItem: fc.Arbitrary<Fragment> = fc.oneof(
	{ weight: 4, arbitrary: classChar.map((ch) => literal(ch)) },
	{ weight: 1, arbitrary: fc.constant(literal("^")) },
	{
		weight: 2,
		arbitrary: fc
			.constantFrom(..."()*+-.?[\\]^{|}nrt")
			.map((ch) => literal(ESCAPED_CHARS[ch] ?? ch, `\\${ch}`)),
	},
	{
		weight: 3,
		arbitrary: fc.tuple(classChar, classChar).map(([x, y]) => {
			const [first, last] = codePointOf(x) <= codePointOf(y) ? [x, y] : [y, x];
			return literal(first, `${first}-${last}`);
		}),
	},
	{ weight: 2, arbitrary: categoryEscape },
);

// charClassExpr = "[" [ "^" ] ( "-" / CCE1 ) *CCE1 [ "-" ] "]"
const charClassExpr = fc
	.record({
		negated: fc.boolean(),
		leadingHyphen: fc.boolean(),
		items: fc.array(classItem, { maxLength: 4 }),
		trailingHyphen: fc.boolean(),
	})
	.filter(
		({ leadingHyphen, items, trailingHyphen }) =>
			leadingHyphen || trailingHyphen || items.length > 0,
	)
	.map(({ negated, leadingHyphen, items, trailingHyphen }): Fragment => {
		const body = items.map((item, index) =>
			// An unescaped "^" directly after "[" would negate the class.
			index === 0 && !leadingHyphen && item.pattern === "^"
				? "\\^"
				: item.pattern,
		);
		const member = leadingHyphen || trailingHyphen ? literal("-") : items[0];
		return {
			pattern: `[${negated ? "^" : ""}${leadingHyphen ? "-" : ""}${body.join("")}${trailingHyphen ? "-" : ""}]`,
			sample: negated ? "z" : member.sample,
			exact: !negated && member.exact,
		};
	});

// quantifier = ( "*" / "+" / "?" ) / range-quantifier
type Quantifier = { pattern: string; min: number; max: number };
const count = fc.nat({ max: 3 });
const quantifier: fc.Arbitrary<Quantifier> = fc.oneof(
	{ weight: 6, arbitrary: fc.constant({ pattern: "", min: 1, max: 1 }) },
	{ weight: 2, arbitrary: fc.constant({ pattern: "*", min: 0, max: 2 }) },
	{ weight: 2, arbitrary: fc.constant({ pattern: "+", min: 1, max: 2 }) },
	{ weight: 2, arbitrary: fc.constant({ pattern: "?", min: 0, max: 1 }) },
	{
		weight: 1,
		arbitrary: count.map((n) => ({ pattern: `{${n}}`, min: n, max: n })),
	},
	{
		weight: 1,
		arbitrary: count.map((n) => ({ pattern: `{${n},}`, min: n, max: n + 1 })),
	},
	{
		weight: 1,
		arbitrary: fc.tuple(count, count).map(([n, extra]) => ({
			pattern: `{${n},${n + extra}}`,
			min: n,
			max: n + extra,
		})),
	},
);

const { regexp: fragment } = fc.letrec<{
	regexp: Fragment;
	branch: Fragment;
	piece: Fragment;
	atom: Fragment;
}>((tie) => ({
	// i-regexp = branch *( "|" branch )
	regexp: fc
		.tuple(
			fc.array(tie("branch"), { minLength: 1, maxLength: 3 }),
			fc.nat({ max: 2 }),
		)
		.map(([branches, chosen]) => {
			const taken = branches[chosen % branches.length];
			return {
				pattern: branches.map((branch) => branch.pattern).join("|"),
				sample: taken.sample,
				exact: taken.exact,
			};
		}),
	// branch = *piece
	branch: fc.array(tie("piece"), { maxLength: 4 }).map((pieces) => ({
		pattern: pieces.map((piece) => piece.pattern).join(""),
		sample: pieces.map((piece) => piece.sample).join(""),
		exact: pieces.every((piece) => piece.exact),
	})),
	// piece = atom [ quantifier ], or an unquantified assertion
	piece: fc.oneof(
		{
			weight: 12,
			arbitrary: fc
				.tuple(tie("atom"), quantifier, fc.nat({ max: 2 }))
				.map(([atom, { pattern, min, max }, extra]) => ({
					pattern: atom.pattern + pattern,
					sample: atom.sample.repeat(Math.min(min + extra, max)),
					exact: atom.exact,
				})),
		},
		{
			weight: 1,
			arbitrary: fc
				.constantFrom("^", "$")
				.map((assertion) => ({ pattern: assertion, sample: "", exact: false })),
		},
	),
	// atom = NormalChar / charClass / ( "(" i-regexp ")" )
	atom: fc.oneof(
		{ depthSize: "small", withCrossShrink: true },
		{ weight: 6, arbitrary: normalChar },
		{ weight: 2, arbitrary: dot },
		{ weight: 1, arbitrary: singleCharEscape },
		{ weight: 1, arbitrary: categoryEscape },
		{ weight: 3, arbitrary: charClassExpr },
		{
			weight: 3,
			arbitrary: tie("regexp").map((inner) => ({
				...inner,
				pattern: `(${inner.pattern})`,
			})),
		},
	),
}));

const inputString = (maxLength: number) =>
	fc
		.array(fc.constantFrom(...INPUT_CHARS), { maxLength })
		.map((chars) => chars.join(""));

// An input derived from the sample: the sample itself, the sample with a
// character removed, or either of those with text around it.
const inputNear = (sample: string) =>
	fc
		.record({
			prefix: inputString(2),
			suffix: inputString(2),
			remove: fc.option(fc.nat({ max: 31 }), { nil: undefined }),
		})
		.map(({ prefix, suffix, remove }) => {
			const chars = Array.from(sample);
			if (remove !== undefined && chars.length > 0) {
				chars.splice(remove % chars.length, 1);
			}
			return prefix + chars.join("") + suffix;
		});

// Set IREGEXP_NUM_RUNS to run each property more times than the default. Any
// value other than a positive integer is ignored: with zero or a value that is
// not a number, fast-check runs a property zero times and reports success.
const requestedRuns = Number(process.env.IREGEXP_NUM_RUNS);
const NUM_RUNS =
	Number.isInteger(requestedRuns) && requestedRuns > 0 ? requestedRuns : 2000;

// The default test timeout is too short in two cases. For a rare pattern, such
// as counted repetitions of category escapes, the host engine takes seconds to
// compile the oracle's regexp, which the input limit does not cover. And a
// large IREGEXP_NUM_RUNS takes longer than the default on its own.
const TIMEOUT_MS = 60_000 + NUM_RUNS;

describe("the I-Regexp engine agrees with the ECMAScript mapping of RFC 9485", () => {
	test(
		"a generated pattern is accepted",
		() => {
			fc.assert(
				fc.property(fragment, ({ pattern }) => {
					compileConforming(pattern);
				}),
				{ numRuns: NUM_RUNS },
			);
		},
		TIMEOUT_MS,
	);

	test(
		"a generated pattern matches the input built for it",
		() => {
			fc.assert(
				fc.property(
					fragment.filter(({ exact }) => exact),
					inputString(2),
					inputString(2),
					({ pattern, sample }, prefix, suffix) => {
						const iRegexp = compileConforming(pattern);
						expect(iRegexp.match(sample)).toBe(true);
						expect(iRegexp.search(prefix + sample + suffix)).toBe(true);
					},
				),
				{ numRuns: NUM_RUNS },
			);
		},
		TIMEOUT_MS,
	);

	testWithOracle(
		"match() and search() agree with the oracle on inputs near a match",
		() => {
			fc.assert(
				fc.property(
					fragment.chain((generated) =>
						fc.tuple(fc.constant(generated), inputNear(generated.sample)),
					),
					([{ pattern }, input]) => {
						expectAgreement(pattern, input);
					},
				),
				{ numRuns: NUM_RUNS },
			);
		},
		TIMEOUT_MS,
	);

	testWithOracle(
		"match() and search() agree with the oracle on unrelated inputs",
		() => {
			fc.assert(
				fc.property(fragment, inputString(8), ({ pattern }, input) => {
					expectAgreement(pattern, input);
				}),
				{ numRuns: NUM_RUNS },
			);
		},
		TIMEOUT_MS,
	);
});

// Strings assembled from syntax characters. Most are not I-Regexps, and many
// are close to one.
const SYNTAX_CHARS = [
	..."ab-,01",
	..."()[]{}|*+?.\\^$",
	..."pPLuNd",
	"\n",
	"😀",
	"\ud83d",
];
const arbitraryPattern = fc
	.array(fc.constantFrom(...SYNTAX_CHARS), { maxLength: 12 })
	.map((chars) => chars.join(""));

// Whether the pattern escapes a hyphen outside a character class, which RFC
// 9485 allows and an ECMAScript Unicode pattern rejects.
const escapesHyphenOutsideClass = (pattern: string): boolean => {
	let inCharClass = false;
	for (let i = 0; i < pattern.length; i++) {
		if (pattern[i] === "\\") {
			if (!inCharClass && pattern[i + 1] === "-") {
				return true;
			}
			i++;
		} else if (pattern[i] === "[") {
			inCharClass = true;
		} else if (pattern[i] === "]") {
			inCharClass = false;
		}
	}
	return false;
};

describe("the I-Regexp engine handles arbitrary strings as patterns", () => {
	test(
		"compiling never throws",
		() => {
			fc.assert(
				fc.property(fc.string({ unit: "binary" }), (pattern) => {
					expect(() => compileIRegexp(pattern)).not.toThrow();
				}),
				{ numRuns: NUM_RUNS },
			);
		},
		TIMEOUT_MS,
	);

	testWithOracle(
		"an accepted pattern means the same as it does to the oracle",
		() => {
			fc.assert(
				fc.property(arbitraryPattern, inputString(6), (pattern, input) => {
					fc.pre(compileIRegexp(pattern) !== undefined);
					fc.pre(!escapesHyphenOutsideClass(pattern));
					expectAgreement(pattern, input);
				}),
				{ numRuns: NUM_RUNS },
			);
		},
		TIMEOUT_MS,
	);
});
