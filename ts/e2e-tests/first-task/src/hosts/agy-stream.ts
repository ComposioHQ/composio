/**
 * Antigravity CLI's `agy -p --output-format stream-json` stream, as printed by agy 1.5.23.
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
  cache_read_tokens: Schema.optional(Schema.Number),
});

const AgyEvent = Schema.Struct({
  event: Schema.String,
  conversation_id: Schema.optional(Schema.String),
  init: Schema.optional(
    Schema.Struct({
      model: Schema.optional(Schema.String),
      tools: Schema.optional(Schema.Array(Schema.String)),
      permission_mode: Schema.optional(Schema.String),
    })
  ),
  step_update: Schema.optional(
    Schema.Struct({
      step_index: Schema.Number,
      state: Schema.String,
      step_type: Schema.String,
      text_delta: Schema.optional(Schema.String),
      duration_seconds: Schema.optional(Schema.Number),
      usage: Schema.optional(Usage),
      tool_name: Schema.optional(Schema.String),
      tool_info: Schema.optional(
        Schema.Struct({
          parameters: Schema.optional(Schema.Record(Schema.String, Schema.Unknown)),
          output: Schema.optional(Schema.String),
          error: Schema.optional(Schema.String),
        })
      ),
    })
  ),
  result: Schema.optional(
    Schema.Struct({
      conversation_id: Schema.optional(Schema.String),
      status: Schema.optional(Schema.String),
      response: Schema.optional(Schema.String),
      error: Schema.optional(Schema.String),
      finished_reason: Schema.optional(Schema.String),
    })
  ),
});

const AgyLine = Schema.fromJsonString(AgyEvent);

/**
 * `run_command` reports as prose: timestamps, `Command exited with code N.`, then the output
 * after `Command output:`.
 */
export const commandOutput = (
  output: string
): { readonly exitCode: number | undefined; readonly text: string } => {
  const code = /Command exited with code (-?\d+)\./.exec(output)?.[1];
  const marker = output.indexOf('Command output:\n');
  return {
    exitCode: code === undefined ? undefined : Number(code),
    text: (marker === -1 ? output : output.slice(marker + 'Command output:\n'.length)).replaceAll(
      '\r\n',
      '\n'
    ),
  };
};

const LOGIN = /authentication required|sign in|log ?in|GEMINI_API_KEY|unauthenticated|oauth/i;

/**
 * The usage one finished model step reports. Antigravity CLI sends it with the step that is
 * DONE, which is the only state its stream settles usage on.
 */
export const agyUsageOnLine = (line: string): TokenUsage | null => {
  if (!line.trimStart().startsWith('{')) return null;
  const decoded = Schema.decodeUnknownOption(AgyLine)(line);
  if (Option.isNone(decoded)) return null;
  const step = decoded.value.step_update;
  if (step === undefined || step.step_type !== 'agent_response' || step.state !== 'DONE') {
    return null;
  }
  return step.usage === undefined
    ? null
    : {
        inputTokens: (step.usage.input_tokens ?? 0) + (step.usage.cache_read_tokens ?? 0),
        outputTokens: step.usage.output_tokens ?? 0,
      };
};

export const parseAgyStream = (lines: ReadonlyArray<string>, turn: number): ParsedTurn => {
  const { events: stream, unread } = decodeLines(AgyLine, lines);
  const events: Array<TraceEvent> = [];
  const models = new Map<number, ModelDraft>();
  const facts: Record<string, string> = {};
  let sessionId: string | null = null;
  let observedModelId: string | null = null;
  let lastModel: ModelDraft | null = null;
  let final: Extract<TraceEvent, { type: 'final' }> | null = null;
  let unattended: string | null = null;

  for (const event of stream) {
    sessionId = event.conversation_id ?? event.result?.conversation_id ?? sessionId;
    if (event.event === 'init' && event.init !== undefined) {
      observedModelId = event.init.model ?? observedModelId;
      facts.sessionPermissionMode = event.init.permission_mode ?? 'unknown';
      facts.sessionTools = names(event.init.tools ?? []);
    }
    const step = event.step_update;
    if (event.event === 'step_update' && step !== undefined) {
      if (step.step_type === 'agent_response') {
        let model = models.get(step.step_index);
        if (model === undefined) {
          model = {
            type: 'model',
            turn,
            index: models.size,
            text: '',
            toolCalls: [],
            stop: 'end',
            observedModelId: observedModelId ?? '',
            inputTokens: 0,
            outputTokens: 0,
            ms: 0,
          };
          models.set(step.step_index, model);
          events.push(model);
        }
        model.text += step.text_delta ?? '';
        if (step.state === 'DONE') {
          model.inputTokens =
            (step.usage?.input_tokens ?? 0) + (step.usage?.cache_read_tokens ?? 0);
          model.outputTokens = step.usage?.output_tokens ?? 0;
          model.ms = Math.round((step.duration_seconds ?? 0) * 1000);
        }
        lastModel = model;
      }
      if (step.step_type === 'tool' && step.state !== 'ACTIVE' && step.tool_name !== undefined) {
        const callId = `step-${step.step_index}`;
        const parameters = step.tool_info?.parameters ?? {};
        const isShell = step.tool_name === 'run_command';
        const output = commandOutput(step.tool_info?.output ?? step.tool_info?.error ?? '');
        const args = isShell
          ? {
              ...parameters,
              command: typeof parameters.CommandLine === 'string' ? parameters.CommandLine : '',
            }
          : parameters;
        const name = isShell ? SHELL : step.tool_name;
        if (lastModel !== null) {
          lastModel.toolCalls.push({ id: callId, name, arguments: args });
          lastModel.stop = 'tool_use';
        }
        const failed = step.state !== 'DONE' || step.tool_info?.error !== undefined;
        events.push(
          toolEvent({
            turn,
            callId,
            name,
            arguments: args,
            outcome: shellOutcome(isShell ? output.exitCode : undefined, failed),
            exitCode: isShell ? output.exitCode : undefined,
            result: isShell ? output.text : (step.tool_info?.output ?? step.tool_info?.error ?? ''),
            ms: (step.duration_seconds ?? 0) * 1000,
          })
        );
      }
    }
    if (event.event === 'result' && event.result !== undefined) {
      const result = event.result;
      const failure = result.error ?? result.finished_reason ?? 'agy reported an error';
      if (result.status === 'SUCCESS') final = finalEvent(turn, result.response ?? '', 'answered');
      else if (result.finished_reason === 'print_timeout')
        final = finalEvent(turn, result.response ?? '', 'timeout', failure);
      else final = finalEvent(turn, result.response ?? '', 'error', failure);
      if (result.status !== 'SUCCESS' && LOGIN.test(failure)) unattended = failure;
    }
  }

  return {
    sessionId,
    events: [...events, final ?? missingFinal(turn, 'agy')],
    observedModelId,
    cost: null,
    unattended,
    facts,
    unreadLines: unread,
  };
};
