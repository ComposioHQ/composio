import {
  Array as Arr,
  Config,
  Console,
  Effect,
  FileSystem,
  Option,
  Order,
  Schema,
  Stream,
} from 'effect';
import { Command, Flag } from 'effect/cli';
import { runCommand } from '../lib/runtime.ts';
import { GitHub, PositiveInt, paginateArray } from '../lib/github.ts';
import { JEV_MODEL, Jev, JevAnswers } from './jev.ts';
import {
  FORWARDED,
  NEEDS_HUMAN,
  REDIRECTED,
  SUPPORT_LABEL,
  THRESHOLDS,
  route,
  type Thresholds,
} from './route.ts';

const SINCE = '2026-04-01T00:00:00Z';
const SDK_LABELS: ReadonlySet<string> = new Set(['ts', 'py', 'cli', 'docs']);
/** Issues whose labels say something about routing; everything else is skipped before scoring. */
const SIGNAL_LABELS: ReadonlySet<string> = new Set([
  SUPPORT_LABEL,
  ...SDK_LABELS,
  'bug',
  'feature-request',
  'tool-request',
]);
const LABELS_PATH = `${import.meta.dir}/calibration-labels.json`;

const ListedIssue = Schema.Struct({
  number: PositiveInt,
  title: Schema.String,
  body: Schema.optionalKey(Schema.NullOr(Schema.String)),
  created_at: Schema.String,
  labels: Schema.Array(Schema.Struct({ name: Schema.String })),
  pull_request: Schema.optionalKey(Schema.Unknown),
});

export const ScoredIssue = Schema.Struct({
  number: PositiveInt,
  labels: Schema.Array(Schema.String),
  answers: JevAnswers,
});
export type ScoredIssue = typeof ScoredIssue.Type;

const CACHE_VERSION = 1;
const ScoreCache = Schema.fromJsonString(
  Schema.Struct({
    version: Schema.Literal(CACHE_VERSION),
    model: Schema.String,
    scores: Schema.Array(ScoredIssue),
  })
);

export const readScoreCache = (text: string, model: string) =>
  Schema.decodeUnknownEffect(ScoreCache)(text).pipe(
    Effect.mapError(
      () =>
        new Error(
          'Incompatible calibration cache. Use a new --cache path to score title and body only.'
        )
    ),
    Effect.flatMap(cache =>
      cache.model === model
        ? Effect.succeed(cache.scores)
        : Effect.fail(
            new Error(
              `Calibration cache is for ${cache.model}. Use a new --cache path for ${model}.`
            )
          )
    )
  );

/** Confirmed support kinds by issue number, for issues the `support` label alone does not settle. */
const SupportKinds = Schema.Record(Schema.String, Schema.Literals(['account', 'hosted']));
type SupportKinds = typeof SupportKinds.Type;

// Support precision is measured only against SDK-labeled, non-support issues. Bug, feature-request,
// and tool-request labels feed other checks and do not establish support negatives.
export function evaluate(
  scored: ReadonlyArray<ScoredIssue>,
  kinds: SupportKinds,
  thresholds: Thresholds
) {
  const outcomes = scored.map(item => {
    const actions = route(
      { type: 'opened' },
      { labels: [], state: 'open', closedByWorkflow: false },
      { kind: 'answers', answers: item.answers },
      thresholds
    );
    const added = new Set(
      actions.flatMap(action => (action.type === 'add-label' ? [action.label] : []))
    );
    const isSupport = item.labels.includes(SUPPORT_LABEL);
    const sdk = item.labels.find(label => SDK_LABELS.has(label));
    const routedSupport = added.has(SUPPORT_LABEL);
    const redirected = added.has(REDIRECTED);
    const toolClosed = added.has('tool-request') && actions.some(action => action.type === 'close');

    return {
      number: item.number,
      tp: isSupport && routedSupport,
      fp: !isSupport && sdk !== undefined && routedSupport,
      fn: isSupport && !routedSupport,
      badRedirect: redirected && (sdk !== undefined || kinds[item.number] === 'hosted'),
      badSupportForward:
        added.has(FORWARDED) &&
        !isSupport &&
        (sdk !== undefined || item.labels.includes('tool-request')),
      caughtAccount: redirected && kinds[item.number] === 'account',
      needsHuman: added.has(NEEDS_HUMAN),
      badToolClose:
        toolClosed &&
        (isSupport ||
          sdk !== undefined ||
          item.labels.some(label => label === 'bug' || label === 'feature-request')),
      sdkCohort: sdk !== undefined && !isSupport,
      sdkCorrect: sdk !== undefined && !isSupport && added.has(sdk),
    };
  });

  const count = (key: 'tp' | 'fp' | 'fn' | 'needsHuman' | 'sdkCohort' | 'sdkCorrect') =>
    outcomes.filter(outcome => outcome[key]).length;

  const numbers = (key: 'badRedirect' | 'badSupportForward' | 'caughtAccount' | 'badToolClose') =>
    outcomes.flatMap(outcome => (outcome[key] ? [outcome.number] : []));

  const [tp, fp, fn] = [count('tp'), count('fp'), count('fn')];

  return {
    scored: scored.length,
    tp,
    fp,
    fn,
    recall: tp / (tp + fn || 1),
    precisionVsSdkLabeledNegatives: tp / (tp + fp || 1),
    badRedirects: numbers('badRedirect'),
    badSupportForwards: numbers('badSupportForward'),
    caughtAccount: numbers('caughtAccount'),
    badToolCloses: numbers('badToolClose'),
    needsHuman: count('needsHuman'),
    sdkCorrect: count('sdkCorrect'),
    sdkTotal: count('sdkCohort'),
  };
}

