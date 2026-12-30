import { Data } from 'effect';

/** A usage or environment error of the harness; it exits with `exitCode`, 2 unless given. */
export class HarnessError extends Data.TaggedError('HarnessError')<{
  readonly message: string;
  readonly exitCode: number;
}> {}

export const harnessError = (message: string, exitCode = 2) =>
  new HarnessError({ message, exitCode });
