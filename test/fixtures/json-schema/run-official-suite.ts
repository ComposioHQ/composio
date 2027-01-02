/**
 * Run the official JSON-Schema-Test-Suite, at the revision pinned in
 * official-cases.json, through a validator adapter and report the outcome per
 * dialect. Informational: a mismatch never fails the process unless
 * --fail-on-mismatch is passed.
 *
 *   bun test/fixtures/json-schema/run-official-suite.ts [options]
 *
 *   --adapter <name|path>   ajv (default), oracle, or a module path (see below)
 *   --suite <directory>     use an extracted suite instead of downloading it
 *   --report <file>         JSON report path (default: in the system temp directory)
 *   --include-optional      also run validation/tests/optional
 *   --fail-on-mismatch      exit 1 when any test disagrees with the suite
 *
 * Adapter extension point: a module path passed to --adapter must export
 * `adapter = { name, prepare({ dialect, schema }) }`, where `prepare` returns
 * `(instance) => boolean | Promise<boolean>`, or throws when the document cannot
 * be constructed. Construction errors are reported separately from mismatches.
 * The SDK converters plug in here.
 */
import { Config, Console, Effect, FileSystem, Option, Path, Result, Schema } from 'effect';
import { Command, Flag } from 'effect/cli';
import { run } from '../../../scripts/lib/command';
import { attempt, exitWithFailure, fail, fromPromise } from '../../../scripts/lib/errors';
import { appendFile, readJson, writeFile } from '../../../scripts/lib/files';
import { runCommand } from '../../../scripts/lib/runtime';
import officialCases from './official-cases.json' with { type: 'json' };

/** Dialects this contract supports, with the release number the suite uses. */
export const DIALECTS = [
  { id: 'draft-07', release: 7, uri: 'http://json-schema.org/draft-07/schema#' },
  { id: '2020-12', release: 2020, uri: 'https://json-schema.org/draft/2020-12/schema' },
] as const;

/**
 * Whether a test case's `compatibility` string admits a release. The syntax is
 * defined in the suite's validation/README.md: `N` opens a range at N, `<=N`
 * closes the open range (or starts one from the beginning), and `=N` is a
 * single release. A case is compatible when any range contains the release.
 */
