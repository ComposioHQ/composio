import { Effect, Path } from 'effect';

/*
 * The only module scripts may use to reach the Bun and process globals. Each helper covers one
 * need Effect's platform services do not.
 */

/** Whether the script runs on Windows, where package managers ship as `.cmd` shims. */
// oxlint-disable-next-line no-restricted-globals -- Effect exposes no host platform.
export const isWindows = process.platform === 'win32';

/**
 * Effect's POSIX `Path` implementation as a plain value, for module-level constants and pure
 * helpers that cannot thread the `Path` service through.
 */
export const posixPath: Path.Path = Effect.runSync(
  Effect.gen(function* () {
    return yield* Path.Path;
  }).pipe(Effect.provide(Path.layer))
);
