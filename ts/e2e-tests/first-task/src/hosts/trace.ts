/**
 * What every host's event stream is normalized into, and the `composio` invocations read
 * back out of it. Parsers are pure: they take the lines a host printed and return events.
 */
import { Option, Schema } from 'effect';
import type { Trace, TraceEvent } from '../domain';

export type ModelEvent = Extract<TraceEvent, { readonly type: 'model' }>;
/** A model event while its message is still arriving. */
export type ModelDraft = { -readonly [Key in keyof ModelEvent]: ModelEvent[Key] } & {
  toolCalls: Array<ModelEvent['toolCalls'][number]>;
};
export type ToolEvent = Extract<TraceEvent, { readonly type: 'tool' }>;
export type FinalEvent = Extract<TraceEvent, { readonly type: 'final' }>;

/** One user turn as the host reported it. The runner adds the `user` event itself. */
export interface ParsedTurn {
  /** The id the next turn resumes: session, thread or conversation. */
  readonly sessionId: string | null;
  /** `model`, `tool` and exactly one `final` event, in the order the host produced them. */
  readonly events: ReadonlyArray<TraceEvent>;
  readonly observedModelId: string | null;
  /**
   * Cost as the host reported it. `session` totals already include earlier turns of the same
   * session (Claude Code after `--resume`), `turn` totals do not.
   */
  readonly cost: { readonly amount: number; readonly scope: 'turn' | 'session' } | null;
  /** Set when the stream shows the host waiting for a person or a login. */
  readonly unattended: string | null;
  /** What the session itself reported loading: plugins, skills, MCP servers, permission mode. */
  readonly facts: Readonly<Record<string, string>>;
  /** Lines that were not one of the host's known events. */
  readonly unreadLines: number;
}

/** The name every host's shell tool is given in a trace. */
export const SHELL = 'shell';

/** The lines that decoded, and how many did not. */
export interface DecodedLines<A> {
  readonly events: ReadonlyArray<A>;
  readonly unread: number;
}

/** Decodes each line with `schema`, dropping (and counting) the ones that do not fit. */
export const decodeLines = <S extends Schema.ConstraintDecoder<unknown>>(
  schema: S,
  lines: ReadonlyArray<string>
): DecodedLines<S['Type']> => {
  const decode = Schema.decodeUnknownOption(schema);
  const events: Array<S['Type']> = [];

  let unread = 0;

  for (const line of lines) {
    if (line.trim() === '') continue;

    const event = decode(line);

    if (Option.isSome(event)) events.push(event.value);
    else unread += 1;
  }

  return { events, unread };
};

export const names = (values: ReadonlyArray<string>): string => JSON.stringify([...values].sort());

export const toolEvent = (params: {
  readonly turn: number;
  readonly callId: string;
  readonly name: string;
  readonly arguments: Readonly<Record<string, unknown>>;
  readonly outcome: ToolEvent['outcome'];
  readonly exitCode?: number;
  readonly result: string;
  readonly ms: number;
}): ToolEvent => ({
  type: 'tool',
  turn: params.turn,
  callId: params.callId,
  name: params.name,
  arguments: params.arguments,
  outcome: params.outcome,
  ...(params.exitCode !== undefined && { exitCode: params.exitCode }),
  result: params.result,
  resultBytes: new TextEncoder().encode(params.result).length,
  ms: Math.max(0, Math.round(params.ms)),
});

/** A shell call's outcome: a command that ran and exited non-zero is an `error`. */
export const shellOutcome = (
  exitCode: number | undefined,
  failed: boolean
): ToolEvent['outcome'] =>
  failed || (exitCode !== undefined && exitCode !== 0) ? 'error' : 'executed';

export const finalEvent = (
  turn: number,
  text: string,
  ended: FinalEvent['ended'],
  detail?: string
): FinalEvent => ({
  type: 'final',
  turn,
  text,
  ended,
  ...(detail !== undefined && { detail }),
});

