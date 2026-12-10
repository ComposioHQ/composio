import { Data, Effect, FileSystem, Option, Path, Schema } from 'effect';
import type { ChildProcessSpawner } from 'effect/process';
import { PYTHON_STDLIB_FALLBACK } from './imports';
import { sha256Hex } from './model';
import type { RunPlan } from './plan';
import { type Completed, baseEnv, run as runCommand, tail } from './process';

/** The SDK releases and interpreter used to install an example's dependencies. */
export interface WorkspaceTarget {
  readonly typescript: { readonly package: string; readonly version: string } | null;
  readonly python: { readonly package: string; readonly version: string } | null;
  readonly pythonVersion: string;
}

export class ExampleRunError extends Data.TaggedError('first-task/examples/ExampleRunError')<{
  readonly example: string;
  readonly message: string;
  readonly cause?: unknown;
}> {}

const Version = Schema.fromJsonString(Schema.Struct({ version: Schema.String }));
const Installed = Schema.fromJsonString(Schema.Record(Schema.String, Schema.String));
const PackageName = Schema.fromJsonString(Schema.Struct({ name: Schema.String }));

/** The real checkout file and package command selected for a source-marked plan. */
export interface CheckoutSource {
  readonly package: string;
  readonly packageDirectory: string;
  readonly file: string;
  readonly cwd: string;
  readonly typecheck: { readonly command: 'pnpm'; readonly args: ReadonlyArray<string> };
}

/**
 * The workspace choice, kept pure so source mode can be tested without installing anything or
 * calling a provider. Source examples in this repository keep their package manifest above `src`.
 */
export const checkoutSourceOf = (
  plan: Pick<RunPlan, 'source'> & Partial<Pick<RunPlan, 'blocks'>>,
  repoRoot: string
): CheckoutSource | null => {
  if (plan.source === undefined) return null;

  const relative = plan.blocks?.[0]?.path ?? '';
  const packagePath = relative.includes('/src/') ? relative.split('/src/')[0] : '';

  const at = (path: string): string => `${repoRoot.replace(/\/$/, '')}/${path}`;

  return {
    package: plan.source.package,
    packageDirectory: at(packagePath ?? ''),
    file: at(relative),
    cwd: repoRoot,
    typecheck: {
      command: 'pnpm',
      args: ['--filter', plan.source.package, 'typecheck'],
    },
  };
};

export interface Workspace {
  readonly directory: string;
  /** Installed versions by package name; empty for a workspace checkout, which installs nothing. */
  readonly versions: Readonly<Record<string, string>>;
  /** The interpreter or runner that executes a snippet, with its leading arguments. */
  readonly execute: readonly [command: string, ...args: string[]];
  /** Non-null executes the real checkout file instead of a snippet written into `directory`. */
  readonly source: CheckoutSource | null;
}

const describeFailure = (step: string, result: Completed): string =>
  `${step} exited ${result.exitCode}: ${tail(result.stderr || result.stdout)}`;

export const exampleRunError = (example: string, message: string) => (cause: unknown) =>
  new ExampleRunError({ example, message, cause });

/**
 * Validate a source plan's checkout, or prepare the published packages any other plan needs.
 * Published workspaces are reused between runs: the directory name is a hash of the requested
 * dependencies, and installed versions are read back from it.
 */
export const workspace = (
  plan: Pick<RunPlan, 'id' | 'runtime' | 'packages'> & Partial<Pick<RunPlan, 'blocks' | 'source'>>,
  options: { readonly target: WorkspaceTarget; readonly cacheDir: string }
): Effect.Effect<
  Workspace,
  ExampleRunError,
  FileSystem.FileSystem | Path.Path | ChildProcessSpawner.ChildProcessSpawner
> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const source = checkoutSourceOf(plan, path.resolve(import.meta.dirname, '../../../..'));

    if (source !== null) {
      // This is the source-mode install check: the real entrypoint and its named workspace
      // package must exist. Nothing is copied and no published dependency is installed.
      yield* fs
        .readFileString(source.file)
        .pipe(
          Effect.mapError(
            exampleRunError(plan.id, `workspace source ${source.file} is not readable`)
          )
        );
      const manifest = yield* fs
        .readFileString(path.join(source.packageDirectory, 'package.json'))
        .pipe(
          Effect.flatMap(Schema.decodeUnknownEffect(PackageName)),
          Effect.mapError(
            exampleRunError(
              plan.id,
              `workspace package ${source.package} has no readable package.json`
            )
          )
        );

      if (manifest.name !== source.package) {
        return yield* new ExampleRunError({
          example: plan.id,
          message: `workspace package manifest names ${manifest.name}, not ${source.package}`,
        });
      }

      return {
        directory: options.cacheDir,
        versions: {},
        execute: ['bun', 'run'],
        source,
      };
    }

    const sdk = plan.runtime === 'typescript' ? options.target.typescript : options.target.python;

    if (sdk === null) {
      return yield* new ExampleRunError({
        example: plan.id,
        message: `the config names no published ${plan.runtime} SDK release`,
      });
    }

    const home = process.env.HOME ?? options.cacheDir;
    const requested =
      plan.runtime === 'typescript'
        ? {
            [sdk.package]: sdk.version,
            '@types/node': 'latest',
            ...Object.fromEntries(plan.packages.map(name => [name, 'latest'])),
          }
        : {
            [sdk.package]: sdk.version,
            mypy: 'latest',
            ...Object.fromEntries(plan.packages.map(name => [name, 'latest'])),
          };
    const prefix = plan.runtime === 'typescript' ? 'ts' : 'py';
    const directory = path.join(
      options.cacheDir,
      `${prefix}-${sha256Hex(JSON.stringify(requested)).slice(0, 12)}`
    );
    const marker = path.join(directory, 'installed.json');
    const execute: Workspace['execute'] =
      plan.runtime === 'typescript'
        ? ['bun', 'run']
        : [
            'uv',
            'run',
            '--no-project',
            '--python',
            path.join(directory, '.venv', 'bin', 'python'),
            'python',
          ];
    const cached = yield* fs
      .readFileString(marker)
      .pipe(Effect.flatMap(Schema.decodeUnknownEffect(Installed)), Effect.option);

    if (Option.isSome(cached)) return { directory, versions: cached.value, execute, source: null };

    yield* fs
      .makeDirectory(directory, { recursive: true })
      .pipe(Effect.mapError(exampleRunError(plan.id, 'cannot create workspace')));

    const run = (command: string, args: ReadonlyArray<string>) =>
      runCommand({ command, args, env: baseEnv(home), cwd: directory, timeout: '10 minutes' }).pipe(
        Effect.mapError(exampleRunError(plan.id, `could not run ${command}`)),
        Effect.filterOrFail(
          result => result.exitCode === 0,
          result =>
            new ExampleRunError({
              example: plan.id,
              message: describeFailure(`${command} ${args.join(' ')}`, result),
            })
        )
      );

    const versions: Record<string, string> = {};

    if (plan.runtime === 'typescript') {
      yield* fs
        .writeFileString(
          path.join(directory, 'package.json'),
          `${JSON.stringify({ name: 'first-task-published-example', private: true, type: 'module', dependencies: requested }, null, 2)}\n`
        )
        .pipe(Effect.mapError(exampleRunError(plan.id, 'cannot write package.json')));
      yield* run('bun', ['install']);

      for (const name of Object.keys(requested)) {
        const manifest = yield* fs
          .readFileString(path.join(directory, 'node_modules', name, 'package.json'))
          .pipe(
            Effect.flatMap(Schema.decodeUnknownEffect(Version)),
            Effect.mapError(exampleRunError(plan.id, `${name} is not installed`))
          );

        versions[name] = manifest.version;
      }
    } else {
      const python = path.join(directory, '.venv', 'bin', 'python');

      yield* run('uv', ['venv', '--python', options.target.pythonVersion, '.venv']);
      yield* run('uv', [
        'pip',
        'install',
        '--python',
        python,
        ...Object.entries(requested).map(([name, version]) =>
          version === 'latest' ? name : `${name}==${version}`
        ),
      ]);
      const frozen = yield* run('uv', ['pip', 'freeze', '--python', python]);
      const wanted = new Set(
        Object.keys(requested).map(name => name.toLowerCase().replaceAll('_', '-'))
      );

      for (const line of frozen.stdout.split('\n')) {
        const [name = '', version = ''] = line.trim().split('==');

        if (wanted.has(name.toLowerCase().replaceAll('_', '-'))) versions[name] = version;
      }
    }

    yield* fs
      .writeFileString(marker, `${JSON.stringify(versions, null, 2)}\n`)
      .pipe(Effect.mapError(exampleRunError(plan.id, 'cannot record installed versions')));
    return { directory, versions, execute, source: null };
  });

/** The standard-library module names of the interpreter the Python workspaces use. */
export const pythonStdlib = (
  target: Pick<WorkspaceTarget, 'pythonVersion'>
): Effect.Effect<ReadonlySet<string>, never, ChildProcessSpawner.ChildProcessSpawner> =>
  runCommand({
    command: 'uv',
    args: [
      'run',
      '--no-project',
      '--python',
      target.pythonVersion,
      'python',
      '-c',
      'import sys; print(" ".join(sorted(sys.stdlib_module_names)))',
    ],
    env: baseEnv(process.env.HOME ?? '/'),
    cwd: '/',
    timeout: '2 minutes',
  }).pipe(
    Effect.map(result =>
      result.exitCode === 0 && result.stdout.trim() !== ''
        ? new Set(result.stdout.trim().split(/\s+/))
        : PYTHON_STDLIB_FALLBACK
    ),
    Effect.orElseSucceed(() => PYTHON_STDLIB_FALLBACK)
  );
