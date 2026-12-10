/**
 * The lock check: what counts as a failure when the published examples and
 * examples/inventory.lock.json disagree, and what is only reported.
 */
import { describe, expect, test } from 'bun:test';
import { Effect, Result } from 'effect';
import { buildInventory } from '../src/inventory';
import {
  GROUP_MINIMUMS,
  checkLock,
  decodeLock,
  describeProblem,
  isFailure,
  serializeLock,
  toLock,
} from '../src/lock';
import { type Block, SOURCE_GROUPS, sha256Hex } from '../src/model';
import { block, context } from './fixtures/examples/blocks';

const README = 'ts/packages/core/README.md';

/** Two blocks in one README and one block in every other source group. */
const baseline: ReadonlyArray<Block> = [
  block({
    group: 'readme-ts-packages',
    path: README,
    index: 0,
    line: 5,
    language: 'bash',
    code: 'npm install @composio/core',
  }),
  block({
    group: 'readme-ts-packages',
    path: README,
    index: 1,
    line: 11,
    language: 'text',
    code: 'Connected: gmail',
  }),
  ...SOURCE_GROUPS.filter(group => group !== 'readme-ts-packages').map(group =>
    block({ group, path: `fixture/${group}.md`, language: 'text', code: `output of ${group}` })
  ),
];

const ONE_EACH = Object.fromEntries(SOURCE_GROUPS.map(group => [group, 1]));

const lockOf = (blocks: ReadonlyArray<Block>) =>
  toLock({
    inventory: buildInventory(blocks, context),
    projections: [],
    generated: { apiOperations: 0, components: 0 },
  });

const locked = lockOf(baseline);

const problemsFor = (blocks: ReadonlyArray<Block>) =>
  checkLock(locked, buildInventory(blocks, context), ONE_EACH);

const idOf = (code: string): string => `ex-${sha256Hex(code).slice(0, 12)}`;

describe('lock check', () => {
  test('an unchanged tree has nothing to report', () => {
    expect(problemsFor(baseline)).toEqual([]);
  });

  test('a new block no rule classifies fails', () => {
    const problems = problemsFor([
      ...baseline,
      block({
        group: 'readme-ts-packages',
        path: README,
        index: 2,
        line: 20,
        language: 'rust',
        code: 'fn main() {}',
      }),
    ]);

    expect(problems).toEqual([
      { kind: 'unclassified', location: `${README}#2 (line 20)`, language: 'rust' },
    ]);
    expect(problems.every(isFailure)).toBe(true);
    expect(problems.map(describeProblem)).toEqual([
      `unclassified: ${README}#2 (line 20) [rust] matches no rule in classify.ts`,
    ]);
  });

  test('a new block that is classified is reported and does not fail', () => {
    const problems = problemsFor([
      ...baseline,
      block({
        group: 'readme-ts-packages',
        path: README,
        index: 2,
        line: 20,
        language: 'bash',
        code: 'pnpm add @composio/core',
      }),
    ]);

    expect(problems).toEqual([
      { kind: 'added', location: `${README}#2`, classification: 'shell-install' },
    ]);
    expect(problems.filter(isFailure)).toEqual([]);
  });

  test('a block that is no longer published fails', () => {
    const problems = problemsFor(baseline.filter(item => item.code !== 'Connected: gmail'));

    expect(problems).toEqual([
      { kind: 'disappeared', id: idOf('Connected: gmail'), location: `${README}#1` },
    ]);
    expect(problems.every(isFailure)).toBe(true);
  });

  test('changed bytes at a locked position fail until the lock is updated', () => {
    const edited = baseline.map(item =>
      item.code === 'Connected: gmail' ? { ...item, code: 'Connected: gmail (ca_1)' } : item
    );
    const problems = problemsFor(edited);

    expect(problems).toEqual([
      {
        kind: 'hash-changed',
        id: idOf('Connected: gmail'),
        location: `${README}#1`,
        locked: sha256Hex('Connected: gmail'),
        current: sha256Hex('Connected: gmail (ca_1)'),
      },
    ]);
    expect(problems.every(isFailure)).toBe(true);
    expect(checkLock(lockOf(edited), buildInventory(edited, context), ONE_EACH)).toEqual([]);
  });

  test('a source group that yields no block fails as a zero-match extraction', () => {
    const problems = problemsFor(baseline.filter(item => item.group !== 'docs-llm-text'));

    expect(problems.map(problem => problem.kind)).toEqual(['zero-match-group', 'disappeared']);
    expect(problems[0]).toEqual({ kind: 'zero-match-group', group: 'docs-llm-text' });
    expect(problems.slice(0, 1).map(describeProblem)).toEqual([
      'zero-match extraction: source group docs-llm-text yielded no block',
    ]);
  });

  test('a source group below its minimum fails even when nothing else changed', () => {
    const problems = checkLock(locked, buildInventory(baseline, context), {
      ...ONE_EACH,
      'docs-guides': 5,
    });

    expect(problems).toEqual([
      { kind: 'below-minimum', group: 'docs-guides', count: 1, minimum: 5 },
    ]);
    expect(problems.every(isFailure)).toBe(true);
  });

  test('every source group has a minimum of at least one', () => {
    expect(Object.keys(GROUP_MINIMUMS).sort()).toEqual([...SOURCE_GROUPS].sort());
    expect(Object.values(GROUP_MINIMUMS).every(minimum => minimum >= 1)).toBe(true);
  });

  test('a block inserted above the others moves them without failing', () => {
    const shifted = [
      block({
        group: 'readme-ts-packages',
        path: README,
        index: 0,
        line: 3,
        language: 'bash',
        code: 'bun add @composio/core',
      }),
      ...baseline.map(item =>
        item.path === README ? { ...item, index: item.index + 1, line: item.line + 6 } : item
      ),
    ];
    const problems = problemsFor(shifted);

    expect(problems.map(problem => problem.kind)).toEqual(['added']);
    expect(problems.filter(isFailure)).toEqual([]);
  });

  test('the same bytes classified differently fail', () => {
    const code = 'from composio import ComposioToolSet\n\ntoolset = ComposioToolSet()';
    const before = [
      ...baseline,
      block({ path: 'docs/content/docs/migrate.mdx', language: 'python', code }),
    ];
    const after = [
      ...baseline,
      block({
        path: 'docs/content/docs/migrate.mdx',
        tab: 'sdk=Python (previous)',
        language: 'python',
        code,
      }),
    ];

    expect(checkLock(lockOf(before), buildInventory(after, context), ONE_EACH)).toEqual([
      {
        kind: 'classification-changed',
        id: idOf(code),
        locked: 'runnable-offline-fixture',
        current: 'historical',
      },
    ]);
  });

  test('losing one of two locations of the same bytes is a disappearance', () => {
    const twice = [
      ...baseline,
      block({
        group: 'readme-root',
        path: 'README.md',
        language: 'bash',
        code: 'npm install @composio/core',
      }),
    ];

    expect(checkLock(lockOf(twice), buildInventory(baseline, context), ONE_EACH)).toEqual([
      { kind: 'disappeared', id: idOf('npm install @composio/core'), location: 'README.md#0' },
    ]);
  });
});

