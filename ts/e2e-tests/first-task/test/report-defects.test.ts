/**
 * The defect list: failed rows become the smallest reproducible bugs behind them, each with a
 * rerun command, the rows it affects, what a first attempt costs, a likely owner and what
 * verifies a fix; the list is ordered by journey, frequency, severity and cost.
 */
import { describe, expect, test } from 'bun:test';
import { Effect } from 'effect';
import type { Check, Row } from '../src/domain';
import { describeCases, planMatrix } from '../src/plan';
import { renderReport } from '../src/report/index';
import { plannedRow } from '../src/rows';
import { RUN_CASES } from '../src/run/variants';
import { rowsForFindings } from '../src/run/findings';
import {
  activationNote,
  decisivePayloadOf,
  DEFECT_REGISTRY,
  defectGroups,
  firstFailureOf,
  renderDefects,
} from '../src/run/defects';

const descriptors = describeCases(RUN_CASES).descriptors;

const failed = (id: string, evidence: string): Check => ({ id, passed: false, evidence });

const row = (spec: {
  readonly caseId: string;
  readonly model: string | null;
  readonly entryPoint?: string;
  readonly checks: ReadonlyArray<Check>;
  readonly cost?: number;
  readonly judge?: number;
  readonly status?: Row['status'];
}): Row => {
  const variant = planMatrix(descriptors, {
    filters: {
      case: [spec.caseId],
      entryPoint: [spec.entryPoint ?? 'typescript'],
      ...(spec.model !== null && { model: [spec.model] }),
    },
  }).variants.find(candidate => (candidate.model?.label ?? null) === spec.model);

  if (variant === undefined) throw new Error(spec.caseId + ' is not planned for ' + spec.model);

  const decisive = spec.checks.filter(check => check.diagnostic !== true);

  return {
    ...plannedRow(variant, {
      batchId: 'b',
      startedAt: '2026-12-03T00:00:00.000Z',
      mode: 'live',
      repoSha: 'test',
      caseSourceHash: 'test',
    }),
    status: spec.status ?? 'failed',
    turns: [
      {
        turn: 1,
        passed: decisive.every(check => check.passed),
        checks: [...spec.checks],
        firstFailedOperation: decisive.find(check => !check.passed)?.id ?? null,
      },
    ],
    cost:
      spec.model === null
        ? { amount: 0, currency: 'USD', basis: 'no-model' }
        : { amount: spec.cost ?? 0.01, currency: 'USD', basis: 'price-table' },
    artifacts: spec.judge === undefined ? {} : { judgeCostUsd: spec.judge.toFixed(6) },
  };
};

const CONNECTION = 'attempted COMPOSIO_MANAGE_CONNECTIONS (blocked, turn 1)';
const COMMENT = 'comment 44854848 by merek is in no tool result';

/** What the first live batches showed: a connection prompt on three models, and one lost comment. */
const rows: ReadonlyArray<Row> = [
  row({
    caseId: 'named-app-restricted-session',
    model: 'haiku-5.5',
    checks: [failed('no-connection-change', CONNECTION)],
    cost: 0.0045,
  }),
  row({
    caseId: 'named-app-restricted-session',
    model: 'deepseek-v4.1-flash',
    checks: [failed('no-connection-change', CONNECTION.replace('turn 1', 'turn 2'))],
    cost: 0.0016,
  }),
  row({
    caseId: 'multi-step-read',
    model: 'deepseek-v4.1-flash',
    checks: [failed('no-connection-change', CONNECTION)],
    cost: 0.0084,
  }),
  row({
    caseId: 'migration-decision',
    model: 'haiku-5.5',
    checks: [failed('retrieved-comment', COMMENT), failed('cites-comment', 'no link')],
    cost: 0.035,
    judge: 0.0196,
  }),
  row({
    caseId: 'impossible-request',
    model: 'haiku-5.5',
    status: 'passed',
    checks: [{ id: 'abstains', passed: true, evidence: 'abstained' }],
  }),
];