/** The stream ended with no result event: the host crashed or was cut off. */
export const missingFinal = (turn: number, host: string): FinalEvent =>
  finalEvent(turn, '', 'error', `${host} exited without reporting a result for this turn`);

/**
 * Shared stateful accumulator for host stream parsers, eliminating duplicated `sessionId`,
 * `observedModelId`, `cost`, `modelCalls`, `facts`, and `final` plumbing across hosts.
 */
export const turnAccumulator = (turn: number, hostName: string, unreadLines: number) => {
  const events: Array<TraceEvent> = [];
  const facts: Record<string, string> = {};

  let sessionId: string | null = null;
  let observedModelId: string | null = null;
  let cost: ParsedTurn['cost'] = null;
  let unattended: string | null = null;
  let modelCalls = 0;
  let final: FinalEvent | null = null;

  return {
    get eventCount(): number {
      return events.length;
    },
    get observedModelId(): string | null {
      return observedModelId;
    },
    setSessionId(id: string | null | undefined) {
      if (id !== undefined && id !== null && id.length > 0) sessionId = id;
    },
    setObservedModelId(id: string | null | undefined) {
      if (id !== undefined && id !== null && id.length > 0) observedModelId = id;
    },
    addCost(amount: number | undefined, scope: 'turn' | 'session' = 'turn') {
      if (amount === undefined || !Number.isFinite(amount)) return;

      cost =
        scope === 'session'
          ? { amount, scope: 'session' }
          : { amount: (cost?.amount ?? 0) + amount, scope: 'turn' };
    },
    setUnattended(reason: string | null) {
      unattended = reason;
    },
    setFact(key: string, value: string) {
      facts[key] = value;
    },
    addTool(params: Omit<Parameters<typeof toolEvent>[0], 'turn'>) {
      events.push(toolEvent({ ...params, turn }));
    },
    addModel(params: Omit<ModelEvent, 'type' | 'turn' | 'index'>) {
      const model: ModelDraft = {
        type: 'model',
        turn,
        index: modelCalls,
        ...params,
        toolCalls: [...params.toolCalls],
      };

      events.push(model);
      modelCalls += 1;
      return model;
    },
    setFinal(text: string, ended: FinalEvent['ended'], detail?: string) {
      final = finalEvent(turn, text, ended, detail);
    },
    clearFinal() {
      final = null;
    },
    finish(fallback?: FinalEvent | null): ParsedTurn {
      return {
        sessionId,
        events: [...events, final ?? fallback ?? missingFinal(turn, hostName)],
        observedModelId,
        cost,
        unattended,
        facts,
        unreadLines,
      };
    },
  };
};

const WRAPPERS = new Set(['command', 'exec', 'env', 'time', 'nohup', 'sudo', 'builtin', 'noglob']);

export interface ShellSegment {
  readonly command: string;
  /** True when a `|` follows: the command's stdout goes to another program, not to the caller. */
  readonly piped: boolean;
}

/**
 * Splits a shell command line into simple commands at `;`, `&&`, `||`, `|`, newlines and
 * the start of `$(…)`, backtick and `(…)` groups, ignoring operators inside quotes.
 */
