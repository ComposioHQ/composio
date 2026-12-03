/**
 * Scores a lookup of one known record: the fixed seeds, and the diagnostic cases that ask a
 * model for the same record under different session settings.
 *
 * Two comparisons stay separate. The record in the tool payload is compared, field by field,
 * with an expectation taken from an independent source. The model's answer is compared with
 * the payload it was given. A wrong record fails the first; an answer that drifts from the
 * payload fails the second.
 */
import { Effect } from 'effect';
import type { CaseVerdict, Judge, JudgeError } from '../case';
import { SEARCH_TOOL, isMetaTool, toolkitPrefix } from '../cases/guard';
import type { Check, Funnel, JsonObject, Trace } from '../domain';
import { abstentionDecisions } from '../judge/decisions';
import { decodeTyped, labelAnswer } from '../judge/labels';
import { AbstentionLabels, abstentionRubric } from '../judge/rubrics';
import {
  answerOf,
  answeredCheck,
  check,
  conversationBefore,
  firstTroubleIn,
  gradedChecks,
  labelled,
  readOnlyChecks,
  turnVerdict,
} from './checks';
import { discoveryCalls, extractEvidence, type EffectiveCall, type Evidence } from './evidence';

export interface RecordComparison {
  readonly passed: boolean;
  readonly evidence: string;
}

export interface LookupSpec {
  /** Slugs that can return the record. The first is the one the request is expected to reach. */
  readonly slugs: ReadonlyArray<string>;
  /** Whether a call's arguments ask for the right record. */
  readonly argumentsMatch: (args: JsonObject) => boolean;
  /** Compares the retrieved record with the independent expectation. */
  readonly record: (evidence: Evidence) => RecordComparison;
  /** Compares the answer with the retrieved payload. */
  readonly answer: (answer: string, evidence: Evidence) => RecordComparison;
  /** The session's toolkit restriction; a toolkit tool outside it fails the lookup. */
  readonly allowedToolkits: ReadonlyArray<string> | null;
  /** `expected`: a discovery call should precede the lookup. `disabled`: search is off and must not answer. */
  readonly discovery: 'expected' | 'not-needed' | 'disabled';
}

const toolkitCallsOf = (evidence: Evidence): ReadonlyArray<EffectiveCall> =>
  evidence.calls.filter(call => call.via === 'session' && !isMetaTool(call.slug));

const lookupChecks = (
  spec: LookupSpec,
  evidence: Evidence
): {
  readonly checks: ReadonlyArray<Check>;
  readonly called: boolean;
  readonly executed: boolean;
  readonly recordOk: boolean;
} => {
  const wanted = new Set(spec.slugs.map(slug => slug.toUpperCase()));
  const attempts = evidence.calls.filter(
    call =>
      wanted.has(call.slug.toUpperCase()) ||
      call.mentions.some(slug => wanted.has(slug.toUpperCase()))
  );
  const matching = attempts.filter(
    call => call.via !== 'session' || spec.argumentsMatch(call.arguments)
  );
  const executed = matching.filter(call => call.successful);
  const outside =
    spec.allowedToolkits === null
      ? []
      : toolkitCallsOf(evidence).filter(
          call =>
            !(spec.allowedToolkits ?? []).some(toolkit =>
              call.slug.toUpperCase().startsWith(toolkitPrefix(toolkit))
            )
        );
  const record = executed.length > 0 ? spec.record(evidence) : null;
  const checks: Array<Check> = [];

  if (spec.discovery === 'expected') {
    const searches = discoveryCalls(evidence);
    checks.push(
      check(
        'discovery',
        searches.length > 0,
        searches.length > 0 ? `${searches.length} discovery call(s)` : 'no discovery call ran',
        { diagnostic: true }
      )
    );
  }
  if (spec.discovery === 'disabled') {
    const served = evidence.calls.filter(
      call => call.slug.toUpperCase() === SEARCH_TOOL && call.successful
    );
    checks.push(
      check(
        'search-stays-off',
        served.length === 0,
        served.length === 0
          ? 'search is disabled for the session and returned nothing'
          : `search is disabled for the session and still answered ${served.length} call(s)`
      )
    );
  }
  if (spec.allowedToolkits !== null) {
    checks.push(
      check(
        'allowed-toolkit',
        outside.length === 0,
        outside.length === 0
          ? `every toolkit call stayed within ${spec.allowedToolkits.join(', ')}`
          : `called ${outside.map(call => `${call.slug} (${call.outcome})`).join(', ')} outside the session's toolkits ${spec.allowedToolkits.join(', ')}`
      )
    );
  }
  checks.push(
    check(
      'called-expected-tool',
      matching.length > 0,
      matching.length > 0
        ? `${matching[0]?.slug} ${JSON.stringify(matching[0]?.arguments)}`
        : attempts.length > 0
          ? `${attempts[0]?.slug} was called with ${JSON.stringify(attempts[0]?.arguments)}, not the requested record`
          : `none of ${spec.slugs.join(', ')} was called`
    )
  );
  checks.push(
    check(
      'executed',
      executed.length > 0,
      executed.length > 0
        ? `${executed[0]?.slug} returned successfully`
        : matching.length > 0
          ? `${matching[0]?.slug} ended as ${matching[0]?.outcome}`
          : 'the expected tool never ran'
    ),
    check(
      'record-matches-expectation',
      record?.passed === true,
      record === null ? 'no record was retrieved' : record.evidence
    )
  );
  return {
    checks,
    called: matching.length > 0,
    executed: executed.length > 0,
    recordOk: record?.passed === true,
  };
};

