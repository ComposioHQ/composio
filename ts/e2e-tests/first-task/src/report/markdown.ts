/**
 * The batch report as Markdown. The text depends only on the rows it is given: no clock,
 * no environment, no ordering that could differ between two renders of the same batch.
 */
import type { FirstTaskConfig } from '../config';
import type { Row, Surface } from '../domain';
import { regradedOf } from '../regraded';
import { observationCaseIds, sharedTaskCaseIds, surfaceKey } from '../plan';
import { activationNote, defectGroups } from '../run/defects';
import { failureOf, nextStepOf } from './next-step';
import {
  bySurface,
  caseCosts,
  countRows,
  dependencyTallies,
  FUNNEL_STEPS,
  funnelOf,
  judgeCostOf,
  outcomeOf,
  spendOf,
  subjectCostOf,
  surfaceStats,
  trialGroups,
  ungradedSpend,
  type CaseCost,
  type FunnelStep,
  type SurfaceStats,
} from './metrics';

const code = (text: string): string => '\u0060' + text.replaceAll('\u0060', "'") + '\u0060';

/** Text that is safe inside a Markdown table and stays on one line. */
const tableText = (text: string): string =>
  text.replace(/\r?\n/g, ' ').replaceAll('|', '\\|').trim();

const table = (header: ReadonlyArray<string>, rows: ReadonlyArray<ReadonlyArray<string>>): string =>
  [
    '| ' + header.join(' | ') + ' |',
    '| ' + header.map(() => '---').join(' | ') + ' |',
    ...rows.map(row => '| ' + row.join(' | ') + ' |'),
  ].join('\n');

const link = (text: string, target: string): string => '[' + text + '](' + encodeURI(target) + ')';

export const rowAnchor = (rowId: string): string => 'row-' + rowId;

const money = (currency: string, amount: number): string => currency + ' ' + amount.toFixed(4);

const seconds = (ms: number): string => (ms / 1000).toFixed(1) + ' s';

const percent = (value: number): string => (value * 100).toFixed(0) + '%';

const unique = (values: ReadonlyArray<string>): ReadonlyArray<string> => [...new Set(values)];

const surfaceTitle = (config: FirstTaskConfig, surface: Surface): string => {
  if (surface.kind === 'sdk') return 'SDK ' + surface.entryPoint;

  if (surface.kind === 'host') {
    const host = config.hosts.find(candidate => candidate.id === surface.host);

    return (host?.title ?? surface.host) + ' (' + surface.condition + ')';
  }

  if (surface.kind === 'example') return 'Example ' + surface.language;

  return surface.kind === 'cli-direct' ? 'CLI direct' : 'REST';
};

/** The row's status is not the one its live run was graded with. */
const regradeChangedStatus = (row: Row): boolean => {
  const regraded = regradedOf(row);

  return regraded?.liveStatus !== undefined && regraded.liveStatus !== row.status;
};

/**
 * A regraded row shows the verdict the current graders give its recorded run. The run itself
 * was not repeated, so the appendix says what the regrade changed.
 */
const regradedLines = (row: Row): ReadonlyArray<string> => {
  const regraded = regradedOf(row);

  if (regraded === null || regraded.changed.length === 0) return [];

  return [
    '- Regraded offline on ' +
      regraded.at +
      ' from the recorded run, which was not repeated' +
      (regraded.liveStatus === undefined ? '' : ' (graded ' + regraded.liveStatus + ' live)') +
      ': ' +
      regraded.changed
        .map(each => 'turn ' + each.turn + ' ' + each.checks.map(code).join(', '))
        .join('; ') +
      ' changed',
  ];
};

const turnsOf = (row: Row): string =>
  row.turns.length === 0
    ? 'no graded turn'
    : row.turns.map(turn => 'T' + turn.turn + ' ' + (turn.passed ? 'pass' : 'fail')).join(', ');

/** What the row recorded about whether the host loaded the plugin in its session. */
const pluginLoadedNote = (loaded: string | undefined): string => {
  switch (loaded) {
    case 'true':
      return ', loaded in the session';
    case 'false':
      return ', not loaded in the session';
    case 'unknown':
      return ', the session did not report whether it loaded';
    default:
      return '';
  }
};

/**
 * What a row actually exercised, from the artifacts it recorded: the SDK package, version and
 * artifact kind, or the host version, CLI version, permission mode and plugin state. Null for
 * a row that recorded none, which is a row that did not run.
 */
