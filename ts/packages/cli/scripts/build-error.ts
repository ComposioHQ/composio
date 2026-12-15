import { Data, Runtime } from 'effect';

export class BinaryBuildError extends Data.TaggedError('scripts/BinaryBuildError')<{
  readonly message: string;
  readonly target?: string;
  readonly exitCode: number;
}> {
  /** The script exits with the failed build's own exit code. */
  get [Runtime.errorExitCode]() {
    return this.exitCode;
  }
}
