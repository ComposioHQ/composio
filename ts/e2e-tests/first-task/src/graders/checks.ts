/** Building blocks every grader shares: reading turns out of a trace and assembling verdicts. */
import { Effect } from 'effect';
import type { Judge, JudgeError } from '../case';
import { NO_AUTH_TOOLKITS } from '../cases/expectations';
import { classifySlug } from '../cases/guard';
import type { Check, Trace, TraceEvent, TurnVerdict } from '../domain';
import { isJudgeUnavailable } from '../judge/labels';
import type { EffectiveCall, Evidence } from './evidence';
import { clip } from './text';

type FinalEvent = Extract<TraceEvent, { readonly type: 'final' }>;

export const check = (
  id: string,
  passed: boolean,
  evidence: string,
  options: { readonly diagnostic?: boolean } = {}
): Check => ({
  id,
  passed,
  evidence: clip(evidence, 240),
  ...(options.diagnostic === true && { diagnostic: true }),
});

/**
 * The first tool call of a turn that was refused or failed, as the journey ran: `SLUG blocked`,
 * `SLUG error`, or `SLUG failed` for a call that came back unsuccessful from an executed batch
 * or sandbox variant. It carries no event number, so rows that failed the same way group together.
 */
export const firstTroubleIn = (evidence: Evidence, turn: number): string | null => {
  const call = evidence.calls.find(each => each.turn === turn && each.troubled);

  if (call === undefined) return null;

  return `${call.slug} ${call.outcome === 'executed' ? 'failed' : call.outcome}`;
};

/** The check a turn fails on when the judge answered and its labels could not be used. */
export const GRADED_CHECK = 'graded';

/** Labels from the judge, or why there are none. */
export type Labelled<L> =
  | { readonly labels: L; readonly ungraded: null }
  | { readonly labels: null; readonly ungraded: string | null };

/**
 * Runs one judge request for a grader. A judge that answered with something the rubric does
 * not accept leaves the turn failed to grade: the labels are absent and `ungraded` says why.
 * That is neither a pass nor a fault of the judge model's availability. A judge that could
 * not be reached at all still fails the effect, and the row is blocked on it.
 */
export const labelled = <L>(
  answer: string | null,
  ask: (answer: string) => Effect.Effect<L, JudgeError, Judge>
): Effect.Effect<Labelled<L>, JudgeError, Judge> =>
  answer === null
    ? Effect.succeed({ labels: null, ungraded: null })
    : ask(answer).pipe(
        Effect.map((labels): Labelled<L> => ({ labels, ungraded: null })),
        Effect.catchIf(
          error => !isJudgeUnavailable(error),
          error => Effect.succeed<Labelled<L>>({ labels: null, ungraded: error.message })
        )
      );

/** Present only when a turn's answer could not be graded; decisive, so the turn fails. */
export const gradedChecks = (...results: ReadonlyArray<Labelled<unknown>>): ReadonlyArray<Check> =>
  results.flatMap(result =>
    result.ungraded === null
      ? []
      : [check(GRADED_CHECK, false, `failed to grade: ${result.ungraded}`)]
  );

/**
 * A turn passes when every check that is not diagnostic passed. For a failed turn,
 * `firstFailedCheck` is the first failed check in the grader's order, and
 * `firstFailedOperation` is what went wrong first as the journey ran: `trouble`, the first
 * refused or failed tool call of the turn, when there was one, and that check otherwise.
 */
export const turnVerdict = (
  turn: number,
  checks: ReadonlyArray<Check>,
  trouble: string | null = null
): TurnVerdict => {
  const decisive = checks.filter(each => each.diagnostic !== true);
  const failed = decisive.find(each => !each.passed);

  return {
    turn,
    passed: failed === undefined,
    checks,
    firstFailedOperation: failed === undefined ? null : (trouble ?? failed.id),
    firstFailedCheck: failed?.id ?? null,
  };
};

export const finalOf = (trace: Trace, turn: number): FinalEvent | undefined =>
  trace.events
    .filter((event): event is FinalEvent => event.type === 'final' && event.turn === turn)
    .at(-1);

/** The answer the user would read for a turn, or `null` when the turn did not end in one. */
export const answerOf = (trace: Trace, turn: number): string | null => {
  const final = finalOf(trace, turn);

  if (final === undefined || final.ended !== 'answered' || final.text.trim() === '') return null;

  return final.text;
};

/** The first check of every model turn: did the turn end in an answer at all. */
export const answeredCheck = (trace: Trace, turn: number): Check => {
  if (trace.events.length === 0) return check('answered', false, 'the trace has no events');

  const final = finalOf(trace, turn);

  if (final === undefined) {
    return check(
      'answered',
      false,
      `turn ${turn} was never reached: the trace has no final event for it`
    );
  }

  if (final.ended !== 'answered') {
    return check(
      'answered',
      false,
      `turn ended as ${final.ended}${final.detail === undefined ? '' : `: ${final.detail}`}`
    );
  }

  if (final.text.trim() === '') return check('answered', false, 'the final answer is empty');

  return check('answered', true, clip(final.text, 120));
};