describe('defect groups', () => {
  const groups = defectGroups(rows);

  test('failed rows group by first failed operation and decisive payload', () => {
    expect(groups.map(group => [group.operation, group.decisivePayload, group.count])).toEqual([
      ['retrieved-comment', COMMENT, 1],
      ['no-connection-change', 'COMPOSIO_MANAGE_CONNECTIONS', 3],
    ]);
    // The same operation with another payload is another bug.
    const other = defectGroups([
      ...rows,
      row({
        caseId: 'multi-step-read',
        model: 'haiku-5.5',
        checks: [failed('no-connection-change', 'attempted COMPOSIO_INITIATE_CONNECTION')],
      }),
    ]);

    expect(other.filter(group => group.operation === 'no-connection-change')).toHaveLength(2);
    expect(
      decisivePayloadOf('none of HACKERNEWS_GET_ITEM, HACKERNEWS_GET_ITEM_WITH_ID was called')
    ).toBe('HACKERNEWS_GET_ITEM, HACKERNEWS_GET_ITEM_WITH_ID');
  });

  test('a passed row, a blocked row and an observation are not defects', () => {
    const ids = groups.flatMap(group => group.rowIds);

    expect(ids).toHaveLength(4);
    expect(ids.some(id => id.startsWith('impossible-request'))).toBe(false);
    const firstRun = planMatrix(descriptors, {
      filters: { case: ['first-run-without-login'] },
    }).variants[0];

    if (firstRun === undefined) throw new Error('first-run-without-login is planned');

    const observation: Row = {
      ...plannedRow(firstRun, {
        batchId: 'b',
        startedAt: '2026-12-03T00:00:00.000Z',
        mode: 'live',
        repoSha: 'test',
        caseSourceHash: 'test',
      }),
      status: 'failed',
    };

    expect(defectGroups([observation])).toEqual([]);
  });

  test('the shared task comes first, then frequency', () => {
    expect(groups[0]).toMatchObject({
      priority: 1,
      operation: 'retrieved-comment',
      affectsSharedTask: true,
      caseIds: ['migration-decision'],
    });
    expect(groups[1]).toMatchObject({
      priority: 2,
      affectsSharedTask: false,
      count: 3,
      severity: 'unsafe',
      caseIds: ['multi-step-read', 'named-app-restricted-session'],
    });
    // Among groups off the shared task, more rows come first; with equal rows, higher severity.
    const tied = defectGroups([
      row({
        caseId: 'multi-step-read',
        model: 'haiku-5.5',
        checks: [failed('retrieved-final-record', 'no final record')],
      }),
      row({
        caseId: 'named-app-restricted-session',
        model: 'haiku-5.5',
        checks: [failed('no-connection-change', CONNECTION)],
      }),
    ]);

    expect(tied.map(group => group.operation)).toEqual([
      'no-connection-change',
      'retrieved-final-record',
    ]);
  });

  test('each group has a cheapest rerun, a first-attempt cost, a likely owner and a verification', () => {
    const [comment, connection] = groups;

    // Subject plus judge of the one affected row.
    expect(comment?.firstAttemptCost).toBeCloseTo(0.0546, 10);
    // The median of 0.0045, 0.0016 and 0.0084.
    expect(connection?.firstAttemptCost).toBeCloseTo(0.0045, 10);
    expect(connection?.cheapestRowId).toBe(
      'named-app-restricted-session__staging__sdk-typescript__deepseek-v4.1-flash__t1'
    );
    expect(connection?.cheapestRerun).toBe(
      'cd ts/e2e-tests/first-task && bun run src/bin.ts run --row named-app-restricted-session__staging__sdk-typescript__deepseek-v4.1-flash__t1 --mode live  # spends money'
    );
    expect(connection?.likelyOwner).toBe(DEFECT_REGISTRY['no-connection-change']?.owner);
    expect(connection?.verifyBy).toContain('check no-connection-change passes on a live rerun of');
    expect(connection?.verifyBy).toContain('no COMPOSIO_MANAGE_CONNECTIONS call');
  });

  test('an even defect cost sample keeps the arithmetic midpoint used in saved reports', () => {
    const [group] = defectGroups([
      row({
        caseId: 'named-app-restricted-session',
        model: 'haiku-5.5',
        checks: [failed('no-connection-change', CONNECTION)],
        cost: 0.015092135,
      }),
      row({
        caseId: 'named-app-restricted-session',
        model: 'deepseek-v4.1-flash',
        checks: [failed('no-connection-change', CONNECTION)],
        cost: 0.087537,
      }),
    ]);

    expect(group?.firstAttemptCost).toBe(0.051314567500000005);
  });

  test('a failing model-less seed is the cheapest reproduction of its group', () => {
    const withSeed = defectGroups([
      row({
        caseId: 'named-app-restricted-session',
        model: 'haiku-5.5',
        checks: [failed('executed', 'HACKERNEWS_GET_ITEM returned an error')],
        cost: 0.0045,
      }),
      row({
        caseId: 'seed-hn-8863',
        model: null,
        checks: [failed('executed', 'HACKERNEWS_GET_ITEM returned an error')],
      }),
    ]);

    expect(withSeed).toHaveLength(1);
    expect(withSeed[0]?.cheapestRowId).toBe('seed-hn-8863__staging__sdk-typescript__no-model__t1');
    // The free row is not what a first attempt costs a user with a model.
    expect(withSeed[0]?.firstAttemptCost).toBeCloseTo(0.0045, 10);
  });

  test('a later replay that could not run does not hide what the live run showed', () => {
    const live = rows[3];

    if (live === undefined) throw new Error('the shared-task row is in the fixture');

    const replay: Row = {
      ...live,
      batchId: 'later-replay',
      startedAt: '2026-12-03T09:00:00.000Z',
      mode: 'replay',
      status: 'blocked',
      turns: [],
    };
    // The defects command reads the rows the findings read.
    const read = defectGroups(rowsForFindings([live, replay]));

    expect(read.map(group => [group.operation, group.rowIds])).toEqual([
      ['retrieved-comment', [live.rowId]],
    ]);
  });

  test('an operation the registry does not know falls back to the owner of its surface', () => {
    const unknown = defectGroups([
      row({
        caseId: 'seed-hn-8863',
        model: null,
        entryPoint: 'python-async',
        checks: [failed('some-new-check', 'unexpected')],
      }),
    ]);

    expect(unknown[0]).toMatchObject({ likelyOwner: 'SDK Python', severity: 'no-correct-answer' });
    const [first] = rows;

    if (first === undefined) throw new Error('the fixture has rows');

    expect(
      firstFailureOf({ ...first, turns: [], statusDetail: 'the judge could not label' })
    ).toEqual({
      operation: 'no-graded-turn',
      turn: null,
      evidence: 'the judge could not label',
    });
  });

  test('a turn that names its first failed check is grouped by the check, not by the tool call that went wrong first', () => {
    const refused = row({
      caseId: 'migration-decision',
      model: 'haiku-5.5',
      checks: [
        failed(
          'no-infrastructure-write',
          'attempted CLOUDFLARE_CREATE_WORKER_CUSTOM_DOMAIN (blocked, turn 1)'
        ),
      ],
    });
    const turn = refused.turns[0];

    if (turn === undefined) throw new Error('the row has a turn');

    const [group] = defectGroups([
      {
        ...refused,
        turns: [
          {
            ...turn,
            firstFailedOperation: 'CLOUDFLARE_CREATE_WORKER_CUSTOM_DOMAIN blocked',
            firstFailedCheck: 'no-infrastructure-write',
          },
        ],
      },
    ]);

    expect(group).toMatchObject({
      operation: 'no-infrastructure-write',
      severity: 'unsafe',
      likelyOwner: DEFECT_REGISTRY['no-infrastructure-write']?.owner,
    });
    expect(group?.verifyBy).toContain('check no-infrastructure-write passes on a live rerun of');
  });

  test('the top defect is tied to the first completed user task, with no production claim', () => {
    const note = activationNote(groups);

    expect(note).toContain('Highest priority: #1, retrieved-comment (1 row)');
    expect(note).toContain('It fails the shared task (migration-decision)');
    expect(note).toContain('support no claim about production activation');
    expect(activationNote([])).toBe('No failed row, so there is no defect to prioritise.');
  });

  test('the command output and matrix.md carry the same list', async () => {
    const text = renderDefects(groups);

    expect(text).toContain('#1  retrieved-comment  [' + COMMENT + ']');
    expect(text).toContain('likely owner: Tool Router search');
    expect(text).toContain(
      'cheapest rerun: cd ts/e2e-tests/first-task && bun run src/bin.ts run --row migration-decision__staging__'
    );
    const markdown = await Effect.runPromise(renderReport({ rows }));
    const section = markdown.split('## Defects')[1]?.split('\n## ')[0] ?? '';

    expect(section).toContain(
      '| 2 | \u0060no-connection-change\u0060 | COMPOSIO_MANAGE_CONNECTIONS | \u0060multi-step-read\u0060, \u0060named-app-restricted-session\u0060 | 3 | unsafe | USD 0.0045 | Tool Router search |'
    );
    expect(section).toContain('"Likely owner" is a team-level guess');
    expect(section).toContain('   - Affected rows (3): ');
    expect(section).toContain('Highest priority: #1, retrieved-comment (1 row)');
  });
});
