{{
	function buildLogicalExpression(head, tail) {
		return tail.reduce(function(result, element) {
			return {
				type: "LogicalBinary",
				operator: element[1],
				left: result,
				right: element[3]
			};
		}, head);
	}

	function buildUnaryExpression(not, query) {
		if (not) {
			return {
				type: "LogicalUnary",
				operator: "!",
				expr: query
			};
		} else {
			return query;
		}
	}
}}

// jsonpath-query			= root-identifier segments
JsonpathQuery
	= RootIdentifier segments:Segments {
			return { 
				type: "Root", 
				segments: segments
			};
		}

// segments						= *(S segment)
Segments = segments:(S @Segment)* 

// S									 = *B				; optional blank space
S = B*

// B									 = %x20 /		; Space
//											 %x09 /		; Horizontal tab
//											 %x0A /		; Line feed or New line
//											 %x0D			; Carriage return
B = "\x20"
	/ "\x09"
	/ "\x0A"
	/ "\x0D"

// root-identifier		 = "$"
RootIdentifier = "$"

// selector						= name-selector	/
//											 wildcard-selector /
//											 slice-selector /
//											 index-selector /
//											 filter-selector
Selector
	= NameSelector
	/ WildcardSelector
	/ SliceSelector
	/ IndexSelector
	/ FilterSelector

// name-selector			 = string-literal
NameSelector = literal:StringLiteral {
	return { 
		type: "NameSelector",
		member: literal
	}; 
}

// string-literal			= %x22 *double-quoted %x22 /		 ; "string"
//											 %x27 *single-quoted %x27			 ; 'string'
StringLiteral
	= "\x22" literals:DoubleQuoted* "\x22" { return literals.join(''); }
	/ "\x27" literals:SingleQuoted* "\x27" { return literals.join(''); }

// double-quoted			 = unescaped /
//											 %x27			/										; '
//											 ESC %x22	/										; \"
//											 ESC escapable
DoubleQuoted
	= Unescaped
	/ "\x27"
	/ ESC @"\x22"
	/ ESC @Escapable

// single-quoted			 = unescaped /
//											 %x22			/										; "
//											 ESC %x27	/										; \'
//											 ESC escapable
SingleQuoted
	= Unescaped
	/ "\x22"
	/ ESC @"\x27"
	/ ESC @Escapable

// ESC								 = %x5C													 ; \	backslash
ESC = "\x5c"

// unescaped					 = %x20-21 /											; see RFC 8259
//													; omit 0x22 "
//											 %x23-26 /
//													; omit 0x27 '
//											 %x28-5B /
//													; omit 0x5C \
//											 %x5D-D7FF /
//													; skip surrogate code points
//											 %xE000-10FFFF
Unescaped
	= [\u0020-\u0021]
	/ [\u0023-\u0026]
	/ [\u0028-\u005B]
	/ [\u005D-\uD7FF]
	/ [\uE000-\uFFFF] // BMP
	/ $([\ud800-\udbff] [\udc00-\udfff])	// Surrogate Pair

// escapable					 = %x62 / ; b BS backspace U+0008
//											 %x66 / ; f FF form feed U+000C
//											 %x6E / ; n LF line feed U+000A
//											 %x72 / ; r CR carriage return U+000D
//											 %x74 / ; t HT horizontal tab U+0009
//											 "/"	/ ; / slash (solidus) U+002F
//											 "\"	/ ; \ backslash (reverse solidus) U+005C
//											 (%x75 hexchar) ;	uXXXX			U+XXXX
Escapable
	= "\x62" { return "\b"}
	/ "\x66" { return "\f"}
	/ "\x6E" { return "\n"}
	/ "\x72" { return "\r"}
	/ "\x74" { return "\t"}
	/ "/"		{ return "/"}
	/ "\\"	 { return "\\"}
	/ chars:("\x75" @Hexchar) { return String.fromCharCode(...chars); }

// hexchar						 = non-surrogate /
//											 (high-surrogate "\" %x75 low-surrogate)
Hexchar
	= code:NonSurrogate { return [code]; }
	/ pair:(@HighSurrogate "\\" "\x75" @LowSurrogate) { return pair; }

