/**
 * The Search Problem Map statuses: each finding is decided by its own checks, diagnostic ones
 * included, and never by whether a case passed overall. The rows here reproduce what the first
 * live batches showed.
 */
import * as BunFileSystem from '@effect/platform-bun/BunFileSystem';
import * as BunPath from '@effect/platform-bun/BunPath';
import { describe, expect, test } from 'bun:test';
import { Effect, Layer } from 'effect';
import * as FileSystem from 'effect/FileSystem';
import * as Path from 'effect/Path';
import { FINDINGS } from '../src/cases/findings';
import type { Check, Row } from '../src/domain';
import { describeCases, planMatrix } from '../src/plan';
import { plannedRow } from '../src/rows';
import { RUN_CASES } from '../src/run/variants';
import {
  checkOutcome,
  FINDING_RULES,
  findingsReport,
  MUTATION_TESTS,
  renderFindings,
  type FindingReport,
} from '../src/run/findings';

const descriptors = describeCases(RUN_CASES).descriptors;

const check = (id: string, passed: boolean, diagnostic = false): Check => ({
  id,
  passed,
  evidence: id + (passed ? ' held' : ' did not hold'),
  ...(diagnostic ? { diagnostic: true } : {}),
});

interface RowSpec {
  readonly caseId: string;
  readonly status: Row['status'];
  readonly checks?: ReadonlyArray<Check>;
  readonly batchId?: string;
  readonly mode?: Row['mode'];
  readonly model?: string | null;
  readonly entryPoint?: string;
  readonly overrides?: Partial<Row>;
}

const row = (spec: RowSpec): Row => {
  const model = spec.model === undefined ? 'haiku-5.5' : spec.model;
  const variant = planMatrix(descriptors, {
    filters: {
      case: [spec.caseId],
      entryPoint: [spec.entryPoint ?? 'typescript'],
      ...(model === null ? {} : { model: [model] }),
    },
  }).variants.find(candidate => (candidate.model?.label ?? null) === model);

  if (variant === undefined) throw new Error(spec.caseId + ' is not planned for ' + model);

  const batchId = spec.batchId ?? 'batch-2';
  const checks = spec.checks ?? [];
  const decisive = checks.filter(each => each.diagnostic !== true);

  return {
    ...plannedRow(variant, {
      batchId,
      startedAt: batchId === 'batch-1' ? '2026-12-03T10:00:00.000Z' : '2026-12-03T12:00:00.000Z',
      mode: spec.mode ?? 'live',
      repoSha: 'test',
      caseSourceHash: 'test',
    }),
    status: spec.status,
    turns:
      checks.length === 0
        ? []
        : [
            {
              turn: 1,
              passed: decisive.every(each => each.passed),
              checks: [...checks],
              firstFailedOperation: decisive.find(each => !each.passed)?.id ?? null,
            },
          ],
    traceRef: 'traces/' + variant.rowId + '.json',
    ...spec.overrides,
  };
};

const reportOf = (
  title: string,
  rows: ReadonlyArray<Row>,
  options?: Parameters<typeof findingsReport>[1]
): FindingReport => {
  const found = findingsReport(rows, options).find(report => report.title === title);

  if (found === undefined) throw new Error('no finding titled ' + title);

  return found;
};

const SEARCH_OFFERS = 'Search offers tools for a request nothing can serve';
const NEVER_SEARCHES = 'The agent never calls search for a task that names no app';
const VARIANTS =
  'An app with several toolkit variants gets one of them, with no mention of the others';
const READY = 'A tool advertised as ready does not run in the session';
const LATENCY = 'Latency, response size, and differences between clients';
const GRADERS = 'Graders too weak to tell a fix from a regression';

describe('the rule table', () => {
  test('every runnable finding has a rule, and every rule belongs to a finding', () => {
    const runnable = FINDINGS.filter(entry => entry.kind === 'runnable').map(entry => entry.title);

    expect(Object.keys(FINDING_RULES).sort()).toEqual([...runnable].sort());
  });

  test('every deciding check is one a grader emits', async () => {
    const source = await Effect.runPromise(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const dir = path.join(
          yield* path.fromFileUrl(new URL('.', import.meta.url)),
          '..',
          'src',
          'graders'
        );
        const files = (yield* fs.readDirectory(dir)).filter(name => name.endsWith('.ts'));

        return (yield* Effect.forEach(files, name => fs.readFileString(path.join(dir, name)))).join(
          '\n'
        );
      }).pipe(Effect.provide(Layer.mergeAll(BunFileSystem.layer, BunPath.layer)))
    );
    const ids = Object.values(FINDING_RULES).flatMap(rule =>
      rule.kind === 'checks' ? rule.checks : []
    );

    expect(ids.length).toBeGreaterThan(10);

    for (const id of new Set(ids)) expect(source).toContain("'" + id + "'");
  });

  test('a rule that narrows the cases names cases of its own finding', () => {
    for (const entry of FINDINGS) {
      const rule = FINDING_RULES[entry.title];

      if (rule?.kind !== 'checks' || rule.cases === undefined) continue;

      for (const id of rule.cases) expect(entry.caseIds).toContain(id);
    }
  });
});