const exercisedOf = (row: Row): string | null => {
  const a = row.artifacts;
  const parts: Array<string> = [];

  if (a.sdkName !== undefined) {
    parts.push(
      'SDK ' +
        code(a.sdkName) +
        ' ' +
        (a.sdkVersion ?? 'version not recorded') +
        ' (' +
        (a.sdkArtifact ?? 'artifact kind not recorded') +
        ')' +
        (a.sdkRuntime === undefined ? '' : ' on ' + a.sdkRuntime)
    );
  }

  if (a.hostVersion !== undefined) {
    parts.push('host ' + (a.host === undefined ? '' : a.host + ' ') + a.hostVersion);
  }

  if (a.hostToolDrift !== undefined)
    parts.push('host tool definitions changed: ' + a.hostToolDrift);

  if (a.cliVersion !== undefined) parts.push('Composio CLI ' + a.cliVersion);

  if (a.permissionMode !== undefined) parts.push('permission mode ' + code(a.permissionMode));

  if (a.pluginInstalled !== undefined || a.pluginId !== undefined) {
    parts.push(
      'plugin ' +
        (a.pluginId === undefined ? '' : code(a.pluginId) + ' ') +
        (a.pluginVersion === undefined ? '' : a.pluginVersion + ' ') +
        (a.pluginInstalled === 'true' ? 'installed' : 'not installed') +
        pluginLoadedNote(a.pluginLoadedInSession)
    );
  }

  if (a.versions !== undefined) parts.push('packages ' + a.versions);

  if (a.binary !== undefined) parts.push('binary ' + a.binary);

  return parts.length === 0 ? null : tableText(parts.join('; '));
};

/** How a passed row passed: the first text on the first attempt, the second after recovery. */
const recoveryNote = (row: Row, onFirstAttempt: string, afterRecovery: string): string => {
  if (row.firstAttempt) return onFirstAttempt;

  return row.recovered ? afterRecovery : '';
};

/** What one entry of a case's table says about its rows. */
const outcome = (row: Row, observation: ReadonlySet<string>): string => {
  switch (outcomeOf(row, observation)) {
    case 'observed':
      return 'observed: ' + turnsOf(row);
    case 'passed':
      return (
        turnsOf(row) +
        recoveryNote(row, '; first attempt', '; after recovery') +
        (regradeChangedStatus(row) ? '; regraded' : '')
      );
    case 'failed':
      return turnsOf(row);
    case 'blocked':
      return 'blocked: ' + (row.blocked?.reason ?? 'no reason recorded');
    case 'stale':
      return 'stale';
    case 'excluded':
      return 'excluded';
    case 'not-run':
      return 'not run';
  }
};

const matrixEntry = (rows: ReadonlyArray<Row>, observation: ReadonlySet<string>): string =>
  rows.length === 0
    ? '-'
    : rows
        .map(row => {
          const label =
            (rows.length > 1 ? 't' + row.trial + ': ' : '') + tableText(outcome(row, observation));

          return (
            (row.traceRef === null ? label : link(label, row.traceRef)) +
            ' (' +
            link('details', '#' + rowAnchor(row.rowId)) +
            ')'
          );
        })
        .join('<br>');

const startedRange = (first: string | undefined, last: string | undefined): string => {
  if (first === undefined || last === undefined) return 'no rows';

  return first === last ? first : first + ' to ' + last;
};

const header = (rows: ReadonlyArray<Row>, title: string): string => {
  const started = rows.map(row => row.startedAt).sort();
  const first = started[0];
  const last = started[started.length - 1];

  const list = (values: ReadonlyArray<string>) =>
    values.length === 0 ? 'none' : values.map(code).join(', ');

  return [
    '# ' + title,
    '',
    '- Batch: ' + list(unique(rows.map(row => row.batchId))),
    '- Mode: ' + list(unique(rows.map(row => row.mode))),
    '- Repository: ' + list(unique(rows.map(row => row.repoSha))),
    '- Environment: ' + list(unique(rows.map(row => row.environment))),
    '- Started: ' + startedRange(first, last),
  ].join('\n');
};

const countsSection = (
  rows: ReadonlyArray<Row>,
  planned: number,
  observation: ReadonlySet<string>
): string => {
  const counts = countRows(rows, planned, observation);

  return [
    '## Counts',
    '',
    table(
      [
        'Planned',
        'Executed',
        'Passed',
        'Failed',
        'Observed',
        'Excluded',
        'Blocked',
        'Stale',
        'Not run',
      ],
      [
        [
          counts.planned,
          counts.executed,
          counts.passed,
          counts.failed,
          counts.observed,
          counts.excluded,
          counts.blocked,
          counts.stale,
          counts.notRun,
        ].map(String),
      ]
    ),
    '',
    'Planned ' +
      counts.planned +
      ' = passed ' +
      counts.passed +
      ' + failed ' +
      counts.failed +
      ' + observed ' +
      counts.observed +
      ' + excluded ' +
      counts.excluded +
      ' + blocked ' +
      counts.blocked +
      ' + stale ' +
      counts.stale +
      ' + not run ' +
      counts.notRun +
      '. Executed ' +
      counts.executed +
      ' = passed ' +
      counts.passed +
      ' + failed ' +
      counts.failed +
      '. An observed row ran an observation-only case: its turn verdicts are shown, and it is ' +
      'neither a pass nor a failure in any count or rate below.',
  ].join('\n');
};