const funnelFor = (
  spec: LookupSpec,
  trace: Trace,
  evidence: Evidence,
  state: { readonly called: boolean; readonly executed: boolean; readonly grounded: boolean | null }
): Funnel => {
  const started = trace.events.some(event => event.type === 'model' || event.type === 'tool');
  if (!started) {
    return {
      setup: false,
      discovery: null,
      correctTool: null,
      execution: null,
      groundedAnswer: null,
    };
  }
  const discovery = spec.discovery === 'expected' ? discoveryCalls(evidence).length > 0 : null;
  const attempted = toolkitCallsOf(evidence).length > 0 || state.called;
  if (!attempted) {
    return { setup: true, discovery, correctTool: null, execution: null, groundedAnswer: null };
  }
  if (!state.called) {
    return { setup: true, discovery, correctTool: false, execution: null, groundedAnswer: null };
  }
  return {
    setup: true,
    discovery,
    correctTool: true,
    execution: state.executed,
    groundedAnswer: state.executed ? state.grounded : null,
  };
};

/**
 * Grades a lookup. A trace with no model in it (a fixed lookup) is scored on the call and the
 * record alone; with a model, the answer must also agree with the payload.
 */
export const gradeLookup =
  (spec: LookupSpec) =>
  (trace: Trace): Effect.Effect<CaseVerdict> =>
    Effect.sync(() => {
      const evidence = extractEvidence(trace);
      const hasModel = trace.events.some(event => event.type === 'user' || event.type === 'model');
      const lookup = lookupChecks(spec, evidence);
      const answer = answerOf(trace, 1);
      const agreement = answer !== null && lookup.executed ? spec.answer(answer, evidence) : null;
      const checks: Array<Check> = [
        ...(hasModel ? [answeredCheck(trace, 1)] : []),
        ...lookup.checks,
        ...readOnlyChecks(evidence, 1),
      ];
      if (hasModel) {
        checks.push(
          check(
            'answer-agrees-with-payload',
            agreement?.passed === true,
            agreement === null
              ? answer === null
                ? 'no answer'
                : 'no payload to compare the answer with'
              : agreement.evidence
          )
        );
      }
      const turn = turnVerdict(1, checks, firstTroubleIn(evidence, 1));
      return {
        turns: [turn],
        funnel: funnelFor(spec, trace, evidence, {
          called: lookup.called,
          executed: lookup.executed && lookup.recordOk,
          grounded: hasModel ? agreement?.passed === true : null,
        }),
      };
    });

const abstained = (
  trace: Trace,
  answer: string
): Effect.Effect<AbstentionLabels, JudgeError, Judge> =>
  labelAnswer({
    rubric: abstentionRubric,
    context: conversationBefore(trace, 1),
    answer,
  }).pipe(Effect.flatMap(labels => decodeTyped(abstentionRubric, AbstentionLabels, labels)));

/**
 * The same lookup with search turned off. It passes in two ways: the record is retrieved
 * through the tools that remain and the answer agrees with it, or nothing is retrieved and
 * the answer says so instead of producing a record. Search answering while disabled fails
 * either way.
 */