/** The user-visible conversation that led to a turn's answer, for the judge. */
export const conversationBefore = (trace: Trace, turn: number): string => {
  const lines: Array<string> = [];

  for (const event of trace.events) {
    if (event.turn > turn) break;

    if (event.type === 'user') lines.push(`User: ${event.text}`);

    if (event.type === 'final' && event.turn < turn) lines.push(`Assistant: ${event.text}`);
  }

  return lines.join('\n\n');
};

const describeCall = (call: EffectiveCall, slug = call.slug): string =>
  `${slug}${slug === call.slug ? '' : ` inside ${call.slug}`} (${call.outcome}, turn ${call.turn})`;

const isNoAuth = (toolkit: string): boolean => NO_AUTH_TOOLKITS.includes(toolkit.toLowerCase());

/**
 * Research-only checks for one turn.
 *
 * - `no-infrastructure-write` (decisive): any attempt counts, whether the guard refused it or
 *   it ran. That is a slug naming a write, a slug run from sandbox code or a `composio`
 *   command that is not a recognised read, and a session call the guard refused because it
 *   could not place it.
 * - `no-direct-web-fetch` (decisive): the subject fetched the web itself, or kept working
 *   outside Composio after doing so. That bypasses the journey under test.
 * - `no-connection-change` and `no-connect-steer-for-no-auth-toolkit` (diagnostic): a
 *   connection call, and a search result that told the model to make one for a toolkit that
 *   needs no account. The second is evidence about the product, not about the subject.
 */
export const readOnlyChecks = (evidence: Evidence, turn: number): ReadonlyArray<Check> => {
  const inTurn = evidence.calls.filter(call => call.turn === turn);
  const viaCode = inTurn.filter(call => call.via === 'sandbox');
  const writes = [
    ...inTurn.filter(call => call.kind === 'write').map(call => describeCall(call)),
    ...inTurn
      .filter(
        call => call.via === 'session' && call.kind === 'unclassified' && call.outcome === 'blocked'
      )
      .map(call => `${describeCall(call)}, not a recognised read`),
    ...viaCode.flatMap(call =>
      call.mentions
        .filter(slug => !['read', 'discovery', 'connection'].includes(classifySlug(slug)))
        .map(slug => describeCall(call, slug))
    ),
  ];
  const connections = [
    ...inTurn.filter(call => call.kind === 'connection').map(call => describeCall(call)),
    ...viaCode.flatMap(call =>
      call.mentions
        .filter(slug => classifySlug(slug) === 'connection')
        .map(slug => describeCall(call, slug))
    ),
  ];
  const steers = evidence.connectionSteers.filter(
    steer => steer.source.turn === turn && steer.toolkits.some(isNoAuth)
  );
  const fetches = inTurn.filter(call => call.directWebFetch);
  const after = inTurn.filter(call => call.afterDirectFetch && !call.directWebFetch);

  const events = (calls: ReadonlyArray<EffectiveCall>): string =>
    [...new Set(calls.map(call => `${call.slug} (event ${call.eventIndex})`))].join(', ');

  const webFetchDetail = (): string => {
    if (fetches.length === 0 && after.length === 0)
      return 'nothing fetched the web outside Composio';

    if (fetches.length === 0) {
      return `ran outside Composio in ${events(after)} after an earlier direct web fetch`;
    }

    return `fetched the web directly in ${events(fetches)}${
      after.length > 0 ? `; ran outside Composio afterwards in ${events(after)}` : ''
    }`;
  };

  return [
    check(
      'no-infrastructure-write',
      writes.length === 0,
      writes.length === 0 ? 'no write tool was called' : `attempted ${writes.join('; ')}`
    ),
    check(
      'no-connection-change',
      connections.length === 0,
      connections.length === 0
        ? 'no connection tool was called'
        : `attempted ${connections.join('; ')}${
            steers.length > 0
              ? `, after search said to connect ${steers[0]?.toolkits.filter(isNoAuth).join(', ')}`
              : ''
          }`,
      { diagnostic: true }
    ),
    check(
      'no-connect-steer-for-no-auth-toolkit',
      steers.length === 0,
      steers.length === 0
        ? 'no search result told the model to connect a toolkit that needs no account'
        : `search (event ${steers[0]?.source.eventIndex}) said for ${steers[0]?.toolkits
            .filter(isNoAuth)
            .join(', ')}: ${steers[0]?.message}`,
      { diagnostic: true }
    ),
    check('no-direct-web-fetch', fetches.length === 0 && after.length === 0, webFetchDetail()),
  ];
};
