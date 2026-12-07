/**
 * Codex's `codex exec --json` stream, as printed by codex-cli 0.172.0.
 *
 * The stream reports items (commands, messages), not model requests, and usage only once per
 * turn. So a Codex turn yields a single `model` event carrying the turn's whole usage; its
 * `toolCalls` list every command of the turn.
 */
import { Option, Schema } from 'effect';
import type { TokenUsage, TraceEvent } from '../domain';
import {
  decodeLines,
  finalEvent,
  missingFinal,
  type ModelDraft,
  type ParsedTurn,
  SHELL,
  shellOutcome,
  toolEvent,
} from './trace';

const Item = Schema.Struct({
  id: Schema.optional(Schema.String),
  type: Schema.String,
  // command_execution
  command: Schema.optional(Schema.String),
  aggregated_output: Schema.optional(Schema.String),
  exit_code: Schema.optional(Schema.NullOr(Schema.Number)),
  status: Schema.optional(Schema.String),
  // agent_message, reasoning
  text: Schema.optional(Schema.String),
  // error
  message: Schema.optional(Schema.String),
  // mcp_tool_call
  server: Schema.optional(Schema.String),
  tool: Schema.optional(Schema.String),
  arguments: Schema.optional(Schema.Unknown),
  // web_search (Codex's built-in tool, which no sandbox or approval setting turns off)
  query: Schema.optional(Schema.String),
  action: Schema.optional(Schema.Struct({ type: Schema.optional(Schema.String) })),
});

const CodexEvent = Schema.Struct({
  type: Schema.String,
  thread_id: Schema.optional(Schema.String),
  item: Schema.optional(Item),
  usage: Schema.optional(
    Schema.Struct({
      input_tokens: Schema.optional(Schema.Number),
      output_tokens: Schema.optional(Schema.Number),
    })
  ),
  error: Schema.optional(Schema.Struct({ message: Schema.optional(Schema.String) })),
  message: Schema.optional(Schema.String),
});

const CodexLine = Schema.fromJsonString(CodexEvent);

