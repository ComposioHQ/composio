import { Config, Console, Effect, FileSystem, Option, Path, Stream } from 'effect';
import { ChildProcess } from 'effect/process';
import { fail } from '../../../../scripts/lib/errors';
import { bunBuild, runtimeBuiltinModules } from '../../../../scripts/lib/platform';
import { optionalString } from '../src/config/env';
import { RUN_COMPANION_MODULE_BASENAMES } from '../src/services/run-companion-modules';
import { buildCliReleaseVersionDefineArgs } from '../src/utils/cli-release-version';

import { BinaryBuildError } from './build-error';
import { compiledBinaryFileName, type ReleaseTarget } from './_release-artifacts';

const RUN_COMPANION_SERVICE_ENTRY_MAP = Object.fromEntries(
  RUN_COMPANION_MODULE_BASENAMES.map(name => [`services/${name}`, `src/services/${name}.ts`])
) satisfies Record<string, string>;

const allowedRuntimeSpecifiers = new Set(
  runtimeBuiltinModules.flatMap(specifier =>
    specifier.startsWith('node:')
      ? [specifier, specifier.slice('node:'.length)]
      : [specifier, `node:${specifier}`]
  )
);

const importStatementPattern = /(?:^|[;\n])\s*import\s+(?:[^'"`\n]+?\s+from\s+)?["']([^"']+)["']/gm;
const exportStatementPattern =
  /(?:^|[;\n])\s*export\s+(?:\*\s+from\s+|\{[^}\n]+\}\s+from\s+)["']([^"']+)["']/gm;
const runtimeImportCallPattern = /(?:^|[^\w$.])(?:__require|require|import)\(\s*["']([^"']+)["']/g;

/**
 * The environment every executable build reads: `RELEASE_TAG`, the release whose version the
 * build embeds, and the PostHog project key it bakes in.
 */
export const BuildEnv = Config.all({
  releaseTag: Config.option(Config.String('RELEASE_TAG')).pipe(Config.map(Option.getOrUndefined)),
  posthogProjectApiKey: optionalString('COMPOSIO_POSTHOG_PROJECT_API_KEY'),
});

export type BuildEnv = Config.Success<typeof BuildEnv>;

// Kept out of --env: Bun honors only the last --env, which would clobber DEBUG_OVERRIDE_*.
export const posthogBakeArgs = (key: string | undefined): ReadonlyArray<string> =>
  key ? ['--define', `COMPOSIO_POSTHOG_PROJECT_API_KEY_BAKED=${JSON.stringify(key)}`] : [];

const isAllowedRuntimeSpecifier = (specifier: string): boolean =>
  specifier.startsWith('.') ||
  specifier.startsWith('/') ||
  specifier.startsWith('data:') ||
  specifier === 'bun' ||
  specifier.startsWith('bun:') ||
  allowedRuntimeSpecifiers.has(specifier);

const stripStringsAndComments = (source: string): string => {
  let result = '';
  let index = 0;

  const appendSpace = (char: string) => {
    result += char === '\n' ? '\n' : ' ';
  };

  while (index < source.length) {
    const char = source[index];
    const next = source[index + 1];

    if (char === "'" || char === '"' || char === '`') {
      const quote = char;

      // The literal's body is dropped rather than blanked out. Blanking kept a
      // same-length run of spaces, and once a bundle carries a multi-megabyte
      // string with newlines in it (the TypeScript compiler's embedded lib
      // files, in `generation-runtime`), the `^\s*` prefix of the import
      // patterns below backtracks across that run from every line start —
      // quadratic, and it stalled the build for over ten minutes.
      result += ' ';
      index += 1;

      while (index < source.length) {
        const current = source[index];

        index += 1;

        if (current === '\\') {
          index += 1;
          continue;
        }

        if (current === quote) {
          break;
        }
      }

      result += ' ';
      continue;
    }

    if (char === '/' && next === '/') {
      appendSpace(char);
      appendSpace(next);
      index += 2;

      while (index < source.length) {
        const current = source[index];

        appendSpace(current);
        index += 1;

        if (current === '\n') {
          break;
        }
      }

      continue;
    }

    if (char === '/' && next === '*') {
      appendSpace(char);
      appendSpace(next);
      index += 2;

      while (index < source.length) {
        const current = source[index];
        const following = source[index + 1];

        appendSpace(current);
        index += 1;

        if (current === '*' && following === '/') {
          appendSpace(following);
          index += 1;
          break;
        }
      }

      continue;
    }

    result += char;
    index += 1;
  }

  return result;
};

const collectBundledSpecifiers = (source: string): ReadonlyArray<string> => {
  const sanitizedSource = stripStringsAndComments(source);
  const specifiers = new Set<string>();

  for (const pattern of [
    importStatementPattern,
    exportStatementPattern,
    runtimeImportCallPattern,
  ]) {
    for (const match of sanitizedSource.matchAll(pattern)) {
      const specifier = match[1];

      if (specifier) {
        specifiers.add(specifier);
      }
    }
  }

  return [...specifiers];
};

const collectJavaScriptFiles = (directory: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const collected: string[] = [];

    for (const entry of yield* fs.readDirectory(directory, { recursive: true })) {
      const entryPath = path.join(directory, entry);

      if (
        /\.(?:m?js|cjs)$/.test(path.basename(entry)) &&
        (yield* fs.stat(entryPath)).type === 'File'
      ) {
        collected.push(entryPath);
      }
    }

    return collected.sort();
  });

const collectRuntimeFiles = (rootDir: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const collected = new Set<string>();

    for (const baseName of RUN_COMPANION_MODULE_BASENAMES) {
      const wrapperPath = path.join(rootDir, `${baseName}.mjs`);

      if (yield* fs.exists(wrapperPath)) {
        collected.add(wrapperPath);
      }
    }

    const servicesDir = path.join(rootDir, 'services');
    const exists = yield* fs.stat(servicesDir).pipe(
      Effect.map(info => info.type === 'Directory'),
      Effect.orElseSucceed(() => false)
    );

    if (exists) {
      for (const filePath of yield* collectJavaScriptFiles(servicesDir)) {
        collected.add(filePath);
      }
    }

    return [...collected].sort();
  });

const assertBundledRuntimeFiles = (rootDir: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const violations: string[] = [];

    for (const filePath of yield* collectRuntimeFiles(rootDir)) {
      const source = yield* fs.readFileString(filePath);

      for (const specifier of collectBundledSpecifiers(source)) {
        if (!specifier || isAllowedRuntimeSpecifier(specifier)) {
          continue;
        }

        violations.push(`${path.relative(rootDir, filePath)} -> ${specifier}`);
      }
    }

    if (violations.length > 0) {
      return yield* fail(
        [
          'Generated runtime support files still reference external packages:',
          ...violations.map(violation => `  - ${violation}`),
        ].join('\n')
      );
    }
  });