describe('runnable snippets nothing executes', () => {
  const runnable = block({
    language: 'typescript',
    code: [
      "import { Composio } from '@composio/core';",
      '',
      'const composio = new Composio();',
      "console.log(await composio.tools.execute('HACKERNEWS_GET_USER', { arguments: { username: 'pg' } }));",
    ].join('\n'),
  });
  const withRunnable = [...baseline, runnable];
  const problems = checkLock(lockOf(withRunnable), buildInventory(withRunnable, context), ONE_EACH);

  test('are reported as not covered, apart from the lock being up to date', () => {
    expect(problems).toEqual([
      {
        kind: 'not-covered',
        id: idOf(runnable.code),
        location: 'docs/content/docs/fixture.mdx:1',
        detail: 'unassigned: no behavioral assertion is assigned in src/examples/plan.ts',
      },
    ]);

    const [problem] = problems;

    if (problem === undefined) throw new Error('expected one not-covered problem');

    expect(describeProblem(problem)).toContain('runnable and nothing executes it');
  });

  test('do not fail an ordinary check and do fail a strict one', () => {
    // `check` fails on isFailure; `check --strict` fails on every problem.
    expect(problems.filter(isFailure)).toEqual([]);
    expect(problems).toHaveLength(1);
  });

  test('are not counted as excluded', () => {
    const entry = buildInventory(withRunnable, context).entries.find(
      item => item.sha256 === sha256Hex(runnable.code)
    );

    expect(entry?.coverage.live).toBe('uncovered');
  });
});

describe('lock file', () => {
  test('survives a round trip through its serialized form', async () => {
    const decoded = await Effect.runPromise(decodeLock(serializeLock(locked)));

    expect(decoded).toEqual(locked);
  });

  test('writes one entry per line so a changed snippet is a one-line diff', () => {
    const text = serializeLock(locked);
    const entryLines = text.split('\n').filter(line => line.startsWith('    "ex-'));

    expect(entryLines).toHaveLength(Object.keys(locked.entries).length);
    expect(text.endsWith('}\n')).toBe(true);
  });

  test('holds locations, language, hash, classification, required environment, expected result and coverage for every entry', () => {
    const entry = locked.entries[idOf('npm install @composio/core')];

    expect(entry).toEqual({
      language: 'bash',
      sha256: sha256Hex('npm install @composio/core'),
      classification: 'shell-install',
      reason: null,
      environment: { env: [], toolkits: [], connectedAccounts: [], thirdPartyKeys: [] },
      // The block after it in the same README is an output block.
      expected: 'the output documented at ts/packages/core/README.md:11',
      coverage: { static: [], live: 'none', detail: null, equivalent: null },
      locations: [
        { group: 'readme-ts-packages', path: README, index: 0, line: 5, heading: null, tab: null },
      ],
    });
  });

  test('says what a snippet that is not executed needs and should produce', async () => {
    const code = [
      'from composio import Composio',
      '',
      'composio = Composio()',
      'print(composio.tools.execute("GMAIL_FETCH_EMAILS", user_id="default", arguments={}))',
    ].join('\n');
    const withAuth = lockOf([...baseline, block({ language: 'python', code })]);
    const decoded = await Effect.runPromise(decodeLock(serializeLock(withAuth)));
    const entry = decoded.entries[idOf(code)];

    expect(entry?.coverage.live).toBe('excluded');
    expect(entry?.environment).toEqual({
      env: ['COMPOSIO_API_KEY'],
      toolkits: ['gmail'],
      connectedAccounts: ['gmail'],
      thirdPartyKeys: [],
    });
    expect(entry?.expected).toBe('not run: compiles and type-checks only');
  });

  test('rejects a lock written before entries carried environment and expected', async () => {
    const old = JSON.parse(serializeLock(locked));

    for (const entry of Object.values<Record<string, unknown>>(old.entries)) {
      delete entry.environment;
      delete entry.expected;
    }

    const result = await Effect.runPromise(Effect.result(decodeLock(JSON.stringify(old))));

    expect(Result.isFailure(result)).toBe(true);
  });

  test('rejects a file that is not a lock', async () => {
    const result = await Effect.runPromise(Effect.result(decodeLock('{"format":1,"entries":[]}')));

    expect(Result.isFailure(result)).toBe(true);
  });
});
