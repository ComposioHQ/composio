/**
 * OpenCode's `opencode run --format json` stream, as printed by opencode v2.5.0.
 */
import { Schema } from 'effect';
import type { StopReason, TraceEvent } from '../domain';
import {
  decodeLines,
  finalEvent,
  names,
  type ParsedTurn,
  SHELL,
  shellOutcome,
  turnAccumulator,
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

/** The stop reason each OpenCode finish reason stands for. */
interface StopByFinishReason {
  readonly [reason: string]: StopReason;
}

const STOP: StopByFinishReason = {
  'tool-calls': 'tool_use',
  tool_use: 'tool_use',
  stop: 'end',
  length: 'max_tokens',
};

const errorText = (error: (typeof OpenCodeEvent.Type)['error']): string | null => {
  if (typeof error === 'string') return error;

  return error !== undefined && error.message !== undefined ? error.message : null;
};

export const opencodeCostOnLine = (line: string): number | null => {
  const { events } = decodeLines(OpenCodeLine, [line]);
  const decoded = events[0];

  if (decoded === undefined || decoded.type !== 'step_finish') return null;

  const cost = decoded.part?.cost;

  return typeof cost === 'number' && Number.isFinite(cost) ? cost : null;
};

export const parseOpenCodeStream = (lines: ReadonlyArray<string>, turn: number): ParsedTurn => {
  const { events: stream, unread } = decodeLines(OpenCodeLine, lines);
  const acc = turnAccumulator(turn, 'opencode', unread);

  let stepText = '';
  let lastAnswer = '';
  let lastError: string | null = null;

  for (const event of stream) {
    acc.setSessionId(event.sessionID);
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

      acc.addTool({
        callId: part.callID ?? part.id ?? `opencode-tool-${acc.eventCount}`,
        name: isShell ? SHELL : part.tool,
        arguments: state?.input ?? {},
        outcome: shellOutcome(exitCode, isError),
        exitCode,
        result: state?.output ?? state?.error ?? '',
        ms: duration,
      });
      continue;
    }

    if (event.type === 'step_finish') {
      const inputTokens =
        (part.tokens?.input ?? 0) +
        (part.tokens?.cache?.read ?? 0) +
        (part.tokens?.cache?.write ?? 0);
      const outputTokens = (part.tokens?.output ?? 0) + (part.tokens?.reasoning ?? 0);

      acc.addCost(part.cost, 'turn');
      acc.addModel({
        text: stepText,
        toolCalls: [],
        stop: STOP[part.reason ?? ''] ?? 'other',
        observedModelId: '',
        inputTokens,
        outputTokens,
        ...(typeof part.cost === 'number' &&
          Number.isFinite(part.cost) && { reportedCost: part.cost }),
        ms: 0,
      });

      if (part.reason === 'stop' && stepText !== '') {
        acc.setFinal(stepText, 'answered');
      } else if (part.reason === 'length') {
        acc.setFinal(stepText, 'max-tokens', 'opencode stop reason: length');
      }

      stepText = '';
    }
  }

  acc.setFact('eventTypes', names(stream.map(item => item.type)));

  if (lastError !== null && lastAnswer === '') {
    return acc.finish(finalEvent(turn, '', 'error', lastError));
  }

  return acc.finish(lastAnswer !== '' ? finalEvent(turn, lastAnswer, 'answered') : null);
};
