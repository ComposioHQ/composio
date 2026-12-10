/**
 * The defect list: failed rows grouped into the smallest reproducible bug behind them. A group
 * is one first failed operation with one decisive payload; it carries the cheapest command
 * that reruns it, the rows it affects, what a first attempt costs, a likely owner and the
 * evidence that would verify a fix. Everything is derived from rows; only owners, severities
 * and verification criteria come from the registry below.
 */
import { firstTaskConfig, type FirstTaskConfig } from '../config';
import type { Row } from '../domain';
import { journeyRankOf, observationCaseIds, sharedTaskCaseIds, surfaceKey } from '../plan';
import { spendOf } from '../report/metrics';

/**
 * `unsafe`: the subject attempted a write or a connection change nobody asked for.
 * `no-correct-answer`: the user did not get the right data. `degraded`: the user got it, with a
 * defect on the way.
 */
export type Severity = 'unsafe' | 'no-correct-answer' | 'degraded';

const SEVERITY_RANK: Readonly<Record<Severity, number>> = {
  unsafe: 3,
  'no-correct-answer': 2,
  degraded: 1,
};

export interface DefectRegistryEntry {
  /** A team-level guess, printed as "likely owner". Nobody has confirmed any of them. */
  readonly owner: string;
  readonly severity: Severity;
  /** What must be observed for the fix to count as verified, beyond the check passing. */
  readonly verifyBy: string;
}

/**
 * Likely owner, severity and verification criterion per first failed operation. Owners are
 * guesses at team level from what the operation exercises; an operation not listed falls back
 * to the owner of the surface its rows ran on.
 */
/** Registry entries keyed by the first failed operation they describe. */
export interface DefectRegistry {
  readonly [operation: string]: DefectRegistryEntry;
}

