import { Data, Runtime } from 'effect';

/**
 * A proxied call that may not be sent, already reported as `{ "successful": false, ... }` on
 * stdout for the script that asked. The runtime prints nothing more and exits 1.
 */
export class ReportedProxyGateError extends Data.TaggedError('commands/ReportedProxyGateError')<{
  readonly message: string;
  readonly toolkit: string;
  readonly cause: unknown;
}> {
  get [Runtime.errorReported]() {
    return false;
  }

  get [Runtime.errorExitCode]() {
    return 1;
  }
}
