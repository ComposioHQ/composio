/**
 * Claude Code's `--output-format stream-json --verbose` stream, as printed by 2.1.335.
 */
import { Option, Schema } from 'effect';
import type { TokenUsage, TraceEvent } from '../domain';
import {
  decodeLines,
  finalEvent,
  missingFinal,
  type ModelDraft,
  names,
  type ParsedTurn,
  SHELL,
  shellOutcome,
  toolEvent,
} from './trace';

const Usage = Schema.Struct({
  input_tokens: Schema.optional(Schema.Number),
  output_tokens: Schema.optional(Schema.Number),
  cache_creation_input_tokens: Schema.optional(Schema.Number),
  cache_read_input_tokens: Schema.optional(Schema.Number),
});

const ContentBlock = Schema.Struct({
  type: Schema.String,
  text: Schema.optional(Schema.String),
  id: Schema.optional(Schema.String),
  name: Schema.optional(Schema.String),
  input: Schema.optional(Schema.Record(Schema.String, Schema.Unknown)),
  tool_use_id: Schema.optional(Schema.String),
  content: Schema.optional(Schema.Unknown),
  is_error: Schema.optional(Schema.NullOr(Schema.Boolean)),
});

const ClaudeEvent = Schema.Struct({
  type: Schema.String,
  subtype: Schema.optional(Schema.String),
  session_id: Schema.optional(Schema.String),
  timestamp: Schema.optional(Schema.String),
  // init
  model: Schema.optional(Schema.String),
  permissionMode: Schema.optional(Schema.String),
  apiKeySource: Schema.optional(Schema.String),
  claude_code_version: Schema.optional(Schema.String),
  tools: Schema.optional(Schema.Array(Schema.String)),
  skills: Schema.optional(Schema.Array(Schema.String)),
  slash_commands: Schema.optional(Schema.Array(Schema.String)),
  mcp_servers: Schema.optional(
    Schema.Array(Schema.Struct({ name: Schema.String, status: Schema.optional(Schema.String) }))
  ),
  plugins: Schema.optional(
    Schema.Array(
      Schema.Struct({
        name: Schema.String,
        source: Schema.optional(Schema.String),
        version: Schema.optional(Schema.String),
      })
    )
  ),
  // hook lifecycle (`--include-hook-events`)
  hook_name: Schema.optional(Schema.String),
  hook_event: Schema.optional(Schema.String),
  // assistant and user
  message: Schema.optional(
    Schema.Struct({
      id: Schema.optional(Schema.String),
      model: Schema.optional(Schema.String),
      content: Schema.optional(Schema.Union([Schema.String, Schema.Array(ContentBlock)])),
      usage: Schema.optional(Usage),
    })
  ),
  // result
  is_error: Schema.optional(Schema.Boolean),
  result: Schema.optional(Schema.String),
  total_cost_usd: Schema.optional(Schema.Number),
  usage: Schema.optional(Usage),
  permission_denials: Schema.optional(
    Schema.Array(Schema.Struct({ tool_use_id: Schema.optional(Schema.String) }))
  ),
  errors: Schema.optional(Schema.Array(Schema.String)),
});
type ClaudeEvent = typeof ClaudeEvent.Type;

const ClaudeLine = Schema.fromJsonString(ClaudeEvent);

/** A tool result's content is a string, or a list of blocks of which the text ones matter. */
const resultText = (content: unknown): string => {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .map(block => Schema.decodeUnknownOption(ContentBlock)(block))
    .flatMap(block =>
      Option.isSome(block) && block.value.text !== undefined ? [block.value.text] : []
    )
    .join('\n');
};

/**
 * Bash reports a failure as an error result whose text starts with `Exit code N`; a success
 * carries no status, so it is 0.
 */
const bashExitCode = (text: string, isError: boolean): number | undefined => {
  if (!isError) return 0;
  const match = /^Exit code (\d+)/.exec(text.trimStart());
  return match?.[1] === undefined ? undefined : Number(match[1]);
};