// non-surrogate			 = ((DIGIT / "A"/"B"/"C" / "E"/"F") 3HEXDIG) /
//												("D" %x30-37 2HEXDIG )
NonSurrogate
	= ((DIGIT / [ABCEF]i) HEXDIG|3|)	{ return parseInt(text(), 16); }
	/ ("D"i [\u0030-\u0037] HEXDIG|2|) { return parseInt(text(), 16); }

// high-surrogate			= "D" ("8"/"9"/"A"/"B") 2HEXDIG
HighSurrogate = "D"i [89AB]i HEXDIG|2| { return parseInt(text(), 16); }

// low-surrogate			 = "D" ("C"/"D"/"E"/"F") 2HEXDIG
LowSurrogate = "D"i [CDEF]i HEXDIG|2| { return parseInt(text(), 16); }

// HEXDIG							= DIGIT / "A" / "B" / "C" / "D" / "E" / "F"
HEXDIG = DIGIT / [ABCDEF]i

// wildcard-selector	 = "*"
WildcardSelector = "*" { return { type: "WildcardSelector" } }

// index-selector			= int												; decimal integer
IndexSelector = index:int { return { type: "IndexSelector", index: index } }

// int								 = "0" /
//											 (["-"] DIGIT1 *DIGIT)			; - optional
int
	= "0" { return 0; }
	/ (("-")? DIGIT1 DIGIT*) {
			const number =	parseInt(text());
			if (Number.MIN_SAFE_INTEGER <= number && number <= Number.MAX_SAFE_INTEGER) {
				return number;
			} else {
				throw new Error(`Index must be within the range of I-JSON: ${number}`);
			}
		}

// DIGIT1							= %x31-39										; 1-9 non-zero digit
DIGIT1 = [\x31-\x39]

// slice-selector			= [start S] ":" S [end S] [":" [S step ]]
SliceSelector = start:(@Start S)? ":" S end:(@End S)? step:(":" @(S @Step)?)? {
	return {
		type: "SliceSelector",
		start: start,
		end: end,
		step: step
	}
}

// start							 = int			 ; included in selection
Start = int
// end								 = int			 ; not included in selection
End = int
// step								= int			 ; default: 1
Step = int

// filter-selector		 = "?" S logical-expr
FilterSelector = "?" S expr:LogicalExpr { return { type: "FilterSelector", expr: expr } }

// logical-expr				= logical-or-expr
LogicalExpr = LogicalOrExpr

// logical-or-expr		 = logical-and-expr *(S "||" S logical-and-expr)
//												 ; disjunction
//												 ; binds less tightly than conjunction
LogicalOrExpr = head:LogicalAndExpr tail:(S "||" S LogicalAndExpr)* {
	return buildLogicalExpression(head, tail);
}

// logical-and-expr		= basic-expr *(S "&&" S basic-expr)
//												 ; conjunction
//												 ; binds more tightly than disjunction
LogicalAndExpr = head:BasicExpr tail:(S "&&" S BasicExpr)* {
	return buildLogicalExpression(head, tail);
}

// basic-expr					= paren-expr /
//											 comparison-expr /
//											 test-expr
// NOTE: A basic expression that starts with a function expression is parsed by
// FunctionComparisonOrTestExpr. No other alternative may parse a function
// expression at the position where the basic expression starts. Otherwise a
// nested function expression is parsed once per alternative at every nesting
// level, and the parse time grows exponentially with the depth.
BasicExpr
	= ParenExpr
	/ ComparisonExpr
	/ FunctionComparisonOrTestExpr
	/ NegatedTestExpr
	/ TestExpr

// A function expression, followed by the rest of a comparison if there is one.
// Without the rest, the function expression is a test.
//
// NOTE: Literal comes before function-expr in comparable, so a function name
// that starts with `true`, `false` or `null` is read as that literal, and the
// comparison fails. The predicate keeps this behavior. A function name starts
// with a lowercase letter, so these are the only literals it can start with.
FunctionComparisonOrTestExpr
	= left:FunctionExpr rest:(&{ return !/^(?:true|false|null)/.test(left.name); } S @ComparisonOp S @Comparable)? {
		if (rest) {
			return {
				type: "ComparisonExpr",
				left: left,
				operator: rest[0],
				right: rest[1]
			};
		}

		return {
			type: "TestExpr",
			query: left,
		};
	}