export const compatibleWith = (compatibility: string | undefined, release: number) => {
  if (compatibility === undefined) return true;

  const ranges: Array<readonly [number, number]> = [];

  let open: number | undefined;

  for (const token of compatibility.split(',').map(part => part.trim())) {
    if (token.startsWith('<=')) {
      ranges.push([open ?? Number.NEGATIVE_INFINITY, Number(token.slice(2))]);
      open = undefined;
    } else if (token.startsWith('=')) {
      if (open !== undefined) ranges.push([open, Number.POSITIVE_INFINITY]);

      open = undefined;
      const exact = Number(token.slice(1));

      ranges.push([exact, exact]);
    } else {
      if (open !== undefined) ranges.push([open, Number.POSITIVE_INFINITY]);

      open = Number(token);
    }
  }

  if (open !== undefined) ranges.push([open, Number.POSITIVE_INFINITY]);

  return ranges.some(([low, high]) => release >= low && release <= high);
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A schema document as the validators take it: an object or a boolean. */
const schemaDocument = (schema: unknown) => {
  if (isRecord(schema) || typeof schema === 'boolean') return schema;

  throw new Error('A schema document is an object or a boolean');
};

/** Give an object schema the dialect URI; boolean schemas stay as they are. */
export const withDialect = (schema: unknown, uri: string) =>
  isRecord(schema) ? { $schema: uri, ...schema } : schema;

export type Validate = (instance: unknown) => boolean | Promise<boolean>;

export interface Adapter {
  readonly name: string;
  readonly prepare: (document: {
    readonly dialect: string;
    readonly schema: unknown;
  }) => Validate | Promise<Validate>;
}

const builtInAdapters = new Map<string, () => Promise<Adapter>>([
  [
    'ajv',
    async () => {
      const { default: Ajv } = await import('ajv');
      const { default: Ajv2020 } = await import('ajv/dist/2020.js');
      const { default: addFormats } = await import('ajv-formats');

      return {
        name: 'ajv',
        prepare: ({ dialect, schema }) => {
          const options = { strict: false, validateSchema: false, logger: false } as const;
          const ajv = dialect === '2020-12' ? new Ajv2020(options) : new Ajv(options);

          addFormats(ajv, { mode: 'full' });

          const validate = ajv.compile(schemaDocument(schema));

          return instance => validate(instance);
        },
      };
    },
  ],
  [
    'oracle',
    async () => {
      const { validatorForDeclaration } = await import('../../json-schema-oracle.ts');

      return {
        name: 'oracle',
        prepare: ({ schema }) => validatorForDeclaration(schemaDocument(schema)),
      };
    },
  ],
]);

const isAdapter = (value: unknown): value is Adapter =>
  isRecord(value) && typeof value.prepare === 'function';

const loadAdapter = (name: string) =>
  Effect.gen(function* () {
    const builtIn = builtInAdapters.get(name);

    if (builtIn) return yield* fromPromise(builtIn);

    const path = yield* Path.Path;
    const module: unknown = yield* fromPromise(() => import(path.resolve(name)));
    const adapter = isRecord(module) ? module.adapter : undefined;

    if (!isAdapter(adapter)) return yield* fail(`${name} must export adapter = { name, prepare }`);

    return adapter;
  });

/** The only repository this runner downloads from. */
export const OFFICIAL_SUITE_REPOSITORY =
  'https://github.com/json-schema-org/JSON-Schema-Test-Suite';

export interface Upstream {
  readonly repository: string;
  readonly revision: string;
}

/**
 * Accept only the official suite at an immutable commit. The pin is data, so a
 * change to official-cases.json must not redirect this runner to another
 * repository or a movable ref.
 */
export const assertPinnedUpstream = ({
  repository,
  revision,
}: {
  readonly repository: string;
  readonly revision?: unknown;
}): Upstream => {
  if (repository !== OFFICIAL_SUITE_REPOSITORY)
    throw new Error(`Refusing to download the suite from ${JSON.stringify(repository)}`);

  if (typeof revision !== 'string' || !/^[0-9a-f]{40}$/.test(revision))
    throw new Error(`Refusing a suite revision that is not a 40-character commit SHA`);

  return { repository, revision };
};

/** The pinned upstream revision; official-cases.json is the single provenance record. */
export const pinnedUpstream = () =>
  assertPinnedUpstream({
    repository: officialCases.upstream.repository,
    revision: officialCases.upstream.revision,
  });

/** Download the pinned suite into a new, empty directory and return its root. */
export const downloadSuite = (upstream: Upstream) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const { repository, revision } = yield* attempt(() => assertPinnedUpstream(upstream));
    const destination = yield* fs.makeTempDirectory({ prefix: 'json-schema-test-suite-' });
    const archive = path.join(destination, 'suite.tar.gz');
    const slug = new URL(repository).pathname.replace(/^\//, '');

    yield* run('curl', [
      '--fail',
      '--silent',
      '--show-error',
      '--location',
      '--proto',
      '=https',
      '--output',
      archive,
      `https://codeload.github.com/${slug}/tar.gz/${revision}`,
    ]);

    // GitHub names the archive's root directory after the commit it was cut
    // from, so a wrong or substituted download fails here before extraction.
    const root = (yield* run('tar', ['-tzf', archive])).split('\n', 1)[0] ?? '';

    if (!root.endsWith(`-${revision}/`))
      return yield* fail(`Downloaded archive does not belong to commit ${revision}`);

    yield* run('tar', ['-xzf', archive, '-C', destination, '--strip-components=1']);
    return destination;
  });

