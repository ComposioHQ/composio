/**
 * The developer's tool loop, modeled as an explicit `@xstate/effect` state machine:
 *   resolvingTools -> callingModel <-> executingTools -> done
 *
 * The loop never fails. A model that misbehaves (unknown tool, unreadable arguments, a call the
 * guard refuses) gets the problem back as a tool result and can recover. An infrastructure
 * failure or an exhausted limit transitions directly to `done` with the turn's `final` event.
 */
import { createEffectActor, createEffectLogic, join, setupEffect } from '@xstate/effect';
import { Clock, Effect, Option, Result } from 'effect';
import type { GuardDecision } from './case';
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
} from './trace';
import type { JourneySession, ModelConversation, ModelError, SdkDriverError } from './adapters';
import { callShapeOf } from './multi-execute';

export interface JourneyLimits {
  readonly maxModelCallsPerTurn: number;
  /** Wall time for the whole journey, every user turn included. */
  readonly variantWallTimeMs: number;
  /**
   * In `budget.currency`. The journey ends as over budget with the model call that takes
   * its cost past this, also when that call is the final answer.
   */
  readonly maxVariantCost: number;
}

/** What one model response cost, or `null` when neither the provider nor a price table says. */
export type CostOf = (usage: TokenUsage) => number | null;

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

type ModelOutcome =
  | {
      readonly kind: 'done';
      readonly turn: number;
      readonly text: string;
      readonly ended: Ended;
      readonly detail?: string;
    }
  | {
      readonly kind: 'answered';
      readonly turn: number;
      readonly text: string;
      readonly spent: number;
    }
  | {
      readonly kind: 'tools';
      readonly turn: number;
      readonly response: ModelTurn;
      readonly spent: number;
    };

type ToolsOutcome =
  | {
      readonly kind: 'done';
      readonly turn: number;
      readonly text: string;
      readonly ended: Ended;
      readonly detail: string;
    }
  | { readonly kind: 'results'; readonly results: ReadonlyArray<ToolResult> };

interface JourneyContext {
  readonly events: Array<TraceEvent>;
  readonly toolNames: ReadonlySet<string>;
  readonly turnIndex: number;
  readonly callIndex: number;
  readonly spent: number;
  readonly lastText: string;
  readonly pendingToolCalls: ReadonlyArray<ToolCall>;
  readonly pendingToolResults: ReadonlyArray<ToolResult> | null;
}

const byteLength = (text: string): number => new TextEncoder().encode(text).length;

const isJsonObject = (value: unknown): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const describeModelError = (operation: string, error: ModelError): string =>
  `${operation}: ModelError ${error.kind}${error.status === null ? '' : ` (HTTP ${error.status})`} for ${error.model}: ${error.message}`;

const describeSdkError = (operation: string, error: SdkDriverError): string =>
  `${operation}: SdkDriverError in ${error.entryPoint} ${error.operation}: ${error.message}`;

const refusal = (fields: JsonObject): string =>
  JSON.stringify({ successful: false, executed: false, ...fields });