// paren-expr					= [logical-not-op S] "(" S logical-expr S ")"
//																				 ; parenthesized expression
ParenExpr = not:(@LogicalNotOp S)? "(" S expr:LogicalExpr S ")" {
	if (not) {
		return {
			type: "LogicalUnary",
			operator: "!",
			expr: expr
		};
	}

	return expr;
}

// logical-not-op			= "!"							 ; logical NOT operator
LogicalNotOp = "!"

// test-expr					 = [logical-not-op S]
//											(filter-query / ; existence/non-existence
//											 function-expr) ; LogicalType or
//																			; NodesType
// NOTE: A negated test is parsed by NegatedTestExpr, and a function expression
// that is not negated by FunctionComparisonOrTestExpr. Both are alternatives
// of BasicExpr, not of this rule, so that a nested negated filter query does
// not need one more call per level.
TestExpr = query:FilterQuery {
	return {
		type: "TestExpr",
		query: query,
	};
}

NegatedTestExpr = not:LogicalNotOp S query:(FilterQuery / FunctionExpr) {
	return buildUnaryExpression(not, {
		type: "TestExpr",
		query: query,
	});
}

// filter-query				= rel-query / jsonpath-query
FilterQuery = RelQuery / JsonpathQuery

// rel-query					 = current-node-identifier segments
RelQuery = CurrentNodeIdentifier segments:Segments {
	return {
		type: 'CurrentNode',
		segments: segments
	}
}

// current-node-identifier = "@"
CurrentNodeIdentifier = "@"

// comparison-expr		 = comparable S comparison-op S comparable
// NOTE: A comparison whose left side is a function expression is parsed by
// FunctionComparisonOrTestExpr.
ComparisonExpr = left:(Literal / SingularQuery) S op:ComparisonOp S right:Comparable {
	return {
		type: "ComparisonExpr",
		left: left,
		operator: op,
		right: right
	}
}

// literal						 = number / string-literal /
//											 true / false / null
Literal = literal:(Number / StringLiteral / True / False / Null) {
	return {
		type: "Literal",
		member: literal
	}
}

// comparable					= literal /
//											 singular-query / ; singular query value
//											 function-expr		; ValueType
Comparable = Literal / SingularQuery / FunctionExpr

// comparison-op			 = "==" / "!=" /
//											 "<=" / ">=" /
//											 "<"	/ ">"
ComparisonOp
	= "=="
	/ "!="
	/ "<="
	/ ">="
	/ "<"
	/ ">"

// singular-query			= rel-singular-query / abs-singular-query
SingularQuery = RelSingularQuery / AbsSingularQuery

// rel-singular-query	= current-node-identifier singular-query-segments
RelSingularQuery = CurrentNodeIdentifier segments:SingularQuerySegments {
	return {
		type: 'CurrentNode',
		segments: segments
	}
}

// abs-singular-query	= root-identifier singular-query-segments
AbsSingularQuery = RootIdentifier segments:SingularQuerySegments {
	return { 
		type: "Root",
		segments: segments
	}
}

// singular-query-segments = *(S (name-segment / index-segment))
SingularQuerySegments = segment:(S @(NameSegment / IndexSegment))* {
	return segment;
}

// name-segment				= ("[" name-selector "]") /
//											 ("." member-name-shorthand)
NameSegment
	= ("[" selector:NameSelector "]" { return [selector]; }) 
	/ ("." selector:MemberNameShorthand { return [selector]; }) 

// index-segment			 = "[" index-selector "]"
IndexSegment = "[" selector:IndexSelector "]" { return [selector]; }

// number							= (int / "-0") [ frac ] [ exp ] ; decimal number
Number = int:(int / "-0") frac:(Frac)? exp:(Exp)? {
	return parseFloat(`${int}${frac ?? ''}${exp ? `e${exp}` : ''}`);
}

// frac								= "." 1*DIGIT									; decimal fraction
Frac = $("." DIGIT+)

// exp								 = "e" [ "-" / "+" ] 1*DIGIT		; decimal exponent
Exp = "e"i sign:([-+])? digits:DIGIT+ {
	return parseInt(`${sign || ''}${digits.join('')}`);
}