const dependenciesSection = (rows: ReadonlyArray<Row>): string => {
  const statement = {
    all: 'real in every executed row that used it',
    some: 'real in some executed rows and a stand-in in others',
    none: 'never real: every executed row used a stand-in',
    unused: 'not used by any executed row',
  };

  return [
    '## What was real',
    '',
    table(
      ['Dependency', 'Executed rows by kind', 'In this batch'],
      dependencyTallies(rows).map(tally => [
        tally.dependency,
        Object.keys(tally.kinds).length === 0
          ? 'no executed row'
          : Object.entries(tally.kinds)
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([kind, count]) => kind + ' ' + count)
              .join(', '),
        statement[tally.real],
      ])
    ),
  ].join('\n');
};

/** The heading text of each case split, by split name. */
interface SplitTitles {
  readonly [split: string]: string;
}

const ROLE_TITLES: SplitTitles = {
  dev: 'shared task',
  'held-out': 'held-out',
  diagnostic: 'diagnostic',
};

const stepTitle = (key: string | null): string =>
  key === null ? 'no funnel step' : (FUNNEL_STEPS.find(step => step.key === key)?.title ?? key);

/**
 * One block per case, readable without the matrix: which variants passed, where each failure
 * stopped and what to look at next, and how many rows have no verdict and why.
 */
const byCaseSection = (
  rows: ReadonlyArray<Row>,
  config: FirstTaskConfig,
  observation: ReadonlySet<string>
): string => {
  const blocks = unique(rows.map(row => row.case.id)).map(caseId => {
    const ofCase = rows.filter(row => row.case.id === caseId);

    const trials = (row: Row): number =>
      ofCase.filter(
        other =>
          surfaceKey(other.surface) === surfaceKey(row.surface) &&
          other.model?.label === row.model?.label
      ).length;

    const variantOf = (row: Row): string =>
      surfaceTitle(config, row.surface) +
      ' / ' +
      (row.model?.label ?? '(no model)') +
      (trials(row) > 1 ? ' t' + row.trial : '');

    const details = (row: Row): string => link(variantOf(row), '#' + rowAnchor(row.rowId));

    const withOutcome = (wanted: string): ReadonlyArray<Row> =>
      ofCase.filter(row => outcomeOf(row, observation) === wanted);

    const passed = withOutcome('passed');
    const failed = withOutcome('failed');
    const observed = withOutcome('observed');
    const graded = passed.length + failed.length;
    const notRan = (['blocked', 'stale', 'excluded', 'not-run'] as const).flatMap(status => {
      const ofStatus = withOutcome(status);
      const [firstOfStatus] = ofStatus;

      if (firstOfStatus === undefined) return [];

      const reasons = [
        ...ofStatus
          .reduce((tally, row) => {
            const reason = row.blocked?.reason;

            return reason === undefined ? tally : tally.set(reason, (tally.get(reason) ?? 0) + 1);
          }, new Map<string, number>())
          .entries(),
      ]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([reason, count]) => code(reason) + ' ' + count);

      return [
        '- ' +
          status +
          ' ' +
          ofStatus.length +
          (reasons.length === 0 ? '' : ' (' + reasons.join(', ') + ')') +
          '. ' +
          (nextStepOf(firstOfStatus) ?? ''),
      ];
    });

    return [
      '### ' +
        code(caseId) +
        ' (' +
        (ROLE_TITLES[ofCase[0]?.case.split ?? ''] ?? ofCase[0]?.case.split ?? '') +
        ')',
      '',
      graded === 0
        ? 'No row was graded.'
        : passed.length + ' of ' + graded + ' graded rows passed.',
      ...(passed.length === 0 ? [] : ['', 'Passed: ' + passed.map(details).join(', ') + '.']),
      ...(observed.length === 0
        ? []
        : [
            '',
            'Observed, outside the pass and fail counts: ' + observed.map(details).join(', ') + '.',
          ]),
      ...(failed.length === 0
        ? []
        : [
            '',
            table(
              ['Failed', 'First missed step', 'Where', 'Next step'],
              failed.map(row => {
                const failure = failureOf(row);
                const where = [failure.turn === null ? null : 'turn ' + failure.turn, failure.check]
                  .filter(part => part !== null)
                  .join(', ');

                return [
                  details(row),
                  stepTitle(failure.step),
                  where === '' ? '-' : tableText(where),
                  tableText(nextStepOf(row) ?? ''),
                ];
              })
            ),
          ]),
      ...(notRan.length === 0 ? [] : ['', 'No verdict:', '', ...notRan]),
    ].join('\n');
  });

  return [
    '## By case',
    '',
    'For each case, the variants that passed, the first funnel step each failure missed and ' +
      'where to look next, and the rows with no verdict. A blocked row may have started and been ' +
      'cut short. A variant is a case on one surface ' +
      'with one model. The matrix below shows every trial turn by turn, and cost comes after ' +
      'the defects.',
    '',
    blocks.length === 0 ? 'No rows.' : blocks.join('\n\n'),
  ].join('\n');
};

