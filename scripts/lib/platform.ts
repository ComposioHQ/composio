// oxlint-disable-next-line no-restricted-imports -- Effect's FileSystem has no synchronous read; see readTextFileSync.
import { readFileSync } from 'node:fs';
// oxlint-disable-next-line no-restricted-imports -- Effect lists no runtime builtin modules.
import { builtinModules } from 'node:module';
import * as BunPath from '@effect/platform-bun/BunPath';
import { Array as Arr, Effect, Order, Path, Schema } from 'effect';

/*
 * The only module scripts may use to reach the Bun and process globals. Each helper covers one
 * need Effect's platform services do not.
 */

/** Whether the script runs on Windows, where package managers ship as `.cmd` shims. */
// oxlint-disable-next-line no-restricted-globals -- Effect exposes no host platform.
export const isWindows = process.platform === 'win32';

/** This script's own process id, recorded so later runs can tell whether it still runs. */
// oxlint-disable-next-line no-restricted-globals -- Effect exposes no current process id.
export const processId = process.pid;

/** The Bun version running the script. */
// oxlint-disable-next-line no-restricted-globals -- Effect exposes no runtime version.
export const bunVersion = Bun.version;

/** Sets the exit code the process ends with once its work drains, without exiting early. */
export const setExitCode = (code: number) => {
  // oxlint-disable-next-line no-restricted-globals -- Effect's runtime exits only through runMain.
  process.exitCode = code;
};

const errnoCode = (error: unknown) =>
  error instanceof Error && 'code' in error ? error.code : undefined;

/**
 * Whether a process or, for a negative id, a process group exists. A process this user may not
 * signal still exists.
 */
export const processExists = (pid: number) => {
  // oxlint-disable-next-line eslint-js/no-restricted-syntax -- kill(pid, 0) answers by throwing, and signal handlers need a synchronous answer.
  try {
    // oxlint-disable-next-line no-restricted-globals -- Effect only signals processes it spawned.
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if (errnoCode(error) === 'ESRCH') return false;

    if (errnoCode(error) === 'EPERM') return true;

    throw error;
  }
};

/** Signals a process or, for a negative id, a process group; one that is gone is ignored. */
export const signalProcess = (pid: number, signal: NodeJS.Signals) => {
  // oxlint-disable-next-line eslint-js/no-restricted-syntax -- kill reports a missing process by throwing, and signal handlers call this synchronously.
  try {
    // oxlint-disable-next-line no-restricted-globals -- Effect only signals processes it spawned.
    process.kill(pid, signal);
  } catch (error) {
    if (errnoCode(error) !== 'ESRCH') throw error;
  }
};

/**
 * Calls `handler` instead of exiting when this process receives one of `signals`; the returned
 * function restores the default handling.
 */
export const onSignals = (
  signals: ReadonlyArray<NodeJS.Signals>,
  handler: (signal: NodeJS.Signals) => void
) => {
  // oxlint-disable-next-line no-restricted-globals -- Effect's runtime only interrupts on signals.
  for (const signal of signals) process.on(signal, handler);

  return () => {
    // oxlint-disable-next-line no-restricted-globals -- see above.
    for (const signal of signals) process.off(signal, handler);
  };
};

/** The path of an executable on `PATH`, or null when there is none. */
// oxlint-disable-next-line no-restricted-globals -- Effect has no executable lookup.
export const which = (name: string) => Bun.which(name);

/**
 * Runs a command with stdout and stderr written straight to files and returns its exit code. A
 * Bun child can exit before a large report written to a pipe has flushed, so the report goes to
 * a file descriptor instead; Effect's spawner only pipes or inherits output.
 */
export const spawnToFiles = (
  argv: ReadonlyArray<string>,
  options: { readonly cwd: string; readonly stdout: string; readonly stderr: string }
) =>
  Effect.tryPromise({
    try: signal =>
      // oxlint-disable-next-line no-restricted-globals -- see above.
      Bun.spawn([...argv], {
        cwd: options.cwd,
        signal,
        stdin: 'ignore',
        // oxlint-disable-next-line no-restricted-globals -- see above.
        stdout: Bun.file(options.stdout),
        // oxlint-disable-next-line no-restricted-globals -- see above.
        stderr: Bun.file(options.stderr),
      }).exited,
    catch: error => (error instanceof Error ? error : new Error(String(error))),
  });

/** The runtime's builtin module names, as `node:module` lists them. */
export const runtimeBuiltinModules: ReadonlyArray<string> = builtinModules;

/**
 * Bundles with Bun's bundler. Effect has no bundler, and the `bun build` command cannot hand the
 * output back to the script.
 */
export const bunBuild = (config: Bun.BuildConfig) =>
  Effect.tryPromise({
    // oxlint-disable-next-line no-restricted-globals -- see above.
    try: () => Bun.build(config),
    catch: error => (error instanceof Error ? error : new Error(String(error))),
  });

/** An incremental SHA-256 hash, for inputs too large to hash as one buffer. */
export const sha256 = () =>
  // oxlint-disable-next-line no-restricted-globals -- effect/crypto digests one buffer at a time.
  new Bun.CryptoHasher('sha256');

/**
 * The host platform's `Path` (win32 on Windows, POSIX elsewhere) as a plain value, for module-level
 * constants and pure helpers that resolve real filesystem paths without the `Path` service.
 */
export const hostPath: Path.Path = Effect.runSync(
  Effect.gen(function* () {
    return yield* Path.Path;
  }).pipe(Effect.provide(BunPath.layer))
);

/**
 * Effect's POSIX `Path` implementation as a plain value, only for paths that use `/` on every
 * platform, such as module specifiers. Use `hostPath` for real filesystem paths.
 */
export const posixPath: Path.Path = Effect.runSync(
  Effect.gen(function* () {
    return yield* Path.Path;
  }).pipe(Effect.provide(Path.layer))
);

/**
 * The files under `root` that match a glob, relative to it and sorted. Effect's FileSystem only
 * reads directories asynchronously; this serves helpers that tests call synchronously.
 */
export const globFilesSync = (pattern: string, root: string) =>
  // oxlint-disable-next-line no-restricted-globals -- see above.
  Arr.sort(new Bun.Glob(pattern).scanSync({ cwd: root, dot: true, onlyFiles: true }), Order.String);

/** Reads a UTF-8 file synchronously, for the same synchronous helpers as `globFilesSync`. */
export const readTextFileSync = (path: string) => readFileSync(path, 'utf8');

/** Parses a YAML document and decodes it with `schema`; Effect has no YAML parser. */
export const parseYaml = <S extends Schema.Top>(schema: S, text: string) =>
  Effect.try({
    // oxlint-disable-next-line no-restricted-globals -- see above.
    try: () => Bun.YAML.parse(text),
    catch: error => (error instanceof Error ? error : new Error(String(error))),
  }).pipe(Effect.flatMap(Schema.decodeUnknownEffect(schema)));