// true								= %x74.72.75.65								; true
True = "true" {
	return true;
}

// false							 = %x66.61.6c.73.65						 ; false
False = "false" {
	return false;
}

// null								= %x6e.75.6c.6c								; null
Null = "null" {
	return null;
}

// function-name			 = function-name-first *function-name-char
FunctionName = $(FunctionNameFirst FunctionNameChar*)

// function-name-first = LCALPHA
FunctionNameFirst = LCALPHA

// function-name-char	= function-name-first / "_" / DIGIT
FunctionNameChar = FunctionNameFirst / "_" / DIGIT

// LCALPHA						 = %x61-7A	; "a".."z"
LCALPHA = [\x61-\x7A]

// function-expr			 = function-name "(" S [function-argument
//													*(S "," S function-argument)] S ")"
FunctionExpr = name:FunctionName "(" S args:(@FunctionArgument @(S "," S @FunctionArgument)*)? S ")" {
	return {
		type: "FunctionExpr",
		name: name,
		args: args === null ? [] : [args[0], ...args[1]]
	}
}

// function-argument	 = literal /
//											 filter-query / ; (includes singular-query)
//											 logical-expr /
//											 function-exprcl
// NOTE: to prefer the function expr when the function is given as a argument.
FunctionArgument = Literal / SingularQueryArgument / FilterQuery / FunctionExpr / ArgumentLogicalExpr

// A query argument that is a singular query. The syntax tree does not keep
// the blanks that singular-query forbids inside brackets, so the grammar
// marks the argument here.
SingularQueryArgument = query:SingularQuery &(S ("," / ")")) {
	return { ...query, singular: true };
}

// A logical expression that starts with a parenthesized or a negated
// expression. Every other logical expression starts like one of the earlier
// alternatives of FunctionArgument.
//
// NOTE: logical-expr in this place would parse a function expression a second
// time after it has failed as an argument, at every nesting level.
ArgumentLogicalExpr = head:ArgumentLogicalAndExpr tail:(S "||" S LogicalAndExpr)* {
	return buildLogicalExpression(head, tail);
}

ArgumentLogicalAndExpr = head:(ParenExpr / NegatedTestExpr) tail:(S "&&" S BasicExpr)* {
	return buildLogicalExpression(head, tail);
}

// segment						 = child-segment / descendant-segment
Segment = ChildSegement / DescendantSegment

// child-segment			 = bracketed-selection /
//											 ("."
//												(wildcard-selector /
//												 member-name-shorthand))
ChildSegement
	= BracketedSelection
	/ ("." selector:(WildcardSelector / MemberNameShorthand) { return [selector]; })

BracketedSelection = "[" S head:Selector tail:(S "," S @Selector)* S "]" {
	return [head].concat(tail);
}

// member-name-shorthand = name-first *name-char
MemberNameShorthand = NameFirst NameChar* { 
	return { 
		type: "MemberNameShorthand",
		member: text()
	};
}

// name-first					= ALPHA /
//											 "_"	 /
//											 %x80-10FFFF	 ; any non-ASCII Unicode character
NameFirst
	= ALPHA
	/ "_"
	/ [\u0080-\uD7FF] // BMP
										// skip surrogate code points
	/ [\uE000-\uFFFF] // BMP
	/ $([\ud800-\udbff] [\udc00-\udfff])	// Surrogate Pair

// name-char					 = DIGIT / name-first
NameChar = DIGIT / NameFirst

// DIGIT							 = %x30-39							; 0-9
DIGIT = [0-9]

// ALPHA							 = %x41-5A / %x61-7A		; A-Z / a-z
ALPHA = [a-z]i

// descendant-segment	= ".." (bracketed-selection /
//														 wildcard-selector /
//														 member-name-shorthand)
DescendantSegment = ".." selectors:(BracketedSelection / WildcardSelector / MemberNameShorthand) {
	if (Array.isArray(selectors)) {
		return {
			type: "DescendantSegment",
			selectors: selectors
		};
	} else {
		return {
			type: "DescendantSegment",
			selectors: [selectors]
		};
	}
}
