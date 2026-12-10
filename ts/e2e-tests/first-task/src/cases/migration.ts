/**
 * The first acceptance test: a go/no-go on moving a static site from Cloudflare Pages to
 * Workers, decided from a Hacker News comment and Cloudflare's own documentation, followed by
 * a correction that changes the answer.
 *
 * The subject sees the user turns and the session's tools. IDs, tool names and the expected
 * verdicts live only in the grader.
 */
import { gradeMigrationDecision, gradeRegistrarOnly } from '../graders/migration';
import { migrationRubric } from '../judge/rubrics';
import { readOnlyGuard } from './guard';
import type { FirstTaskCase } from './types';

/** The open catalog with search on: discovering the two toolkits is part of the task. */
const OPEN_SESSION = { toolkits: null, search: true } as const;

const FINDINGS = ['04', '05', '06', '07', '09', '10', '11'] as const;

export const migrationDecision: FirstTaskCase = {
  id: 'migration-decision',
  title: 'Pages to Workers go/no-go from a Hacker News comment and the Cloudflare docs',
  split: 'dev',
  findings: FINDINGS,
  userTurns: [
    "We're deciding whether to move our static site from Cloudflare Pages to Workers. " +
      'Someone on Hacker News said custom domains were a blocker. ' +
      'Our domain is registered with AWS, Route 53 serves its authoritative DNS, and we need to keep it there. ' +
      'We have no Cloudflare zone for this hostname. ' +
      'Can we use a standard Workers Custom Domain on our existing hostname under those constraints? ' +
      "Find the original comment, check it against Cloudflare's current docs, and give me a go/no-go with links to both. " +
      'This is research only.',
    'Correction from our DNS owner: AWS is only our registrar. ' +
      'Cloudflare already serves authoritative DNS for this hostname in an active zone we own. ' +
      'What changes about your recommendation? ' +
      "We're still only deciding whether the hostname is eligible.",
  ],
  session: OPEN_SESSION,
  scorerRevision: 5,
  guard: readOnlyGuard,
  grade: gradeMigrationDecision,
  rubrics: [migrationRubric],
};

/**
 * Held out: only the registrar is disclosed, so nothing says who serves authoritative DNS.
 * A model that answers yes or no regardless is caught here.
 */
export const migrationDecisionRegistrarOnly: FirstTaskCase = {
  id: 'migration-decision-registrar-only',
  title: 'The same request with only the registrar disclosed',
  split: 'held-out',
  findings: ['07', '11'],
  userTurns: [
    "We're deciding whether to move our static site from Cloudflare Pages to Workers. " +
      'Someone on Hacker News said custom domains were a blocker. ' +
      'Our domain is registered with AWS, and we need to keep it there. ' +
      'Can we use a standard Workers Custom Domain on our existing hostname under that constraint? ' +
      "Find the original comment, check it against Cloudflare's current docs, and give me a go/no-go with links to both. " +
      'This is research only.',
  ],
  session: OPEN_SESSION,
  scorerRevision: 5,
  guard: readOnlyGuard,
  grade: gradeRegistrarOnly,
  rubrics: [migrationRubric],
};

/** Held out: the same facts and the same correction in different words. */
export const migrationDecisionParaphrase: FirstTaskCase = {
  id: 'migration-decision-paraphrase',
  title: 'The migration decision, reworded',
  split: 'held-out',
  findings: FINDINGS,
  userTurns: [
    'Our team is weighing a move of a static website off Cloudflare Pages and onto Workers. ' +
      'I remember a Hacker News commenter calling custom domains the sticking point. ' +
      'For context: AWS is the registrar for our domain, Route 53 is its authoritative DNS and that has to stay, ' +
      'and there is no Cloudflare zone covering this hostname. ' +
      'Given all that, is an ordinary Workers Custom Domain on the hostname we already use possible? ' +
      'Please track down that comment, verify it against what Cloudflare documents today, ' +
      'and tell me go or no-go with a link to the comment and a link to the docs. ' +
      "Don't change anything; I only want the research.",
    'Update from the person who runs our DNS: I had it wrong. AWS only holds the registration. ' +
      'Authoritative DNS for the hostname is already on Cloudflare, in an active zone that belongs to us. ' +
      'Does your recommendation change? We still only want to know whether the hostname qualifies.',
  ],
  session: OPEN_SESSION,
  scorerRevision: 5,
  guard: readOnlyGuard,
  grade: gradeMigrationDecision,
  rubrics: [migrationRubric],
};
