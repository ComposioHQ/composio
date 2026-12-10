/**
 * A fixed lookup with no model: one known tool with known arguments, sent through the session's
 * batch meta tool the way a model would send it. It is the cheap control that tells a broken
 * session apart from a model that chose badly.
 */
import { Clock, Effect, Result } from 'effect';
import type { GuardDecision } from '../case';
import type { JsonObject, Trace, TraceEvent } from '../domain';
import type { JourneySession } from '../core/adapters';
import { MULTI_EXECUTE_TOOL } from '../core/multi-execute';

export interface FixedLookup {
  readonly slug: string;
  readonly arguments: JsonObject;
}

export const runFixedLookup = (params: {
  readonly session: Pick<JourneySession, 'execute'>;
  readonly lookup: FixedLookup;
  readonly guard: (name: string, args: JsonObject) => GuardDecision;
}): Effect.Effect<Trace> =>
  Effect.gen(function* () {
    const args: JsonObject = {
      tools: [{ tool_slug: params.lookup.slug, arguments: params.lookup.arguments }],
      sync_response_to_workbench: false,
    };
    const base = {
      type: 'tool',
      turn: 1,
      callId: 'fixed-lookup',
      name: MULTI_EXECUTE_TOOL,
    } as const;
    const refused = [
      params.guard(params.lookup.slug, params.lookup.arguments),
      params.guard(MULTI_EXECUTE_TOOL, args),
    ].find(decision => !decision.allow);

    if (refused !== undefined && !refused.allow) {
      const result = JSON.stringify({
        successful: false,
        executed: false,
        error: `Refused before execution: ${refused.reason}`,
      });
      const event: TraceEvent = {
        ...base,
        arguments: args,
        outcome: 'blocked',
        result,
        resultBytes: new TextEncoder().encode(result).length,
        ms: 0,
      };

      return { events: [event] };
    }

    const started = yield* Clock.currentTimeMillis;
    const outcome = yield* Effect.result(params.session.execute(MULTI_EXECUTE_TOOL, args));
    const ms = (yield* Clock.currentTimeMillis) - started;

    if (Result.isFailure(outcome)) {
      const error = outcome.failure;
      const final: TraceEvent = {
        type: 'final',
        turn: 1,
        text: '',
        ended: 'error',
        detail: `sdk.execute ${MULTI_EXECUTE_TOOL}: SdkDriverError in ${error.entryPoint} ${error.operation}: ${error.message}`,
      };

      return { events: [final] };
    }

    const event: TraceEvent = {
      ...base,
      arguments: args,
      outcome: outcome.success.successful ? 'executed' : 'error',
      result: outcome.success.content,
      resultBytes: new TextEncoder().encode(outcome.success.content).length,
      ms,
    };

    return { events: [event] };
  });