const buildCompanionServiceBundles = (outputDir: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const servicesOutputDir = path.join(outputDir, 'services');

    yield* fs.remove(servicesOutputDir, { force: true, recursive: true });
    yield* fs.makeDirectory(servicesOutputDir, { recursive: true });

    for (const [entryName, entryPath] of Object.entries(RUN_COMPANION_SERVICE_ENTRY_MAP)) {
      const relativeOutputPath = `${entryName}.mjs`;
      const outputDirectory = path.join(outputDir, path.dirname(relativeOutputPath));
      const outputFileName = path.basename(relativeOutputPath);

      yield* fs.makeDirectory(outputDirectory, { recursive: true });

      const result = yield* bunBuild({
        entrypoints: [path.resolve(entryPath)],
        outdir: outputDirectory,
        naming: outputFileName,
        target: 'bun',
        format: 'esm',
        packages: 'bundle',
        sourcemap: 'none',
      });

      if (!result.success) {
        const details = result.logs
          .map(log => log.message)
          .filter(message => message.length > 0)
          .join('\n');

        return yield* fail(
          details.length > 0
            ? `Failed to bundle ${entryName}:\n${details}`
            : `Failed to bundle ${entryName}.`
        );
      }
    }
  });

// Module paths that must only ever be reached through a companion module. The
// executable's bundle is checked after every build because the guard against
// regressions is otherwise invisible: a stray static import of any of these
// would silently put the TypeScript compiler back into the executable, and
// `--version` would quietly get ~70ms slower.
const EXECUTABLE_EXCLUDED_MODULE_PATTERNS: ReadonlyArray<{
  readonly pattern: RegExp;
  readonly reason: string;
}> = [
  { pattern: /\/node_modules\/typescript\//, reason: 'the TypeScript compiler' },
  { pattern: /\/node_modules\/openapi-typescript\//, reason: 'openapi-typescript (tests only)' },
  {
    pattern: /(?:^|\/)src\/commands\/run-source-transforms\.ts$/,
    reason: 'the run source rewrites',
  },
  { pattern: /(?:^|\/)src\/services\/generation-runtime\.ts$/, reason: 'the generation companion' },
];

// `--define` pairs as `Bun.build` takes them.
const defineRecordFromArgs = (args: ReadonlyArray<string>): Record<string, string> =>
  Object.fromEntries(
    args.flatMap((arg, index) => {
      const pair = args[index - 1] === '--define' ? arg : undefined;
      const separator = pair?.indexOf('=') ?? -1;

      return pair && separator > 0 ? [[pair.slice(0, separator), pair.slice(separator + 1)]] : [];
    })
  );

// Bun's unminified output starts each module with a `// <path>` line, which is
// the only bundle-level record of what made it into the graph. A dynamic
// `import()` of a *literal* specifier is still bundled (lazily evaluated, but
// parsed on every start), so this catches those too — only the runtime-computed
// specifier in `loadInstalledCompanionModule` keeps a module out.
const assertExecutableExcludesCompanionModules = Effect.gen(function* () {
  const path = yield* Path.Path;
  const env = yield* BuildEnv;
  const result = yield* bunBuild({
    entrypoints: [path.resolve('./src/bin.ts')],
    target: 'bun',
    format: 'esm',
    packages: 'bundle',
    sourcemap: 'none',
    // The same environment inlining and defines as `build-binary.ts` and
    // `build-binary-cross.ts`, plus the NODE_ENV that `--production` sets, so a
    // branch the release build folds away is folded away here too.
    env: 'DEBUG_OVERRIDE_*',
    define: {
      'process.env.NODE_ENV': JSON.stringify('production'),
      ...defineRecordFromArgs([
        ...posthogBakeArgs(env.posthogProjectApiKey),
        ...buildCliReleaseVersionDefineArgs(env.releaseTag),
      ]),
    },
    // `--production` also minifies. Syntax minification is the part that drops
    // unreachable code; whitespace minification would strip the module
    // comments this check reads, so it stays off.
    minify: { syntax: true, whitespace: false, identifiers: false },
  });

  if (!result.success) {
    return yield* fail(
      `Failed to bundle src/bin.ts for the executable graph check:\n${result.logs
        .map(log => log.message)
        .join('\n')}`
    );
  }

  const violations: string[] = [];

  for (const artifact of result.outputs) {
    const source = yield* Effect.promise(() => artifact.text());

    for (const line of source.split('\n')) {
      if (!line.startsWith('// ') || line.startsWith('// @bun')) {
        continue;
      }

      const modulePath = line.slice(3);
      const hit = EXECUTABLE_EXCLUDED_MODULE_PATTERNS.find(({ pattern }) =>
        pattern.test(modulePath)
      );

      if (hit) {
        violations.push(`${modulePath}  (${hit.reason})`);
      }
    }
  }

  if (violations.length > 0) {
    return yield* fail(
      [
        'The executable bundle reaches modules that must only be loaded through a companion module',
        '(see RUN_COMPANION_MODULE_BASENAMES). Import them via `loadInstalledCompanionModule` instead:',
        ...violations.map(violation => `  - ${violation}`),
      ].join('\n')
    );
  }
});

export const buildCompanionModules = (outputDir: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;

    yield* fs.makeDirectory(outputDir, { recursive: true });

    yield* buildCompanionServiceBundles(outputDir);

    for (const name of RUN_COMPANION_MODULE_BASENAMES) {
      const wrapperPath = path.join(outputDir, `${name}.mjs`);
      const wrapperSource = `export * from "./services/${name}.mjs";\n`;

      yield* fs.writeFileString(wrapperPath, wrapperSource);
    }

    yield* assertBundledRuntimeFiles(outputDir);
    yield* assertExecutableExcludesCompanionModules;
  });

/**
 * The `bun build` arguments of every CLI executable: the host build, the
 * release cross-compiles and the e2e Docker images. Build the executable only
 * through `compileExecutable` (or `bun scripts/build-binary.ts`), so a flag
 * added here reaches every build that tests or ships the CLI. `defines` are
 * extra `--define`s that only a caller's own code passes, never the
 * environment: `scripts/self-update-check.ts` passes its throwaway release key.
 */
export const executableBuildArgs = (
  env: BuildEnv,
  outfile: string,
  bunTarget?: ReleaseTarget['bunTarget'],
  entrypoint = './src/bin.ts',
  defines: Readonly<Record<string, string>> = {}
): ReadonlyArray<string> => [
  'build',
  entrypoint,
  // Statically inline any environment variable that matches `DEBUG_OVERRIDE_*`.
  '--env',
  'DEBUG_OVERRIDE_*',
  ...posthogBakeArgs(env.posthogProjectApiKey),
  ...buildCliReleaseVersionDefineArgs(env.releaseTag),
  ...Object.entries(defines).flatMap(([name, value]) => [
    '--define',
    `${name}=${JSON.stringify(value)}`,
  ]),
  '--compile',
  // Leaves the Bun command line out of the executable, which is about half of the runtime's
  // size. Nothing can re-execute the CLI as `bun` (`BUN_BE_BUN`).
  '--trim',
  // Bun would otherwise run the preloads of a `bunfig.toml` and apply the `.env` files of
  // whatever directory the CLI starts in, before any CLI code. That directory is not trusted.
  '--no-compile-autoload-bunfig',
  '--no-compile-autoload-dotenv',
  '--production',
  // Bun 1.4.5 supports ESM bytecode for compiled binaries. Limit eager
  // bytecode to module scope to keep the download cost of faster startup low.
  '--bytecode',
  '--format=esm',
  '--bytecode-depth=0',
  // Code behind a dynamic import (the generation pipeline) becomes its own chunk
  // inside the executable, parsed only when a command imports it.
  '--splitting',
  ...(bunTarget === undefined ? [] : ['--target', bunTarget]),
  '--outfile',
  outfile,
];

/**
 * Compile the CLI executable to `outfile`, for `bunTarget` or the host. Returns `outfile`.
 * `entrypoint` replaces `src/bin.ts` only to measure what the same build of
 * another program weighs (`scripts/size-report.ts`). `defines`: see
 * `executableBuildArgs`.
 */
export const compileExecutable = (
  outfile: string,
  bunTarget?: ReleaseTarget['bunTarget'],
  entrypoint?: string,
  defines?: Readonly<Record<string, string>>
) =>
  Effect.gen(function* () {
    const args = executableBuildArgs(yield* BuildEnv, outfile, bunTarget, entrypoint, defines);

    yield* Effect.logDebug(`Running bun ${args.join(' ')}`);

    const child = yield* ChildProcess.make('bun', args);
    const { exitCode } = yield* Effect.all(
      {
        exitCode: child.exitCode,
        output: Stream.merge(
          Stream.decodeText(child.stdout, { encoding: 'utf-8' }),
          Stream.decodeText(child.stderr, { encoding: 'utf-8' }),
          { haltStrategy: 'left' }
        ).pipe(
          // Build output is progress, not data: keep stdout for what the caller prints.
          Stream.tap(chunk => Console.error(chunk)),
          Stream.runDrain
        ),
      },
      { concurrency: 'unbounded' }
    );

    if (exitCode !== 0) {
      const target = bunTarget ?? 'the host';

      // The script exits with Bun's own exit code.
      return yield* new BinaryBuildError({
        message: `Failed to build binary for ${target}`,
        target: bunTarget,
        exitCode,
      });
    }

    return outfile;
  }).pipe(Effect.scoped);

/**
 * Cross-compile the CLI for one release target. Returns the path of the compiled binary.
 */
export const compileBinary = ({ bunTarget, artifact }: ReleaseTarget) =>
  compileExecutable(`./dist/binaries/${compiledBinaryFileName(artifact)}`, bunTarget);