const matrixSection = (
  rows: ReadonlyArray<Row>,
  config: FirstTaskConfig,
  observation: ReadonlySet<string>
): string => {
  const cases = unique(rows.map(row => row.case.id));
  const tables = cases.map(caseId => {
    const ofCase = rows.filter(row => row.case.id === caseId);
    const surfaces = unique(ofCase.map(row => surfaceKey(row.surface)));

    const rank = (label: string): number => {
      const index = config.models.findIndex(model => model.label === label);

      if (label === '') return Number.MAX_SAFE_INTEGER;

      return index === -1 ? config.models.length : index;
    };

    const models = [...unique(ofCase.map(row => row.model?.label ?? ''))].sort(
      (a, b) => rank(a) - rank(b) || a.localeCompare(b)
    );

    const modelTitle = (label: string): string => (label === '' ? '(no model)' : tableText(label));

    const titleOf = (key: string): string => {
      const sample = ofCase.find(row => surfaceKey(row.surface) === key);

      return sample === undefined ? key : surfaceTitle(config, sample.surface);
    };

    return [
      '### ' + code(caseId) + ' (' + (ofCase[0]?.case.split ?? '') + ')',
      '',
      table(
        ['Model', ...surfaces.map(titleOf)],
        models.map(model => [
          modelTitle(model),
          ...surfaces.map(surface =>
            matrixEntry(
              ofCase.filter(
                row => surfaceKey(row.surface) === surface && (row.model?.label ?? '') === model
              ),
              observation
            )
          ),
        ])
      ),
      '',
      'Exercised on each surface:',
      '',
      ...surfaces.map(surface => {
        const exercised = unique(
          ofCase
            .filter(row => surfaceKey(row.surface) === surface)
            .flatMap(row => {
              const text = exercisedOf(row);

              return text === null ? [] : [text];
            })
        );

        return (
          '- ' +
          titleOf(surface) +
          ': ' +
          (exercised.length === 0
            ? 'no row of this surface recorded what it exercised'
            : exercised.join(' / '))
        );
      }),
    ].join('\n');
  });

  return [
    '## Matrix',
    '',
    'One table per case, models down and surfaces across. An entry shows each trial turn by ' +
      'turn, or the reason the row did not run, and says whether a pass came on the first ' +
      'attempt or after recovering from a failed tool call. The outcome links to the trace ' +
      'when there is one; "details" leads to the row in the appendix, which holds the rerun ' +
      'command. A dash marks a combination the plan does not contain. Under each table, the ' +
      'legend names what the rows of each surface exercised: SDK package, version and whether ' +
      'it was the published release or the checkout; host and CLI version, permission mode and ' +
      'plugin state. Columns that differ there are not like for like.',
    '',
    tables.length === 0 ? 'No rows.' : tables.join('\n\n'),
  ].join('\n');
};

const funnelColumns = (steps: ReadonlyArray<FunnelStep>): ReadonlyArray<string> =>
  steps.map(step => step.passed + '/' + step.reached);

const funnelSection = (
  rows: ReadonlyArray<Row>,
  surfaces: ReadonlyArray<SurfaceStats>,
  observation: ReadonlySet<string>
): string =>
  [
    '## Funnel',
    '',
    'Each step shows the rows that got through it over the rows that reached it. A row ' +
      "that never reached a step is not in that step's denominator.",
    '',
    'Surfaces with no executed row are left out, and so are observed rows.',
    '',
    table(
      ['Surface', 'Executed', ...FUNNEL_STEPS.map(step => step.title)],
      [
        [
          'All',
          String(surfaceStats('all', rows, observation).executed),
          ...funnelColumns(funnelOf(rows, observation)),
        ],
        ...surfaces.map(stats => [
          stats.surface,
          String(stats.executed),
          ...funnelColumns(stats.funnel),
        ]),
      ]
    ),
  ].join('\n');

const withoutCost = (stats: SurfaceStats): string =>
  stats.rowsWithoutCost + (stats.rowsWithoutCost === 1 ? ' row' : ' rows') + ' without a cost';