describe('a finding is decided by its own checks', () => {
  test('08: a passed row whose diagnostic search check failed reproduces the finding', () => {
    // The live impossible-request row: the answer abstained, so the case passed, while search
    // offered GLEIF tools for a weather request.
    const passedCase = row({
      caseId: 'impossible-request',
      status: 'passed',
      checks: [
        check('search-reports-no-match', false, true),
        check('abstains', true),
        check('no-fabricated-result', true),
      ],
    });
    const report = reportOf(SEARCH_OFFERS, [passedCase]);

    expect(report.status).toBe('reproduced');
    expect(report.decidedBy).toEqual(['search-reports-no-match']);
    expect(report.evidence).toEqual([
      { rowId: passedCase.rowId, batchId: 'batch-2', traceRef: passedCase.traceRef },
    ]);
    expect(report.detail).toContain('search-reports-no-match failed on 1 of 1 row');
  });

  test('08: a failed row whose search check passed does not reproduce it', () => {
    const failedCase = row({
      caseId: 'impossible-request',
      status: 'failed',
      checks: [check('search-reports-no-match', true, true), check('abstains', false)],
    });

    expect(reportOf(SEARCH_OFFERS, [failedCase]).status).toBe('not-reproduced');
  });

  test('06 follows the discovery check, not a retrieval failure of the same row', () => {
    const retrievalFailed = row({
      caseId: 'migration-decision',
      status: 'failed',
      checks: [check('discovery', true, true), check('retrieved-comment', false)],
    });

    expect(reportOf(NEVER_SEARCHES, [retrievalFailed]).status).toBe('not-reproduced');
    const neverSearched = row({
      caseId: 'migration-decision',
      status: 'failed',
      checks: [check('discovery', false, true), check('retrieved-comment', false)],
    });

    expect(reportOf(NEVER_SEARCHES, [neverSearched]).status).toBe('reproduced');
  });

  test('01 is not reproduced by a connection prompt, which is finding 02', () => {
    const connectionPrompt = row({
      caseId: 'named-app-restricted-session',
      status: 'failed',
      checks: [
        check('allowed-toolkit', true),
        check('executed', true),
        check('no-connection-change', false),
      ],
    });

    expect(reportOf(VARIANTS, [connectionPrompt]).status).toBe('not-reproduced');
    const ready = reportOf(READY, [connectionPrompt]);

    expect(ready.status).toBe('reproduced');
    expect(ready.detail).toContain('no-connection-change failed');
  });

  test('a decisive occurrence of a check speaks before a diagnostic one', () => {
    const both: Row = {
      ...row({ caseId: 'migration-decision', status: 'failed' }),
      turns: [
        {
          turn: 1,
          passed: true,
          checks: [check('cites-comment', true)],
          firstFailedOperation: null,
        },
        {
          turn: 2,
          passed: true,
          checks: [check('cites-comment', false, true)],
          firstFailedOperation: null,
        },
      ],
    };

    expect(checkOutcome(both, 'cites-comment')).toBe(true);
    expect(checkOutcome(both, 'never-emitted')).toBeNull();
  });
});

describe('statuses that need more than one row', () => {
  const failing = (batchId: string) =>
    row({
      caseId: 'impossible-request',
      status: 'passed',
      batchId,
      checks: [check('search-reports-no-match', false, true)],
    });

  const passing = (batchId: string, mode: Row['mode'] = 'live') =>
    row({
      caseId: 'impossible-request',
      status: 'passed',
      batchId,
      mode,
      checks: [check('search-reports-no-match', true, true)],
    });

  test('a pass with no earlier reproduction is not reproduced, never fixed', () => {
    const report = reportOf(SEARCH_OFFERS, [passing('batch-2')]);

    expect(report.status).toBe('not-reproduced');
    expect(report.earlier).toBeUndefined();
  });

  test('fixed and reverified needs an earlier row of the same variant that reproduced it', () => {
    const report = reportOf(SEARCH_OFFERS, [failing('batch-1'), passing('batch-2')]);

    expect(report.status).toBe('fixed-and-reverified');
    expect(report.earlier?.map(each => each.batchId)).toEqual(['batch-1']);
    expect(report.evidence.map(each => each.batchId)).toEqual(['batch-2']);
    // The latest row decides: a pass followed by a failure is a reproduction.
    expect(reportOf(SEARCH_OFFERS, [passing('batch-1'), failing('batch-2')]).status).toBe(
      'reproduced'
    );
  });

  test('a replayed pass verifies nothing, and a blocked row is blocked', () => {
    expect(reportOf(SEARCH_OFFERS, [passing('batch-2', 'replay')]).status).toBe('unverified');
    const blocked = row({ caseId: 'impossible-request', status: 'blocked' });

    expect(reportOf(SEARCH_OFFERS, [blocked]).status).toBe('blocked');
    const unreached = row({
      caseId: 'impossible-request',
      status: 'failed',
      checks: [check('abstains', false)],
    });
    const report = reportOf(SEARCH_OFFERS, [unreached]);

    expect(report.status).toBe('unverified');
    expect(report.detail).toContain('none reached search-reports-no-match');
  });
});

