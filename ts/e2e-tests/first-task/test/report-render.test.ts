import * as BunFileSystem from '@effect/platform-bun/BunFileSystem';
import * as BunPath from '@effect/platform-bun/BunPath';
import { describe, expect, test } from 'bun:test';
import { Effect, Layer } from 'effect';
import * as FileSystem from 'effect/FileSystem';
import * as Path from 'effect/Path';
import type { Row } from '../src/domain';
import {
  bySurface,
  caseCosts,
  countRows,
  dependencyTallies,
  funnelOf,
  median,
  passAtK,
  passHatK,
  renderReport,
  rowAnchor,
  trialGroups,
  ungradedSpend,
  wilson,
  writeReport,
} from '../src/report/index';
import { readRows } from '../src/rows';
import { fixtureRows } from './fixtures/report/build';

const platform = Layer.mergeAll(BunFileSystem.layer, BunPath.layer);

const fixture = (name: string) =>
  Effect.gen(function* () {
    const path = yield* Path.Path;

    return path.join(yield* path.fromFileUrl(new URL('./fixtures/report/', import.meta.url)), name);
  });

const load = (): Promise<{ rows: ReadonlyArray<Row>; expected: string }> =>
  Effect.runPromise(
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;

      return {
        rows: yield* readRows(yield* fixture('rows.jsonl')),
        expected: yield* fs.readFileString(yield* fixture('expected.md')),
      };
    }).pipe(Effect.provide(platform))
  );

const render = (rows: ReadonlyArray<Row>, plannedRowIds?: ReadonlyArray<string>): Promise<string> =>
  Effect.runPromise(renderReport({ rows, plannedRowIds }));