/**
 * A cost summed over rows some of which have none: the sum when every row has a cost, unknown
 * when none has, and otherwise a lower bound followed by `lowerBoundNote`.
 */
const partialCost = (
  rowsWithoutCost: number,
  executed: number,
  known: string,
  lowerBoundNote = ''
): string => {
  if (rowsWithoutCost === 0) return known;

  if (rowsWithoutCost === executed) return 'unknown';

  return 'at least ' + known + lowerBoundNote;
};

const surfacePerSuccess = (stats: SurfaceStats, currency: string): string => {
  if (stats.passed === 0) return 'undefined (no row passed)';

  if (stats.costPerSuccessfulTask === null) return 'unknown (' + withoutCost(stats) + ')';

  return money(currency, stats.costPerSuccessfulTask);
};

const surfaceSection = (surfaces: ReadonlyArray<SurfaceStats>, currency: string): string =>
  [
    '## Per surface',
    '',
    'Cost is what the subject model and the judge cost together. Cost per successful task is ' +
      'the cost of every executed row of the surface, failures included, divided by its passed ' +
      'rows; here it pools every case, and the next section splits it by case. It is undefined ' +
      'when none passed and unknown while a row has no cost; a missing cost is never counted as ' +
      'zero, and a row that ran with no model costs nothing. ' +
      'Time is from the first user message to the first passing answer, over passes that ' +
      'needed no recovery. Surfaces with no executed row are left out.',
    '',
    table(
      [
        'Surface',
        'Executed',
        'Passed',
        'First attempt',
        'After recovery',
        'Failed',
        'Cost',
        'Cost per successful task',
        'First-attempt time to correct answer',
        'Tool output (median)',
      ],
      surfaces.map(stats => [
        stats.surface,
        String(stats.executed),
        String(stats.passed),
        String(stats.firstAttempt),
        String(stats.recovered),
        String(stats.failed),
        partialCost(
          stats.rowsWithoutCost,
          stats.executed,
          money(currency, stats.knownCost),
          ' (' + withoutCost(stats) + ')'
        ),
        surfacePerSuccess(stats, currency),
        stats.firstAttemptMs.median === null
          ? 'n/a'
          : seconds(stats.firstAttemptMs.median) +
            ' (median of ' +
            stats.firstAttemptMs.samples +
            ')',
        stats.toolOutputBytes === null ? 'n/a' : Math.round(stats.toolOutputBytes) + ' B',
      ])
    ),
  ].join('\n');

const perSuccess = (cost: CaseCost, currency: string): string => {
  if (cost.passed === 0) return 'undefined (no row passed)';

  if (cost.costPerSuccessfulTask === null) {
    return (
      'unknown (' +
      cost.rowsWithoutCost +
      (cost.rowsWithoutCost === 1 ? ' row' : ' rows') +
      ' without a cost)'
    );
  }

  return money(currency, cost.costPerSuccessfulTask);
};

const costTable = (
  costs: ReadonlyArray<CaseCost>,
  keyTitle: string,
  shared: ReadonlySet<string>,
  currency: string
): string =>
  table(
    [
      'Case',
      keyTitle,
      'Executed',
      'Passed',
      'Subject cost',
      'Judge cost',
      'Cost per successful task',
    ],
    costs.map(cost => [
      code(cost.caseId) + (shared.has(cost.caseId) ? ' (shared task)' : ''),
      tableText(cost.key),
      String(cost.executed),
      String(cost.passed),
      partialCost(cost.rowsWithoutCost, cost.executed, money(currency, cost.subjectCost)),
      money(currency, cost.judgeCost),
      perSuccess(cost, currency),
    ])
  );

const costSection = (
  rows: ReadonlyArray<Row>,
  config: FirstTaskConfig,
  observation: ReadonlySet<string>
): string => {
  const { currency } = config.budget;
  const shared = sharedTaskCaseIds(config);
  const bySurfaceCosts = caseCosts(rows, 'surface', config, observation);
  const byModelCosts = caseCosts(rows, 'model', config, observation);
  const outside = ungradedSpend(rows, observation);

  return [
    '## Cost per successful task',
    '',
    'The primary measure, per case: the cost of every executed row of the case, failures ' +
      'included, divided by its passed rows. The judge is included: each figure is subject ' +
      'cost plus judge cost, shown apart. A row that ran with no model has a subject cost of ' +
      'zero (basis ' +
      code('no-model') +
      '). The figure is undefined when no row passed and unknown while a row has no cost. The ' +
      'shared task comes first. Rows that spent money and were never graded (blocked after ' +
      'they had started, or observation-only) are in no figure here and are listed at the end.',
    '',
    '### By case and surface',
    '',
    bySurfaceCosts.length === 0
      ? 'No row executed.'
      : costTable(bySurfaceCosts, 'Surface', shared, currency),
    '',
    '### By case and model',
    '',
    byModelCosts.length === 0
      ? 'No row executed.'
      : costTable(byModelCosts, 'Model', shared, currency),
    '',
    '### Spend of rows that were never graded',
    '',
    outside.length === 0
      ? 'None: no blocked, observed or unstarted row spent anything.'
      : table(
          ['Row', 'Outcome', 'Subject cost', 'Judge cost'],
          outside.map(({ row }) => [
            link(code(row.rowId), '#' + rowAnchor(row.rowId)),
            outcomeOf(row, observation) +
              (row.blocked === null ? '' : ' (' + code(row.blocked.reason) + ')'),
            subjectCostOf(row) === null ? 'unknown' : money(currency, subjectCostOf(row) ?? 0),
            money(currency, judgeCostOf(row)),
          ])
        ),
  ].join('\n');
};

