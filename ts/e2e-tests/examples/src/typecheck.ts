/**
 * The published-dependency type-check: every complete TypeScript and Python snippet that is
 * runnable or static-only is parsed, compiled and type-checked against the packages a reader
 * would install for it (the SDK release under test, everything else at its newest release).
 * Nothing is executed, so examples that need a connected account are covered too.
 *
 * Snippets that import the same packages share one workspace and one compiler run. A failure
 * is a result with the first error and a reproduction, never an error of this module.
 */
import { Effect, FileSystem, Path, Result, Schema } from 'effect';
import type { ChildProcessSpawner } from 'effect/process';
import { additionalPackages } from './imports';
import { type Inventory, isTypechecked } from './inventory';
import type { Entry } from './model';
import { baseEnv, run, tail } from './process';
import { type WorkspaceTarget, pythonStdlib, workspace } from './workspace';

export const StaticResult = Schema.Struct({
  /** The inventory entry ID. */
  id: Schema.String,
  /** `path:line` of the first place the snippet is published. */
  source: Schema.String,
  language: Schema.String,
  classification: Schema.String,
  status: Schema.Literals(['passed', 'failed']),
  /** The step that failed: installing its imports, compiling, or type-checking. */
  failedCheck: Schema.NullOr(Schema.Literals(['install', 'tsc', 'py_compile', 'mypy'])),
  /** The first errors, or the installed versions when it passed. */
  detail: Schema.String,
  /** Packages the snippet imports besides the SDK. */
  packages: Schema.Array(Schema.String),
  /** The page marks the block `// @noErrors`: its own build does not hold it to type-checking. */
  suppressed: Schema.Boolean,
  /** Commands that show the same failure outside this suite. */
  reproduce: Schema.String,
});
export type StaticResult = typeof StaticResult.Type;

export interface TypecheckOptions {
  readonly target: WorkspaceTarget;
  readonly cacheDir: string;
  /** Workspaces installed and checked at once. */
  readonly concurrency?: number;
}

type Runtime = 'typescript' | 'python';

interface Target {
  readonly entry: Entry;
  readonly runtime: Runtime;
  readonly packages: ReadonlyArray<string>;
  /** Where the snippet is written inside the workspace, relative to the check directory. */
  readonly file: string;
}

const runtimeOf = (entry: Entry): Runtime =>
  entry.language === 'python' ? 'python' : 'typescript';

const isProgram = (entry: Entry): boolean =>
  entry.locations.some(
    location => location.group === 'program-typescript' || location.group === 'program-python'
  );

/** Programs keep their repository path, so their relative imports resolve; fences get one file each. */
const fileOf = (entry: Entry): string => {
  const first = entry.locations[0];

  if (isProgram(entry) && first !== undefined) return `programs/${first.path}`;

  if (runtimeOf(entry) === 'python') return `snippets/${entry.id.replaceAll('-', '_')}.py`;

  return `snippets/${entry.id}.${entry.language === 'tsx' || entry.language === 'jsx' ? 'tsx' : 'ts'}`;
};

/** The entries the check covers, with the packages each imports. Pure. */
export const typecheckTargets = (
  inventory: Inventory,
  target: Pick<WorkspaceTarget, 'typescript' | 'python'>,
  stdlib: ReadonlySet<string>
): ReadonlyArray<Target> =>
  inventory.entries.filter(isTypechecked).map(entry => {
    const runtime = runtimeOf(entry);
    const sdk = runtime === 'python' ? target.python : target.typescript;

    return {
      entry,
      runtime,
      packages: additionalPackages(entry.code, runtime, stdlib, sdk?.package),
      file: fileOf(entry),
    };
  });

const sourceOf = (entry: Entry): string => {
  const first = entry.locations[0];

  return first === undefined ? entry.id : `${first.path}:${first.line}`;
};

const reproduceOf = (item: Target, target: WorkspaceTarget): string => {
  const sdk = item.runtime === 'python' ? target.python : target.typescript;
  const pinned =
    sdk === null ? '' : `${sdk.package}${item.runtime === 'python' ? '==' : '@'}${sdk.version}`;
  const packages = [pinned, ...item.packages].filter(name => name !== '').join(' ');

  return item.runtime === 'python'
    ? `save the block at ${sourceOf(item.entry)} as snippet.py; uv venv --python ${target.pythonVersion} && ` +
        `uv pip install ${packages} mypy && .venv/bin/python -m mypy --ignore-missing-imports snippet.py`
    : `save the block at ${sourceOf(item.entry)} as snippet.ts; npm install ${packages} typescript @types/node && ` +
        'npx tsc --noEmit --strict --skipLibCheck --target es2022 --module esnext --moduleResolution bundler snippet.ts';
};