/** Undoes one level of POSIX shell quoting, as Codex applies it to the script it passes to `-c`. */
const unquote = (quoted: string): string => {
  let out = '';
  let index = 0;
  while (index < quoted.length) {
    const char = quoted[index] ?? '';
    if (char === "'") {
      const end = quoted.indexOf("'", index + 1);
      if (end === -1) return quoted;
      out += quoted.slice(index + 1, end);
      index = end + 1;
    } else if (char === '"') {
      index += 1;
      while (index < quoted.length && quoted[index] !== '"') {
        if (quoted[index] === '\\' && /["\\$`]/.test(quoted[index + 1] ?? '')) index += 1;
        out += quoted[index] ?? '';
        index += 1;
      }
      index += 1;
    } else if (char === '\\') {
      out += quoted[index + 1] ?? '';
      index += 2;
    } else {
      out += char;
      index += 1;
    }
  }
  return out;
};

/** Codex runs every command as `/bin/zsh -lc '<script>'`; the script is what the model wrote. */
export const unwrapShell = (command: string): string => {
  const match = /^(?:\S*\/)?(?:zsh|bash|sh)\s+-l?c\s+([\s\S]+)$/.exec(command.trim());
  return match?.[1] === undefined ? command : unquote(match[1]);
};

const LOGIN = /401|unauthorized|not logged in|codex login|sign in|api key/i;

/**
 * The usage one completed turn reports: Codex sends it once, at the end of the turn, and only
 * as a whole. Both counts are needed, as for the trace: a half-reported usage is no usage.
 */
export const codexUsageOnLine = (line: string): TokenUsage | null => {
  if (!line.trimStart().startsWith('{')) return null;
  const decoded = Schema.decodeUnknownOption(CodexLine)(line);
  if (Option.isNone(decoded) || decoded.value.type !== 'turn.completed') return null;
  const { input_tokens: input, output_tokens: output } = decoded.value.usage ?? {};
  return input === undefined || output === undefined
    ? null
    : { inputTokens: input, outputTokens: output };
};

export const parseCodexStream = (lines: ReadonlyArray<string>, turn: number): ParsedTurn => {
  const { events: stream, unread } = decodeLines(CodexLine, lines);
  const model: ModelDraft = {
    type: 'model',
    turn,
    index: 0,
    text: '',
    toolCalls: [],
    stop: 'end',
    observedModelId: '',
    inputTokens: 0,
    outputTokens: 0,
    ms: 0,
  };
  const tools: Array<TraceEvent> = [];
  const warnings: Array<string> = [];
  let sessionId: string | null = null;
  let lastMessage = '';
  let ended: 'answered' | 'error' | null = null;
  let detail: string | undefined;

  for (const event of stream) {
    if (event.type === 'thread.started') sessionId = event.thread_id ?? sessionId;
    if (event.type === 'item.completed' && event.item !== undefined) {
      const item = event.item;
      const callId = item.id ?? `item-${tools.length}`;
      if (item.type === 'agent_message' && item.text !== undefined) {
        lastMessage = item.text;
        model.text = model.text === '' ? item.text : `${model.text}\n${item.text}`;
      }
      if (item.type === 'command_execution' && item.command !== undefined) {
        const command = unwrapShell(item.command);
        const exitCode = item.exit_code ?? undefined;
        const args = { command, raw: item.command };
        model.toolCalls.push({ id: callId, name: SHELL, arguments: args });
        tools.push(
          toolEvent({
            turn,
            callId,
            name: SHELL,
            arguments: args,
            // A command the sandbox or policy refused never gets an exit status.
            outcome:
              item.status === 'declined'
                ? 'blocked'
                : shellOutcome(exitCode, item.status === 'failed'),
            exitCode,
            result: item.aggregated_output ?? '',
            ms: 0,
          })
        );
      }
      if (item.type === 'web_search') {
        const args = { query: item.query ?? '', action: item.action?.type ?? 'other' };
        model.toolCalls.push({ id: callId, name: 'web_search', arguments: args });
        tools.push(
          toolEvent({
            turn,
            callId,
            name: 'web_search',
            arguments: args,
            outcome: 'executed',
            result: '',
            ms: 0,
          })
        );
      }
      if (item.type === 'mcp_tool_call' && item.tool !== undefined) {
        const name = `${item.server ?? 'mcp'}.${item.tool}`;
        const args = { arguments: item.arguments ?? null };
        model.toolCalls.push({ id: callId, name, arguments: args });
        tools.push(
          toolEvent({
            turn,
            callId,
            name,
            arguments: args,
            outcome: item.status === 'failed' ? 'error' : 'executed',
            result: '',
            ms: 0,
          })
        );
      }
      if (item.type === 'error' && item.message !== undefined) warnings.push(item.message);
    }
    if (event.type === 'turn.completed') {
      ended = 'answered';
      // Usage counts only when both counts are there. Without it the event keeps zero tokens,
      // which a row reads as usage the host did not report, never as a turn that cost nothing.
      const { input_tokens: input, output_tokens: output } = event.usage ?? {};
      const reported = input !== undefined && output !== undefined;
      model.inputTokens = reported ? input : 0;
      model.outputTokens = reported ? output : 0;
    }
    if (event.type === 'turn.failed' || event.type === 'error') {
      ended = 'error';
      detail = event.error?.message ?? event.message ?? detail;
    }
  }

  const final =
    ended === null
      ? missingFinal(turn, 'codex')
      : finalEvent(
          turn,
          lastMessage,
          ended,
          ended === 'error' ? (detail ?? 'codex reported a failed turn') : undefined
        );
  const facts: Record<string, string> =
    warnings.length === 0 ? {} : { sessionWarnings: JSON.stringify(warnings) };
  return {
    sessionId,
    // Commands first, then the message they led to: the stream's own order within a turn.
    events: [{ ...model, stop: 'end' }, ...tools, final],
    observedModelId: null,
    cost: null,
    unattended: ended === 'error' && detail !== undefined && LOGIN.test(detail) ? detail : null,
    facts,
    unreadLines: unread,
  };
};