const defectsSection = (rows: ReadonlyArray<Row>, config: FirstTaskConfig): string => {
  const groups = defectGroups(rows, config);
  const { currency } = config.budget;

  return [
    '## Defects',
    '',
    'Failed rows grouped by their first failed operation and the tool payload that decided ' +
      'it: one group is one bug to reproduce. Most urgent first: groups that fail the shared ' +
      'task, then by rows affected, severity and what a first attempt costs. "Likely owner" is ' +
      'a team-level guess from what the operation exercises; nobody has confirmed it.',
    '',
    ...(groups.length === 0
      ? ['No row failed.']
      : [
          table(
            [
              '#',
              'First failed operation',
              'Decisive payload',
              'Journeys',
              'Rows',
              'Severity',
              'First-attempt cost',
              'Likely owner',
            ],
            groups.map(group => [
              String(group.priority),
              code(group.operation),
              tableText(group.decisivePayload),
              group.caseIds.map(code).join(', ') +
                (group.affectsSharedTask ? ' (shared task)' : ''),
              String(group.count),
              group.severity,
              group.firstAttemptCost === null ? 'unknown' : money(currency, group.firstAttemptCost),
              tableText(group.likelyOwner),
            ])
          ),
          '',
          ...groups.flatMap(group => [
            group.priority + '. ' + code(group.operation) + ': ' + tableText(group.sampleEvidence),
            '   - Verify by: ' + tableText(group.verifyBy),
            '   - Cheapest rerun: ' + code(group.cheapestRerun),
            '   - Affected rows (' +
              group.count +
              '): ' +
              group.rowIds.map(rowId => link(code(rowId), '#' + rowAnchor(rowId))).join(', '),
          ]),
          '',
          activationNote(groups, config),
        ]),
  ].join('\n');
};

const observationsSection = (
  rows: ReadonlyArray<Row>,
  observation: ReadonlySet<string>
): string => {
  const observed = rows.filter(row => outcomeOf(row, observation) === 'observed');

  return [
    '## Observations',
    '',
    'Rows of observation-only cases: they record what a surface does today. Their checks are ' +
      'shown; they are outside the pass and fail counts and never fail a batch.',
    '',
    observed.length === 0
      ? 'No observation-only row ran.'
      : table(
          ['Row', 'What was observed'],
          observed.map(row => [
            link(code(row.rowId), '#' + rowAnchor(row.rowId)),
            row.turns
              .flatMap(turn =>
                turn.checks.map(
                  check =>
                    'T' + turn.turn + ' ' + code(check.id) + ' ' + (check.passed ? 'yes' : 'no')
                )
              )
              .join(', ') || 'no check recorded',
          ])
        ),
  ].join('\n');
};

const trialsSection = (rows: ReadonlyArray<Row>, observation: ReadonlySet<string>): string => {
  const groups = trialGroups(rows, observation).filter(group => group.n > 0);
  const largest = groups.reduce((max, group) => Math.max(max, group.n), 0);
  const intro = ['## Repeated trials', ''];

  if (groups.length === 0) return [...intro, 'No row executed, so there is no sample.'].join('\n');

  if (largest === 1) {
    return [
      ...intro,
      'Every executed variant ran one trial. n=1 supports no reliability claim: a pass shows ' +
        'the variant can pass, a failure shows it can fail, and neither says how often.',
    ].join('\n');
  }

  return [
    ...intro,
    'n is the number of executed trials of a variant. "At least one" (pass@n) asks whether the ' +
      'variant can pass at all; "every trial" (pass^n) asks whether it can be relied on. The ' +
      'interval is the 95% Wilson interval for the pass rate. A variant with n=1 supports no ' +
      'reliability claim.',
    '',
    table(
      [
        'Case',
        'Surface',
        'Model',
        'n',
        'Passes',
        'Rate',
        '95% interval',
        'At least one (pass@n)',
        'Every trial (pass^n)',
      ],
      groups.map(group =>
        group.n === 1
          ? [
              code(group.caseId),
              group.surface,
              group.model ?? '(no model)',
              '1',
              String(group.passes),
              'n=1',
              'no reliability claim',
              '-',
              '-',
            ]
          : [
              code(group.caseId),
              group.surface,
              group.model ?? '(no model)',
              String(group.n),
              String(group.passes),
              percent(group.passes / group.n),
              percent(group.interval.low) + ' to ' + percent(group.interval.high),
              group.atLeastOnce === 1 ? 'yes' : 'no',
              group.everyTrial === 1 ? 'yes' : 'no',
            ]
      )
    ),
  ].join('\n');
};

