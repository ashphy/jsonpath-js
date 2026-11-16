// Thrown when a pattern is not an I-Regexp, or when it exceeds one of the
// resource limits in `limits.ts`.
export class IRegexpError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "IRegexpError";
	}
}
