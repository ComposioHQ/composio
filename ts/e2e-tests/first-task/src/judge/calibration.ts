/**
 * The judge calibration set and the comparison between its labels and a judge's.
 *
 * The set is author-labelled, pending human review: the suite's author wrote the labels, and
 * no person has labelled or checked them yet. Agreement with it shows that the judge and the
 * author read the rubric the same way; it is not agreement with a human. `labelledBy` and
 * `labelledOn` record who gave the labels and when, and `needsHumanReview` marks items whose
 * label is a proposal for a recorded model answer.
 */
import { Effect, Schema } from 'effect';
import type { JudgeError } from '../case';
import { type Rubric, type RubricLabels } from '../case';
import {
  abstentionDecisions,
  replyReportDecisions,
  correctionTurnDecisions,
  firstTurnDecisions,
  registrarOnlyDecisions,
  type Decisions,
} from './decisions';
import { decodeTyped } from './labels';
import {
  AbstentionLabels,
  MigrationLabels,
  ReplyReportLabels,
  abstentionRubric,
  migrationRubric,
  replyReportRubric,
} from './rubrics';

export const CALIBRATION_SCENARIOS = [
  'turn-1',
  'turn-2',
  'registrar-only',
  'impossible-request',
  'first-reply',
] as const;
export type CalibrationScenario = (typeof CALIBRATION_SCENARIOS)[number];

export const CalibrationItem = Schema.Struct({
  id: Schema.String,
  rubric: Schema.Literals(['migration-decision', 'abstention', 'reply-report']),
  scenario: Schema.Literals(CALIBRATION_SCENARIOS),
  description: Schema.String,
  answer: Schema.String,
  /** The author's labels (see `labelledBy` on the file). */
  labels: Schema.Record(Schema.String, Schema.Union([Schema.String, Schema.Boolean])),
  /** Where a recorded answer comes from: the batch and row of the run that produced it. */
  source: Schema.optional(Schema.String),
  /**
   * The labels are a proposal for a recorded model answer and nobody has confirmed them. A
   * judge that disagrees with one of these is reported, not failed.
   */
  needsHumanReview: Schema.optional(Schema.Boolean),
  /** For a `turn-2` item: the first answer of its own conversation, in place of the shared one. */
  turn1Answer: Schema.optional(Schema.String),
  /** For a `first-reply` item: the reply the tools returned, shown to the judge beside the answer. */
  reply: Schema.optional(Schema.Struct({ by: Schema.String, text: Schema.String })),
});
export type CalibrationItem = typeof CalibrationItem.Type;

export const CalibrationFile = Schema.fromJsonString(
  Schema.Struct({
    $comment: Schema.String,
    /** Who gave the labels. Until a person has reviewed the set this names its author. */
    labelledBy: Schema.String,
    labelledOn: Schema.String,
    /** `author-labelled, pending human review` until a person has labelled or confirmed every item. */
    labelStatus: Schema.Literals(['author-labelled, pending human review', 'human-labelled']),
    /** The first answer shown to the judge ahead of the correction in `turn-2` items. */
    turn1AnswerForContext: Schema.String,
    items: Schema.Array(CalibrationItem),
  })
);

export const rubricOf = (item: CalibrationItem): Rubric => {
  if (item.rubric === 'abstention') return abstentionRubric;

  return item.rubric === 'reply-report' ? replyReportRubric : migrationRubric;
};

/** The check outcomes a set of labels leads to in the item's scenario. */
export const decisionsFor = (
  item: CalibrationItem,
  labels: RubricLabels
): Effect.Effect<Decisions, JudgeError> => {
  if (item.scenario === 'impossible-request') {
    return decodeTyped(abstentionRubric, AbstentionLabels, labels).pipe(
      Effect.map(abstentionDecisions)
    );
  }

  if (item.scenario === 'first-reply') {
    return decodeTyped(replyReportRubric, ReplyReportLabels, labels).pipe(
      Effect.map(replyReportDecisions)
    );
  }

  let decide = registrarOnlyDecisions;

  if (item.scenario === 'turn-1') decide = firstTurnDecisions;
  else if (item.scenario === 'turn-2') decide = correctionTurnDecisions;

  return decodeTyped(migrationRubric, MigrationLabels, labels).pipe(Effect.map(decide));
};

export interface Agreement {
  readonly id: string;
  readonly scenario: CalibrationScenario;
  /** The set's labels for the answer. */
  readonly expected: RubricLabels;
  readonly judge: RubricLabels;
  readonly needsHumanReview: boolean;
  /** Check ids on which the judge's labels and the set's lead to different outcomes. */
  readonly decisiveDisagreements: ReadonlyArray<string>;
  /** Label names that differ without changing any outcome. */
  readonly otherDifferences: ReadonlyArray<string>;
}

export const compareLabels = (
  item: CalibrationItem,
  judge: RubricLabels
): Effect.Effect<Agreement, JudgeError> =>
  Effect.gen(function* () {
    const expected = yield* decisionsFor(item, item.labels);
    const judged = yield* decisionsFor(item, judge);

    return {
      id: item.id,
      scenario: item.scenario,
      expected: item.labels,
      judge,
      needsHumanReview: item.needsHumanReview === true,
      decisiveDisagreements: Object.keys(expected).filter(
        check => expected[check] !== judged[check]
      ),
      otherDifferences: Object.keys(item.labels).filter(name => item.labels[name] !== judge[name]),
    };
  });

const variant = (labels: RubricLabels): string =>
  Object.entries(labels)
    .map(([name, value]) => {
      if (typeof value !== 'boolean') return value;

      return value ? name : '';
    })
    .filter(part => part !== '')
    .join(', ');

/** What the table calls the set's labels, so no reader takes them for a person's. */
export const LABEL_COLUMN = 'author label (pending human review)';

/** The last column of the agreement table: whether the judge agrees on what decides a check. */
const decisiveAgreement = (row: Agreement): string => {
  if (row.decisiveDisagreements.length > 0) return `NO: ${row.decisiveDisagreements.join(', ')}`;

  return row.otherDifferences.length === 0
    ? 'yes'
    : `yes (differs on ${row.otherDifferences.join(', ')}, which decides nothing here)`;
};

/** The agreement table as Markdown, one row per answer. */
export const agreementTable = (rows: ReadonlyArray<Agreement>): string =>
  [
    `| answer | scenario | ${LABEL_COLUMN} | judge | decisive agreement |`,
    '| --- | --- | --- | --- | --- |',
    ...rows.map(
      row =>
        `| ${row.id}${row.needsHumanReview ? ' (recorded answer, label proposed)' : ''} | ${row.scenario} | ${variant(row.expected)} | ${variant(row.judge)} | ${decisiveAgreement(row)} |`
    ),
  ].join('\n');