export const testFiles = (suite: string, includeOptional: boolean) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;

    const listing = (relative: string) =>
      fs.readDirectory(path.join(suite, relative)).pipe(
        Effect.map(names =>
          names
            .filter(name => name.endsWith('.json'))
            .sort()
            .map(name => path.join(relative, name))
        )
      );

    return [
      ...(yield* listing('validation/tests')),
      ...(includeOptional ? yield* listing('validation/tests/optional') : []),
    ];
  });

export const SuiteFile = Schema.Struct({
  tests: Schema.Array(
    Schema.Struct({
      description: Schema.String,
      compatibility: Schema.optional(Schema.String),
      schema: Schema.Unknown,
      tests: Schema.Array(
        Schema.Struct({ description: Schema.String, data: Schema.Unknown, valid: Schema.Boolean })
      ),
    })
  ),
});

export type Outcome = 'pass' | 'mismatch' | 'construction-error' | 'validation-error';

export interface SuiteResult {
  readonly file: string;
  readonly group: string;
  readonly dialect: string;
  readonly test: string;
  readonly expected?: boolean;
  readonly outcome: Outcome;
  readonly error?: string;
}

/** What a thrown value says about itself: its message, or the value itself. */
const errorText = (error: unknown) => {
  const message =
    typeof error === 'object' && error !== null && 'message' in error ? error.message : undefined;

  return String(message ?? error);
};

/** Settles a sync-or-async call, keeping what it threw. */
const settle = <A>(evaluate: () => A | Promise<A>) =>
  Effect.tryPromise({ try: async () => evaluate(), catch: error => error }).pipe(Effect.result);

const outcomeOf = (validated: Result.Result<boolean, unknown>, valid: boolean): Outcome => {
  if (Result.isFailure(validated)) return 'validation-error';

  return validated.success === valid ? 'pass' : 'mismatch';
};

export const runSuite = ({
  suite,
  adapter,
  includeOptional = false,
}: {
  readonly suite: string;
  readonly adapter: Adapter;
  readonly includeOptional?: boolean;
}) =>
  Effect.gen(function* () {
    const path = yield* Path.Path;
    const results: SuiteResult[] = [];

    for (const file of yield* testFiles(suite, includeOptional)) {
      const { tests: groups } = yield* readJson(SuiteFile, path.join(suite, file));

      for (const group of groups) {
        for (const dialect of DIALECTS) {
          if (!compatibleWith(group.compatibility, dialect.release)) continue;

          const base = { file, group: group.description, dialect: dialect.id };
          const prepared = yield* settle(() =>
            adapter.prepare({
              dialect: dialect.id,
              schema: withDialect(structuredClone(group.schema), dialect.uri),
            })
          );

          if (Result.isFailure(prepared)) {
            for (const test of group.tests)
              results.push({
                ...base,
                test: test.description,
                outcome: 'construction-error',
                error: errorText(prepared.failure),
              });

            continue;
          }

          for (const test of group.tests) {
            const validated = yield* settle(() => prepared.success(structuredClone(test.data)));
            const outcome = outcomeOf(validated, test.valid);
            const error = Result.isFailure(validated) ? errorText(validated.failure) : undefined;

            results.push({
              ...base,
              test: test.description,
              expected: test.valid,
              outcome,
              // JSON leaves out an undefined error, so a passing test records none.
              error: error || undefined,
            });
          }
        }
      }
    }

    return results;
  });

export interface SummaryRow {
  total: number;
  pass: number;
  mismatch: number;
  'construction-error': number;
  'validation-error': number;
}

export const summarize = (results: ReadonlyArray<SuiteResult>) => {
  const summary: Record<string, SummaryRow> = {};

  for (const result of results) {
    const row = (summary[result.dialect] ??= {
      total: 0,
      pass: 0,
      mismatch: 0,
      'construction-error': 0,
      'validation-error': 0,
    });

    row.total += 1;
    row[result.outcome] += 1;
  }

  return summary;
};

