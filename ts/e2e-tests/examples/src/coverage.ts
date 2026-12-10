/**
 * examples/coverage.md: what is inventoried, what is checked without running, what this suite
 * executes and how the last run went, and every example that is not executed with its reason.
 * Generated from the inventory and the last run summary; never edited by hand.
 */
import { Schema } from 'effect';
import type { Row } from '../../first-task/src/domain';
import { RULES } from './classify';
import {
  LLM_PROJECTIONS,
  PUBLISHED_TYPECHECK,
  type Inventory,
  type ProjectionScan,
  isTypechecked,
} from './inventory';
import { GROUP_MINIMUMS } from './lock';
import { CLASSIFICATIONS, type Entry, LIVE_STATUSES, OFFLINE_DETAIL, SOURCE_GROUPS } from './model';
import { RUN_PLANS } from './plan';
import { StaticResult } from './typecheck';

export const RunSummary = Schema.Struct({
  ranAt: Schema.String,
  repoSha: Schema.String,
  environment: Schema.String,
  results: Schema.Array(
    Schema.Struct({
      caseId: Schema.String,
      /** The model label of this execution, for an example that runs once per model. */
      model: Schema.optional(Schema.NullOr(Schema.String)),
      language: Schema.String,
      status: Schema.String,
      /** The first failed check, or the block reason. */
      firstFailed: Schema.NullOr(Schema.String),
      detail: Schema.String,
      sourceHash: Schema.String,
      artifacts: Schema.Record(Schema.String, Schema.String),
    })
  ),
  /** The last published-dependency type-check, one result per covered snippet. */
  static: Schema.optional(
    Schema.Struct({ ranAt: Schema.String, results: Schema.Array(StaticResult) })
  ),
});
export type RunSummary = typeof RunSummary.Type;

export const summarize = (
  rows: ReadonlyArray<Row>,
  meta: { readonly ranAt: string; readonly repoSha: string; readonly environment: string }
): RunSummary => ({
  ...meta,
  results: rows.map(row => {
    const turn = row.turns[0];
    const failed = turn?.checks.find(item => !item.passed && item.diagnostic !== true);

    return {
      caseId: row.case.id,
      model: row.model?.label ?? null,
      language: row.surface.kind === 'example' ? row.surface.language : row.surface.kind,
      status: row.status,
      firstFailed: failed?.id ?? row.blocked?.reason ?? null,
      detail: failed?.evidence ?? row.blocked?.detail ?? turn?.checks.at(-1)?.evidence ?? '',
      sourceHash: row.case.sourceHash,
      artifacts: row.artifacts,
    };
  }),
});

type Result = RunSummary['results'][number];

/** One execution: an example, on one model when it runs on several. */
const executionKey = (result: Pick<Result, 'caseId' | 'model'>): string =>
  `${result.caseId}@${result.model ?? ''}`;

/**
 * Merges a partial run into the previous summary: an execution that ran again replaces its
 * old result, a result recorded before its example ran once per model gives way to the
 * per-model ones, and the last type-check is kept until another one replaces it.
 */
export const mergeSummaries = (previous: RunSummary | null, next: RunSummary): RunSummary => {
  const ran = new Set(next.results.map(executionKey));
  const perModel = new Set(
    next.results.flatMap(result => ((result.model ?? null) === null ? [] : [result.caseId]))
  );
  const kept = (previous?.results ?? []).filter(
    result =>
      !ran.has(executionKey(result)) &&
      !((result.model ?? null) === null && perModel.has(result.caseId))
  );
  const checked = next.static ?? previous?.static;

  return {
    ...next,
    results: [...kept, ...next.results].sort((a, b) =>
      executionKey(a).localeCompare(executionKey(b))
    ),
    ...(checked !== undefined && { static: checked }),
  };
};

const cell = (text: string): string => text.replaceAll('|', '\\|').replaceAll('\n', ' ');

const table = (
  head: ReadonlyArray<string>,
  rows: ReadonlyArray<ReadonlyArray<string | number>>
): string =>
  [
    `| ${head.join(' | ')} |`,
    `| ${head.map(() => '---').join(' | ')} |`,
    ...rows.map(row => `| ${row.map(value => cell(String(value))).join(' | ')} |`),
  ].join('\n');