const inputTokens = (usage: typeof Usage.Type | undefined): number =>
  (usage?.input_tokens ?? 0) +
  (usage?.cache_creation_input_tokens ?? 0) +
  (usage?.cache_read_input_tokens ?? 0);

const ENDED: Readonly<Record<string, Extract<TraceEvent, { type: 'final' }>['ended']>> = {
  success: 'answered',
  error_max_turns: 'max-model-calls',
  error_max_budget_usd: 'budget',
};

const LOGIN = /\/login|invalid api key|not logged in|authentication_error|oauth/i;

/**
 * The usage one model request reports, keyed by the message it belongs to. Every event of a
 * message repeats its usage as a snapshot taken while it streams, so a caller that prices the
 * stream charges each message once, by the largest count it has seen for it.
 */
export const claudeUsageOnLine = (
  line: string
): { readonly key: string; readonly usage: TokenUsage } | null => {
  if (!line.trimStart().startsWith('{')) return null;
  const decoded = Schema.decodeUnknownOption(ClaudeLine)(line);
  if (Option.isNone(decoded)) return null;
  const event = decoded.value;
  const usage = event.message?.usage;
  if (event.type !== 'assistant' || usage === undefined) return null;
  return {
    key: event.message?.id ?? 'message-without-an-id',
    usage: { inputTokens: inputTokens(usage), outputTokens: usage.output_tokens ?? 0 },
  };
};

interface PendingCall {
  readonly name: string;
  readonly input: Readonly<Record<string, unknown>>;
  readonly at: number | null;
}