describe('the report rendered from rows.jsonl', () => {
  test('the fixture holds every status', async () => {
    const { rows } = await load();

    expect(new Set(rows.map(row => row.status))).toEqual(
      new Set(['passed', 'failed', 'blocked', 'excluded', 'stale', 'not-run'])
    );
    expect(rows).toHaveLength(fixtureRows().length);
  });

  test('the Markdown matches the committed report', async () => {
    const { rows, expected } = await load();

    expect(await render(rows)).toBe(expected);
  });

  test('the output does not depend on the order of the rows, or on when it is rendered', async () => {
    const { rows, expected } = await load();

    expect(await render([...rows].reverse())).toBe(expected);
    expect(
      await render(
        rows,
        rows.map(row => row.rowId)
      )
    ).toBe(expected);
  });

  test('the counts reconcile', async () => {
    const { rows } = await load();
    const counts = countRows(rows);

    expect(counts).toEqual({
      planned: 14,
      executed: 6,
      passed: 4,
      failed: 2,
      observed: 1,
      excluded: 1,
      blocked: 3,
      stale: 1,
      notRun: 2,
    });
    expect(
      counts.passed +
        counts.failed +
        counts.observed +
        counts.excluded +
        counts.blocked +
        counts.stale +
        counts.notRun
    ).toBe(counts.planned);
    expect(counts.executed).toBe(counts.passed + counts.failed);
    const markdown = await render(rows);

    expect(markdown).toContain('| 14 | 6 | 4 | 2 | 1 | 1 | 3 | 1 | 2 |');
    expect(markdown).toContain(
      'Planned 14 = passed 4 + failed 2 + observed 1 + excluded 1 + blocked 3 + stale 1 + not run 2. Executed 6 = passed 4 + failed 2.'
    );
  });

  test('rows that do not account for the plan fail the report', async () => {
    const { rows } = await load();
    const ids = rows.map(row => row.rowId);
    const missing = await Effect.runPromise(
      Effect.flip(
        renderReport({ rows, plannedRowIds: [...ids, 'planned__but__never__written__t1'] })
      )
    );

    expect(missing._tag).toBe('first-task/ReportError');
    expect(missing.problems).toEqual([
      'planned is 15 and the statuses sum to 14',
      'planned row planned__but__never__written__t1 has no row',
    ]);
    const unplanned = await Effect.runPromise(
      Effect.flip(renderReport({ rows, plannedRowIds: ids.slice(1) }))
    );

    expect(unplanned.problems).toContain('row ' + ids[0] + ' is not in the plan');
    const first = rows[0];

    if (first === undefined) throw new Error('fixture too small');

    const duplicated = await Effect.runPromise(
      Effect.flip(renderReport({ rows: [...rows, first] }))
    );

    expect(duplicated.problems).toEqual(['row ' + first.rowId + ' appears more than once']);
  });

  test('every row has an appendix entry with its rerun command, and every trace is linked', async () => {
    const { rows } = await load();
    const markdown = await render(rows);

    for (const row of rows) {
      expect(markdown).toContain('<a id="' + rowAnchor(row.rowId) + '"></a>');
      expect(markdown).toContain('(#' + rowAnchor(row.rowId) + ')');
      expect(markdown).toContain('- Rerun: \u0060' + row.rerun + '\u0060');

      if (row.traceRef !== null) expect(markdown).toContain('](' + row.traceRef + ')');
    }
  });

  test('every blocked row is listed with its exact reason and evidence', async () => {
    const { rows } = await load();
    const section = (await render(rows)).split('## Blocked rows')[1]?.split('\n## ')[0] ?? '';
    const blocked = rows.filter(row => row.status === 'blocked');

    expect(blocked).toHaveLength(3);

    for (const row of blocked) {
      expect(section).toContain(row.rowId);
      expect(section).toContain('\u0060' + row.blocked?.reason + '\u0060');
      expect(section).toContain(row.blocked?.evidence ?? 'unreachable');
    }
  });

  test('first-attempt passes are counted apart from passes after recovery', async () => {
    const { rows } = await load();
    const typescript = bySurface(rows).find(stats => stats.surface === 'sdk-typescript');

    expect(typescript).toMatchObject({
      executed: 3,
      passed: 2,
      firstAttempt: 1,
      recovered: 1,
      failed: 1,
    });
    const markdown = await render(rows);

    expect(markdown).toContain('T1 pass, T2 pass; first attempt');
    expect(markdown).toContain('T1 pass, T2 pass; after recovery');
    expect(markdown).toContain('| sdk-typescript | 3 | 2 | 1 | 1 | 1 |');
  });

  test('cost per successful task: total cost over passes, undefined without a pass, unknown without a cost', async () => {
    const { rows } = await load();
    const surfaces = bySurface(rows);

    const of = (surface: string) => surfaces.find(stats => stats.surface === surface);

    // (0.0051 + 0.0064 + 0.0084 subject + 0.002 judge) / 2 passed rows: the failed trial's cost
    // counts, and so does what its judge cost.
    expect(of('sdk-typescript')?.costPerSuccessfulTask).toBeCloseTo(0.01095, 10);
    expect(of('sdk-typescript')?.firstAttemptMs).toEqual({ median: 8_200, samples: 1 });
    expect(of('sdk-typescript')?.toolOutputBytes).toBe(20_480);
    expect(of('host-claude-plugin')).toMatchObject({ passed: 0, costPerSuccessfulTask: null });
    expect(of('sdk-python-sync')).toMatchObject({
      passed: 1,
      rowsWithoutCost: 1,
      costPerSuccessfulTask: null,
    });
    const markdown = await render(rows);

    expect(markdown).toContain('undefined (no row passed)');
    expect(markdown).toContain('unknown (1 row without a cost)');
  });

  test('a surface cost holds the known judge spend of a row whose subject cost is unknown', async () => {
    const { rows } = await load();
    const priced = rows.find(row => row.status === 'passed' && row.model !== null);

    expect(priced).toBeDefined();

    if (priced === undefined) return;

    const full: Row = {
      ...priced,
      rowId: 'full',
      cost: { ...priced.cost, amount: 1 },
      artifacts: {},
    };
    const unpriced: Row = {
      ...priced,
      rowId: 'unpriced',
      cost: { ...priced.cost, amount: null },
      artifacts: { judgeCostUsd: '0.200000' },
    };
    const [surface] = bySurface([full, unpriced]);

    expect(surface?.knownCost).toBeCloseTo(1.2, 10);
    // The subject cost of one row is missing, so the cost per success stays unknown.
    expect(surface).toMatchObject({ rowsWithoutCost: 1, costPerSuccessfulTask: null });
    // The surface subtotal is the sum the case breakdown shows for the same rows.
    const [byCase] = caseCosts([full, unpriced], 'surface');

    expect(surface?.knownCost).toBeCloseTo(
      (byCase?.subjectCost ?? 0) + (byCase?.judgeCost ?? 0),
      10
    );
    expect(await render([full, unpriced])).toContain('at least USD 1.2000 (1 row without a cost)');
  });

  test('the funnel has a denominator at every step', async () => {
    const { rows } = await load();

    expect(funnelOf(rows).map(step => [step.key, step.passed, step.reached])).toEqual([
      ['setup', 6, 6],
      ['discovery', 4, 5],
      ['correctTool', 5, 5],
      ['execution', 5, 5],
      ['groundedAnswer', 3, 4],
    ]);
    expect(await render(rows)).toContain('| All | 6 | 6/6 | 4/5 | 5/5 | 5/5 | 3/4 |');
  });

  test('the batch states which dependencies were real', async () => {
    const { rows } = await load();

    expect(dependencyTallies(rows).map(tally => [tally.dependency, tally.real])).toEqual([
      ['model', 'all'],
      ['backend', 'all'],
      ['judge', 'all'],
    ]);
    const replayed = rows.map(row =>
      row.status === 'failed'
        ? {
            ...row,
            dependencies: { model: 'replayed', backend: 'recorded', judge: 'none' } as const,
          }
        : row
    );

    expect(dependencyTallies(replayed)).toEqual([
      { dependency: 'model', kinds: { real: 3, replayed: 3, none: 1 }, real: 'some' },
      { dependency: 'backend', kinds: { real: 4, recorded: 3 }, real: 'some' },
      { dependency: 'judge', kinds: { real: 3, none: 4 }, real: 'all' },
    ]);
    expect(await render(replayed)).toContain(
      '| model | none 1, real 3, replayed 3 | real in some executed rows and a stand-in in others |'
    );
  });

  test('writeReport writes the rendered text', async () => {
    const { rows, expected } = await load();
    const written = await Effect.runPromise(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const here = yield* path.fromFileUrl(new URL('.', import.meta.url));
        const parent = path.join(here, '..', '.cache', 'test-tmp');

        yield* fs.makeDirectory(parent, { recursive: true });
        const dir = yield* fs.makeTempDirectoryScoped({ directory: parent, prefix: 'report-' });
        const file = path.join(dir, 'batch', 'report.md');

        yield* writeReport(file, { rows }, { credentials: [], home: null });
        return yield* fs.readFileString(file);
      }).pipe(Effect.scoped, Effect.provide(platform))
    );

    expect(written).toBe(expected);
  });
});