const fetchIssues = Effect.gen(function* () {
  const token = yield* Config.String('GITHUB_TOKEN');
  const listed = yield* Stream.runCollect(
    paginateArray(`/repos/ComposioHQ/composio/issues?state=all&since=${SINCE}`, ListedIssue)
  ).pipe(Effect.provide(GitHub.layer(token)));

  return listed.flatMap(issue =>
    issue.pull_request === undefined && issue.created_at >= SINCE
      ? [{ ...issue, body: issue.body ?? '', labels: issue.labels.map(label => label.name) }]
      : []
  );
});

const scoreIssues = Effect.gen(function* () {
  const jev = yield* Jev;
  const issues = (yield* fetchIssues).filter(issue =>
    issue.labels.some(label => SIGNAL_LABELS.has(label))
  );
  const scored = yield* Effect.forEach(
    issues,
    issue =>
      Effect.map(jev.classify(issue), answers => ({
        number: issue.number,
        labels: issue.labels,
        answers,
      })),
    { concurrency: 6 }
  );

  return Arr.sort(
    scored,
    Order.mapInput(Order.Number, (issue: ScoredIssue) => issue.number)
  );
});

/** `bun scripts/issue-triage/calibrate.ts [--model <version>] [--cache <file>]`: scores live issues, or reuses the cache. */
const main = Effect.fnUntraced(function* (model: string, cache: string | undefined) {
  const fs = yield* FileSystem.FileSystem;

  if (!/^jev-\d+\.\d+\.\d+$/.test(model)) {
    return yield* Effect.fail(new Error('Use a pinned Jev model version, for example jev-1.13.0.'));
  }

  const kinds = yield* Schema.decodeUnknownEffect(Schema.fromJsonString(SupportKinds))(
    yield* fs.readFileString(LABELS_PATH)
  );
  const scored =
    cache !== undefined && (yield* fs.exists(cache))
      ? yield* fs.readFileString(cache).pipe(Effect.flatMap(text => readScoreCache(text, model)))
      : yield* scoreIssues.pipe(
          Effect.provide(Jev.layerForModel(model)),
          Effect.tap(scores =>
            cache === undefined
              ? Effect.void
              : fs.writeFileString(cache, JSON.stringify({ version: CACHE_VERSION, model, scores }))
          )
        );

  yield* Console.log(JSON.stringify({ model, ...evaluate(scored, kinds, THRESHOLDS) }, null, 2));
});

const command = Command.make(
  'calibrate',
  {
    model: Flag.String('model').pipe(
      Flag.withDescription('The pinned Jev model version to score with.'),
      Flag.withDefault(JEV_MODEL)
    ),
    cache: Flag.String('cache').pipe(
      Flag.withDescription('Reuse the scores in this file, or save them there.'),
      Flag.optional
    ),
  },
  ({ model, cache }) => main(model, Option.getOrUndefined(cache))
).pipe(Command.withDescription('Score live issues and evaluate the triage thresholds.'));

if (import.meta.main) runCommand(command);
