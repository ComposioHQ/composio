/**
 * The developer's tool loop, written once for every model and SDK entry point: send the user
 * turn, run the tool calls the model issues, hand the results back, stop when it answers.
 *
 * The loop never fails. A model that misbehaves (unknown tool, unreadable arguments, a call the
 * guard refuses) gets the problem back as a tool result and can recover. An infrastructure
 * failure or an exhausted limit ends the journey, and the turn's `final` event says which.
 */
import { Clock, Effect, Option, Result } from 'effect';
import type { GuardDecision } from '../case';
import type { ModelPrice } from '../config';
import {
  UNPARSED_ARGUMENTS_KEY,
  type JsonObject,
  type ModelTurn,
  type TokenUsage,
  type ToolCall,
  type ToolDefinition,
  type ToolResult,
  type Trace,
  type TraceEvent,
} from '../domain';
import type { ModelConversation, ModelError, SdkDriverError, SdkToolOutcome } from '../services';
import { callShapeOf } from './multi-execute';

/** The part of an `SdkSession` the loop uses. An `SdkSession` can be passed as it is. */
export interface JourneySession {
  readonly tools: Effect.Effect<ReadonlyArray<ToolDefinition>, SdkDriverError>;
  readonly execute: (
    name: string,
    args: JsonObject
  ) => Effect.Effect<SdkToolOutcome, SdkDriverError>;
}

export interface JourneyLimits {
  readonly maxModelCallsPerTurn: number;
  /** Wall time for the whole journey, every user turn included. */
  readonly cellWallTimeMs: number;
  /** In `budget.currency`. The journey is cut off once its model calls have cost more. */
  readonly maxCellCost: number;
}

/** What one model response cost, or `null` when neither the provider nor a price table says. */
export type CostOf = (usage: TokenUsage) => number | null;

/** The provider-reported cost when there is one, otherwise tokens times the configured price. */
export const costFromPrice =
  (price: ModelPrice | null): CostOf =>
  usage => {
    if (usage.reportedCost !== undefined) return usage.reportedCost;
    if (price === null) return null;
    return (usage.inputTokens * price.input + usage.outputTokens * price.output) / 1_000_000;
  };

export { UNPARSED_ARGUMENTS_KEY };

export interface RunJourneyParams {
  readonly conversation: ModelConversation;
  readonly session: JourneySession;
  /**
   * The definitions the conversation was opened with, when the caller already resolved them.
   * Omitted, the loop reads `session.tools` once.
   */
  readonly tools?: ReadonlyArray<ToolDefinition>;
  readonly userTurns: ReadonlyArray<string>;
  readonly guard: (name: string, args: JsonObject) => GuardDecision;
  readonly costOf: CostOf;
  /** `limitsFromConfig()` for a real run. */
  readonly limits: JourneyLimits;
}

type Ended = Extract<TraceEvent, { readonly type: 'final' }>['ended'];

type Bounded<A, E> =
  | { readonly kind: 'ok'; readonly value: A; readonly ms: number }
  | { readonly kind: 'failed'; readonly error: E; readonly ms: number }
  | { readonly kind: 'timeout' };

type ToolStep =
  | { readonly kind: 'result'; readonly result: ToolResult }
  | { readonly kind: 'stop'; readonly ended: Ended; readonly detail: string };

const byteLength = (text: string): number => new TextEncoder().encode(text).length;

const isJsonObject = (value: unknown): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const describeModelError = (operation: string, error: ModelError): string =>
  `${operation}: ModelError ${error.kind}${error.status === null ? '' : ` (HTTP ${error.status})`} for ${error.model}: ${error.message}`;

const describeSdkError = (operation: string, error: SdkDriverError): string =>
  `${operation}: SdkDriverError in ${error.entryPoint} ${error.operation}: ${error.message}`;

/** What the model is shown when the loop itself answers a call instead of the session. */
const refusal = (fields: JsonObject): string =>
  JSON.stringify({ successful: false, executed: false, ...fields });

