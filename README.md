# jsonpath-js

![GitHub License](https://img.shields.io/github/license/ashphy/jsonpath-js)
[![NPM Version](https://img.shields.io/npm/v/jsonpath-js)](https://www.npmjs.com/package/jsonpath-js)
[![Lint Checker](https://github.com/ashphy/jsonpath-js/actions/workflows/lint.yml/badge.svg)](https://github.com/ashphy/jsonpath-js/actions/workflows/lint.yml)

> [!WARNING]
> This library is still in its initial development stage, so please be aware that the API is subject to change.

An implementation of RFC 9535 [JSONPath](http://goessner.net/articles/JsonPath/)

## Try Online

You can test JSONPath expressions online at [https://jsonpath.com/](https://jsonpath.com/).

## Features

- 100% Compatible with RFC 9535

## Supported Runtimes

- Node v22+
- Deno v2+
- Bun v1.2+

## Install

```
npm install jsonpath-js
```

## Usage

```ts
import { JSONPathJS } from "jsonpath-js";

const query = new JSONPathJS("$.users[*].name");
const result = query.find({
	users: [{ name: "John Doe" }, { name: "Jane Doe" }],
});

// [ 'John Doe', 'Jane Doe' ]
console.log(result);

const pathResult = query.paths({
	users: [{ name: "John Doe" }, { name: "Jane Doe" }],
});

// [
// 	{ value: "John Doe", path: "$['users'][0]['name']" },
// 	{ value: "Jane Doe", path: "$['users'][1]['name']" },
// ];
console.log(pathResult);

const pathSegmentsResult = query.pathSegments({
	users: [{ name: "John Doe" }, { name: "Jane Doe" }],
});

// NOTE: The root node $ is not included in the segments
// [
// 	{ value: "John Doe", segments: ["users", 0, "name"] },
// 	{ value: "Jane Doe", segments: ["users", 1, "name"] },
// ];
console.log(pathSegmentsResult);
```

## Regular Expressions

`match()` and `search()` take a pattern in the [I-Regexp](https://www.rfc-editor.org/rfc/rfc9485.html) format (RFC 9485).

```ts
const query = new JSONPathJS("$[?match(@.date, '[0-9]{4}-[0-9]{2}-[0-9]{2}')]");
```

### Patterns that are not I-Regexps

This library checks every pattern against RFC 9485. As RFC 9535 specifies, `match()` and `search()` return false for a pattern that does not conform. No error is thrown.

I-Regexp is a subset of the syntax that most regular expression engines accept, so some familiar constructs are not available:

| Not an I-Regexp                      | Use instead                |
| ------------------------------------ | -------------------------- |
| `\d`                                 | `[0-9]`                    |
| `\w`                                 | `[A-Za-z0-9_]`             |
| `\s`                                 | `[ \t\n\r]`                |
| `\$`                                 | `$`                        |
| `(?:a\|b)`                           | `(a\|b)`                   |
| `a*?`, `a+?`                         | No lazy quantifiers        |
| `(?=a)`, `(?!a)`, `(?<=a)`, `(?<!a)` | No lookahead or lookbehind |
| `\1`                                 | No backreferences          |

I-Regexp has no anchors. Outside a character class, `^` and `$` are ordinary characters, so `a$` matches the string `a$`. `match()` tests the whole string, and `search()` tests for a match anywhere in it.

### Matching time and limits

Patterns are matched without backtracking. Matching time is proportional to the length of the string multiplied by the size of the pattern, whatever the pattern is.

To bound the size of a pattern, the following limits apply. A pattern that exceeds one of them is treated like a pattern that is not an I-Regexp.

| Limit                                           | Value |
| ----------------------------------------------- | ----- |
| Count in a range quantifier such as `a{2,1000}` | 1,000 |
| Nesting depth of groups                         | 100   |
| Size of the compiled pattern                    | 9,999 |

The size of the compiled pattern is the number of instructions it compiles to. A character or a character class is 1 instruction. A quantifier repeats the instructions of what it applies to, and each repetition that may be skipped takes 1 more: `a{100}` is 100 instructions and `a{0,100}` is 200. `a?` is 2 instructions, `a*` is 3 and `a+` is 4. Each `|` adds 2.

## Contributing

Please read the [contributing guide](/docs/CONTRIBUTING.md).
