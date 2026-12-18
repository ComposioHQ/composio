import { Data, Effect } from 'effect';
import { run } from '../lib/command';

/** An SDK release invariant that does not hold. */
export class ReleaseError extends Data.TaggedError('ReleaseError')<{ readonly message: string }> {}

export const fail = (message: string) => Effect.fail(new ReleaseError({ message }));
export const ensure = (condition: boolean, message: string) =>
  condition ? Effect.void : fail(message);

/** Commands that build or inspect untrusted release inputs never receive controller tokens. */
export const withoutReleaseTokens = {
  SDK_RELEASE_TOKEN: undefined,
  GH_TOKEN: undefined,
  GITHUB_TOKEN: undefined,
} as const;

export const inDirectory =
  (cwd: string, extraEnv: Record<string, string> = {}) =>
  (command: string, args: ReadonlyArray<string>) =>
    run(command, args, { cwd, env: { ...withoutReleaseTokens, ...extraEnv } });