const markdown = ({
  adapter,
  upstream,
  summary,
}: {
  readonly adapter: string;
  readonly upstream: Upstream;
  readonly summary: Record<string, SummaryRow>;
}) =>
  [
    `### Official JSON Schema suite (${adapter})`,
    '',
    `Revision \`${upstream.revision}\`. Informational only.`,
    '',
    '| Dialect | Tests | Pass | Mismatch | Construction error | Validation error |',
    '| --- | --- | --- | --- | --- | --- |',
    ...Object.entries(summary).map(
      ([dialect, row]) =>
        `| ${dialect} | ${row.total} | ${row.pass} | ${row.mismatch} | ${row['construction-error']} | ${row['validation-error']} |`
    ),
    '',
  ].join('\n');

/** The system temporary directory, as Node's `os.tmpdir()` resolves it on POSIX. */
const systemTempDirectory = Effect.gen(function* () {
  let directory = '/tmp';

  for (const name of ['TEMP', 'TMP', 'TMPDIR']) {
    const value = yield* Config.String(name).pipe(Config.option);

    if (Option.isSome(value) && value.value !== '') directory = value.value;
  }

  return directory.length > 1 && directory.endsWith('/') ? directory.slice(0, -1) : directory;
});

interface Options {
  readonly adapter: string;
  readonly suite: Option.Option<string>;
  readonly report: Option.Option<string>;
  readonly includeOptional: boolean;
  readonly failOnMismatch: boolean;
}

const main = Effect.fnUntraced(function* (options: Options) {
  const path = yield* Path.Path;
  const upstream = yield* attempt(pinnedUpstream);
  const adapter = yield* loadAdapter(options.adapter);
  const suite = Option.isSome(options.suite) ? options.suite.value : yield* downloadSuite(upstream);
  const results = yield* runSuite({ suite, adapter, includeOptional: options.includeOptional });
  const summary = summarize(results);
  const report = Option.isSome(options.report)
    ? options.report.value
    : path.join(yield* systemTempDirectory, 'official-suite-report.json');

  yield* writeFile(
    report,
    `${JSON.stringify({ adapter: adapter.name, upstream, summary, results }, null, 2)}\n`
  );

  const text = markdown({ adapter: adapter.name, upstream, summary });

  yield* Console.log(text);
  yield* Console.log(`Report: ${report}`);

  const stepSummary = yield* Config.String('GITHUB_STEP_SUMMARY').pipe(Config.option);

  if (Option.isSome(stepSummary) && stepSummary.value !== '') {
    yield* appendFile(stepSummary.value, text);
  }

  if (options.failOnMismatch && results.some(result => result.outcome !== 'pass')) {
    return yield* exitWithFailure;
  }
});

const command = Command.make(
  'run-official-suite',
  {
    adapter: Flag.String('adapter').pipe(
      Flag.withDescription('ajv, oracle, or the path of a module that exports an adapter.'),
      Flag.withDefault('ajv')
    ),
    suite: Flag.String('suite').pipe(
      Flag.withDescription('Use an extracted suite instead of downloading the pinned revision.'),
      Flag.optional
    ),
    report: Flag.String('report').pipe(
      Flag.withDescription(
        'Where to write the JSON report; defaults to the system temp directory.'
      ),
      Flag.optional
    ),
    includeOptional: Flag.Boolean('include-optional').pipe(
      Flag.withDescription('Also run validation/tests/optional.'),
      Flag.withDefault(false)
    ),
    failOnMismatch: Flag.Boolean('fail-on-mismatch').pipe(
      Flag.withDescription('Exit 1 when any test disagrees with the suite.'),
      Flag.withDefault(false)
    ),
  },
  main
).pipe(
  Command.withDescription(
    'Run the pinned official JSON-Schema-Test-Suite through a validator adapter and report the outcome per dialect.'
  )
);

if (import.meta.main) runCommand(command);
