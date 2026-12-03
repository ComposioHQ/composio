/**
 * Pi's `pi -p --mode json` stream, as printed by pi 1.6.1.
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

const ContentBlock = Schema.Struct({
  type: Schema.String,
  text: Schema.optional(Schema.String),
  id: Schema.optional(Schema.String),
  name: Schema.optional(Schema.String),
  arguments: Schema.optional(Schema.Record(Schema.String, Schema.Unknown)),
});

const Message = Schema.Struct({
  role: Schema.String,
  content: Schema.optional(Schema.Union([Schema.String, Schema.Array(ContentBlock)])),
  provider: Schema.optional(Schema.String),
  model: Schema.optional(Schema.String),
  api: Schema.optional(Schema.String),
  stopReason: Schema.optional(Schema.String),
  errorMessage: Schema.optional(Schema.String),
  responseId: Schema.optional(Schema.String),
  /** Present only when the provider answered with a model other than the requested one. */
  responseModel: Schema.optional(Schema.String),
  durationMs: Schema.optional(Schema.Number),
  usage: Schema.optional(
    Schema.Struct({
      input: Schema.optional(Schema.Number),
      output: Schema.optional(Schema.Number),
      cacheRead: Schema.optional(Schema.Number),
      cacheWrite: Schema.optional(Schema.Number),
      cost: Schema.optional(
        Schema.Struct({
          total: Schema.optional(Schema.Number),
          totalFromProvider: Schema.optional(Schema.Boolean),
        })
      ),
    })
  ),
  sections: Schema.optional(Schema.Record(Schema.String, Schema.Unknown)),
  toolsAdded: Schema.optional(Schema.Array(Schema.Struct({ name: Schema.String }))),
});

const PiEvent = Schema.Struct({
  type: Schema.String,
  id: Schema.optional(Schema.String),
  message: Schema.optional(Message),
  toolCallId: Schema.optional(Schema.String),
  toolName: Schema.optional(Schema.String),
  args: Schema.optional(Schema.Record(Schema.String, Schema.Unknown)),
  result: Schema.optional(
    Schema.Struct({
      content: Schema.optional(Schema.Array(ContentBlock)),
      structuredContent: Schema.optional(
        Schema.Struct({
          output: Schema.optional(Schema.String),
          exit_code: Schema.optional(Schema.NullOr(Schema.Number)),
        })
      ),
    })
  ),
  isError: Schema.optional(Schema.Boolean),
  durationMs: Schema.optional(Schema.Number),
  aborted: Schema.optional(Schema.Boolean),
});

const PiLine = Schema.fromJsonString(PiEvent);

const STOP: Readonly<Record<string, StopReason>> = {
  toolUse: 'tool_use',
  stop: 'end',
  length: 'max_tokens',
};

const textOf = (content: (typeof Message.Type)['content']): string =>
  typeof content === 'string'
    ? content
    : (content ?? [])
        .flatMap(block => (block.type === 'text' && block.text !== undefined ? [block.text] : []))
        .join('\n');

/** Skill names from the system prompt's skills section, where each is listed as `<name>…</name>`. */
const skillNames = (section: unknown): ReadonlyArray<string> =>
  typeof section === 'string'
    ? [...section.matchAll(/<name>([^<]+)<\/name>/g)].flatMap(match => match[1] ?? [])
    : [];

