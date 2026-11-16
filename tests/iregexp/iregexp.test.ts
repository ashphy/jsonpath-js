import { describe, expect, test } from "vitest";
import { compileIRegexp } from "../../src/iregexp";
import { MAX_PROGRAM_SIZE } from "../../src/iregexp/limits";

const compile = (pattern: string) => {
	const iRegexp = compileIRegexp(pattern);
	if (iRegexp === undefined) {
		throw new Error(`${JSON.stringify(pattern)} was rejected`);
	}
	return iRegexp;
};

describe("compileIRegexp", () => {
	describe("match() tests the entire input", () => {
		test.each([
			// Characters and concatenation
			["", "", true],
			["", "a", false],
			["a", "a", true],
			["a", "", false],
			["a", "b", false],
			["a", "aa", false],
			["a", "A", false],
			["abc", "abc", true],
			["abc", "ab", false],
			["abc", "abcd", false],
			["abc", "xabc", false],
			["a-b,c", "a-b,c", true],
			["\u00e9", "\u00e9", true],
			["\u00e9", "e\u0301", false],
			["😀", "😀", true],
			["😀", "\ud83d", false],
			// Alternation
			["a|b", "a", true],
			["a|b", "b", true],
			["a|b", "ab", false],
			["a|b", "", false],
			["a||b", "", true],
			["a|", "", true],
			["|a", "a", true],
			["ab|cd", "ab", true],
			["ab|cd", "cd", true],
			["ab|cd", "ad", false],
			["a|ab", "ab", true],
			["ab|a", "a", true],
			// Groups
			["()", "", true],
			["(a)", "a", true],
			["(a|b)c", "ac", true],
			["(a|b)c", "bc", true],
			["(a|b)c", "c", false],
			["a(b|c)d", "acd", true],
			["((a|b)(c|d))", "bd", true],
			// Quantifiers
			["a*", "", true],
			["a*", "aaa", true],
			["a*", "aab", false],
			["a+", "", false],
			["a+", "a", true],
			["a+", "aaa", true],
			["a?", "", true],
			["a?", "a", true],
			["a?", "aa", false],
			["a{2}", "a", false],
			["a{2}", "aa", true],
			["a{2}", "aaa", false],
			["a{2,}", "a", false],
			["a{2,}", "aa", true],
			["a{2,}", "aaaaa", true],
			["a{2,3}", "a", false],
			["a{2,3}", "aa", true],
			["a{2,3}", "aaa", true],
			["a{2,3}", "aaaa", false],
			["a{0}", "", true],
			["a{0}", "a", false],
			["a{0,1}", "a", true],
			["a{0,}", "aaa", true],
			["a{003}", "aaa", true],
			["(ab)*", "", true],
			["(ab)*", "abab", true],
			["(ab)*", "aba", false],
			["(ab){2}", "abab", true],
			["(a|b)*", "abba", true],
			["(a|b)*", "abca", false],
			["(a|b){2,3}c", "abc", true],
			["(a|b){2,3}c", "ac", false],
			["ab*c", "ac", true],
			["ab*c", "abbbc", true],
			// Quantified operands that can match the empty string
			["(a*)*", "", true],
			["(a*)*", "aaa", true],
			["(a*)*", "b", false],
			["(a*)+", "", true],
			["(a?)*", "aaa", true],
			["(a|)*", "aaa", true],
			["()*", "", true],
			["()*", "a", false],
			["(){3}", "", true],
			["(a*b*)*", "abba", true],
			["(a*b*)*c", "abbac", true],
			["(a*b*)*c", "abba", false],
			// Repeated operands that contain jumps
			["((a|b)*c){2}", "abcbc", true],
			["((a|b)*c){2}", "abc", false],
			["(a{2,3}b){2}", "aabaaab", true],
			["(a{2,3}b){2}", "aabab", false],
			["((a|bc){2}d){2,3}", "abcdbcad", true],
			["((a|bc){2}d){2,3}", "abcd", false],
			["(x(a|b)+){3}", "xaxbxab", true],
			["(x(a|b)+){3}", "xaxb", false],
			// Repeated operands that compile to no instructions
			["((){2}){3}", "", true],
			["((){2}){3}", "a", false],
			["(a{0}){3}b", "b", true],
			["(a{0}){3}b", "ab", false],
			["(a()){2}", "aa", true],
			["((){2,}a){2}", "aa", true],
			// Dot
			[".", "a", true],
			[".", "", false],
			[".", "ab", false],
			[".", "\n", false],
			[".", "\r", false],
			[".", "\t", true],
			[".", " ", true],
			[".", "\u2028", true],
			[".", "\u2029", true],
			[".", "\u0085", true],
			[".", "😀", true],
			[".", "\ud800", true],
			["..", "😀", false],
			["a.c", "abc", true],
			["a.c", "a\nc", false],
			[".*", "anything at all", true],
			[".*", "two\nlines", false],
			// Single character escapes
			["\\.", ".", true],
			["\\.", "a", false],
			["\\(\\)", "()", true],
			["\\*\\+\\?", "*+?", true],
			["\\[\\]", "[]", true],
			["\\{\\}", "{}", true],
			["\\|", "|", true],
			["\\\\", "\\", true],
			["\\^", "^", true],
			["a\\-b", "a-b", true],
			["\\n", "\n", true],
			["\\r", "\r", true],
			["\\t", "\t", true],
			["\\n", "n", false],
			// Category escapes
			["\\p{L}", "a", true],
			["\\p{L}", "Ж", true],
			["\\p{L}", "1", false],
			["\\p{Lu}", "A", true],
			["\\p{Lu}", "a", false],
			["\\p{Ll}", "a", true],
			["\\p{Nd}", "7", true],
			["\\p{Nd}", "٣", true],
			["\\p{Nd}", "a", false],
			["\\p{P}", "!", true],
			["\\p{Sm}", "+", true],
			["\\p{Zs}", " ", true],
			["\\p{Cc}", "\n", true],
			["\\p{Lo}", "あ", true],
			["\\p{So}", "😀", true],
			["\\P{L}", "1", true],
			["\\P{L}", "a", false],
			["\\P{Lu}", "a", true],
			["\\p{Lu}\\p{Ll}+", "Hello", true],
			["\\p{Lu}\\p{Ll}+", "hello", false],
			// Character classes
			["[abc]", "a", true],
			["[abc]", "c", true],
			["[abc]", "d", false],
			["[abc]", "", false],
			["[abc]", "ab", false],
			["[^abc]", "d", true],
			["[^abc]", "a", false],
			["[^abc]", "\n", true],
			["[^abc]", "", false],
			["[a-c]", "b", true],
			["[a-c]", "c", true],
			["[a-c]", "d", false],
			["[a-cx-z]", "y", true],
			["[a-cx-z]", "m", false],
			["[^a-c]", "d", true],
			["[^a-c]", "b", false],
			["[-a]", "-", true],
			["[-a]", "a", true],
			["[a-]", "-", true],
			["[a-]", "a", true],
			["[a-]", "b", false],
			["[-]", "-", true],
			["[--]", "-", true],
			["[^-]", "-", false],
			["[^-]", "a", true],
			["[a\\-z]", "-", true],
			["[a\\-z]", "m", false],
			["[.]", ".", true],
			["[.]", "a", false],
			["[*+?(){}|$,]", "$", true],
			["[*+?(){}|$,]", "{", true],
			["[*+?(){}|$,]", "a", false],
			["[a^]", "^", true],
			["[^^]", "^", false],
			["[^^]", "a", true],
			["[\\]]", "]", true],
			["[\\[]", "[", true],
			["[\\\\]", "\\", true],
			["[\\n]", "\n", true],
			["[\\n-\\r]", "\u000b", true],
			["[\\p{Lu}]", "A", true],
			["[\\p{Lu}]", "a", false],
			["[\\p{Lu}0-9]", "5", true],
			["[\\p{Lu}\\p{Nd}]", "٣", true],
			["[^\\p{Lu}]", "a", true],
			["[^\\p{Lu}]", "A", false],
			["[\\P{Lu}]", "a", true],
			["[\\P{Lu}]", "A", false],
			["[^\\P{Lu}]", "A", true],
			["[^\\P{Lu}]", "a", false],
			["[\\P{Lu}\\P{Ll}]", "A", true],
			["[😀-😂]", "😁", true],
			["[😀-😂]", "😃", false],
			["[😀-😂]", "\ud83d", false],
			["[a-z]+", "hello", true],
			["[a-z]+", "Hello", false],
			["[0-9]{4}-[0-9]{2}-[0-9]{2}", "1974-05-11", true],
			["[0-9]{4}-[0-9]{2}-[0-9]{2}", "1974-5-11", false],
			// Classes whose items overlap, touch, repeat, or are out of order
			["[a-cb-d]", "d", true],
			["[a-cb-d]", "e", false],
			["[a-bc-d]", "c", true],
			["[x-za-c]", "b", true],
			["[x-za-c]", "m", false],
			["[aaa]", "a", true],
			["[aaa]", "b", false],
			["[igeca]", "e", true],
			["[igeca]", "f", false],
			["[^igeca]", "f", true],
			["[^igeca]", "g", false],
			["[\\p{Lu}\\p{Lu}]", "A", true],
			["[\\p{Lu}\\p{Lu}]", "a", false],
			["[\\p{Lu}\\P{Lu}]", "a", true],
			["[^\\p{Lu}\\P{Lu}]", "a", false],
			["[^\\p{Lu}\\P{Lu}]", "A", false],
			// Assertions
			["^a", "a", true],
			["a$", "a", true],
			["^a$", "a", true],
			["^$", "", true],
			["^", "", true],
			["$", "", true],
			["a^b", "ab", false],
			["a$b", "ab", false],
			["a$b", "a$b", false],
			["(^a|b)c", "ac", true],
			["(^a|b)c", "bc", true],
			["a(^b|c)", "ab", false],
			["a(^b|c)", "ac", true],
			["a(b$|c)d", "acd", true],
			["a(b$|c)d", "abd", false],
			["(^)*a", "a", true],
			["a($)*", "a", true],
			["(^a)*", "a", true],
			["(^a)*", "aa", false],
			["(^a)+", "aa", false],
			["^^a$$", "a", true],
			["a$\\n", "a\n", false],
			["^.*$", "a\nb", false],
		])("%j against %j is %j", (pattern, input, expected) => {
			expect(compile(pattern).match(input)).toBe(expected);
		});
	});

	describe("search() tests for a matching substring", () => {
		test.each([
			["", "", true],
			["", "abc", true],
			["a", "", false],
			["a", "a", true],
			["a", "xax", true],
			["a", "xxa", true],
			["a", "xxx", false],
			["abc", "xxabcxx", true],
			["abc", "xxabxcxx", false],
			["abc", "ababc", true],
			["aab", "aaab", true],
			["a|b", "xxbxx", true],
			["a|b", "xxx", false],
			["[BR]ob", "Hi Rob!", true],
			["[BR]ob", "Hi Job!", false],
			["a+b", "caaab", true],
			["a{2}", "xax", false],
			["a{2}", "xaax", true],
			["(ab){2}", "xababx", true],
			["(ab){2}", "xabxabx", false],
			[".", "\n", false],
			[".", "\n \n", true],
			["a.c", "a\nc abc", true],
			["\\p{Lu}", "abcDef", true],
			["\\p{Lu}", "abcdef", false],
			["😀", "a😀b", true],
			["[😀-😂]", "a😁b", true],
			["\\.", "a.b", true],
			// Assertions
			["^a", "ab", true],
			["^a", "ba", false],
			["a$", "ba", true],
			["a$", "ab", false],
			["^a$", "a", true],
			["^a$", "aa", false],
			["^$", "", true],
			["^$", "a", false],
			["^", "abc", true],
			["$", "abc", true],
			["a$", "a\n", false],
			["^a", "\na", false],
			["^a|b$", "xxb", true],
			["^a|b$", "axx", true],
			["^a|b$", "xabx", false],
			["(^|x)a", "a", true],
			["(^|x)a", "bxa", true],
			["(^|x)a", "ba", false],
			["a($|x)", "ba", true],
			["a($|x)", "bax", true],
			["a($|x)", "bab", false],
			["a^b", "ab", false],
			["a$b", "ab", false],
		])("%j in %j is %j", (pattern, input, expected) => {
			expect(compile(pattern).search(input)).toBe(expected);
		});
	});

	describe("returns undefined for a pattern it rejects", () => {
		test("a pattern that does not conform to RFC 9485", () => {
			expect(compileIRegexp("(")).toBeUndefined();
			expect(compileIRegexp("\\d")).toBeUndefined();
			expect(compileIRegexp("(a)\\1")).toBeUndefined();
		});

		test("the same rejected pattern compiled twice", () => {
			expect(compileIRegexp("a{")).toBeUndefined();
			expect(compileIRegexp("a{")).toBeUndefined();
		});

		test("nested range quantifiers that expand beyond the program limit", () => {
			expect(compileIRegexp("(a{100}){100}")).toBeUndefined();
			expect(compileIRegexp("((a{10}){10}){10}b{1000}")).toBeDefined();
			expect(compileIRegexp("(((a{10}){10}){10}){10}")).toBeUndefined();
		});

		test("a pattern longer than the program limit", () => {
			expect(compileIRegexp("a".repeat(MAX_PROGRAM_SIZE - 1))).toBeDefined();
			expect(compileIRegexp("a".repeat(MAX_PROGRAM_SIZE))).toBeUndefined();
		});

		test("doubling repetitions nested to the depth limit", () => {
			const pattern = `${"(".repeat(50)}a${"{2})".repeat(50)}`;
			expect(compileIRegexp(pattern)).toBeUndefined();
		});
	});

	describe("counts the instructions of the compiled program", () => {
		test("a large operand under a zero count", () => {
			const iRegexp = compile("((a{1000}){1000}){0}b");
			expect(iRegexp.match("b")).toBe(true);
			expect(iRegexp.match("ab")).toBe(false);
		});

		test("counts nested around an operand that compiles to nothing", () => {
			const iRegexp = compile("((((){1000}){1000}){1000}){1000}a");
			expect(iRegexp.match("a")).toBe(true);
			expect(iRegexp.match("")).toBe(false);
		});
	});

	describe("keeps working as the cache fills and evicts", () => {
		test("more distinct patterns than the cache holds", () => {
			for (let i = 0; i < 200; i++) {
				expect(compile(`x{${i}}`).match("x".repeat(i))).toBe(true);
				expect(compile(`x{${i}}`).match("x".repeat(i + 1))).toBe(false);
			}
			expect(compile("x{0}").match("")).toBe(true);
		});

		test("a long pattern is compiled once", () => {
			const pattern = "a".repeat(2000);
			expect(compile(pattern).match(pattern)).toBe(true);
			expect(compile(pattern).match(`${pattern}a`)).toBe(false);
			expect(compile(pattern)).toBe(compile(pattern));
		});

		test("a pattern longer than the cache bound stays until the next one", () => {
			const pattern = `[${"ab".repeat(40_000)}]+`;
			const iRegexp = compile(pattern);
			expect(iRegexp.match("abba")).toBe(true);
			expect(iRegexp.match("abc")).toBe(false);
			expect(compile(pattern)).toBe(iRegexp);

			compile("a pattern compiled after the long one");
			expect(compile(pattern)).not.toBe(iRegexp);
			expect(compile(pattern).match("abba")).toBe(true);
		});

		test("a rejected pattern longer than the cache bound", () => {
			const pattern = "a".repeat(100_000);
			expect(compileIRegexp(pattern)).toBeUndefined();
			expect(compileIRegexp(pattern)).toBeUndefined();
			expect(compile("a").match("a")).toBe(true);
		});

		test("the same compiled pattern used for inputs of different lengths", () => {
			const iRegexp = compile("(a|b)*c");
			expect(iRegexp.match("abababababababc")).toBe(true);
			expect(iRegexp.match("c")).toBe(true);
			expect(iRegexp.match("")).toBe(false);
			expect(iRegexp.search("xxabcxx")).toBe(true);
			expect(iRegexp.match("ab")).toBe(false);
		});
	});
});