describe('what a reader could not tell from the matrix before', () => {
  const section = (markdown: string, title: string): string =>
    markdown.split('## ' + title)[1]?.split('\n## ')[0] ?? '';

  test('an observation-only row is observed: outside pass and fail, with its own label', async () => {
    const { rows } = await load();
    const observed = rows.find(row => row.case.id === 'first-run-without-login');

    // The grader's verdict stays on the row; the report does not count it as a failure.
    expect(observed?.status).toBe('failed');
    expect(countRows(rows)).toMatchObject({ failed: 2, observed: 1 });
    const host = bySurface(rows).find(stats => stats.surface === 'host-claude-plugin');

    // One graded row on this surface (hn-research); the observation adds no failure to it.
    expect(host).toMatchObject({ executed: 1, failed: 1 });
    const markdown = await render(rows);

    expect(markdown).toContain('[observed: T1 fail](traces/first-run-without-login');
    expect(markdown).toContain('- Status: observed (outside the pass and fail counts');
    expect(section(markdown, 'Observations')).toContain(
      'T1 \u0060host-invoked-composio\u0060 no, T1 \u0060no-direct-web-fetch\u0060 no'
    );
    expect(section(markdown, 'Defects')).not.toContain('first-run-without-login');
    // With no observation-only case configured, the same row is an ordinary failure.
    expect(countRows(rows, rows.length, new Set())).toMatchObject({ failed: 3, observed: 0 });
  });

  test('a row that was not run says why, and a runner crash is named as one', async () => {
    const { rows } = await load();
    const other = section(await render(rows), 'Stale, excluded and not-run rows');

    expect(other).toContain(
      '| not-run | the runner itself failed on this variant: Error: scripted defect |'
    );
    expect(other).toContain('| not-run | planned and never started |');
    expect(other).toContain('Runner failures: 1 row was not run because the suite itself failed');
    expect(other).toContain('host-codex-no-plugin__gpt-6.2-sol__t1');
  });

  test('each matrix names what its surfaces exercised, and so does each row', async () => {
    const { rows } = await load();
    const markdown = await render(rows);
    const matrix = section(markdown, 'Matrix');

    expect(matrix).toContain(
      '- SDK typescript: SDK \u0060@composio/core\u0060 0.33.0 (published) on node 24.22.3'
    );
    // The checkout and the published release are told apart in the legend.
    expect(matrix).toContain(
      '- SDK python-async: SDK \u0060composio\u0060 0.35.1 (checkout) on python 3.12'
    );
    expect(matrix).toContain(
      '- Claude Code (plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode \u0060dontAsk + allowedTools=Bash\u0060; plugin \u0060composio@composio\u0060 0.2.4 installed, loaded in the session'
    );
    expect(matrix).toContain('- Pi (skills): no row of this surface recorded what it exercised');

    for (const row of rows) {
      const entry = markdown.split('<a id="' + rowAnchor(row.rowId) + '"></a>')[1] ?? '';

      expect(entry.split('<a id=')[0]).toContain('- Artifacts: ');
    }

    expect(markdown).toContain(
      '- Artifacts: SDK \u0060composio\u0060 0.35.1 (checkout) on python 3.12'
    );
  });

  test('cost per successful task is per case, counts the judge, and prices a model-less row at zero', async () => {
    const { rows } = await load();
    const bySurfaceCosts = caseCosts(rows, 'surface');

    const cost = (caseId: string, key: string) =>
      bySurfaceCosts.find(entry => entry.caseId === caseId && entry.key === key);

    expect(cost('seed-hn-8863', 'sdk-python-async')).toMatchObject({
      executed: 1,
      passed: 1,
      subjectCost: 0,
      rowsWithoutCost: 0,
      costPerSuccessfulTask: 0,
    });
    expect(cost('hn-research', 'sdk-typescript')).toMatchObject({ executed: 3, passed: 2 });
    expect(cost('hn-research', 'sdk-typescript')?.judgeCost).toBeCloseTo(0.002, 10);
    expect(cost('hn-research', 'sdk-typescript')?.costPerSuccessfulTask).toBeCloseTo(0.01095, 10);
    // The observation is in no cost-per-success figure.
    expect(cost('first-run-without-login', 'host-claude-plugin')).toBeUndefined();
    const haiku = caseCosts(rows, 'model').find(
      entry => entry.caseId === 'hn-research' && entry.key === 'haiku-5.5'
    );

    // Three SDK trials and the failed host row, over the two passes.
    expect(haiku).toMatchObject({ executed: 4, passed: 2 });
    expect(haiku?.costPerSuccessfulTask).toBeCloseTo((0.0199 + 0.0331 + 0.002) / 2, 10);

    const markdown = await render(rows);
    const costs = section(markdown, 'Cost per successful task');

    expect(costs).toContain('The judge is included');
    expect(costs).toContain(
      '| \u0060seed-hn-8863\u0060 | sdk-python-async | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |'
    );
    expect(costs).toContain(
      '| \u0060hn-research\u0060 | sdk-typescript | 3 | 2 | USD 0.0199 | USD 0.0020 | USD 0.0110 |'
    );
    expect(markdown).toContain('- Cost: USD 0.0000 subject (no-model) = USD 0.0000');
    expect(markdown).toContain(
      '- Cost: USD 0.0064 subject (price-table) + USD 0.0020 judge = USD 0.0084'
    );
  });

  test('a row written before model-less rows had a cost still counts as zero, not as unknown', async () => {
    const { rows } = await load();
    const legacy = rows.map(row =>
      row.case.id === 'seed-hn-8863'
        ? { ...row, cost: { amount: null, currency: 'USD', basis: 'none' } as const }
        : row
    );
    const seed = caseCosts(legacy, 'surface').find(entry => entry.caseId === 'seed-hn-8863');

    expect(seed).toMatchObject({ rowsWithoutCost: 0, costPerSuccessfulTask: 0 });
    expect(bySurface(legacy).find(stats => stats.surface === 'sdk-python-async')).toMatchObject({
      rowsWithoutCost: 0,
      costPerSuccessfulTask: 0,
    });
  });

  test('what a blocked row spent after it had started is listed apart', async () => {
    const { rows } = await load();

    expect(ungradedSpend(rows).map(entry => [entry.row.rowId, entry.spend])).toEqual([
      ['first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1', 0.0029],
      ['hn-research__staging__host-agy-skills__gemini-4-neon__t1', 0.0123],
    ]);
    const costs = section(await render(rows), 'Cost per successful task');

    expect(costs).toContain('| blocked (\u0060provider-timeout\u0060) | USD 0.0123 | USD 0.0000 |');
  });

  test('the shared task comes first in the cost tables', async () => {
    const { rows } = await load();
    const shared = rows
      .filter(row => row.case.id === 'hn-research' && row.surface.kind === 'sdk')
      .map(row => ({
        ...row,
        rowId: row.rowId.replace('hn-research', 'migration-decision'),
        case: { ...row.case, id: 'migration-decision' },
      }));
    const all = [...rows, ...shared];

    expect(caseCosts(all, 'surface')[0]?.caseId).toBe('migration-decision');
    expect(caseCosts(all, 'model')[0]?.caseId).toBe('migration-decision');
    expect(section(await render(all), 'Cost per successful task')).toContain(
      '| \u0060migration-decision\u0060 (shared task) | sdk-typescript |'
    );
  });
});

