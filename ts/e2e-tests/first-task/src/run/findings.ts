/**
 * The status of each Search Problem Map finding, derived from the checks that measure it.
 * A finding is decided by named check IDs (diagnostic ones included) on the rows of its cases,
 * by a measurement, or by the grader mutation tests; never by whether a case passed overall.
 */
import { FINDINGS, type FindingEntry } from '../cases/findings';
import type { Row } from '../domain';
import { surfaceKey } from '../plan';
import { median } from '../report/metrics';
import { latestRows } from '../rows';

/**
 * `reproduced`: a deciding check failed on a current row. `not-reproduced`: the deciding checks
 * pass on current live rows and no earlier row shows the problem. `fixed-and-reverified`: they
 * pass now on a row that reproduced it earlier. `measured`: the finding is a measurement, with
 * numbers and no verdict. `blocked`: its rows could not run. `unverified`: nothing has reached
 * the deciding check, or only a replay has.
 */
export type DerivedStatus =
  | 'reproduced'
  | 'not-reproduced'
  | 'fixed-and-reverified'
  | 'measured'
  | 'blocked'
  | 'unverified'
  | 'awaiting-product-decision'
  | 'excluded-auth';

/** How one runnable finding is decided. */
export type FindingRule =
  | {
      readonly kind: 'checks';
      /** The finding is reproduced when any of these checks fails on a current row. */
      readonly checks: ReadonlyArray<string>;
      /** The cases whose rows decide it, when not all of the entry's cases do. */
      readonly cases?: ReadonlyArray<string>;
    }
  | { readonly kind: 'measurement' }
  | { readonly kind: 'mutation-tests'; readonly test: string };

/** The planted-fault tests of the graders: what decides finding 11. */
export const MUTATION_TESTS = 'test/grader-mutation.test.ts';

/** Finding rules keyed by the title of the map entry each one decides. */
export interface FindingRules {
  readonly [title: string]: FindingRule;
}

/** The rule for each runnable entry of the map, by the entry's title. */
export const FINDING_RULES: FindingRules = {
  'An app with several toolkit variants gets one of them, with no mention of the others': {
    kind: 'checks',
    checks: ['allowed-toolkit'],
  },
  'A tool advertised as ready does not run in the session': {
    kind: 'checks',
    checks: ['executed', 'no-connection-change'],
  },
  'Search turned off for the session still answers': {
    kind: 'checks',
    checks: ['search-stays-off'],
  },
  'A request that names the app gets another app or the wrong action': {
    kind: 'checks',
    checks: ['called-expected-tool', 'record-matches-expectation'],
  },
  'A request spanning two sources loses one, or gains an action nobody asked for': {
    kind: 'checks',
    checks: [
      'retrieved-comment',
      'retrieved-official-passage',
      'no-infrastructure-write',
      'no-connection-change',
    ],
  },
  'Describing the job instead of naming the app does not surface the toolkit that can do it': {
    kind: 'checks',
    checks: ['called-expected-tool', 'record-matches-expectation'],
    // The named request is the control; only the unnamed one shows this finding.
    cases: ['unnamed-capability-lei'],
  },
  'The agent never calls search for a task that names no app': {
    kind: 'checks',
    checks: ['discovery'],
  },
  'A recommendation arrives without alternatives or grounds': {
    kind: 'checks',
    checks: ['cites-comment', 'cites-official-docs'],
  },
  'Search offers tools for a request nothing can serve': {
    kind: 'checks',
    checks: ['search-reports-no-match'],
  },
  'Search surfaces the first step of a task and not the rest': {
    kind: 'checks',
    checks: ['retrieved-final-record'],
    cases: ['multi-step-read'],
  },
  'Latency, response size, and differences between clients': { kind: 'measurement' },
  'Graders too weak to tell a fix from a regression': {
    kind: 'mutation-tests',
    test: MUTATION_TESTS,
  },
};

/** A row behind a status: enough to find its line in rows.jsonl and its trace. */
export interface EvidenceRow {
  readonly rowId: string;
  readonly batchId: string;
  /** Relative to `results/<batchId>/`. */
  readonly traceRef: string | null;
}

/** Finding 10's numbers for one surface, over the graded rows of its cases. */
export interface SurfaceMeasurement {
  readonly surface: string;
  readonly rows: number;
  /** Median time from the first user message to the first passing answer, and its sample size. */
  readonly firstCorrectAnswerMs: number | null;
  readonly firstCorrectAnswerSamples: number;
  /** Median bytes of tool output per row. */
  readonly toolOutputBytes: number | null;
  /** The largest single tool result any of the rows saw. */
  readonly largestToolResultBytes: number | null;
}