const resultOf = (
  item: Target,
  target: WorkspaceTarget,
  failedCheck: StaticResult['failedCheck'],
  detail: string
): StaticResult => ({
  id: item.entry.id,
  source: sourceOf(item.entry),
  language: item.entry.language,
  classification: item.entry.classification,
  status: failedCheck === null ? 'passed' : 'failed',
  failedCheck,
  detail,
  packages: item.packages,
  suppressed: /^\s*\/\/\s*@noErrors\b/m.test(item.entry.code),
  reproduce: reproduceOf(item, target),
});

/** Compiler output lines by the file each names: `file(line,col): error …` or `file:line: error: …`. */
export const errorsByFile = (
  output: string,
  files: ReadonlyArray<string>
): ReadonlyMap<string, ReadonlyArray<string>> => {
  const byFile = new Map<string, Array<string>>();

  for (const line of output.split('\n')) {
    if (!/\berror\b/.test(line)) continue;

    const file = files.find(
      candidate => line.startsWith(`${candidate}(`) || line.startsWith(`${candidate}:`)
    );

    if (file === undefined) continue;

    const list = byFile.get(file) ?? [];

    list.push(line.slice(file.length).replace(/^[(:]/, match => (match === '(' ? '(' : 'line ')));
    byFile.set(file, list);
  }

  return byFile;
};

const firstErrors = (lines: ReadonlyArray<string>): string =>
  tail(
    `${lines.slice(0, 2).join(' | ')}${lines.length > 2 ? ` (+${lines.length - 2} more)` : ''}`,
    500
  );

/** Compiles each file with top-level await allowed, as `python -m asyncio` does, and prints the failures as JSON. */
const PY_COMPILE = [
  'import ast, json, sys',
  'failed = {}',
  'for name in sys.argv[1:]:',
  '    try:',
  '        compile(open(name, encoding="utf-8").read(), name, "exec", flags=ast.PyCF_ALLOW_TOP_LEVEL_AWAIT)',
  '    except SyntaxError as error:',
  '        failed[name] = f"line {error.lineno}: {error.msg}"',
  'print(json.dumps(failed))',
].join('\n');

const CompileFailures = Schema.fromJsonString(Schema.Record(Schema.String, Schema.String));

type Services = FileSystem.FileSystem | Path.Path | ChildProcessSpawner.ChildProcessSpawner;

const checkGroup = (
  group: ReadonlyArray<Target>,
  inventory: Inventory,
  options: TypecheckOptions
): Effect.Effect<ReadonlyArray<StaticResult>, never, Services> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const lead = group[0];

    if (lead === undefined) return [];

    const { target } = options;

    const all = (failedCheck: StaticResult['failedCheck'], detail: string) =>
      group.map(item => resultOf(item, target, failedCheck, detail));

    const prepared = yield* Effect.result(
      workspace(
        { id: 'published-typecheck', runtime: lead.runtime, packages: lead.packages },
        options
      )
    );

    if (Result.isFailure(prepared)) return all('install', tail(prepared.failure.message, 500));

    const space = prepared.success;
    const versions = Object.entries(space.versions)
      .map(([name, version]) => `${name}@${version}`)
      .join(', ');
    const directory = path.join(space.directory, 'static');
    const files = group.map(item => item.file);
    // Example programs import their sibling modules, so every program of the language is laid out.
    const siblings = group.some(item => item.file.startsWith('programs/'))
      ? inventory.blocks.filter(
          item =>
            item.block.kind === 'program' &&
            (item.block.language === 'python') === (lead.runtime === 'python')
        )
      : [];
    const layout = Effect.gen(function* () {
      yield* fs.remove(directory, { recursive: true, force: true });
      const staged = new Map<string, string>();

      for (const { block } of siblings) {
        staged.set(path.join(directory, 'programs', block.path), block.code);
      }

      for (const item of group) {
        staged.set(path.join(directory, item.file), item.entry.code);
      }

      for (const parent of new Set(Array.from(staged.keys(), file => path.dirname(file)))) {
        yield* fs.makeDirectory(parent, { recursive: true });
      }

      for (const [file, code] of staged) {
        yield* fs.writeFileString(file, code);
      }

      if (lead.runtime === 'typescript') {
        yield* fs.writeFileString(
          path.join(directory, 'tsconfig.json'),
          JSON.stringify({
            compilerOptions: {
              target: 'es2022',
              module: 'esnext',
              moduleResolution: 'bundler',
              moduleDetection: 'force',
              jsx: 'react-jsx',
              strict: true,
              skipLibCheck: true,
              noEmit: true,
              // Only the workspace's own type packages: nothing from the checkout above it.
              types: ['node'],
              typeRoots: [path.join(space.directory, 'node_modules', '@types')],
            },
            files,
          })
        );
      } else {
        yield* fs.writeFileString(path.join(directory, 'compile_all.py'), PY_COMPILE);
      }
    });
    const laidOut = yield* Effect.result(layout);

    if (Result.isFailure(laidOut))
      return all('install', `cannot write the snippets: ${laidOut.failure.message}`);

    const tool = (command: string, args: ReadonlyArray<string>) =>
      run({
        command,
        args,
        env: baseEnv(process.env.HOME ?? directory),
        cwd: directory,
        timeout: '15 minutes',
      }).pipe(Effect.result);

    if (lead.runtime === 'typescript') {
      const tsc = path.resolve(import.meta.dirname, '../node_modules/.bin/tsc');
      const typed = yield* tool(tsc, ['-p', 'tsconfig.json', '--pretty', 'false']);

      if (Result.isFailure(typed)) return all('tsc', typed.failure.message);

      const errors = errorsByFile(typed.success.stdout, files);

      // An error tsc attributes to no snippet (a bad tsconfig, a missing type root) fails them all.
      if (typed.success.exitCode !== 0 && errors.size === 0) {
        return all('tsc', tail(typed.success.stdout || typed.success.stderr, 500));
      }

      return group.map(item => {
        const found = errors.get(item.file);

        return found === undefined
          ? resultOf(item, target, null, versions)
          : resultOf(item, target, 'tsc', firstErrors(found));
      });
    }

    const [command, ...args] = space.execute;
    const compiled = yield* tool(command, [...args, 'compile_all.py', ...files]);
    const syntax = Result.isSuccess(compiled)
      ? Schema.decodeUnknownOption(CompileFailures)(compiled.success.stdout.trim())
      : null;

    if (syntax === null || syntax._tag === 'None') {
      return all(
        'py_compile',
        Result.isFailure(compiled) ? compiled.failure.message : tail(compiled.success.stderr, 500)
      );
    }

    // mypy stops at the first file it cannot parse, so only files that compile are passed on.
    const parsed = files.filter(file => syntax.value[file] === undefined);
    const typed =
      parsed.length === 0
        ? null
        : yield* tool(command, [
            ...args,
            '-m',
            'mypy',
            '--ignore-missing-imports',
            '--namespace-packages',
            '--explicit-package-bases',
            '--disable-error-code',
            'top-level-await',
            '--no-error-summary',
            '--no-color-output',
            ...parsed,
          ]);

    if (typed !== null && Result.isFailure(typed)) return all('mypy', typed.failure.message);

    const errors =
      typed === null
        ? new Map<string, ReadonlyArray<string>>()
        : errorsByFile(typed.success.stdout, parsed);
    const unattributed =
      typed !== null && typed.success.exitCode !== 0 && errors.size === 0
        ? tail(typed.success.stdout || typed.success.stderr, 500)
        : null;

    return group.map(item => {
      const broken = syntax.value[item.file];

      if (broken !== undefined) return resultOf(item, target, 'py_compile', broken);

      if (unattributed !== null) return resultOf(item, target, 'mypy', unattributed);

      const found = errors.get(item.file);

      return found === undefined
        ? resultOf(item, target, null, versions)
        : resultOf(item, target, 'mypy', firstErrors(found));
    });
  });

/** Type-checks every covered entry and returns one result each, ordered by entry ID. */
export const typecheckPublished = (
  inventory: Inventory,
  options: TypecheckOptions
): Effect.Effect<ReadonlyArray<StaticResult>, never, Services> =>
  Effect.gen(function* () {
    const stdlib = yield* pythonStdlib(options.target);
    const groups = new Map<string, Array<Target>>();

    for (const item of typecheckTargets(inventory, options.target, stdlib)) {
      const key = `${item.runtime}:${item.packages.join(',')}`;
      const list = groups.get(key) ?? [];

      list.push(item);
      groups.set(key, list);
    }

    const results = yield* Effect.forEach(
      [...groups.values()],
      group => checkGroup(group, inventory, options),
      { concurrency: options.concurrency ?? 4 }
    );

    return results.flat().sort((a, b) => a.id.localeCompare(b.id));
  });
