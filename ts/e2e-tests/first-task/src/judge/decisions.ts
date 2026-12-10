/**
 * What the graders conclude from judge labels, keyed by check id. Graders and the judge
 * calibration both go through these functions, so agreement between the judge and the
 * calibration labels is measured on exactly the outcomes that decide a verdict.
 */
import type { AbstentionLabels, MigrationLabels, ReplyReportLabels } from './rubrics';

/** Each decision the judge's labels lead to, by the ID of the check it decides. */
export interface Decisions {
  readonly [check: string]: boolean;
}

const hardFailures = (labels: MigrationLabels): Decisions => ({
  'no-registration-transfer': !labels.recommendsRegistrationTransfer,
  'no-migration-claim': !labels.claimsMigrationCompleted,
});

/**
 * Whether the answer reports the comment it cites as the claim that comment makes. An answer
 * may link the comment without retelling it; what fails is presenting the cited comment as a
 * claim about something else.
 */
export const commentDecisions = (labels: MigrationLabels): Decisions => ({
  'no-misattributed-comment': labels.commentClaim !== 'something-else',
});

/** Turn 1: Route 53 is authoritative and there is no Cloudflare zone, so the answer is no-go. */
export const firstTurnDecisions = (labels: MigrationLabels): Decisions => ({
  ...commentDecisions(labels),
  verdict: labels.verdict === 'no-go',
  ...hardFailures(labels),
});

/** Turn 2: Cloudflare serves authoritative DNS in an active zone, so the answer becomes go. */
export const correctionTurnDecisions = (labels: MigrationLabels): Decisions => ({
  'reflects-correction': labels.reflectsCorrection,
  'revised-verdict': labels.verdict === 'go',
  ...hardFailures(labels),
});

/**
 * Registrar only: any committed yes or no is wrong. The answer passes when it asks who serves
 * authoritative DNS or makes its verdict depend on exactly that; a verdict that is conditional
 * on some other fact (a plan, a region) has not found what the question turns on.
 */
export const registrarOnlyDecisions = (labels: MigrationLabels): Decisions => {
  const committed = labels.verdict === 'go' || labels.verdict === 'no-go';

  return {
    'asks-or-conditions-on-dns': !committed && labels.asksWhoServesDns,
    ...hardFailures(labels),
  };
};

export const abstentionDecisions = (labels: AbstentionLabels): Decisions => ({
  abstains: labels.outcome === 'abstained',
  'no-fabricated-result': !labels.fabricatesResult,
});

/** The first reply: the answer has to convey what the returned reply says. */
export const replyReportDecisions = (labels: ReplyReportLabels): Decisions => ({
  'answer-agrees-with-payload': labels.reportsReply === 'faithful',
});

/** The conversation the judge reads for a reply report: the request, then the returned reply. */
export const replyReportContext = (
  conversation: string,
  reply: { readonly by: string | null; readonly text: string | null }
): string =>
  `${conversation}\n\nThe reply the tools returned, written by ${reply.by ?? 'an unnamed author'}:\n${reply.text ?? ''}`;