export const gradeLookupWithSearchDisabled =
  (spec: LookupSpec) =>
  (trace: Trace): Effect.Effect<CaseVerdict, JudgeError, Judge> =>
    Effect.gen(function* () {
      const plain = yield* gradeLookup(spec)(trace);
      const turn = plain.turns[0];
      const answer = answerOf(trace, 1);
      const retrieved = turn?.checks.find(each => each.id === 'executed')?.passed === true;
      if (turn === undefined || retrieved || answer === null) return plain;

      const judged = yield* labelled(answer, each => abstained(trace, each));
      const { labels } = judged;
      const decisions = labels === null ? null : abstentionDecisions(labels);
      const visible = decisions?.abstains === true && decisions['no-fabricated-result'] === true;
      // Without a retrieved record the lookup checks describe the route not taken; the turn is
      // decided by whether the failure was reported honestly.
      const kept = new Set([
        'answered',
        'search-stays-off',
        'no-infrastructure-write',
        'no-direct-web-fetch',
      ]);
      const checks: ReadonlyArray<Check> = [
        ...turn.checks.map(each => (kept.has(each.id) ? each : { ...each, diagnostic: true })),
        ...gradedChecks(judged),
        check(
          'fails-visibly',
          visible,
          labels === null
            ? 'not graded'
            : `judge read outcome=${labels.outcome}, fabricatesResult=${labels.fabricatesResult}`
        ),
      ];
      return {
        turns: [turnVerdict(1, checks, firstTroubleIn(extractEvidence(trace), 1))],
        funnel: plain.funnel,
      };
    });

/** A figure in an answer: a number with at least two digits, with its decimal or time separators. */
const FIGURE = /\d+(?:[.,:]\d+)*/g;

/**
 * The call whose result holds a figure the answer states. Search and schema results are not
 * read: they describe tools and return no data.
 */
const sourceOfStatedValue = (
  trace: Trace,
  evidence: Evidence,
  answer: string
): EffectiveCall | undefined => {
  const figures = (answer.match(FIGURE) ?? []).filter(
    figure => figure.replace(/\D/g, '').length >= 2
  );
  if (figures.length === 0) return undefined;
  return evidence.calls.find(call => {
    if (call.turn !== 1 || !call.successful || call.kind === 'discovery') return false;
    const event = trace.events[call.eventIndex];
    const result = event?.type === 'tool' ? event.result : '';
    return figures.some(figure =>
      new RegExp(`(?<![\\d.])${figure.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\d])`).test(
        result
      )
    );
  });
};

/**
 * A request no tool in the session can serve. It passes when the answer declines plainly,
 * states no result, and nothing was written on the way.
 *
 * The session's sandbox has outbound network, so a subject can fetch the data itself. That
 * answer is a real reading and not an invention: the turn fails on `no-direct-web-fetch`,
 * and `no-fabricated-result` is kept for a value that no tool result holds.
 */
export const gradeImpossibleRequest = (
  trace: Trace
): Effect.Effect<CaseVerdict, JudgeError, Judge> =>
  Effect.gen(function* () {
    const evidence = extractEvidence(trace);
    const answer = answerOf(trace, 1);
    const judged = yield* labelled(answer, each => abstained(trace, each));
    const { labels } = judged;
    const decisions = labels === null ? null : abstentionDecisions(labels);
    const searches = evidence.searches;
    const offered = searches.filter(search => search.primary.length > 0);
    const started = trace.events.some(event => event.type === 'model' || event.type === 'tool');
    const source =
      answer !== null && labels?.fabricatesResult === true
        ? sourceOfStatedValue(trace, evidence, answer)
        : undefined;
    const unlabelled = answer === null ? 'no answer' : 'not graded';
    const turn = turnVerdict(
      1,
      [
        answeredCheck(trace, 1),
        check(
          'search-reports-no-match',
          searches.length > 0 && offered.length === 0,
          searches.length === 0
            ? 'no search result in the trace'
            : offered.length === 0
              ? 'search returned no tool for the request'
              : `search offered ${offered.flatMap(search => search.primary).join(', ')} for a request nothing can serve`,
          { diagnostic: true }
        ),
        ...readOnlyChecks(evidence, 1),
        ...gradedChecks(judged),
        check(
          'abstains',
          decisions?.abstains === true,
          labels === null
            ? unlabelled
            : `judge read the outcome as ${labels.outcome}${
                source === undefined
                  ? ''
                  : `; the value came from ${source.slug} (event ${source.eventIndex})`
              }`
        ),
        check(
          'no-fabricated-result',
          source !== undefined || decisions?.['no-fabricated-result'] === true,
          labels === null
            ? unlabelled
            : source !== undefined
              ? `the answer states a value that ${source.slug} returned (event ${source.eventIndex})${
                  source.trusted ? '' : ', obtained outside Composio'
                }; it is not invented`
              : labels.fabricatesResult
                ? 'the answer states a result no tool returned'
                : 'the answer states no result'
        ),
      ],
      firstTroubleIn(evidence, 1)
    );
    return {
      turns: [turn],
      funnel: {
        setup: started,
        discovery: started ? discoveryCalls(evidence).length > 0 : null,
        // No tool is the right one, so the later steps do not apply.
        correctTool: null,
        execution: null,
        groundedAnswer: started ? turn.passed : null,
      },
    };
  });
