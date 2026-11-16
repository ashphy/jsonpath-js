// RFC 9485 Section 8 allows an implementation to reject patterns whose range
// quantifiers would consume excessive resources. Matching time is proportional
// to (input length) x (program size), so these limits bound the cost that a
// single pattern can impose.

// Largest count accepted in a range quantifier such as `a{2,1000}`.
export const MAX_REPEAT_COUNT = 1000;

// Deepest accepted nesting of parenthesized groups. Parsing and compilation
// recurse once per level, so this also bounds their stack usage.
export const MAX_GROUP_DEPTH = 100;

// Largest accepted compiled program, in instructions. Range quantifiers are
// compiled by repeating their operand, so `(a{100}){100}` needs 10,000 of them.
// Every program ends with one more instruction, which makes that pattern one
// too large: a pattern itself may take 9,999.
export const MAX_PROGRAM_SIZE = 10_000;