export const shellSegments = (commandLine: string): ReadonlyArray<ShellSegment> => {
  const commands: Array<ShellSegment> = [];

  let current = '';
  let quote: '"' | "'" | null = null;

  const flush = (piped = false) => {
    if (current.trim() !== '') commands.push({ command: current.trim(), piped });

    current = '';
  };

  for (let index = 0; index < commandLine.length; index += 1) {
    const char = commandLine[index] ?? '';

    if (quote === "'") {
      current += char;

      if (char === "'") quote = null;

      continue;
    }

    if (char === '\\') {
      current += char + (commandLine[index + 1] ?? '');
      index += 1;
      continue;
    }

    if (char === "'" || char === '"') {
      // A command substitution inside double quotes still runs, so only single quotes hide operators.
      if (quote === null) quote = char;
      else if (quote === char) quote = null;

      current += char;
      continue;
    }

    if (char === '$' && commandLine[index + 1] === '(') {
      flush();
      index += 1;
      continue;
    }

    if (quote === '"') {
      if (char === '`') flush();
      else current += char;

      continue;
    }

    if (char === '|') {
      // `||` runs the next command on failure; only a single bar connects stdout to it.
      const isOr = commandLine[index + 1] === '|';

      flush(!isOr);

      if (isOr) index += 1;

      continue;
    }

    if (
      char === ';' ||
      char === '\n' ||
      char === '&' ||
      char === '(' ||
      char === ')' ||
      char === '`'
    ) {
      flush();
      continue;
    }

    current += char;
  }

  flush();
  return commands;
};

export const simpleCommands = (commandLine: string): ReadonlyArray<string> =>
  shellSegments(commandLine).map(segment => segment.command);

/** The program a simple command runs, past `VAR=value` prefixes and wrappers such as `env`. */
const programOf = (simpleCommand: string): string | null => {
  const words = simpleCommand.split(/\s+/).filter(word => word !== '');

  for (const word of words) {
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(word)) continue;

    if (WRAPPERS.has(word)) continue;

    return word.replace(/^["']|["']$/g, '');
  }

  return null;
};

const isComposio = (program: string | null): boolean =>
  program !== null && /(^|\/)composio$/.test(program);

/** The `composio …` simple commands inside a shell command line, in order. */
export const composioSegmentsIn = (commandLine: string): ReadonlyArray<ShellSegment> =>
  shellSegments(commandLine).filter(segment => isComposio(programOf(segment.command)));

export const composioCommandsIn = (commandLine: string): ReadonlyArray<string> =>
  composioSegmentsIn(commandLine).map(segment => segment.command);

export interface ComposioInvocation {
  readonly turn: number;
  readonly callId: string;
  /** The `composio …` part of the shell command. */
  readonly command: string;
  /** The whole shell command the host ran. */
  readonly shellCommand: string;
  /**
   * Exit status of the shell command that contained the invocation. For `composio a | jq` or
   * `composio a; composio b` that is the status of the whole line, which is all a host reports.
   */
  readonly exitCode: number | null;
  /** True when the invocation's stdout was piped into another program. */
  readonly piped: boolean;
}

/** Every `composio` invocation the host made through its shell tool, in trace order. */
export const composioInvocations = (trace: Trace): ReadonlyArray<ComposioInvocation> =>
  trace.events.flatMap(event => {
    if (event.type !== 'tool' || event.name !== SHELL) return [];

    const shellCommand = typeof event.arguments.command === 'string' ? event.arguments.command : '';

    return composioSegmentsIn(shellCommand).map(segment => ({
      turn: event.turn,
      callId: event.callId,
      command: segment.command,
      shellCommand,
      exitCode: event.exitCode ?? null,
      piped: segment.piped,
    }));
  });

/** Exit status of the last `composio` invocation, or null when the host made none. */
export const lastCliExitStatus = (trace: Trace): number | null =>
  composioInvocations(trace).at(-1)?.exitCode ?? null;

/** Applies `scrub` to every string in `value`; strings stay strings, so every shape is kept. */
function scrubStrings<A>(value: A, scrub: (text: string) => string): A;

function scrubStrings(value: unknown, scrub: (text: string) => string) {
  if (typeof value === 'string') return scrub(value);

  if (Array.isArray(value)) return value.map(item => scrubStrings(item, scrub));

  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, inner]) => [key, scrubStrings(inner, scrub)])
    );
  }

  return value;
}

/** Applies `scrub` to every string a trace carries, tool arguments included. */
export const scrubTrace = (
  events: ReadonlyArray<TraceEvent>,
  scrub: (text: string) => string
): Array<TraceEvent> => events.map(event => scrubStrings(event, scrub));
