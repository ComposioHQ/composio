import * as BunFileSystem from '@effect/platform-bun/BunFileSystem';
import * as BunPath from '@effect/platform-bun/BunPath';
import { describe, expect, test } from 'bun:test';
import { Effect, Layer } from 'effect';
import * as FileSystem from 'effect/FileSystem';
import * as Path from 'effect/Path';
import type { Row } from '../src/domain';
import { planMatrix } from '../src/plan';
import { countRows, writeReport } from '../src/report/index';
import {
  appendRow,
  blockedRow,
  excludedRow,
  latestRows,
  mergeRows,
  notRunRow,
  plannedRow,
  readRows,
  sortRows,
  staleRow,
  type RowContext,
} from '../src/rows';
import type { ScanOptions } from '../src/scan/index';
import { fixtureRows } from './fixtures/report/build';
import { UNRESOLVED_CONFIG } from './unresolved-models';

const platform = Layer.mergeAll(BunFileSystem.layer, BunPath.layer);
const BARE: ScanOptions = { credentials: [], home: null };

const CONTEXT: RowContext = {
  batchId: 'b1',
  startedAt: '2026-12-03T10:00:00.000Z',
  mode: 'replay',
  repoSha: 'abc1234',
  caseSourceHash: 'sha256:aa',
};

/** Runs against a fresh directory under the package's git-ignored cache. */
const inTempDir = <A, E>(
  use: (dir: string) => Effect.Effect<A, E, FileSystem.FileSystem | Path.Path>
): Promise<A> =>
  Effect.runPromise(
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const here = yield* path.fromFileUrl(new URL('.', import.meta.url));
      const parent = path.join(here, '..', '.cache', 'test-tmp');

      yield* fs.makeDirectory(parent, { recursive: true });
      const dir = yield* fs.makeTempDirectoryScoped({ directory: parent, prefix: 'rows-' });

      return yield* use(dir);
    }).pipe(Effect.scoped, Effect.provide(platform))
  );

describe('rows.jsonl', () => {
  test('rows round-trip, and come back in the stable order whatever order they were appended in', async () => {
    const rows = fixtureRows();
    const read = await inTempDir(dir =>
      Effect.gen(function* () {
        const path = yield* Path.Path;
        const file = path.join(dir, 'nested', 'rows.jsonl');

        yield* Effect.forEach([...rows].reverse(), row => appendRow(file, row, BARE), {
          discard: true,
        });
        return yield* readRows(file);
      })
    );

    expect(read).toEqual([...sortRows(rows)]);
    expect(read.map(row => row.rowId).slice(0, 4)).toEqual([
      'example-gmail-auth__staging__example-ts__no-model__t1',
      'first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1',
      'hn-research__staging__sdk-typescript__haiku-5.5__t1',
      'hn-research__staging__sdk-typescript__haiku-5.5__t2',
    ]);
  });

  test('a malformed line fails the read and names the line', async () => {
    const [first, second] = fixtureRows();
    const error = await inTempDir(dir =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const file = path.join(dir, 'rows.jsonl');

        if (first === undefined || second === undefined)
          return yield* Effect.die('fixture too small');

        yield* appendRow(file, first, BARE);
        yield* fs.writeFileString(file, '{"rowId":"x","status":"passed"}\n', { flag: 'a' });
        yield* appendRow(file, second, BARE);
        return yield* Effect.flip(readRows(file));
      })
    );

    expect(error._tag).toBe('first-task/RowsError');
    expect(error.line).toBe(2);
    expect(error.message).toContain('rows.jsonl:2 is not a valid row');
  });

  test('a line that is not JSON names the line too, and a missing file is an error', async () => {
    const errors = await inTempDir(dir =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const file = path.join(dir, 'rows.jsonl');

        yield* fs.writeFileString(file, '\n{not json\n');
        return {
          malformed: yield* Effect.flip(readRows(file)),
          missing: yield* Effect.flip(readRows(path.join(dir, 'absent.jsonl'))),
        };
      })
    );

    expect(errors.malformed.line).toBe(2);
    expect(errors.missing.line).toBeNull();
    expect(errors.missing.message).toContain('cannot read');
  });

  test('a row is scrubbed before it is written', async () => {
    const [row] = fixtureRows();
    const secret = 'sk-' + 'ant-' + 'q7'.repeat(20);
    const read = await inTempDir(dir =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const file = path.join(dir, 'rows.jsonl');

        if (row === undefined) return yield* Effect.die('fixture too small');

        yield* appendRow(
          file,
          { ...row, artifacts: { note: 'ran as someone@example.com with ' + secret } },
          BARE
        );
        return { text: yield* fs.readFileString(file), rows: yield* readRows(file) };
      })
    );

    expect(read.text).not.toContain(secret);
    expect(read.rows[0]?.artifacts).toEqual({
      note: 'ran as <redacted:email> with <redacted:anthropic-key>',
    });
  });

  test('latestRows keeps the newest row of each row ID', () => {
    const [first, second] = fixtureRows();

    if (first === undefined || second === undefined) throw new Error('fixture too small');

    const rerun = { ...first, batchId: 'later' };

    expect(latestRows([first, second, rerun])).toEqual([second, rerun]);
  });
});

