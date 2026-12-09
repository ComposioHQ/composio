/**
 * OpenCode's `opencode run --format json` stream, as printed by opencode v2.5.0.
 */
import { Schema } from 'effect';
import type { StopReason, TraceEvent } from '../domain';
import {
  decodeLines,
  finalEvent,
  missingFinal,
  names,
  type ParsedTurn,
  SHELL,
  shellOutcome,
  toolEvent,
} from './trace';

const ToolState = Schema.Struct({
  status: Schema.optional(Schema.String),
  input: Schema.optional(Schema.Record(Schema.String, Schema.Unknown)),
  output: Schema.optional(Schema.String),
  error: Schema.optional(Schema.String),
  metadata: Schema.optional(
    Schema.Struct({
      exit: Schema.optional(Schema.Number),
    })
  ),
  time: Schema.optional(
    Schema.Struct({
      start: Schema.optional(Schema.Number),
      end: Schema.optional(Schema.Number),
    })
  ),
});

const OpenCodePart = Schema.Struct({
  id: Schema.optional(Schema.String),
  type: Schema.String,
  text: Schema.optional(Schema.String),
  tool: Schema.optional(Schema.String),
  callID: Schema.optional(Schema.String),
  state: Schema.optional(ToolState),
  reason: Schema.optional(Schema.String),
  cost: Schema.optional(Schema.Number),
  tokens: Schema.optional(
    Schema.Struct({
      input: Schema.optional(Schema.Number),
      output: Schema.optional(Schema.Number),
      reasoning: Schema.optional(Schema.Number),
      cache: Schema.optional(
        Schema.Struct({
          read: Schema.optional(Schema.Number),
          write: Schema.optional(Schema.Number),
        })
      ),
    })
  ),
});

const OpenCodeEvent = Schema.Struct({
  type: Schema.String,
  timestamp: Schema.optional(Schema.Number),
  sessionID: Schema.optional(Schema.String),
  part: Schema.optional(OpenCodePart),
  error: Schema.optional(
    Schema.Union([Schema.String, Schema.Struct({ message: Schema.optional(Schema.String) })])
  ),
});

const OpenCodeLine = Schema.fromJsonString(OpenCodeEvent);

const STOP: Readonly<Record<string, StopReason>> = {
  'tool-calls': 'tool_use',
  tool_use: 'tool_use',
  stop: 'end',
  length: 'max_tokens',
};

const errorText = (error: (typeof OpenCodeEvent.Type)['error']): string | null =>
  typeof error === 'string'
    ? error
    : error !== undefined && error.message !== undefined
      ? error.message
      : null;

export const opencodeCostOnLine = (line: string): number | null => {
  const { events } = decodeLines(OpenCodeLine, [line]);
  const decoded = events[0];
  if (decoded === undefined || decoded.type !== 'step_finish') return null;
  const cost = decoded.part?.cost;
  return typeof cost === 'number' && Number.isFinite(cost) ? cost : null;
};

export const parseOpenCodeStream = (lines: ReadonlyArray<string>, turn: number): ParsedTurn => {
  const { events: stream, unread } = decodeLines(OpenCodeLine, lines);
  const events: Array<TraceEvent> = [];
  let sessionId: string | null = null;
  let totalCost: number | null = null;
  let stepText = '';
  let lastAnswer = '';
  let lastError: string | null = null;
  let modelCalls = 0;
  let final: Extract<TraceEvent, { type: 'final' }> | null = null;

  for (const event of stream) {
    if (event.sessionID !== undefined && event.sessionID.length > 0) {
      sessionId = event.sessionID;
    }
    const err = errorText(event.error);
    if (err !== null) lastError = err;

    const part = event.part;
    if (part === undefined) continue;

    if (event.type === 'text' && part.text !== undefined) {
      stepText = stepText === '' ? part.text : `${stepText}\n${part.text}`;
      lastAnswer = stepText;
      continue;
    }

    if (event.type === 'tool_use' && part.tool !== undefined) {
      const state = part.state;
      const isShell = part.tool.toLowerCase() === 'bash';
      const exitCode = isShell ? state?.metadata?.exit : undefined;
      const isError =
        state?.status === 'error' || (state?.error !== undefined && state.error !== '');
      const duration =
        state?.time?.start !== undefined && state?.time?.end !== undefined
          ? Math.max(0, state.time.end - state.time.start)
          : 0;
      events.push(
        toolEvent({
          turn,
          callId: part.callID ?? part.id ?? `opencode-tool-${events.length}`,
          name: isShell ? SHELL : part.tool,
          arguments: state?.input ?? {},
          outcome: shellOutcome(exitCode, isError),
          exitCode,
          result: state?.output ?? state?.error ?? '',
          ms: duration,
        })
      );
      continue;
    }

    if (event.type === 'step_finish') {
      const inputTokens =
        (part.tokens?.input ?? 0) +
        (part.tokens?.cache?.read ?? 0) +
        (part.tokens?.cache?.write ?? 0);
      const outputTokens = (part.tokens?.output ?? 0) + (part.tokens?.reasoning ?? 0);
      const stepCost = part.cost;
      if (typeof stepCost === 'number' && Number.isFinite(stepCost)) {
        totalCost = (totalCost ?? 0) + stepCost;
      }
      events.push({
        type: 'model',
        turn,
        index: modelCalls,
        text: stepText,
        toolCalls: [],
        stop: STOP[part.reason ?? ''] ?? 'other',
        observedModelId: '',
        inputTokens,
        outputTokens,
        ...(typeof stepCost === 'number' && Number.isFinite(stepCost)
          ? { reportedCost: stepCost }
          : {}),
        ms: 0,
      });
      modelCalls += 1;
      if (part.reason === 'stop' && stepText !== '') {
        final = finalEvent(turn, stepText, 'answered');
      } else if (part.reason === 'length') {
        final = finalEvent(turn, stepText, 'max-tokens', 'opencode stop reason: length');
      }
      stepText = '';
    }
  }

  const settledFinal =
    final ??
    (lastError !== null && lastAnswer === ''
      ? finalEvent(turn, '', 'error', lastError)
      : lastAnswer !== ''
        ? finalEvent(turn, lastAnswer, 'answered')
        : missingFinal(turn, 'opencode'));

  return {
    sessionId,
    events: [...events, settledFinal],
    observedModelId: null,
    cost: totalCost === null ? null : { amount: totalCost, scope: 'turn' },
    unattended: null,
    facts: { eventTypes: names(stream.map(item => item.type)) },
    unreadLines: unread,
  };
};
