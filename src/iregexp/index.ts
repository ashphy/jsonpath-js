import { compileIRegexpNode } from "./compile";
import { createExecutor } from "./execute";
import { IRegexpError } from "./iregexp-error";
import { parseIRegexp } from "./parse";

export type IRegexp = {
	// Whether the entire input matches the pattern.
	match: (input: string) => boolean;
	// Whether the input contains a substring that matches the pattern.
	search: (input: string) => boolean;
};

// A filter evaluates the same pattern once per candidate node, so compiled
// patterns are cached. A pattern can also come from the queried document,
// which may supply any number of them, of any length, so the cache is bounded
// in entries and in the total length of its patterns.
const MAX_CACHE_ENTRIES = 64;
const MAX_CACHED_LENGTH = 64 * 1024;
const cache = new Map<string, IRegexp | undefined>();
let cachedLength = 0;

const compileUncached = (pattern: string): IRegexp | undefined => {
	try {
		const execute = createExecutor(compileIRegexpNode(parseIRegexp(pattern)));
		return {
			match: (input) => execute(input, false),
			search: (input) => execute(input, true),
		};
	} catch (error) {
		if (error instanceof IRegexpError) {
			return undefined;
		}
		throw error;
	}
};

// Compiles an I-Regexp (RFC 9485). Returns undefined when `pattern` does not
// conform to RFC 9485 or exceeds the limits in `limits.ts`.
export const compileIRegexp = (pattern: string): IRegexp | undefined => {
	if (cache.has(pattern)) {
		return cache.get(pattern);
	}
	const iRegexp = compileUncached(pattern);
	cache.set(pattern, iRegexp);
	cachedLength += pattern.length;
	// Maps iterate in insertion order, so this evicts the oldest entries. The
	// pattern just added is kept even when it alone exceeds the bound: however
	// long it is, a filter then compiles it once, not once per node.
	for (const oldest of cache.keys()) {
		if (
			oldest === pattern ||
			(cache.size <= MAX_CACHE_ENTRIES && cachedLength <= MAX_CACHED_LENGTH)
		) {
			break;
		}
		cache.delete(oldest);
		cachedLength -= oldest.length;
	}
	return iRegexp;
};