export const runJourney = (params: RunJourneyParams): Effect.Effect<Trace> =>
  Effect.gen(function* () {
    const { limits } = params;
    const deadline = (yield* Clock.currentTimeMillis) + limits.variantWallTimeMs;

    const timedOut = (operation: string): string =>
      `${operation}: variant wall time of ${limits.variantWallTimeMs} ms exhausted`;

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

    const resolveTools = createEffectLogic({
      effect: () =>
        params.tools === undefined
          ? bounded(params.session.tools)
          : Effect.succeed<Bounded<ReadonlyArray<ToolDefinition>, SdkDriverError>>({
              kind: 'ok',
              value: params.tools,
              ms: 0,
            }),
    });
    const callModel = createEffectLogic({
      effect: ({
        input,
      }: {
        readonly input: {
          readonly events: Array<TraceEvent>;
          readonly turn: number;
          readonly callIndex: number;
          readonly spent: number;
          readonly lastText: string;
          readonly userText: string;
          readonly toolResults: ReadonlyArray<ToolResult> | null;
        };
      }): Effect.Effect<ModelOutcome> =>
        Effect.gen(function* () {
          const isUserTurn = input.toolResults === null;

          if (isUserTurn)
            input.events.push({ type: 'user', turn: input.turn, text: input.userText });

          const operation = isUserTurn ? 'model.user' : 'model.toolResults';
          const step = yield* bounded(
            isUserTurn
              ? params.conversation.user(input.userText)
              : params.conversation.toolResults(input.toolResults)
          );

          if (step.kind === 'timeout') {
            return {
              kind: 'done',
              turn: input.turn,
              text: input.lastText,
              ended: 'timeout',
              detail: timedOut(operation),
            };
          }

          if (step.kind === 'failed') {
            return {
              kind: 'done',
              turn: input.turn,
              text: input.lastText,
              ended: 'error',
              detail: describeModelError(operation, step.error),
            };
          }

          const response = step.value;

          input.events.push({
            type: 'model',
            turn: input.turn,
            index: input.callIndex,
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
            ...(response.usage.reportedCost !== undefined && {
              reportedCost: response.usage.reportedCost,
            }),
            ms: step.ms,
          });
          const spent = input.spent + (params.costOf(response.usage) ?? 0);

          if (response.stop === 'max_tokens') {
            return { kind: 'done', turn: input.turn, text: response.text, ended: 'max-tokens' };
          }

          if (spent > limits.maxVariantCost) {
            return {
              kind: 'done',
              turn: input.turn,
              text: response.text,
              ended: 'budget',
              detail: `spent ${spent}; the variant ceiling is ${limits.maxVariantCost}`,
            };
          }

          if (response.toolCalls.length === 0) {
            return { kind: 'answered', turn: input.turn, text: response.text, spent };
          }

          if (input.callIndex + 1 >= limits.maxModelCallsPerTurn) {
            return {
              kind: 'done',
              turn: input.turn,
              text: response.text,
              ended: 'max-model-calls',
              detail: `still calling tools after ${limits.maxModelCallsPerTurn} model calls`,
            };
          }

          return { kind: 'tools', turn: input.turn, response, spent };
        }),
    });
    const executeTools = createEffectLogic({
      effect: ({
        input,
      }: {
        readonly input: {
          readonly events: Array<TraceEvent>;
          readonly toolNames: ReadonlySet<string>;
          readonly turn: number;
          readonly responseText: string;
          readonly calls: ReadonlyArray<ToolCall>;
        };
      }): Effect.Effect<ToolsOutcome> =>
        Effect.gen(function* () {
          const runOne = (call: ToolCall): Effect.Effect<ToolStep> =>
            Effect.gen(function* () {
              const args: unknown = call.arguments;

              const answered = (
                outcome: 'blocked' | 'error',
                content: string,
                ms = 0
              ): ToolStep => {
                input.events.push({
                  type: 'tool',
                  turn: input.turn,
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

              if (!input.toolNames.has(call.name)) {
                return answered(
                  'error',
                  refusal({
                    error: `Unknown tool "${call.name}". This session has: ${[...input.toolNames].join(', ')}.`,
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

              input.events.push({
                type: 'tool',
                turn: input.turn,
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

          const results: Array<ToolResult> = [];

          for (const call of input.calls) {
            const step = yield* runOne(call);

            if (step.kind === 'stop') {
              return {
                kind: 'done',
                turn: input.turn,
                text: input.responseText,
                ended: step.ended,
                detail: step.detail,
              };
            }

            results.push(step.result);
          }

          return { kind: 'results', results };
        }),
    });

    const pushFinal = (
      events: Array<TraceEvent>,
      turn: number,
      text: string,
      ended: Ended,
      detail?: string
    ): Array<TraceEvent> => {
      events.push({
        type: 'final',
        turn,
        text,
        ended,
        ...(detail !== undefined && { detail }),
      });
      return events;
    };

    const machine = setupEffect({
      actors: { resolveTools, callModel, executeTools },
    }).createMachine({
      id: 'agent-journey',
      initial: 'resolvingTools',
      context: (): JourneyContext => ({
        events: [],
        toolNames: new Set(),
        turnIndex: 0,
        callIndex: 0,
        spent: 0,
        lastText: '',
        pendingToolCalls: [],
        pendingToolResults: null,
      }),
      states: {
        resolvingTools: {
          invoke: {
            src: 'resolveTools',
            onDone: ({ context, event }) => {
              const resolved = event.output;

              if (resolved.kind === 'timeout') {
                return {
                  target: 'done',
                  context: {
                    ...context,
                    events: pushFinal(context.events, 1, '', 'timeout', timedOut('sdk.tools')),
                  },
                };
              }

              if (resolved.kind === 'failed') {
                return {
                  target: 'done',
                  context: {
                    ...context,
                    events: pushFinal(
                      context.events,
                      1,
                      '',
                      'error',
                      describeSdkError('sdk.tools', resolved.error)
                    ),
                  },
                };
              }

              return {
                target: params.userTurns.length === 0 ? 'done' : 'callingModel',
                context: {
                  ...context,
                  toolNames: new Set(resolved.value.map(tool => tool.name)),
                },
              };
            },
          },
        },
        callingModel: {
          invoke: {
            src: 'callModel',
            input: ({ context }) => ({
              events: context.events,
              turn: context.turnIndex + 1,
              callIndex: context.callIndex,
              spent: context.spent,
              lastText: context.lastText,
              userText: params.userTurns[context.turnIndex] ?? '',
              toolResults: context.pendingToolResults,
            }),
            onDone: ({ context, event }) => {
              const outcome = event.output;

              if (outcome.kind === 'done') {
                return {
                  target: 'done',
                  context: {
                    ...context,
                    events: pushFinal(
                      context.events,
                      outcome.turn,
                      outcome.text,
                      outcome.ended,
                      outcome.detail
                    ),
                  },
                };
              }

              if (outcome.kind === 'answered') {
                pushFinal(context.events, outcome.turn, outcome.text, 'answered');
                const nextTurn = context.turnIndex + 1;

                return {
                  target: nextTurn >= params.userTurns.length ? 'done' : 'callingModel',
                  reenter: nextTurn < params.userTurns.length,
                  context: {
                    ...context,
                    turnIndex: nextTurn,
                    callIndex: 0,
                    spent: outcome.spent,
                    lastText: '',
                    pendingToolCalls: [],
                    pendingToolResults: null,
                  },
                };
              }

              return {
                target: 'executingTools',
                context: {
                  ...context,
                  spent: outcome.spent,
                  lastText: outcome.response.text,
                  pendingToolCalls: outcome.response.toolCalls,
                  pendingToolResults: null,
                },
              };
            },
          },
        },
        executingTools: {
          invoke: {
            src: 'executeTools',
            input: ({ context }) => ({
              events: context.events,
              toolNames: context.toolNames,
              turn: context.turnIndex + 1,
              responseText: context.lastText,
              calls: context.pendingToolCalls,
            }),
            onDone: ({ context, event }) => {
              const outcome = event.output;

              if (outcome.kind === 'done') {
                return {
                  target: 'done',
                  context: {
                    ...context,
                    events: pushFinal(
                      context.events,
                      outcome.turn,
                      outcome.text,
                      outcome.ended,
                      outcome.detail
                    ),
                  },
                };
              }

              return {
                target: 'callingModel',
                context: {
                  ...context,
                  callIndex: context.callIndex + 1,
                  pendingToolCalls: [],
                  pendingToolResults: outcome.results,
                },
              };
            },
          },
        },
        done: {
          type: 'final',
          output: ({ context }): Trace => ({ events: context.events }),
        },
      },
    });
    const actor = yield* createEffectActor(machine);
    const trace = yield* join(actor);

    return trace ?? { events: [] };
  }).pipe(Effect.scoped, Effect.orDie);