describe('rows for variants that did not execute', () => {
  // The live config resolves every model, so the blocked variant comes from a config that does not.
  const plan = planMatrix([{ id: 'hn-research', split: 'dev', needsModel: true }], {
    config: UNRESOLVED_CONFIG,
  });
  const runnable = plan.variants.find(variant => variant.blocked === null);
  const blocked = plan.variants.find(variant => variant.model?.label === 'kimi-3.1');

  if (runnable === undefined || blocked === undefined)
    throw new Error('the plan lacks the variants');

  test('a variant the plan blocks becomes a blocked row with the plan reason', () => {
    const row = plannedRow(blocked, CONTEXT);

    expect(row).toMatchObject({
      rowId: blocked.rowId,
      status: 'blocked',
      blocked: { reason: 'model-ambiguous' },
      model: { label: 'kimi-3.1', provider: 'openrouter', advertisedId: null, observedId: null },
      case: { id: 'hn-research', split: 'dev', sourceHash: 'sha256:aa' },
      dependencies: { model: 'none', backend: 'none', judge: 'none' },
      cost: { amount: null, basis: 'none' },
      traceRef: null,
      rerun:
        'cd ts/e2e-tests/first-task && bun run src/bin.ts run --row ' +
        blocked.rowId +
        ' --mode replay',
    });
  });

  test('a runnable variant starts as not-run, and can be blocked, stale or excluded with a reason', () => {
    expect(plannedRow(runnable, CONTEXT).status).toBe('not-run');
    expect(notRunRow(runnable, CONTEXT).blocked).toBeNull();
    const noRecording = blockedRow(runnable, CONTEXT, {
      reason: 'no-recording',
      detail: 'no bundle for this row',
      evidence: 'fixtures/' + runnable.rowId + '/manifest.json is absent',
    });

    expect(noRecording).toMatchObject({ status: 'blocked', blocked: { reason: 'no-recording' } });
    expect(staleRow(runnable, CONTEXT, ['a', 'b'])).toMatchObject({
      status: 'stale',
      statusDetail: 'a; b',
    });
    expect(excludedRow(runnable, CONTEXT, 'auth-only')).toMatchObject({
      status: 'excluded',
      statusDetail: 'auth-only',
    });
  });
});

describe('one report from several batches', () => {
  const [first] = fixtureRows();

  if (first === undefined) throw new Error('fixture too small');

  const at = (row: Row, batchId: string, startedAt: string, status = row.status): Row => ({
    ...row,
    batchId,
    startedAt,
    status,
  });

  /** A row as the examples runner writes it: its own surface, case ID, model label and rerun. */
  const example: Row = {
    ...first,
    rowId:
      'example.program.typescript.anthropic-index__staging__example-typescript__as-published__t1',
    batchId: 'examples-2026-12-03T17-07-39-256Z',
    startedAt: '2026-12-03T17:07:39.257Z',
    case: {
      id: 'example.program.typescript.anthropic-index',
      split: 'diagnostic',
      sourceHash: 'h',
    },
    surface: { kind: 'example', language: 'typescript' },
    model: {
      label: 'as-published',
      provider: 'anthropic',
      requestedId: 'claude-sonnet-5',
      advertisedId: null,
      observedId: 'claude-sonnet-5',
    },
    cost: { amount: null, currency: 'USD', basis: 'none' },
    traceRef: 'examples/program.typescript.anthropic-index/backend-exchanges.json',
    rerun: 'bun run src/examples/cli.ts run --only program.typescript.anthropic-index',
  };

  test('the row that started last speaks for its row ID, whatever order the batches are given in', () => {
    const full = at(first, 'full', '2026-12-03T10:00:00.000Z', 'failed');
    const rerun = at(first, 'scoped-rerun', '2026-12-03T12:00:00.000Z', 'passed');

    for (const batches of [
      [[full], [rerun]],
      [[rerun], [full]],
    ]) {
      const merged = mergeRows(batches);

      expect(merged).toHaveLength(1);
      expect(merged[0]).toMatchObject({ batchId: 'scoped-rerun', status: 'passed' });
    }

    // Two rows that started together: the batch given later wins.
    expect(mergeRows([[full], [at(first, 'same-time', full.startedAt)]])[0]?.batchId).toBe(
      'same-time'
    );
  });

  test('SDK, host and example rows from separate jobs make one reconciled report', async () => {
    const sdkAndHosts = fixtureRows();
    const merged = mergeRows([sdkAndHosts, [example]]);

    expect(merged).toHaveLength(sdkAndHosts.length + 1);
    const markdown = await inTempDir(dir =>
      Effect.gen(function* () {
        const path = yield* Path.Path;

        return yield* writeReport(
          path.join(dir, 'merged', 'matrix.md'),
          { rows: merged, title: 'merged' },
          BARE
        );
      })
    );

    expect(markdown).toContain(
      '- Batch: \u00602026-12-03-fixture\u0060, \u0060examples-2026-12-03T17-07-39-256Z\u0060'
    );
    expect(markdown).toContain('| Model | Example typescript |');
    expect(markdown).toContain('- Rerun: \u0060' + example.rerun + '\u0060');
    expect(countRows(merged).planned).toBe(sdkAndHosts.length + 1);
    // The example's model reported no cost: its figure is unknown, and nobody else's changes.
    expect(markdown).toContain(
      '| \u0060example.program.typescript.anthropic-index\u0060 | example-typescript | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |'
    );
  });

  test('an example row survives the rows.jsonl round trip it is merged from', async () => {
    const read = await inTempDir(dir =>
      Effect.gen(function* () {
        const path = yield* Path.Path;
        const file = path.join(dir, 'examples', 'rows.jsonl');

        yield* appendRow(file, example, BARE);
        return yield* readRows(file);
      })
    );

    expect(read).toEqual([example]);
  });
});