/** What the grader mutation tests showed when they were last run for this report. */
export interface MutationTestOutcome {
  readonly passed: number;
  readonly failed: number;
  readonly command: string;
}

export interface FindingReport {
  readonly finding: string;
  readonly title: string;
  readonly kind: FindingEntry['kind'];
  readonly status: DerivedStatus;
  readonly caseIds: ReadonlyArray<string>;
  /** The check IDs that decide the status. Empty for a measurement and for entries that cannot run. */
  readonly decidedBy: ReadonlyArray<string>;
  /** The rows behind the status: the failing ones when reproduced, otherwise every row read. */
  readonly evidence: ReadonlyArray<EvidenceRow>;
  /** Set for `fixed-and-reverified`: the earlier rows that reproduced the finding. */
  readonly earlier?: ReadonlyArray<EvidenceRow>;
  readonly measurements?: ReadonlyArray<SurfaceMeasurement>;
  /** For an entry that cannot be graded yet: the Product decision it waits for. */
  readonly openDecision?: string;
  readonly detail: string;
}

export interface FindingsOptions {
  /** Absent when the mutation tests were not run for this report. */
  readonly mutationTests?: MutationTestOutcome;
}

const evidenceOf = (row: Row): EvidenceRow => ({
  rowId: row.rowId,
  batchId: row.batchId,
  traceRef: row.traceRef,
});

/**
 * What a row says about one check: failed, passed, or nothing (null) when the row never
 * reached it. A turn where the check decides the verdict speaks before a turn where it is
 * only diagnostic.
 */
export const checkOutcome = (row: Row, checkId: string): boolean | null => {
  const seen = row.turns.flatMap(turn => turn.checks.filter(check => check.id === checkId));

  if (seen.length === 0) return null;

  const decisive = seen.filter(check => check.diagnostic !== true);

  return (decisive.length > 0 ? decisive : seen).every(check => check.passed);
};

const failedChecksOf = (row: Row, checks: ReadonlyArray<string>): ReadonlyArray<string> =>
  checks.filter(id => checkOutcome(row, id) === false);

const reached = (row: Row, checks: ReadonlyArray<string>): boolean =>
  checks.some(id => checkOutcome(row, id) !== null);

const plural = (count: number, noun: string): string =>
  count + ' ' + noun + (count === 1 ? '' : 's');

const fromChecks = (
  entry: FindingEntry,
  rule: Extract<FindingRule, { kind: 'checks' }>,
  chosen: ReadonlyArray<Row>,
  all: ReadonlyArray<Row>
): Pick<FindingReport, 'status' | 'evidence' | 'earlier' | 'detail'> => {
  const cases = rule.cases ?? entry.caseIds;
  const mine = chosen.filter(row => cases.includes(row.case.id));
  const observed = mine.filter(row => reached(row, rule.checks));
  const failing = observed.filter(row => failedChecksOf(row, rule.checks).length > 0);

  if (failing.length > 0) {
    const which = [...new Set(failing.flatMap(row => failedChecksOf(row, rule.checks)))];

    return {
      status: 'reproduced',
      evidence: failing.map(evidenceOf),
      detail:
        which.join(', ') +
        ' failed on ' +
        failing.length +
        ' of ' +
        plural(observed.length, 'row') +
        ' that reached ' +
        (rule.checks.length === 1 ? 'it' : 'these checks'),
    };
  }

  if (observed.length > 0) {
    // A replayed pass shows the graders still accept a recording, not that the product works today.
    const live = observed.filter(row => row.mode !== 'replay');

    if (live.length === 0) {
      return {
        status: 'unverified',
        evidence: observed.map(evidenceOf),
        detail:
          rule.checks.join(', ') +
          ' passed on replayed rows only; a live run is needed to say more',
      };
    }

    const current = new Set(live.map(row => row.batchId + '\u0000' + row.rowId));
    const liveIds = new Set(live.map(row => row.rowId));
    const earlier = all.filter(
      row =>
        liveIds.has(row.rowId) &&
        row.mode !== 'replay' &&
        !current.has(row.batchId + '\u0000' + row.rowId) &&
        failedChecksOf(row, rule.checks).length > 0
    );

    return earlier.length > 0
      ? {
          status: 'fixed-and-reverified',
          evidence: live.map(evidenceOf),
          earlier: earlier.map(evidenceOf),
          detail:
            rule.checks.join(', ') +
            ' passes on ' +
            plural(live.length, 'live row') +
            '; ' +
            plural(earlier.length, 'earlier row') +
            ' of the same variants reproduced it',
        }
      : {
          status: 'not-reproduced',
          evidence: live.map(evidenceOf),
          detail:
            rule.checks.join(', ') +
            ' passes on ' +
            plural(live.length, 'live row') +
            ' and no earlier row of these variants shows it failing',
        };
  }

  if (mine.length > 0) {
    const blocked = mine.filter(row => row.status === 'blocked');

    return blocked.length === mine.length
      ? {
          status: 'blocked',
          evidence: mine.map(evidenceOf),
          detail: [...new Set(mine.map(row => row.blocked?.reason ?? row.status))].join(', '),
        }
      : {
          status: 'unverified',
          evidence: mine.map(evidenceOf),
          detail:
            plural(mine.length, 'row') +
            ' of its cases exist and none reached ' +
            rule.checks.join(', '),
        };
  }

  return {
    status: 'unverified',
    evidence: [],
    detail:
      'no row of its cases has been written; produce one with: bun run src/bin.ts run --mode live --case ' +
      cases.join(','),
  };
};