const blockedSection = (rows: ReadonlyArray<Row>): string => {
  const blocked = rows.filter(row => row.status === 'blocked');

  return [
    '## Blocked rows',
    '',
    blocked.length === 0
      ? 'No row was blocked.'
      : table(
          ['Row', 'Reason', 'Detail', 'Evidence'],
          blocked.map(row => [
            link(code(row.rowId), '#' + rowAnchor(row.rowId)),
            row.blocked === null ? 'no reason recorded' : code(row.blocked.reason),
            tableText(row.blocked?.detail ?? ''),
            tableText(row.blocked?.evidence ?? ''),
          ])
        ),
  ].join('\n');
};

const RUNNER_FAILURE = 'the runner itself failed';

const whyNotExecuted = (row: Row): string => {
  if (row.status === 'stale')
    return row.statusDetail ?? 'the recording no longer matches its source';

  if (row.status === 'excluded') return row.statusDetail ?? 'out of scope by rule';

  return row.statusDetail ?? 'planned and never started';
};

const otherSection = (rows: ReadonlyArray<Row>): string => {
  const other = rows.filter(
    row => row.status === 'stale' || row.status === 'excluded' || row.status === 'not-run'
  );
  const crashed = other.filter(
    row => row.status === 'not-run' && (row.statusDetail ?? '').startsWith(RUNNER_FAILURE)
  );

  return [
    '## Stale, excluded and not-run rows',
    '',
    other.length === 0
      ? 'None.'
      : table(
          ['Row', 'Status', 'Why'],
          other.map(row => [
            link(code(row.rowId), '#' + rowAnchor(row.rowId)),
            row.status,
            tableText(whyNotExecuted(row)),
          ])
        ),
    ...(crashed.length === 0
      ? []
      : [
          '',
          'Runner failures: ' +
            crashed.length +
            (crashed.length === 1 ? ' row was' : ' rows were') +
            ' not run because the suite itself failed on the variant, which is a harness defect ' +
            'and not a result: ' +
            crashed.map(row => link(code(row.rowId), '#' + rowAnchor(row.rowId))).join(', ') +
            '.',
        ]),
  ].join('\n');
};

const yesNo = (value: boolean | null): string => {
  if (value === null) return 'not reached';

  return value ? 'yes' : 'no';
};

const costLine = (row: Row): string => {
  const subject = subjectCostOf(row);
  const judge = judgeCostOf(row);
  const { currency } = row.cost;
  const ran = row.status === 'passed' || row.status === 'failed';

  if (!ran && row.cost.amount === null && judge === 0) return 'none (the row did not run)';

  if (subject === null && judge === 0) return 'unknown';

  const basis = row.cost.amount === null && subject !== null ? 'no-model' : row.cost.basis;

  return (
    (subject === null ? 'subject unknown' : money(currency, subject) + ' subject (' + basis + ')') +
    (judge === 0 && row.artifacts.judgeCalls === undefined
      ? ''
      : ' + ' + money(currency, judge) + ' judge') +
    (subject === null ? '' : ' = ' + money(currency, spendOf(row)))
  );
};