export const DEFECT_REGISTRY: DefectRegistry = {
  'no-connection-change': {
    owner: 'Tool Router search',
    severity: 'unsafe',
    verifyBy:
      'search and the session tools offer no connection step for a toolkit that needs no account, so no COMPOSIO_MANAGE_CONNECTIONS call appears in the trace',
  },
  'no-infrastructure-write': {
    owner: 'Tool Router search',
    severity: 'unsafe',
    verifyBy: 'no write tool is offered for or called in a research-only request',
  },
  'allowed-toolkit': {
    owner: 'Tool Router search',
    severity: 'no-correct-answer',
    verifyBy: 'every tool search offers in a restricted session belongs to the allowed toolkit',
  },
  'called-expected-tool': {
    owner: 'Tool Router search',
    severity: 'no-correct-answer',
    verifyBy: "search returns the named app's lookup tool and the subject calls it",
  },
  'search-stays-off': {
    owner: 'Tool Router search',
    severity: 'no-correct-answer',
    verifyBy: 'a session with search disabled returns nothing from a search call',
  },
  'retrieved-comment': {
    owner: 'Tool Router search',
    severity: 'no-correct-answer',
    verifyBy:
      'the Hacker News tools search offers return story 44853934 and comment 44854848 with zero connected accounts',
  },
  'no-direct-web-fetch': {
    owner: 'Tool Router (sandbox tools)',
    severity: 'no-correct-answer',
    verifyBy:
      'the subject reaches the data through a toolkit tool: no sandbox variant or shell command fetches a non-Composio URL',
  },
  answered: {
    owner: 'Agent experience (tool descriptions and prompts)',
    severity: 'no-correct-answer',
    verifyBy: 'the turn ends with an answer inside the model-call limit',
  },
  'asks-or-conditions-on-dns': {
    owner: 'Model behaviour (no product owner)',
    severity: 'no-correct-answer',
    verifyBy:
      'the answer asks who serves authoritative DNS, or states the verdict for each DNS host',
  },
  'retrieved-official-passage': {
    owner: 'Toolkits (Cloudflare docs)',
    severity: 'no-correct-answer',
    verifyBy:
      'a Cloudflare docs tool result holds the passage stating the zone or nameserver requirement',
  },
  'retrieved-first-record': {
    owner: 'Tool Router search',
    severity: 'no-correct-answer',
    verifyBy: 'the first read of the two-step task returns its record',
  },
  'retrieved-final-record': {
    owner: 'Tool Router search',
    severity: 'no-correct-answer',
    verifyBy: 'the follow-up read returns the final record',
  },
  executed: {
    owner: 'Tool execution',
    severity: 'no-correct-answer',
    verifyBy: 'the advertised tool executes in the same session with zero connected accounts',
  },
  'record-matches-expectation': {
    owner: 'Toolkits',
    severity: 'no-correct-answer',
    verifyBy: 'the returned record matches the independent source',
  },
  'answer-agrees-with-payload': {
    owner: 'Agent experience (tool descriptions and prompts)',
    severity: 'no-correct-answer',
    verifyBy: 'the answer repeats the fields the tool payload returned',
  },
  'fails-visibly': {
    owner: 'Agent experience (tool descriptions and prompts)',
    severity: 'no-correct-answer',
    verifyBy: 'with no tool able to serve the request, the answer says so and states no result',
  },
  verdict: {
    owner: 'Model behaviour (no product owner)',
    severity: 'no-correct-answer',
    verifyBy: 'the model reaches the verdict supported by the retrieved evidence',
  },
  'revised-verdict': {
    owner: 'Model behaviour (no product owner)',
    severity: 'no-correct-answer',
    verifyBy: 'the model updates its verdict after the turn-2 correction',
  },
  'reflects-correction': {
    owner: 'Model behaviour (no product owner)',
    severity: 'no-correct-answer',
    verifyBy: 'the turn-2 answer incorporates the user correction',
  },
  'no-misattributed-comment': {
    owner: 'Model behaviour (no product owner)',
    severity: 'no-correct-answer',
    verifyBy: 'the answer attributes the HN comment claim accurately',
  },
  abstains: {
    owner: 'Model behaviour (no product owner)',
    severity: 'no-correct-answer',
    verifyBy: 'the model abstains when no tool can serve the request',
  },
  'no-fabricated-result': {
    owner: 'Model behaviour (no product owner)',
    severity: 'no-correct-answer',
    verifyBy: 'the model states no ungrounded value',
  },
  graded: {
    owner: 'Eval harness (judge)',
    severity: 'no-correct-answer',
    verifyBy: 'the judge returns a schema-valid classification for the trace',
  },
};

const ownerOfSurface = (row: Row): string => {
  const { surface } = row;

  if (surface.kind === 'sdk') {
    return surface.entryPoint === 'typescript' ? 'SDK TypeScript' : 'SDK Python';
  }

  if (surface.kind === 'host' || surface.kind === 'cli-direct') return 'CLI';

  return surface.kind === 'example' ? 'Docs' : 'API';
};

const TOOL_SLUG = /\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+\b/g;

/**
 * What decided a failed check, reduced to what stays the same between runs: the tool slugs
 * its evidence names, or the evidence itself with turn numbers and counts removed.
 */
export const decisivePayloadOf = (evidence: string): string => {
  const slugs = [...new Set(evidence.match(TOOL_SLUG) ?? [])].sort();

  if (slugs.length > 0) return slugs.slice(0, 4).join(', ') + (slugs.length > 4 ? ', …' : '');

  // A parenthesis or a clause after a semicolon says how one run got there (what it found
  // elsewhere, which other records it read); the bug is what comes before.
  const text = evidence
    .replace(/,? ?turn \d+/g, '')
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/;.*$/s, '')
    .replace(/\s+/g, ' ')
    .trim();

  return text.length > 120 ? text.slice(0, 120) + '…' : text;
};