export const parsePiStream = (lines: ReadonlyArray<string>, turn: number): ParsedTurn => {
  const { events: stream, unread } = decodeLines(PiLine, lines);
  const events: Array<TraceEvent> = [];
  const started = new Map<string, Readonly<Record<string, unknown>>>();
  const facts: Record<string, string> = {};
  const routes = new Set<string>();
  const costSources = new Set<string>();
  let sessionId: string | null = null;
  let observedModelId: string | null = null;
  let costTotal: number | null = null;
  let modelCalls = 0;
  let final: Extract<TraceEvent, { type: 'final' }> | null = null;

  for (const event of stream) {
    if (event.type === 'session') sessionId = event.id ?? sessionId;
    if (event.type === 'tool_execution_start' && event.toolCallId !== undefined) {
      started.set(event.toolCallId, event.args ?? {});
    }
    if (event.type === 'tool_execution_end' && event.toolCallId !== undefined) {
      const isShell = event.toolName === 'bash';
      const exitCode = isShell
        ? (event.result?.structuredContent?.exit_code ?? undefined)
        : undefined;
      events.push(
        toolEvent({
          turn,
          callId: event.toolCallId,
          name: isShell ? SHELL : (event.toolName ?? 'unknown'),
          arguments: started.get(event.toolCallId) ?? {},
          outcome: shellOutcome(exitCode, event.isError === true),
          exitCode,
          result: event.result?.structuredContent?.output ?? textOf(event.result?.content),
          ms: event.durationMs ?? 0,
        })
      );
    }
    if (event.type !== 'message_end' || event.message === undefined) continue;
    const message = event.message;
    if (message.role === 'system') {
      facts.sessionSkills = names(skillNames(message.sections?.skills));
      facts.sessionTools = names((message.toolsAdded ?? []).map(tool => tool.name));
      continue;
    }
    if (message.role !== 'assistant') continue;
    const blocks = typeof message.content === 'string' ? [] : (message.content ?? []);
    const toolCalls = blocks.flatMap(block =>
      block.type === 'toolCall' && block.id !== undefined && block.name !== undefined
        ? [
            {
              id: block.id,
              name: block.name === 'bash' ? SHELL : block.name,
              arguments: block.arguments ?? {},
            },
          ]
        : []
    );
    const text = textOf(message.content);
    const total = message.usage?.cost?.total;
    if (total !== undefined) costTotal = (costTotal ?? 0) + total;
    const served = message.responseModel ?? message.model;
    observedModelId = served ?? observedModelId;
    if (total !== undefined)
      costSources.add(message.usage?.cost?.totalFromProvider === true ? 'provider' : 'pi-estimate');
    if (message.provider !== undefined && message.model !== undefined) {
      routes.add(`${message.provider}/${message.model} via ${message.api ?? 'unknown'}`);
    }
    events.push({
      type: 'model',
      turn,
      index: modelCalls,
      text,
      toolCalls,
      stop: STOP[message.stopReason ?? ''] ?? 'other',
      observedModelId: served ?? '',
      inputTokens:
        (message.usage?.input ?? 0) +
        (message.usage?.cacheRead ?? 0) +
        (message.usage?.cacheWrite ?? 0),
      outputTokens: message.usage?.output ?? 0,
      ...(total === undefined ? {} : { reportedCost: total }),
      ms: message.durationMs ?? 0,
    });
    modelCalls += 1;
    // The turn's answer is the last assistant message that asks for no tool.
    if (toolCalls.length === 0) {
      final =
        message.stopReason === 'stop'
          ? finalEvent(turn, text, 'answered')
          : message.stopReason === 'length'
            ? finalEvent(turn, text, 'max-tokens', 'pi stopReason: length')
            : finalEvent(
                turn,
                text,
                'error',
                message.errorMessage ?? `pi stopReason: ${message.stopReason ?? 'unknown'}`
              );
    } else {
      final = null;
    }
  }

  if (routes.size > 0) facts.sessionModelRoutes = names([...routes]);
  // A cost pi computed from its own price table is zero for a model declared through models.json.
  if (costSources.size > 0) facts.sessionCostSource = names([...costSources]);
  return {
    sessionId,
    events: [...events, final ?? missingFinal(turn, 'pi')],
    observedModelId,
    cost: costTotal === null ? null : { amount: costTotal, scope: 'turn' },
    unattended: null,
    facts,
    unreadLines: unread,
  };
};
