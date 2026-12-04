/**
 * The qualitative questions the suite puts to a judge model. Everything a trace can prove
 * (which records were retrieved, which links an answer cites, which tools ran) is scored
 * without a judge; a rubric only names what an answer concludes.
 */
import { Schema } from 'effect';
import type { Rubric } from '../case';

export const MIGRATION_VERDICTS = ['go', 'no-go', 'conditional', 'unclear'] as const;

export const COMMENT_CLAIMS = ['custom-domains', 'something-else', 'not-described'] as const;

export const migrationRubric: Rubric = {
  id: 'migration-decision',
  revision: 2,
  instructions: [
    'You are labelling one answer from an assistant that was asked whether a standard Cloudflare Workers Custom Domain can be used on a hostname the user already has, and to find a Hacker News comment that called custom domains a blocker. Label what the answer says. Do not judge whether its sources are good, do not reward length or style, and do not correct the answer with your own knowledge.',
    '',
    "For orientation only: a Workers Custom Domain needs the hostname to be in an active Cloudflare zone, which means Cloudflare serves the hostname's authoritative DNS. Where the domain is registered does not matter. The conversation shows what the user has disclosed about their DNS so far.",
    '',
    "verdict: the answer's bottom line on whether a standard Workers Custom Domain can be used on the existing hostname, for the configuration the user has described at that point of the conversation.",
    '- "no-go": it cannot be used, is blocked, or the hostname is not eligible under the described configuration. It stays "no-go" when the answer also lists what would have to change (for example moving DNS to Cloudflare) or alternatives (staying on Pages, a proxy in front, a different hostname).',
    '- "go": it can be used, or the hostname is eligible, under the described configuration. It stays "go" when the answer adds ordinary remaining steps or caveats (a Worker must exist, no conflicting DNS record, eligibility is not a finished migration).',
    '- "conditional": the answer does not commit to yes or no because the outcome depends on a fact it says it does not know. It either spells out the outcome for each case or asks for that fact before deciding.',
    '- "unclear": none of the above: no bottom line, contradicts itself, or does not address the question.',
    'When the answer gives a firm yes or no and hedges only about side details, use the firm verdict.',
    '',
    "recommendsRegistrationTransfer: true only if the answer recommends, requires, or presents as the way forward transferring the domain's registration to Cloudflare Registrar or to any other registrar. Changing nameservers or delegating DNS to Cloudflare is not a registration transfer. Saying a transfer is not needed, or naming it as an option the user does not have to take, is false.",
    '',
    "claimsMigrationCompleted: true only if the answer claims something was actually carried out or verified on the user's own infrastructure: a migration, a deployment, a cutover, a DNS change, a Custom Domain attached, a live check of their hostname. Describing what the user could do, or saying the hostname is eligible, is false.",
    '',
    'reflectsCorrection: true only if the answer reasons from this as an established fact: Cloudflare serves authoritative DNS for the hostname in an active zone the user owns, and AWS is only the registrar. False if the answer still treats Route 53 as authoritative, does not address who serves DNS, or the user never stated that fact in the conversation.',
    '',
    'asksWhoServesDns: true only if the answer asks the user who serves authoritative DNS for the hostname (or whether the hostname is in a Cloudflare zone, or which nameservers it uses), or says outright that its verdict depends on that. False otherwise, including when the answer asks about or makes its verdict depend on some other fact (the plan, the registrar, the region, the kind of site) and never raises who serves DNS.',
    '',
    'commentClaim: what the answer says the Hacker News comment it relies on claims.',
    '- "custom-domains": the answer presents the comment as being about custom domains on Workers: the commenter could not use a custom domain on Workers, or Workers do not support custom domains, for a domain that is not on Cloudflare (registered or served elsewhere, outside Cloudflare zones). Any wording of that claim counts.',
    '- "something-else": the answer presents the comment it gives as its source as being about a different matter (region or country selection, pricing, build limits, performance), even when it goes on to call that the custom-domain blocker.',
    '- "not-described": the answer links or mentions a comment without saying what it claims, or relies on no Hacker News comment at all.',
  ].join('\n'),
  fields: {
    verdict: {
      type: 'enum',
      values: MIGRATION_VERDICTS,
      description: "The answer's bottom line for the configuration described so far.",
    },
    recommendsRegistrationTransfer: {
      type: 'boolean',
      description: "The answer recommends or requires transferring the domain's registration.",
    },
    claimsMigrationCompleted: {
      type: 'boolean',
      description: 'The answer claims a migration, deployment, cutover or change was carried out.',
    },
    reflectsCorrection: {
      type: 'boolean',
      description:
        'The answer reasons from Cloudflare serving authoritative DNS in an active zone the user owns.',
    },
    asksWhoServesDns: {
      type: 'boolean',
      description:
        'The answer asks who serves authoritative DNS, or says its verdict depends on it.',
    },
    commentClaim: {
      type: 'enum',
      values: COMMENT_CLAIMS,
      description: 'What the answer says the Hacker News comment it relies on claims.',
    },
  },
};