export const parseClaudeStream = (lines: ReadonlyArray<string>, turn: number): ParsedTurn => {
  const { events: stream, unread } = decodeLines(ClaudeLine, lines);
  const events: Array<TraceEvent> = [];
  const models = new Map<string, ModelDraft>();
  const pending = new Map<string, PendingCall>();
  const facts: Record<string, string> = {};
  const hooks = new Set<string>();
  let sessionId: string | null = null;
  let observedModelId: string | null = null;
  let cost: ParsedTurn['cost'] = null;
  let unattended: string | null = null;
  let final: Extract<TraceEvent, { type: 'final' }> | null = null;
  let denied = new Set<string>();

  const timeOf = (event: ClaudeEvent): number | null =>
    event.timestamp === undefined ? null : Date.parse(event.timestamp);

  for (const event of stream) {
    sessionId = event.session_id ?? sessionId;
    if (event.type === 'system' && event.subtype === 'init') {
      observedModelId = event.model ?? observedModelId;
      facts.sessionPlugins = names(
        (event.plugins ?? []).map(plugin =>
          plugin.version === undefined
            ? (plugin.source ?? plugin.name)
            : `${plugin.source ?? plugin.name}#${plugin.version}`
        )
      );
      facts.sessionSkills = names(event.skills ?? []);
      facts.sessionSlashCommands = names(event.slash_commands ?? []);
      facts.sessionMcpServers = names((event.mcp_servers ?? []).map(server => server.name));
      facts.sessionTools = names(event.tools ?? []);
      facts.sessionPermissionMode = event.permissionMode ?? 'unknown';
      facts.sessionApiKeySource = event.apiKeySource ?? 'unknown';
      facts.sessionHostVersion = event.claude_code_version ?? 'unknown';
      continue;
    }
    if (event.type === 'system' && event.hook_event !== undefined) {
      hooks.add(`${event.hook_event}:${event.hook_name ?? ''}`);
      continue;
    }
    if (event.type === 'assistant' && event.message !== undefined) {
      const id = event.message.id ?? `message-${models.size}`;
      observedModelId = event.message.model ?? observedModelId;
      let model = models.get(id);
      if (model === undefined) {
        model = {
          type: 'model',
          turn,
          index: models.size,
          text: '',
          toolCalls: [],
          stop: 'end',
          observedModelId: event.message.model ?? observedModelId ?? '',
          inputTokens: 0,
          outputTokens: 0,
          ms: 0,
        };
        models.set(id, model);
        events.push(model);
      }
      // Every event of one message repeats its usage; the last one seen is the fullest.
      model.inputTokens = inputTokens(event.message.usage);
      model.outputTokens = event.message.usage?.output_tokens ?? model.outputTokens;
      const blocks = typeof event.message.content === 'string' ? [] : (event.message.content ?? []);
      for (const block of blocks) {
        if (block.type === 'text' && block.text !== undefined) {
          model.text = model.text === '' ? block.text : `${model.text}\n${block.text}`;
        }
        if (block.type === 'tool_use' && block.id !== undefined && block.name !== undefined) {
          const input = block.input ?? {};
          model.toolCalls.push({
            id: block.id,
            name: block.name === 'Bash' ? SHELL : block.name,
            arguments: input,
          });
          model.stop = 'tool_use';
          pending.set(block.id, { name: block.name, input, at: timeOf(event) });
        }
      }
      continue;
    }
    if (
      event.type === 'user' &&
      event.message !== undefined &&
      typeof event.message.content !== 'string'
    ) {
      for (const block of event.message.content ?? []) {
        if (block.type !== 'tool_result' || block.tool_use_id === undefined) continue;
        const call = pending.get(block.tool_use_id);
        if (call === undefined) continue;
        pending.delete(block.tool_use_id);
        const text = resultText(block.content);
        const isError = block.is_error === true;
        const isShell = call.name === 'Bash';
        const exitCode = isShell ? bashExitCode(text, isError) : undefined;
        const finishedAt = timeOf(event);
        events.push(
          toolEvent({
            turn,
            callId: block.tool_use_id,
            name: isShell ? SHELL : call.name,
            arguments: call.input,
            outcome: shellOutcome(exitCode, isError),
            exitCode,
            result: text,
            ms: call.at === null || finishedAt === null ? 0 : finishedAt - call.at,
          })
        );
      }
      continue;
    }
    if (event.type === 'result') {
      denied = new Set(
        (event.permission_denials ?? []).flatMap(denial => denial.tool_use_id ?? [])
      );
      if (event.total_cost_usd !== undefined)
        cost = { amount: event.total_cost_usd, scope: 'session' };
      const text = event.result ?? (event.errors ?? []).join('\n');
      const ended =
        event.is_error === true && event.subtype === 'success'
          ? 'error'
          : (ENDED[event.subtype ?? ''] ?? 'error');
      if (event.is_error === true && LOGIN.test(text)) unattended = text;
      final = finalEvent(
        turn,
        text,
        ended,
        ended === 'answered' ? undefined : `claude result: ${event.subtype ?? 'unknown'}`
      );
      // The per-message usage is a snapshot taken while the message streams, so the turn's
      // total output is settled on the last model call from the result's own count.
      const last = [...models.values()].at(-1);
      if (last !== undefined && event.usage?.output_tokens !== undefined) {
        const others = [...models.values()]
          .slice(0, -1)
          .reduce((sum, model) => sum + model.outputTokens, 0);
        last.outputTokens = Math.max(last.outputTokens, event.usage.output_tokens - others);
      }
    }
  }

  // A call with no result was still in flight when the stream stopped.
  for (const [callId, call] of pending) {
    events.push(
      toolEvent({
        turn,
        callId,
        name: call.name === 'Bash' ? SHELL : call.name,
        arguments: call.input,
        outcome: 'error',
        result: '',
        ms: 0,
      })
    );
  }
  if (hooks.size > 0) facts.sessionHookEvents = names([...hooks]);
  const settled = events.map(event =>
    event.type === 'tool' && denied.has(event.callId)
      ? { ...event, outcome: 'blocked' as const }
      : event
  );
  return {
    sessionId,
    events: [...settled, final ?? missingFinal(turn, 'claude')],
    observedModelId,
    cost,
    unattended,
    facts,
    unreadLines: unread,
  };
};
