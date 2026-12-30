import type { ErrorSpan } from './error-span.type';

export class PrettyError {
  constructor(
    readonly message: unknown,
    readonly spans: ReadonlyArray<ErrorSpan>,
    readonly isPlainString: boolean,
    readonly errorType?: unknown
  ) {}
}