describe('repeated trials', () => {
  test('a three-trial variant: at least one success is not success on every trial', async () => {
    const { rows } = await load();
    const group = trialGroups(rows).find(candidate => candidate.n === 3);

    expect(group).toMatchObject({
      caseId: 'hn-research',
      surface: 'sdk-typescript',
      model: 'haiku-5.5',
      n: 3,
      passes: 2,
      atLeastOnce: 1,
      everyTrial: 0,
    });
    expect(group?.interval.low).toBeCloseTo(0.2077, 4);
    expect(group?.interval.high).toBeCloseTo(0.9385, 4);
    expect(await render(rows)).toContain(
      '| \u0060hn-research\u0060 | sdk-typescript | haiku-5.5 | 3 | 2 | 67% | 21% to 94% | yes | no |'
    );
  });

  test('blocked and unstarted trials are not samples', async () => {
    const { rows } = await load();
    const blocked = trialGroups(rows).find(group => group.model === 'kimi-3.1');

    expect(blocked).toMatchObject({ n: 0, passes: 0, atLeastOnce: null, everyTrial: null });
  });

  test('pass@k and pass^k over c passes in n trials', () => {
    // 2 passes in 3 trials. Any 2 of them: the one failing pair-free draw does not exist, so pass@2 = 1;
    // only 1 of the 3 pairs is all-pass, so pass^2 = 1/3.
    expect(passAtK(3, 2, 1)).toBeCloseTo(2 / 3, 12);
    expect(passHatK(3, 2, 1)).toBeCloseTo(2 / 3, 12);
    expect(passAtK(3, 2, 2)).toBe(1);
    expect(passHatK(3, 2, 2)).toBeCloseTo(1 / 3, 12);
    expect(passAtK(3, 2, 3)).toBe(1);
    expect(passHatK(3, 2, 3)).toBe(0);
    expect(passAtK(5, 0, 5)).toBe(0);
    expect(passHatK(5, 5, 5)).toBe(1);
    expect(() => passAtK(3, 4, 1)).toThrow(RangeError);
    expect(() => passHatK(3, 1, 4)).toThrow(RangeError);
  });

  test('the Wilson interval', () => {
    // z = 1.96. For 2/3: centre 0.573082, half-width 0.365427.
    expect(wilson(2, 3).low).toBeCloseTo(0.207655, 5);
    expect(wilson(2, 3).high).toBeCloseTo(0.938509, 5);
    // One pass in one trial still leaves the rate anywhere from 21% up.
    expect(wilson(1, 1).low).toBeCloseTo(0.206543, 5);
    expect(wilson(1, 1).high).toBe(1);
    expect(wilson(0, 10).low).toBe(0);
    // With no pass the upper bound is z² / (n + z²) = 3.8416 / 13.8416.
    expect(wilson(0, 10).high).toBeCloseTo(0.27754, 5);
    expect(wilson(50, 100).low).toBeCloseTo(0.403832, 5);
    expect(wilson(50, 100).high).toBeCloseTo(0.596168, 5);
    expect(wilson(0, 0)).toEqual({ low: 0, high: 1 });
  });

  test('with one trial per variant the report says that n=1 supports no reliability claim', async () => {
    const { rows } = await load();
    const single = rows.filter(row => row.trial === 1);
    const markdown = await render(single);
    const section = markdown.split('## Repeated trials')[1]?.split('\n## ')[0] ?? '';

    expect(section).toContain('n=1 supports no reliability claim');
    expect(section).not.toContain('| Case |');
  });

  test('median', () => {
    expect(median([])).toBeNull();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([1, Infinity, 3, NaN])).toBe(2);
    expect(median([Infinity, NaN])).toBeNull();
  });
});