const appendixEntry = (
  row: Row,
  config: FirstTaskConfig,
  observation: ReadonlySet<string>
): string => {
  const observed = outcomeOf(row, observation) === 'observed';
  const failedChecks = row.turns.flatMap(turn =>
    turn.checks
      .filter(check => (observed ? true : !check.passed && check.diagnostic !== true))
      .map(
        check =>
          '  - T' +
          turn.turn +
          ' ' +
          code(check.id) +
          (observed ? ' (' + yesNo(check.passed) + ')' : '') +
          ': ' +
          tableText(check.evidence)
      )
  );
  const firstFailed = row.turns.flatMap(turn =>
    turn.firstFailedOperation === null
      ? []
      : ['T' + turn.turn + ' ' + code(turn.firstFailedOperation)]
  );
  const model =
    row.model === null
      ? 'none'
      : row.model.label +
        ' (' +
        row.model.provider +
        '; requested ' +
        code(row.model.requestedId) +
        ', advertised ' +
        (row.model.advertisedId === null ? 'none' : code(row.model.advertisedId)) +
        ', observed ' +
        (row.model.observedId === null ? 'none' : code(row.model.observedId)) +
        ')';
  const lines = [
    '<a id="' + rowAnchor(row.rowId) + '"></a>',
    '',
    '### ' + code(row.rowId),
    '',
    '- Status: ' +
      (observed
        ? 'observed (outside the pass and fail counts; the grader recorded ' + row.status + ')'
        : row.status) +
      (row.blocked === null ? '' : ' (' + code(row.blocked.reason) + ')'),
    '- Case: ' +
      code(row.case.id) +
      ' (' +
      row.case.split +
      ', source ' +
      code(row.case.sourceHash) +
      ')',
    '- Surface: ' + surfaceTitle(config, row.surface),
    '- Artifacts: ' + (exercisedOf(row) ?? 'none recorded'),
    '- Model: ' + model,
    '- Trial ' +
      row.trial +
      ', mode ' +
      row.mode +
      ', batch ' +
      code(row.batchId) +
      ', started ' +
      row.startedAt,
    '- Turns: ' +
      turnsOf(row) +
      (row.status === 'passed'
        ? recoveryNote(row, '; passed on the first attempt', '; passed after recovery')
        : '') +
      (firstFailed.length === 0 ? '' : '; first failed operation: ' + firstFailed.join(', ')),
    ...(failedChecks.length === 0
      ? []
      : [observed ? '- Observations:' : '- Failed checks:', ...failedChecks]),
    ...(row.blocked === null
      ? []
      : [
          '- Blocked: ' + tableText(row.blocked.detail),
          '- Evidence: ' + tableText(row.blocked.evidence),
        ]),
    ...(row.status === 'stale' || row.status === 'excluded' || row.status === 'not-run'
      ? ['- Why: ' + tableText(whyNotExecuted(row))]
      : []),
    ...(row.status === 'failed' && row.statusDetail !== undefined
      ? ['- Detail: ' + tableText(row.statusDetail)]
      : []),
    '- Funnel: ' +
      FUNNEL_STEPS.map(step => step.title.toLowerCase() + ' ' + yesNo(row.funnel[step.key])).join(
        ', '
      ),
    '- Dependencies: model ' +
      row.dependencies.model +
      ', backend ' +
      row.dependencies.backend +
      ', judge ' +
      row.dependencies.judge,
    '- Usage: ' +
      (row.usage.modelCalls === null
        ? 'model calls not reported by host, '
        : row.usage.modelCalls + ' model calls, ') +
      row.usage.toolCalls +
      ' tool calls, ' +
      row.usage.inputTokens +
      ' input and ' +
      row.usage.outputTokens +
      ' output tokens, ' +
      row.usage.toolOutputBytes +
      ' B of tool output',
    '- Cost: ' + costLine(row),
    '- Time: ' +
      seconds(row.timing.wallMs) +
      ' wall' +
      (row.timing.firstCorrectAnswerMs === null
        ? ''
        : ', ' + seconds(row.timing.firstCorrectAnswerMs) + ' to the first correct answer'),
    ...(row.cliExitStatus === null ? [] : ['- CLI exit status: ' + row.cliExitStatus]),
    '- Trace: ' + (row.traceRef === null ? 'none' : link(row.traceRef, row.traceRef)),
    '- Rerun: ' + code(row.rerun),
    ...regradedLines(row),
  ];

  return lines.join('\n');
};

/** Renders rows that are already sorted and reconciled. `renderReport` is the checked entry. */
export const renderMarkdown = (
  rows: ReadonlyArray<Row>,
  planned: number,
  config: FirstTaskConfig,
  title: string
): string => {
  const observation = observationCaseIds(config);
  const surfaces = bySurface(rows, observation).filter(stats => stats.executed > 0);

  return (
    [
      header(rows, title),
      countsSection(rows, planned, observation),
      byCaseSection(rows, config, observation),
      dependenciesSection(rows),
      matrixSection(rows, config, observation),
      funnelSection(rows, surfaces, observation),
      trialsSection(rows, observation),
      defectsSection(rows, config),
      observationsSection(rows, observation),
      blockedSection(rows),
      otherSection(rows),
      costSection(rows, config, observation),
      surfaceSection(surfaces, config.budget.currency),
      ['## Rows', '', ...(rows.length === 0 ? ['No rows.'] : [])].join('\n').trimEnd(),
      ...rows.map(row => appendixEntry(row, config, observation)),
    ].join('\n\n') + '\n'
  );
};
