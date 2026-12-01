#!/usr/bin/env node
/**
 * Run the official JSON-Schema-Test-Suite, at the revision pinned in
 * official-cases.json, through a validator adapter and report the outcome per
 * dialect. Informational: a mismatch never fails the process unless
 * --fail-on-mismatch is passed.
 *
 *   node test/fixtures/json-schema/run-official-suite.mjs [options]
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
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const directory = path.dirname(fileURLToPath(import.meta.url));

/** Dialects this contract supports, with the release number the suite uses. */
export const DIALECTS = [
  { id: 'draft-07', release: 7, uri: 'http://json-schema.org/draft-07/schema#' },
  { id: '2020-12', release: 2020, uri: 'https://json-schema.org/draft/2020-12/schema' },
];

/**
 * Whether a test case's `compatibility` string admits a release. The syntax is
 * defined in the suite's validation/README.md: `N` opens a range at N, `<=N`
 * closes the open range (or starts one from the beginning), and `=N` is a
 * single release. A case is compatible when any range contains the release.
 */
export const compatibleWith = (compatibility, release) => {
  if (compatibility === undefined) return true;
  const ranges = [];
  let open;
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

/** Give an object schema the dialect URI; boolean schemas stay as they are. */
export const withDialect = (schema, uri) =>
  typeof schema === 'object' && schema !== null && !Array.isArray(schema)
    ? { $schema: uri, ...schema }
    : schema;

const builtInAdapters = {
  ajv: async () => {
    const { default: Ajv } = await import('ajv');
    const { default: Ajv2020 } = await import('ajv/dist/2020.js');
    const { default: addFormats } = await import('ajv-formats');
    return {
      name: 'ajv',
      prepare: ({ dialect, schema }) => {
        const options = { strict: false, validateSchema: false, logger: false };
        const ajv = dialect === '2020-12' ? new Ajv2020(options) : new Ajv(options);
        addFormats(ajv, { mode: 'full' });
        const validate = ajv.compile(schema);
        return instance => validate(instance);
      },
    };
  },
  oracle: async () => {
    const { validatorForDeclaration } = await import('../../json-schema-oracle.ts');
    return { name: 'oracle', prepare: ({ schema }) => validatorForDeclaration(schema) };
  },
};

const loadAdapter = async name => {
  if (builtInAdapters[name]) return builtInAdapters[name]();
  const module = await import(pathToFileURL(path.resolve(name)).href);
  if (!module.adapter || typeof module.adapter.prepare !== 'function')
    throw new Error(`${name} must export adapter = { name, prepare }`);
  return module.adapter;
};

/** The only repository this runner downloads from. */
export const OFFICIAL_SUITE_REPOSITORY =
  'https://github.com/json-schema-org/JSON-Schema-Test-Suite';

/**
 * Accept only the official suite at an immutable commit. The pin is data, so a
 * change to official-cases.json must not redirect this runner to another
 * repository or a movable ref.
 */
export const assertPinnedUpstream = ({ repository, revision }) => {
  if (repository !== OFFICIAL_SUITE_REPOSITORY)
    throw new Error(`Refusing to download the suite from ${JSON.stringify(repository)}`);
  if (typeof revision !== 'string' || !/^[0-9a-f]{40}$/.test(revision))
    throw new Error(`Refusing a suite revision that is not a 40-character commit SHA`);
  return { repository, revision };
};

/** The pinned upstream revision; official-cases.json is the single provenance record. */
export const pinnedUpstream = () => {
  const { upstream } = JSON.parse(
    readFileSync(path.join(directory, 'official-cases.json'), 'utf8')
  );
  return assertPinnedUpstream({ repository: upstream.repository, revision: upstream.revision });
};

/** Download the pinned suite into a new, empty directory and return its root. */
const downloadSuite = upstream => {
  const { repository, revision } = assertPinnedUpstream(upstream);
  const destination = mkdtempSync(path.join(tmpdir(), 'json-schema-test-suite-'));
  const archive = path.join(destination, 'suite.tar.gz');
  const slug = new URL(repository).pathname.replace(/^\//, '');
  execFileSync('curl', [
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
  const root = execFileSync('tar', ['-tzf', archive], {
    encoding: 'utf8',
    maxBuffer: 1 << 28,
  }).split('\n', 1)[0];
  if (!root.endsWith(`-${revision}/`))
    throw new Error(`Downloaded archive does not belong to commit ${revision}`);
  execFileSync('tar', ['-xzf', archive, '-C', destination, '--strip-components=1']);
  return destination;
};

const testFiles = (suite, includeOptional) => {
  const listing = relative =>
    readdirSync(path.join(suite, relative))
      .filter(name => name.endsWith('.json'))
      .sort()
      .map(name => path.join(relative, name));
  return [
    ...listing('validation/tests'),
    ...(includeOptional ? listing('validation/tests/optional') : []),
  ];
};

export const runSuite = async ({ suite, adapter, includeOptional = false }) => {
  const results = [];
  for (const file of testFiles(suite, includeOptional)) {
    const { tests: groups } = JSON.parse(readFileSync(path.join(suite, file), 'utf8'));
    for (const group of groups) {
      for (const dialect of DIALECTS) {
        if (!compatibleWith(group.compatibility, dialect.release)) continue;
        const base = { file, group: group.description, dialect: dialect.id };
        let validate;
        try {
          validate = await adapter.prepare({
            dialect: dialect.id,
            schema: withDialect(structuredClone(group.schema), dialect.uri),
          });
        } catch (error) {
          for (const test of group.tests)
            results.push({
              ...base,
              test: test.description,
              outcome: 'construction-error',
              error: String(error?.message ?? error),
            });
          continue;
        }
        for (const test of group.tests) {
          let outcome;
          let error;
          try {
            outcome =
              (await validate(structuredClone(test.data))) === test.valid ? 'pass' : 'mismatch';
          } catch (caught) {
            outcome = 'validation-error';
            error = String(caught?.message ?? caught);
          }
          results.push({
            ...base,
            test: test.description,
            expected: test.valid,
            outcome,
            ...(error ? { error } : {}),
          });
        }
      }
    }
  }
  return results;
};

export const summarize = results => {
  const summary = {};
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

const markdown = ({ adapter, upstream, summary }) =>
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

const option = (args, name) => {
  const index = args.indexOf(name);
  return index === -1 ? undefined : args[index + 1];
};

const main = async () => {
  const args = process.argv.slice(2);
  const upstream = pinnedUpstream();
  const adapter = await loadAdapter(option(args, '--adapter') ?? 'ajv');
  const suite = option(args, '--suite') ?? downloadSuite(upstream);
  const results = await runSuite({
    suite,
    adapter,
    includeOptional: args.includes('--include-optional'),
  });
  const summary = summarize(results);
  const report = option(args, '--report') ?? path.join(tmpdir(), 'official-suite-report.json');
  writeFileSync(
    report,
    `${JSON.stringify({ adapter: adapter.name, upstream, summary, results }, null, 2)}\n`
  );
  const text = markdown({ adapter: adapter.name, upstream, summary });
  console.log(text);
  console.log(`Report: ${report}`);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
  const mismatches = results.filter(result => result.outcome !== 'pass').length;
  if (args.includes('--fail-on-mismatch') && mismatches > 0) process.exitCode = 1;
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  await main();
