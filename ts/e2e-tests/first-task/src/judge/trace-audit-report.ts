import { Schema } from 'effect';
import { median } from 'knotkit/distribution';
import type { ModelConfig } from '../config';
import { costOf, sumCosts } from '../model/pricing';
import { AuditStatus } from './trace-audit';

const Usage = Schema.Struct({
  inputTokens: Schema.Number,
  outputTokens: Schema.Number,
  reportedCost: Schema.optional(Schema.Number),
});
const Attempt = Schema.Struct({
  result: Schema.NullOr(Schema.Struct({ status: AuditStatus })),
  usage: Schema.Array(Usage),
});
const arms = ['baseline', 'audit'] as const;
type Arm = (typeof arms)[number];

export const AuditResults = Schema.Struct({
  model: Schema.String,
  results: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      traceDigest: Schema.String,
      surface: Schema.Literals(['sdk', 'host']),
      throughComposio: Schema.Boolean,
      recordedGate: Schema.Boolean,
      attempts: Schema.Tuple([
        Schema.Struct({ baseline: Attempt, audit: Attempt }),
        Schema.Struct({ baseline: Attempt, audit: Attempt }),
      ]),
    })
  ),
});
type AuditResults = typeof AuditResults.Type;
type ScoredTrace = AuditResults['results'][number];

export const HumanLabels = Schema.Array(
  Schema.Struct({
    id: Schema.String,
    traceDigest: Schema.String,
    label: Schema.NullOr(AuditStatus),
    reason: Schema.String,
  })
);
type HumanLabels = typeof HumanLabels.Type;

const consensus = (row: ScoredTrace, arm: Arm) => {
  const [first, second] = row.attempts.map(attempt => attempt[arm].result?.status);

  return first && first === second ? first : 'unresolved';
};

export const auditReport = (
  { model, results }: AuditResults,
  config: ModelConfig,
  labelPacket: HumanLabels = []
): string => {
  const labels = new Map(labelPacket.map(row => [row.id, row.label]));
  const labelled = results.flatMap(row => {
    const label = labels.get(row.id);

    return label == null ? [] : [{ row, label }];
  });
  const lines = [
    '# First-task trace audit',
    '',
    `Judge \`${model}\`. The two arms read the same frozen traces. Each arm ran twice.`,
    '',
    '| Arm | Requests with usage | Median input tokens per request | Judge cost (USD) | Matching repeats |',
    '| --- | ---: | ---: | ---: | ---: |',
  ];

  for (const arm of arms) {
    const usages = results.flatMap(row => row.attempts.flatMap(attempt => attempt[arm].usage));
    const tokens = usages.map(usage => usage.inputTokens);
    const cost =
      sumCosts(usages.map(usage => costOf(usage, config))).amount?.toFixed(4) ?? 'unknown';
    const matches = results.filter(row => consensus(row, arm) !== 'unresolved').length;

    lines.push(
      `| ${arm} | ${tokens.length} | ${tokens.length ? median(tokens) : 'unknown'} | ${cost} | ${matches}/${results.length} |`
    );
  }

  lines.push(
    '',
    '| Surface | Sample | Recorded gate passes | Stable live gate passes | Stable grounded completion | Both sources via Composio | Completion without both sources via Composio | Audit inconclusive or unstable |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |'
  );

  for (const surface of ['sdk', 'host'] as const) {
    const rows = results.filter(row => row.surface === surface);
    const completed = rows.filter(row => consensus(row, 'audit') === 'pass');

    const count = (predicate: (row: ScoredTrace) => boolean) => rows.filter(predicate).length;

    lines.push(
      `| ${surface} | ${rows.length} | ${count(row => row.recordedGate)} | ${count(row => consensus(row, 'baseline') === 'pass')} | ${completed.length} | ${count(row => row.throughComposio)} | ${completed.filter(row => !row.throughComposio).length} | ${count(row => ['insufficient-evidence', 'unresolved'].includes(consensus(row, 'audit')))} |`
    );
  }

  const differences = results.filter(row => consensus(row, 'baseline') !== consensus(row, 'audit'));

  lines.push(
    '',
    `The two arms had different outcomes on ${differences.length} traces (including abstentions and unstable repeats).`
  );

  if (labelled.length === 0) {
    lines.push('', 'Independent labels are pending. False-pass counts are unavailable.');
  } else {
    lines.push(
      '',
      '| Arm | Stable passes on human-labelled failures | Stable failures on human-labelled passes |',
      '| --- | ---: | ---: |'
    );

    for (const arm of arms) {
      const falsePasses = labelled.filter(
        ({ row, label }) => label === 'fail' && consensus(row, arm) === 'pass'
      ).length;
      const falseFailures = labelled.filter(
        ({ row, label }) => label === 'pass' && consensus(row, arm) === 'fail'
      ).length;

      lines.push(`| ${arm} | ${falsePasses} | ${falseFailures} |`);
    }

    lines.push(
      '',
      `Independent labels supplied for ${labelled.length}/${results.length} traces. The baseline requires both sources through Composio, so some failures on human-labelled passes reflect that requirement.`
    );
  }

  return lines.join('\n') + '\n';
};

/** Verify disagreements and abstentions, with a few agreements mixed in as blind controls. */
export const priorityReviews = ({ results }: AuditResults): ReadonlySet<string> => {
  const disagreements = results.filter(row => {
    const baseline = consensus(row, 'baseline');
    const audit = consensus(row, 'audit');

    return baseline !== audit || audit === 'unresolved' || audit === 'insufficient-evidence';
  });
  const ids = new Set(disagreements.map(row => row.id));

  for (const status of ['pass', 'fail'] as const) {
    const controls = results.filter(row => !ids.has(row.id) && consensus(row, 'audit') === status);

    for (const row of controls.slice(0, 2)) ids.add(row.id);
  }

  return ids;
};