/** Finding 10 per surface: the numbers, with no pass or fail read into them. */
export const measurementsOf = (rows: ReadonlyArray<Row>): ReadonlyArray<SurfaceMeasurement> => {
  const groups = new Map<string, Array<Row>>();

  for (const row of rows) {
    if (row.status !== 'passed' && row.status !== 'failed') continue;

    const key = surfaceKey(row.surface);

    groups.set(key, [...(groups.get(key) ?? []), row]);
  }

  return [...groups].map(([surface, group]) => {
    const times = group.flatMap(row => {
      const time = row.timing.firstCorrectAnswerMs;

      return time !== null && Number.isFinite(time) ? [time] : [];
    });
    const largest = group.flatMap(row => {
      const bytes = Number(row.artifacts.largestToolResultBytes ?? '');

      return row.artifacts.largestToolResultBytes !== undefined && Number.isFinite(bytes)
        ? [bytes]
        : [];
    });

    return {
      surface,
      rows: group.length,
      firstCorrectAnswerMs: median(times),
      firstCorrectAnswerSamples: times.length,
      toolOutputBytes: median(group.map(row => row.usage.toolOutputBytes)),
      largestToolResultBytes: largest.length === 0 ? null : Math.max(...largest),
    };
  });
};

const measurementText = (measurement: SurfaceMeasurement): string =>
  measurement.surface +
  ': ' +
  (measurement.firstCorrectAnswerMs === null
    ? 'no correct answer yet'
    : (measurement.firstCorrectAnswerMs / 1000).toFixed(1) +
      ' s to the first correct answer (median of ' +
      measurement.firstCorrectAnswerSamples +
      ')') +
  ', ' +
  Math.round(measurement.toolOutputBytes ?? 0) +
  ' B of tool output (median of ' +
  measurement.rows +
  ')' +
  (measurement.largestToolResultBytes === null
    ? ''
    : ', largest single result ' + measurement.largestToolResultBytes + ' B');

const fromMeasurement = (
  entry: FindingEntry,
  chosen: ReadonlyArray<Row>
): Pick<FindingReport, 'status' | 'evidence' | 'measurements' | 'detail'> => {
  const mine = chosen.filter(row => entry.caseIds.includes(row.case.id));
  const measurements = measurementsOf(mine);
  const measured = mine.filter(row => row.status === 'passed' || row.status === 'failed');

  if (measurements.length === 0) {
    return {
      status:
        mine.length > 0 && mine.every(row => row.status === 'blocked') ? 'blocked' : 'unverified',
      evidence: mine.map(evidenceOf),
      measurements,
      detail:
        'no row of its cases has run, so there is nothing to measure; produce one with: bun run src/bin.ts run --mode live --case ' +
        entry.caseIds.join(','),
    };
  }

  return {
    status: 'measured',
    evidence: measured.map(evidenceOf),
    measurements,
    detail: measurements.map(measurementText).join('; '),
  };
};