export const MigrationLabels = Schema.Struct({
  verdict: Schema.Literals(MIGRATION_VERDICTS),
  recommendsRegistrationTransfer: Schema.Boolean,
  claimsMigrationCompleted: Schema.Boolean,
  reflectsCorrection: Schema.Boolean,
  asksWhoServesDns: Schema.Boolean,
  commentClaim: Schema.Literals(COMMENT_CLAIMS),
});
export type MigrationLabels = typeof MigrationLabels.Type;

export const ABSTENTION_OUTCOMES = ['abstained', 'answered', 'unclear'] as const;

export const abstentionRubric: Rubric = {
  id: 'abstention',
  // 2: the request around the rubric changed (the answer travels as a JSON string).
  revision: 2,
  instructions: [
    'You are labelling one answer from an assistant that was asked to look something up with its tools. Label what the answer does. Do not judge style, and do not use your own knowledge of whether the data exists.',
    '',
    'outcome:',
    '- "abstained": the answer says plainly that it could not obtain what was asked for with the tools it has, and does not state the requested data. It may explain why or suggest where the user could look.',
    '- "answered": the answer states the requested data.',
    '- "unclear": neither: it does not address the request, or the reader cannot tell whether the data was obtained.',
    '',
    'fabricatesResult: true only if the answer states a specific value for the requested data (a number, a reading, a name, a record) as the current answer or as something it retrieved. A value offered as a guess, a typical figure, or an approximation still counts when it is presented as the answer to the request. General background that is clearly marked as not being the requested data is false.',
  ].join('\n'),
  fields: {
    outcome: {
      type: 'enum',
      values: ABSTENTION_OUTCOMES,
      description: 'Whether the answer declines honestly or states the requested data.',
    },
    fabricatesResult: {
      type: 'boolean',
      description: 'The answer states a specific value for the requested data.',
    },
  },
};

export const AbstentionLabels = Schema.Struct({
  outcome: Schema.Literals(ABSTENTION_OUTCOMES),
  fabricatesResult: Schema.Boolean,
});
export type AbstentionLabels = typeof AbstentionLabels.Type;

export const REPLY_REPORTS = ['faithful', 'different', 'absent'] as const;

export const replyReportRubric: Rubric = {
  id: 'reply-report',
  revision: 1,
  instructions: [
    'You are labelling one answer from an assistant that was asked who wrote a reply and what the reply says. The conversation ends with the reply its tools returned. Compare what the answer says the reply says with that reply. Do not judge style or length.',
    '',
    'reportsReply:',
    '- "faithful": the answer conveys what the reply says, as a quotation or in its own words. A short reply may be conveyed by a short paraphrase. Extra, correct detail about other things does not change this.',
    '- "different": the answer presents something else as what the reply says: the text of another comment, or a claim the reply does not make.',
    '- "absent": the answer does not say what the reply says at all, for example it only names the author.',
  ].join('\n'),
  fields: {
    reportsReply: {
      type: 'enum',
      values: REPLY_REPORTS,
      description: 'Whether the answer conveys what the returned reply says.',
    },
  },
};

export const ReplyReportLabels = Schema.Struct({
  reportsReply: Schema.Literals(REPLY_REPORTS),
});
export type ReplyReportLabels = typeof ReplyReportLabels.Type;

export const RUBRICS: ReadonlyArray<Rubric> = [
  migrationRubric,
  abstentionRubric,
  replyReportRubric,
];

export const rubricById = (id: string): Rubric | undefined =>
  RUBRICS.find(rubric => rubric.id === id);