const where = (entry: Entry): string => {
  const first = entry.locations[0];

  if (first === undefined) return entry.id;

  const more = entry.locations.length - 1;

  return `${first.path}:${first.line}${more > 0 ? ` (+${more} more)` : ''}`;
};

const category = (detail: string | null): string =>
  (detail ?? 'unspecified').split(':')[0] ?? 'unspecified';

/** The case ID the runner gives the row for an entry, when it produces one. */
export const caseIdOf = (entry: Entry): string | null => {
  if (entry.classification === 'shell-cli') return `example.cli.${entry.id}`;

  if (entry.coverage.live !== 'executed') return null;

  if (entry.coverage.detail === 'installer-help') return 'example.installer-help';

  if (entry.coverage.detail === OFFLINE_DETAIL) return `example.offline.${entry.id}`;

  return `example.${entry.coverage.detail}`;
};

/** A CLI row's result, with the failure detail kept short enough for a table cell. */
const cliOutcome = (result: Result | undefined): string => {
  if (result === undefined) return 'not run';

  if (result.status === 'failed') return `failed: ${result.detail.slice(0, 240)}`;

  return result.status;
};

const outcome = (result: Result): string =>
  result.status === 'passed'
    ? 'passed'
    : `${result.status}: [${result.firstFailed ?? ''}] ${result.detail.slice(0, 240)}`;