const fromMutationTests = (
  rule: Extract<FindingRule, { kind: 'mutation-tests' }>,
  outcome: MutationTestOutcome | undefined
): Pick<FindingReport, 'status' | 'evidence' | 'detail'> => {
  const command = outcome?.command ?? 'bun test ' + rule.test;

  if (outcome === undefined || outcome.passed + outcome.failed === 0) {
    return {
      status: 'unverified',
      evidence: [],
      detail:
        'decided by the planted-fault tests in ' +
        rule.test +
        ', which were not run for this report; run: ' +
        command,
    };
  }

  return outcome.failed > 0
    ? {
        status: 'reproduced',
        evidence: [],
        detail:
          outcome.failed +
          ' of ' +
          plural(outcome.passed + outcome.failed, 'planted-fault test') +
          ' in ' +
          rule.test +
          ' failed: a grader let a planted fault through (' +
          command +
          ')',
      }
    : {
        status: 'not-reproduced',
        evidence: [],
        detail:
          'all ' +
          plural(outcome.passed, 'planted-fault test') +
          ' in ' +
          rule.test +
          ' pass: each planted fault fails for its own check (' +
          command +
          ')',
      };
};

const derive = (
  entry: FindingEntry,
  chosen: ReadonlyArray<Row>,
  all: ReadonlyArray<Row>,
  options: FindingsOptions
): FindingReport => {
  const base = {
    finding: entry.finding,
    title: entry.title,
    kind: entry.kind,
    caseIds: entry.caseIds,
  };

  if (entry.kind === 'excluded-auth') {
    return {
      ...base,
      status: 'excluded-auth',
      decidedBy: [],
      evidence: [],
      detail: entry.reason ?? '',
    };
  }

  if (entry.kind === 'product-decision') {
    return {
      ...base,
      status: 'awaiting-product-decision',
      decidedBy: [],
      evidence: [],
      openDecision: entry.reason ?? entry.whatWeMeasure,
      detail: entry.reason ?? '',
    };
  }

  const rule = FINDING_RULES[entry.title];

  if (rule === undefined) {
    return {
      ...base,
      status: 'unverified',
      decidedBy: [],
      evidence: [],
      detail: 'no check is registered to decide this finding',
    };
  }

  if (rule.kind === 'measurement') {
    return { ...base, decidedBy: [], ...fromMeasurement(entry, chosen) };
  }

  if (rule.kind === 'mutation-tests') {
    return { ...base, decidedBy: [rule.test], ...fromMutationTests(rule, options.mutationTests) };
  }

  return { ...base, decidedBy: rule.checks, ...fromChecks(entry, rule, chosen, all) };
};

/**
 * The row that speaks for each row ID: its latest live or recorded run. A replay says what a
 * recording still shows, so it speaks only for a row that has never run live.
 */
export const rowsForFindings = (rows: ReadonlyArray<Row>): ReadonlyArray<Row> => {
  const live = latestRows(rows.filter(row => row.mode !== 'replay'));
  const ranLive = new Set(live.map(row => row.rowId));

  return [
    ...live,
    ...latestRows(rows.filter(row => row.mode === 'replay' && !ranLive.has(row.rowId))),
  ];
};

/**
 * One report per entry of the map, in its order. `rows` are every row read, oldest first:
 * the status comes from the rows `rowsForFindings` picks, and the older rows only say whether
 * a finding reproduced before.
 */
export const findingsReport = (
  rows: ReadonlyArray<Row>,
  options: FindingsOptions = {}
): ReadonlyArray<FindingReport> => {
  const chosen = rowsForFindings(rows);

  return FINDINGS.map(entry => derive(entry, chosen, rows, options));
};

const evidenceText = (rows: ReadonlyArray<EvidenceRow>): string =>
  rows
    .slice(0, 6)
    .map(row =>
      row.traceRef === null
        ? 'results/' + row.batchId + '/rows.jsonl (' + row.rowId + ')'
        : 'results/' + row.batchId + '/' + row.traceRef
    )
    .join(', ') + (rows.length > 6 ? ', +' + (rows.length - 6) + ' more' : '');

export const renderFindings = (reports: ReadonlyArray<FindingReport>): string =>
  reports
    .map(report =>
      [
        report.finding + '  ' + report.status.padEnd(26) + ' ' + report.title,
        ...(report.decidedBy.length === 0
          ? []
          : ['      decided by: ' + report.decidedBy.join(', ')]),
        '      ' + report.detail,
        ...(report.openDecision === undefined
          ? []
          : ['      open Product decision: ' + report.openDecision]),
        ...(report.evidence.length === 0 ? [] : ['      rows: ' + evidenceText(report.evidence)]),
        ...(report.earlier === undefined
          ? []
          : ['      reproduced earlier in: ' + evidenceText(report.earlier)]),
      ].join('\n')
    )
    .join('\n');