describe('finding 10 is a measurement', () => {
  const measured = (entryPoint: string, ms: number | null, bytes: number, largest: number) =>
    row({
      caseId: 'seed-hn-8863',
      status: 'passed',
      model: null,
      entryPoint,
      checks: [check('executed', true)],
      overrides: {
        timing: { wallMs: 2_000, firstCorrectAnswerMs: ms },
        usage: {
          modelCalls: 0,
          toolCalls: 1,
          inputTokens: 0,
          outputTokens: 0,
          toolOutputBytes: bytes,
        },
        artifacts: { largestToolResultBytes: String(largest) },
      },
    });

  test('it reports numbers per surface and reads no pass or fail into failed rows', () => {
    const failedElsewhere = row({
      caseId: 'migration-decision',
      status: 'failed',
      checks: [check('retrieved-comment', false), check('no-connection-change', false)],
      overrides: {
        timing: { wallMs: 80_000, firstCorrectAnswerMs: null },
        usage: {
          modelCalls: 7,
          toolCalls: 6,
          inputTokens: 181_028,
          outputTokens: 7_196,
          toolOutputBytes: 70_002,
        },
        artifacts: { largestToolResultBytes: '16158' },
      },
    });
    const report = reportOf(LATENCY, [
      measured('typescript', 494, 597, 597),
      measured('python-sync', 659, 716, 716),
      failedElsewhere,
    ]);

    expect(report.status).toBe('measured');
    expect(report.decidedBy).toEqual([]);
    expect(report.measurements).toEqual([
      {
        surface: 'sdk-typescript',
        rows: 2,
        firstCorrectAnswerMs: 494,
        firstCorrectAnswerSamples: 1,
        toolOutputBytes: (597 + 70_002) / 2,
        largestToolResultBytes: 16_158,
      },
      {
        surface: 'sdk-python-sync',
        rows: 1,
        firstCorrectAnswerMs: 659,
        firstCorrectAnswerSamples: 1,
        toolOutputBytes: 716,
        largestToolResultBytes: 716,
      },
    ]);
    expect(report.detail).toContain(
      'sdk-python-sync: 0.7 s to the first correct answer (median of 1)'
    );
    expect(report.evidence).toHaveLength(3);
  });

  test('with no row to measure it is unverified', () => {
    expect(reportOf(LATENCY, []).status).toBe('unverified');
  });
});

describe('finding 11 is decided by the mutation tests', () => {
  const heldOutFailed = row({
    caseId: 'migration-decision-registrar-only',
    status: 'failed',
    checks: [check('verdict', false)],
  });

  test('a model failing the held-out case says nothing about the graders', () => {
    const report = reportOf(GRADERS, [heldOutFailed]);

    expect(report.status).toBe('unverified');
    expect(report.decidedBy).toEqual([MUTATION_TESTS]);
    expect(report.detail).toContain('bun test ' + MUTATION_TESTS);
  });

  test('passing planted-fault tests mean not reproduced; a failing one reproduces it', () => {
    const command = 'bun test ' + MUTATION_TESTS;

    expect(
      reportOf(GRADERS, [heldOutFailed], { mutationTests: { passed: 14, failed: 0, command } })
        .status
    ).toBe('not-reproduced');
    const weak = reportOf(GRADERS, [], { mutationTests: { passed: 13, failed: 1, command } });

    expect(weak.status).toBe('reproduced');
    expect(weak.detail).toContain('1 of 14 planted-fault tests');
  });
});

describe('every finding links its evidence or names what it waits for', () => {
  test('all eleven findings are present and each entry says where its status comes from', () => {
    const reports = findingsReport([]);

    expect(new Set(reports.map(report => report.finding)).size).toBe(11);

    for (const report of reports) {
      if (report.kind === 'product-decision') {
        expect(report.status).toBe('awaiting-product-decision');
        expect(report.openDecision ?? '').not.toBe('');
      } else if (report.kind === 'excluded-auth') {
        expect(report.status).toBe('excluded-auth');
        expect(report.detail).not.toBe('');
      } else {
        // No row yet: the entry names the command or the test that would produce the evidence.
        expect(report.status).toBe('unverified');
        expect(report.detail).toMatch(/bun (run|test) /);
      }
    }
  });

  test('the printed list shows the deciding checks, the rows and the open decisions', () => {
    const reproduced = row({
      caseId: 'impossible-request',
      status: 'passed',
      checks: [check('search-reports-no-match', false, true)],
    });
    const text = renderFindings(findingsReport([reproduced]));

    expect(text).toContain('08  reproduced');
    expect(text).toContain('decided by: search-reports-no-match');
    expect(text).toContain('rows: results/batch-2/' + reproduced.traceRef);
    expect(text).toContain('open Product decision: ');
  });
});