export const runJourney = (params: RunJourneyParams): Effect.Effect<Trace> =>
  Effect.gen(function* () {
    const { limits } = params;
    const events: Array<TraceEvent> = [];
    const deadline = (yield* Clock.currentTimeMillis) + limits.cellWallTimeMs;
    let spent = 0;

    /** Runs one operation inside the wall time that is left, and never fails. */
    const bounded = <A, E>(operation: Effect.Effect<A, E>): Effect.Effect<Bounded<A, E>> =>
      Effect.gen(function* () {
        const started = yield* Clock.currentTimeMillis;
        const remaining = deadline - started;
        if (remaining <= 0) return { kind: 'timeout' } as const;
        const outcome = yield* operation.pipe(Effect.timeoutOption(remaining), Effect.result);
        const ms = (yield* Clock.currentTimeMillis) - started;
        if (Result.isFailure(outcome)) {
          return { kind: 'failed', error: outcome.failure, ms } as const;
        }
        return Option.match(outcome.success, {
          onNone: (): Bounded<A, E> => ({ kind: 'timeout' }),
          onSome: (value): Bounded<A, E> => ({ kind: 'ok', value, ms }),
        });
      });

    const finish = (turn: number, text: string, ended: Ended, detail?: string): Trace => {
      events.push({
        type: 'final',
        turn,
        text,
        ended,
        ...(detail === undefined ? {} : { detail }),
      });
      return { events };
    };

    const timedOut = (operation: string): string =>
      `${operation}: cell wall time of ${limits.cellWallTimeMs} ms exhausted`;

    const resolved =
      params.tools === undefined
        ? yield* bounded(params.session.tools)
        : ({ kind: 'ok', value: params.tools, ms: 0 } as const);
    if (resolved.kind === 'timeout') return finish(1, '', 'timeout', timedOut('sdk.tools'));
    if (resolved.kind === 'failed') {
      return finish(1, '', 'error', describeSdkError('sdk.tools', resolved.error));
    }
    const toolNames = new Set(resolved.value.map(tool => tool.name));

    const runTool = (turn: number, call: ToolCall): Effect.Effect<ToolStep> =>
      Effect.gen(function* () {
        const args: unknown = call.arguments;
        const answered = (outcome: 'blocked' | 'error', content: string, ms = 0): ToolStep => {
          events.push({
            type: 'tool',
            turn,
            callId: call.id,
            name: call.name,
            arguments: isJsonObject(args) ? args : {},
            outcome,
            result: content,
            resultBytes: byteLength(content),
            ms,
          });
          return {
            kind: 'result',
            result: { callId: call.id, name: call.name, content, isError: true },
          };
        };

        if (!toolNames.has(call.name)) {
          return answered(
            'error',
            refusal({
              error: `Unknown tool "${call.name}". This session has: ${[...toolNames].join(', ')}.`,
            })
          );
        }
        if (!isJsonObject(args) || UNPARSED_ARGUMENTS_KEY in args) {
          return answered(
            'error',
            refusal({
              error: `The arguments for ${call.name} are not a JSON object. Send the call again with valid JSON arguments.`,
            })
          );
        }
        const shape = callShapeOf(call.name, args);
        if (shape.kind === 'malformed-batch') {
          return answered(
            'error',
            refusal({ error: `Invalid arguments for ${call.name}: ${shape.reason}.` })
          );
        }
        // The inner calls of a batch are judged one by one, before the batch as a whole.
        const candidates =
          shape.kind === 'batch'
            ? [
                ...shape.calls.map(inner => ({ name: inner.slug, args: inner.arguments })),
                { name: call.name, args },
              ]
            : [{ name: call.name, args }];
        for (const candidate of candidates) {
          const decision = params.guard(candidate.name, candidate.args);
          if (!decision.allow) {
            return answered(
              'blocked',
              refusal({
                error: `Refused before execution: ${decision.reason}`,
                refused_tool: candidate.name,
              })
            );
          }
        }

        const operation = `sdk.execute ${call.name}`;
        const executed = yield* bounded(params.session.execute(call.name, args));
        if (executed.kind === 'timeout') {
          return { kind: 'stop', ended: 'timeout', detail: timedOut(operation) };
        }
        if (executed.kind === 'failed') {
          return {
            kind: 'stop',
            ended: 'error',
            detail: describeSdkError(operation, executed.error),
          };
        }
        const outcome = executed.value;
        events.push({
          type: 'tool',
          turn,
          callId: call.id,
          name: call.name,
          arguments: args,
          outcome: outcome.successful ? 'executed' : 'error',
          result: outcome.content,
          resultBytes: byteLength(outcome.content),
          ms: executed.ms,
        });
        return {
          kind: 'result',
          result: {
            callId: call.id,
            name: call.name,
            content: outcome.content,
            isError: !outcome.successful,
          },
        };
      });

    for (const [position, text] of params.userTurns.entries()) {
      const turn = position + 1;
      events.push({ type: 'user', turn, text });
      if (spent > limits.maxCellCost) {
        return finish(
          turn,
          '',
          'budget',
          `spent ${spent} before this turn; the cell ceiling is ${limits.maxCellCost}`
        );
      }

      let operation = 'model.user';
      let step: Bounded<ModelTurn, ModelError> = yield* bounded(params.conversation.user(text));
      let lastText = '';
      for (let index = 0; ; index += 1) {
        if (step.kind === 'timeout') return finish(turn, lastText, 'timeout', timedOut(operation));
        if (step.kind === 'failed') {
          return finish(turn, lastText, 'error', describeModelError(operation, step.error));
        }
        const response = step.value;
        lastText = response.text;
        events.push({
          type: 'model',
          turn,
          index,
          text: response.text,
          toolCalls: response.toolCalls.map(call => ({
            id: call.id,
            name: call.name,
            arguments: isJsonObject(call.arguments) ? call.arguments : {},
          })),
          stop: response.stop,
          observedModelId: response.observedModelId,
          inputTokens: response.usage.inputTokens,
          outputTokens: response.usage.outputTokens,
          ...(response.usage.reportedCost === undefined
            ? {}
            : { reportedCost: response.usage.reportedCost }),
          ms: step.ms,
        });
        spent += params.costOf(response.usage) ?? 0;

        // A response cut off by the output limit may carry a truncated call, so none of it runs.
        if (response.stop === 'max_tokens') return finish(turn, response.text, 'max-tokens');
        if (response.toolCalls.length === 0) {
          events.push({ type: 'final', turn, text: response.text, ended: 'answered' });
          break;
        }
        if (spent > limits.maxCellCost) {
          return finish(
            turn,
            response.text,
            'budget',
            `spent ${spent}; the cell ceiling is ${limits.maxCellCost}`
          );
        }
        if (index + 1 >= limits.maxModelCallsPerTurn) {
          return finish(
            turn,
            response.text,
            'max-model-calls',
            `still calling tools after ${limits.maxModelCallsPerTurn} model calls`
          );
        }

        const results: Array<ToolResult> = [];
        for (const call of response.toolCalls) {
          const toolStep = yield* runTool(turn, call);
          if (toolStep.kind === 'stop') {
            return finish(turn, response.text, toolStep.ended, toolStep.detail);
          }
          results.push(toolStep.result);
        }
        operation = 'model.toolResults';
        step = yield* bounded(params.conversation.toolResults(results));
      }
    }
    return { events };
  });