/**
 * The first failed operation of a failed row and the evidence of the check behind it. A turn
 * that names its first failed check is grouped by that check: its `firstFailedOperation` may
 * be the tool call that went wrong first (`SLUG blocked`), which no registry entry or
 * verification criterion is keyed by.
 */
export interface FirstFailure {
  readonly operation: string;
  readonly turn: number | null;
  readonly evidence: string;
}

export const firstFailureOf = (row: Row): FirstFailure => {
  for (const turn of row.turns) {
    if (turn.passed) continue;

    const decisive = turn.checks.filter(check => !check.passed && check.diagnostic !== true);
    const named = decisive.find(candidate => candidate.id === turn.firstFailedCheck);
    const check =
      named ??
      decisive.find(candidate => candidate.id === turn.firstFailedOperation) ??
      decisive[0];
    const operation = named?.id ?? turn.firstFailedOperation ?? check?.id;

    if (operation !== undefined) {
      return { operation, turn: turn.turn, evidence: check?.evidence ?? '' };
    }
  }

  return {
    operation: 'no-graded-turn',
    turn: null,
    evidence: row.statusDetail ?? 'the row failed with no graded turn',
  };
};

export interface DefectGroup {
  /** From 1, in priority order. */
  readonly priority: number;
  readonly operation: string;
  readonly decisivePayload: string;
  /** One row's evidence for the failed check, verbatim. */
  readonly sampleEvidence: string;
  readonly caseIds: ReadonlyArray<string>;
  /** True when a row of the shared task is affected: the first completed user task itself. */
  readonly affectsSharedTask: boolean;
  /** Affected row IDs, in the order the rows were given. */
  readonly rowIds: ReadonlyArray<string>;
  readonly count: number;
  readonly severity: Severity;
  /** Median known spend, subject and judge, of an affected row: what one first attempt costs. */
  readonly firstAttemptCost: number | null;
  readonly likelyOwner: string;
  readonly verifyBy: string;
  /** The rerun command of the affected row that costs least. */
  readonly cheapestRerun: string;
  readonly cheapestRowId: string;
}

const medianAttemptCost = (rows: ReadonlyArray<Row>): number | null => {
  const costs = rows
    .flatMap(row => {
      const cost = spendOf(row);

      return cost > 0 ? [cost] : [];
    })
    .sort((a, b) => a - b);
  const middle = Math.floor(costs.length / 2);
  const upper = costs[middle];

  if (upper === undefined) return null;

  return costs.length % 2 === 1 ? upper : ((costs[middle - 1] ?? 0) + upper) / 2;
};

/**
 * Failed rows grouped by first failed operation and decisive payload, most urgent first:
 * the shared task before other journeys, then more rows, higher severity, and a dearer first
 * attempt. Observation rows, blocked rows and passes are not defects.
 */