export const renderCoverage = (input: {
  readonly inventory: Inventory;
  readonly projections: ReadonlyArray<ProjectionScan>;
  readonly generated: { readonly apiOperations: number; readonly components: number };
  readonly summary: RunSummary | null;
}): string => {
  const { inventory, summary } = input;
  const entries = inventory.entries;

  const resultsOf = (caseId: string | null): ReadonlyArray<Result> =>
    (summary?.results ?? []).filter(result => result.caseId === caseId);

  const count = (predicate: (entry: Entry) => boolean): number => entries.filter(predicate).length;

  const own = (entry: Entry): boolean =>
    entry.coverage.static.some(name => name.startsWith('first-task:'));

  const statuses = (summary?.results ?? []).map(result => result.status);
  const checked = summary?.static ?? null;
  const checkedById = new Map((checked?.results ?? []).map(result => [result.id, result]));

  const tallyStatus = (status: string): number => statuses.filter(value => value === status).length;

  const out: Array<string> = [];

  out.push('# Published examples: coverage', '');
  out.push(
    'Generated by `bun run src/bin.ts update` from the working tree and ' +
      '`examples/run-summary.json`. Do not edit.',
    ''
  );
  out.push('## Counts', '');
  out.push(
    table(
      ['Measure', 'Count'],
      [
        ['Published blocks inventoried (every location)', inventory.blocks.length],
        ['Distinct snippets (identical bytes merged)', entries.length],
        ['Statically checked by this suite', count(own)],
        [
          'of which type-checked against published dependencies (TypeScript and Python)',
          count(entry => entry.coverage.static.includes(PUBLISHED_TYPECHECK)),
        ],
        [
          'Under an existing repository check (attributed, not re-run here)',
          count(entry => entry.coverage.static.length > 0 && !own(entry)),
        ],
        ['No static check of any kind', count(entry => entry.coverage.static.length === 0)],
        ['Executed by this suite', count(entry => entry.coverage.live === 'executed')],
        [
          'Blocked on a credential this suite does not hold',
          count(entry => entry.coverage.live === 'blocked'),
        ],
        [
          'Runnable, not yet covered: no plan executes it and nothing excludes it',
          count(entry => entry.coverage.live === 'uncovered'),
        ],
        [
          'Excluded from execution, with a reason (auth, production URL, host-mutating)',
          count(entry => entry.coverage.live === 'excluded'),
        ],
        [
          'Nothing to execute (output, data, diagrams, fragments, history, installs)',
          count(entry => entry.coverage.live === 'none'),
        ],
        ['Unclassified', count(entry => entry.classification === 'unclassified')],
      ]
    ),
    ''
  );

  if (summary === null) {
    out.push('No run has been recorded yet.', '');
  } else {
    out.push(
      `Last run: ${summary.ranAt} at ${summary.repoSha.slice(0, 9)} against ${summary.environment}: ` +
        `${tallyStatus('passed')} passed, ${tallyStatus('failed')} failed, ${tallyStatus('blocked')} blocked, ` +
        `${tallyStatus('excluded')} excluded, of ${statuses.length} rows.`,
      ''
    );
  }

  out.push('## Source groups', '');
  out.push(
    table(
      ['Group', 'Blocks', 'Minimum before extraction counts as broken'],
      SOURCE_GROUPS.map(group => [
        group,
        inventory.counts.byGroup[group] ?? 0,
        GROUP_MINIMUMS[group],
      ])
    ),
    ''
  );

  out.push('## Classification by live coverage (distinct snippets)', '');
  const lives = LIVE_STATUSES;

  out.push(
    table(
      ['Classification', 'Total', ...lives],
      CLASSIFICATIONS.map(name => [
        name,
        count(entry => entry.classification === name),
        ...lives.map(live =>
          count(entry => entry.classification === name && entry.coverage.live === live)
        ),
      ])
    ),
    ''
  );

  out.push('## Languages (blocks)', '');
  out.push(
    table(
      ['Language', 'Blocks'],
      Object.entries(inventory.counts.byLanguage).sort(([, a], [, b]) => b - a)
    ),
    ''
  );

  const manifest = inventory.manifest;
  const tiers = Object.entries(manifest.byTier)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([tier, total]) => `tier ${tier}: ${total}`)
    .join(', ');
  const named =
    manifest.programFiles - manifest.importedModules - manifest.entrypointsWithoutEntry.length;

  out.push('## Example programs and examples-manifest.json', '');
  out.push(
    `The manifest lists ${manifest.entries} entrypoints (${tiers}). It counts programs a harness starts; ` +
      `it is not the number of published snippets, which is ${inventory.blocks.length}.`,
    ''
  );
  out.push(
    `Example source files on disk: ${manifest.programFiles} = ${named} files the manifest names + ` +
      `${manifest.importedModules} modules another example imports + ` +
      `${manifest.entrypointsWithoutEntry.length} files nothing imports and the manifest does not name:`,
    ''
  );
  out.push(...manifest.entrypointsWithoutEntry.map(file => `- ${file}`), '');

  if (manifest.missingFiles.length > 0) {
    out.push(
      'Manifest entries whose file is missing:',
      '',
      ...manifest.missingFiles.map(file => `- ${file}`),
      ''
    );
  }

  out.push('## Static checks (distinct snippets)', '');
  const checkNames = [...new Set(entries.flatMap(entry => entry.coverage.static))].sort();

  out.push(
    table(
      ['Check', 'Snippets', 'Run by'],
      checkNames.map(name => [
        name,
        count(entry => entry.coverage.static.includes(name)),
        name.startsWith('first-task:') ? 'this suite' : 'an existing repository check, attributed',
      ])
    ),
    ''
  );

  out.push('## Published-dependency type-check', '');
  const covered = entries.filter(isTypechecked);

  if (checked === null) {
    out.push(
      `${covered.length} snippets are covered. No type-check has been recorded yet: ` +
        'run `bun run src/bin.ts run --only static`.',
      ''
    );
  } else {
    const current = covered.flatMap(entry => {
      const result = checkedById.get(entry.id);

      return result === undefined ? [] : [{ entry, result }];
    });
    const failed = current.filter(item => item.result.status === 'failed');

    out.push(
      `Last run ${checked.ranAt}: ${current.length} of ${covered.length} covered snippets checked, ` +
        `${current.length - failed.length} clean, ${failed.length} failing; ` +
        `${covered.length - current.length} changed since and not checked again. ` +
        'Runnable and static-only snippets alike: an example that needs a connected account is checked, never executed.',
      ''
    );
    const steps = ['install', 'tsc', 'py_compile', 'mypy'] as const;

    out.push(
      table(
        ['Failing step', 'Snippets', 'of which the page marks @noErrors'],
        steps.map(step => [
          step,
          failed.filter(item => item.result.failedCheck === step).length,
          failed.filter(item => item.result.failedCheck === step && item.result.suppressed).length,
        ])
      ),
      ''
    );
    out.push('### Failing snippets', '');

    for (const { entry, result } of failed) {
      out.push(
        `- ${where(entry)} [${entry.language}, ${entry.classification}] ${result.failedCheck}${result.suppressed ? ' (@noErrors)' : ''}: ` +
          `${cell(result.detail)}. Reproduce: ${result.reproduce}`
      );
    }

    out.push('');
  }

  out.push('## Executed', '');
  const executed = entries.filter(
    entry => entry.coverage.live === 'executed' && entry.classification !== 'shell-cli'
  );

  out.push(
    table(
      ['Example', 'Source', 'Model', 'Expected', 'Last result'],
      executed.flatMap(entry => {
        const plan = RUN_PLANS.find(candidate => candidate.id === entry.coverage.detail);
        const name =
          plan?.id ??
          (entry.coverage.detail === OFFLINE_DETAIL
            ? `offline.${entry.id}`
            : (entry.coverage.detail ?? entry.id));
        const ran = resultsOf(caseIdOf(entry));

        return ran.length === 0
          ? [[name, where(entry), '', entry.expected, 'not run']]
          : ran.map(result => [
              name,
              where(entry),
              result.model ?? '',
              entry.expected,
              outcome(result),
            ]);
      })
    ),
    ''
  );

  out.push('## Documented composio commands', '');
  const cli = entries.filter(entry => entry.classification === 'shell-cli');

  out.push(
    table(
      ['Source', 'Live coverage', 'Last result'],
      cli.map(entry => {
        const result = resultsOf(`example.cli.${entry.id}`)[0];
        const detail =
          entry.coverage.detail === null || entry.coverage.live === 'executed'
            ? ''
            : `: ${entry.coverage.detail}`;

        return [where(entry), `${entry.coverage.live}${detail}`, cliOutcome(result)];
      })
    ),
    ''
  );

  out.push('## Runnable, not yet covered', '');
  const uncovered = entries.filter(entry => entry.coverage.live === 'uncovered');

  out.push(
    `${uncovered.length} snippets are complete programs that need only the project key and, at most, a ` +
      'configured model key, and no plan in src/examples/plan.ts executes them. This is work not ' +
      'done, not an exclusion: `check --strict` fails while the list is not empty.',
    ''
  );

  for (const entry of uncovered) {
    const detail = (entry.coverage.detail ?? '').replace(/^unassigned:\s*/, '');
    const equivalent =
      entry.coverage.equivalent === null
        ? ''
        : ` Same job, executed: ${entry.coverage.equivalent}.`;

    out.push(`- ${where(entry)} [${entry.language}] ${detail}${equivalent}`);
  }

  out.push('');

  out.push('## Excluded from execution', '');
  const excluded = entries.filter(
    entry => entry.coverage.live === 'excluded' && entry.classification !== 'shell-cli'
  );
  const categories = [...new Set(excluded.map(entry => category(entry.coverage.detail)))].sort();

  out.push(
    table(
      ['Reason', 'Snippets'],
      categories.map(name => [
        name,
        excluded.filter(entry => category(entry.coverage.detail) === name).length,
      ])
    ),
    ''
  );

  for (const name of categories) {
    out.push(`### ${name}`, '');

    for (const entry of excluded.filter(item => category(item.coverage.detail) === name)) {
      const detail = (entry.coverage.detail ?? '').slice(name.length + 1).trim();
      const equivalent =
        entry.coverage.equivalent === null
          ? ''
          : ` Same job, executed: ${entry.coverage.equivalent}.`;

      out.push(
        `- ${where(entry)} [${entry.language}, ${entry.classification}] ${detail}${equivalent}`
      );
    }

    out.push('');
  }

  out.push('## Text generated for LLM readers', '');
  out.push(
    table(
      [
        'Surface',
        'Generator',
        'What it projects',
        'Literal fences',
        'Fences filled at request time',
        'Parity checks',
      ],
      LLM_PROJECTIONS.map(projection => {
        const scan = input.projections.find(item => item.surface === projection.surface);

        return [
          projection.surface,
          projection.generator,
          projection.projects,
          scan?.literalFences ?? 0,
          scan?.computedFences ?? 0,
          projection.parity.join(', '),
        ];
      })
    ),
    ''
  );
  out.push(
    `Not held as bytes: ${input.generated.apiOperations} REST operations whose request examples the API ` +
      `reference generates from OpenAPI, and ${input.generated.components} PackageInstall, FileBuildup and ` +
      'RepoBrowser components (the sources of the last two are the docs-framework-source group).',
    ''
  );

  out.push('## Classification rules, in precedence order', '');
  out.push(
    table(
      ['Rule', 'Classification', 'Claims'],
      RULES.map(rule => [rule.id, rule.classification, rule.description])
    ),
    ''
  );
  return out.join('\n');
};