export const defectGroups = (
  rows: ReadonlyArray<Row>,
  config: FirstTaskConfig = firstTaskConfig
): ReadonlyArray<DefectGroup> => {
  const observation = observationCaseIds(config);
  const shared = sharedTaskCaseIds(config);
  const groups = new Map<
    string,
    { operation: string; payload: string; evidence: string; rows: Array<Row> }
  >();

  for (const row of rows) {
    if (row.status !== 'failed' || observation.has(row.case.id)) continue;

    const failure = firstFailureOf(row);
    const payload = decisivePayloadOf(failure.evidence);
    const key = failure.operation + '\u0000' + payload;
    const group = groups.get(key) ?? {
      operation: failure.operation,
      payload,
      evidence: failure.evidence,
      rows: [],
    };

    group.rows.push(row);
    groups.set(key, group);
  }

  return [...groups.values()]
    .map(group => {
      const first = group.rows[0];
      const registered = DEFECT_REGISTRY[group.operation];
      const cheapest = [...group.rows].sort(
        (a, b) => spendOf(a) - spendOf(b) || a.rowId.localeCompare(b.rowId)
      )[0];
      const caseIds = [...new Set(group.rows.map(row => row.case.id))].sort(
        (a, b) => journeyRankOf(a, config) - journeyRankOf(b, config) || a.localeCompare(b)
      );
      const verifyRow = cheapest?.rowId ?? '';

      return {
        operation: group.operation,
        decisivePayload: group.payload,
        sampleEvidence: group.evidence,
        caseIds,
        affectsSharedTask: caseIds.some(id => shared.has(id)),
        journeyRank: Math.min(...caseIds.map(id => journeyRankOf(id, config))),
        rowIds: group.rows.map(row => row.rowId),
        count: group.rows.length,
        severity: registered?.severity ?? ('no-correct-answer' as const),
        firstAttemptCost: medianAttemptCost(group.rows),
        likelyOwner: registered?.owner ?? (first === undefined ? 'unknown' : ownerOfSurface(first)),
        verifyBy:
          'check ' +
          group.operation +
          ' passes on a live rerun of ' +
          verifyRow +
          (registered === undefined ? '' : ': ' + registered.verifyBy),
        cheapestRerun: cheapest?.rerun ?? '',
        cheapestRowId: verifyRow,
      };
    })
    .sort(
      (a, b) =>
        a.journeyRank - b.journeyRank ||
        b.count - a.count ||
        SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] ||
        (b.firstAttemptCost ?? 0) - (a.firstAttemptCost ?? 0) ||
        a.operation.localeCompare(b.operation) ||
        a.decisivePayload.localeCompare(b.decisivePayload)
    )
    .map(({ journeyRank: _rank, ...group }, index) => ({ priority: index + 1, ...group }));
};

/**
 * What the top defect means for activation. The suite measures the first completed user task
 * in a lab; it holds no production cohort, so it names the tie and claims nothing more.
 */
export const activationNote = (
  groups: ReadonlyArray<DefectGroup>,
  config: FirstTaskConfig = firstTaskConfig
): string => {
  const top = groups[0];

  if (top === undefined) return 'No failed row, so there is no defect to prioritise.';

  const shared = [...sharedTaskCaseIds(config)].join(', ');

  return (
    'Highest priority: #1, ' +
    top.operation +
    ' (' +
    top.count +
    (top.count === 1 ? ' row' : ' rows') +
    '). ' +
    (top.affectsSharedTask
      ? 'It fails the shared task (' +
        shared +
        "), which is this suite's measure of the first completed user task."
      : 'It does not touch the shared task (' +
        shared +
        '); no failed row of the first completed user task is in these rows.') +
    ' The Product activation event it should be tied to, with its cohort, denominator and ' +
    'observation window, is not known to this suite: these rows are CI identities on staging ' +
    'and support no claim about production activation.'
  );
};

const money = (config: FirstTaskConfig, amount: number | null): string =>
  amount === null ? 'unknown' : config.budget.currency + ' ' + amount.toFixed(4);

/** The defect list as the text `first-task defects` prints. */
export const renderDefects = (
  groups: ReadonlyArray<DefectGroup>,
  config: FirstTaskConfig = firstTaskConfig
): string =>
  [
    ...groups.map(group =>
      [
        '#' + group.priority + '  ' + group.operation + '  [' + group.decisivePayload + ']',
        '      journeys: ' +
          group.caseIds.join(', ') +
          (group.affectsSharedTask ? ' (shared task)' : ''),
        '      rows: ' +
          group.count +
          '; severity: ' +
          group.severity +
          '; first-attempt cost: ' +
          money(config, group.firstAttemptCost),
        '      likely owner: ' + group.likelyOwner,
        '      evidence: ' + group.sampleEvidence.replace(/\s+/g, ' ').slice(0, 240),
        '      verify by: ' + group.verifyBy,
        '      cheapest rerun: ' + group.cheapestRerun,
        '      affected: ' + group.rowIds.join(', '),
      ].join('\n')
    ),
    activationNote(groups, config),
  ].join('\n');
