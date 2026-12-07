/**
 * AIMock as a scoped resource, in the two modes a run needs.
 *
 * RECORD: every request is proxied to the real provider with the real key, which only the
 * recorder holds; callers send `AIMOCK_PLACEHOLDER_KEY`. `finish` then rewrites what AIMock
 * captured into one fixture file whose turns are keyed on the request that produced them.
 *
 * REPLAY: strict. A request no fixture answers gets 503 and is never passed through, a
 * fixture's turn index must hold exactly, and `report` says which turns were served, which
 * were not, and which requests went unanswered.
 *
 * Match keys. AIMock reduces a request on any wire to chat-completions form (`model`,
 * `messages`, `tools`) before matching. A recorded turn is served only to a request with:
 *
 *   - `model`: the same model ID, exactly;
 *   - `turnIndex`: the same number of assistant messages before it;
 *   - `previousToolCallId`: the same tool-call ID on the last message when that message is
 *     a tool result, and no tool result last when the recording had none;
 *   - `toolResultsSha256`: the same SHA-256 over every tool result since the last
 *     assistant message, each as `[tool_call_id, content]`, in order;
 *   - `userSha256`: the same SHA-256 of the last user message's text;
 *   - `systemSha256`: the same SHA-256 of the system text.
 *
 * So a changed tool result, prompt, system prompt, model or turn count leaves the request
 * unmatched. Tool definitions are not a match key: a drifted tool list is reported in
 * `ReplayReport.toolDrift` and left to the caller. The first three keys are also written
 * as AIMock's own `model`, `turnIndex`, `toolCallId` and `hasToolResult`; the digests are
 * stored beside the match as `firstTask` and enforced by a predicate attached at load, so
 * the fixtures must be loaded through `startReplay`.
 *
 * Earlier messages. The keys above describe a request from its last assistant message on.
 * What comes before is held to the recording turn by turn: the messages before each
 * assistant message must be a request some recorded turn is keyed on, and that assistant
 * message must carry the text and the tool calls (ID, name, arguments) that turn answered
 * with. A request that lost its first user message, an earlier tool result or part of an
 * echoed answer therefore goes unmatched even when its last messages are the recorded ones.
 *
 * AIMock's own `metadata.requestHash` and the `staleFixture` mark its journal derives from it
 * are not used for this. The hash covers every field of every message, and on the Chat
 * Completions wire the assistant message a client echoes is the provider's own body (with
 * `index` on each tool call, for one), which is not the body AIMock rebuilds on replay: a
 * faithful replay of a turn that follows a tool call is marked stale there.
 *
 * Wire capture. On a wire in `CAPTURED_WIRES` the recorder also keeps the provider's own
 * response bodies (`./wire-capture`), and a replay serves each of them in place of the body
 * AIMock would rebuild for the turn. Matching, the journal and the report are the same.
 *
 * Normalization. A recorder and a replayer given a `RequestNormalizer` (`./normalize`, for a
 * host cell) hash the system text, the last user text, each tool result and the tool
 * definitions as `key` leaves them, compare an echoed answer in its `portable` form, write
 * the fixture file in that form without AIMock's own `userMessage` match, and serve every
 * answer in this run's `local` form. Without one, nothing above changes.
 */
import { LLMock, type JournalEntry } from '@copilotkit/aimock';
import { createHash } from 'node:crypto';
import { Data, Duration, Effect, FileSystem, Option, Path, Schema, type Scope } from 'effect';
import { firstTaskConfig, type Provider, type Wire } from '../config';
import type { ModelError } from '../services';
import { mapStrings, type RequestNormalizer } from './normalize';
import {
  type CapturedAnswer,
  capturedAnswerOf,
  type CapturedWire,
  type CaptureProxy,
  isCapturedWire,
  passthroughResponse,
  startCaptureProxy,
  WIRE_CAPTURE_FILE,
  WIRE_CAPTURE_VERSION,
  WireCapture,
} from './wire-capture';

/** AIMock swaps a credential with this prefix for the provider key it holds. */
export const AIMOCK_PLACEHOLDER_KEY = 'sk-aimock-first-task';

export class AimockError extends Data.TaggedError('first-task/AimockError')<{
  readonly operation: 'start' | 'load-fixtures' | 'finish-recording';
  readonly message: string;
  readonly cause?: unknown;
}> {}

const PROVIDERS: ReadonlyArray<Provider> = ['anthropic', 'openai', 'gemini', 'openrouter'];

const WIRES: ReadonlyArray<Wire> = [
  'anthropic-messages',
  'openai-responses',
  'gemini-generate-content',
  'openai-chat-completions',
];

/**
 * What a recorded turn loses on each wire, established by recording a provider-shaped
 * response and replaying the fixture AIMock 1.49.0 wrote (`test/aimock-record.test.ts`
 * pins each entry). AIMock stores a turn in one neutral shape (text, reasoning, tool
 * calls, usage) and rebuilds the provider's body from it on replay; `lost` is what that
 * body no longer has. A wire is `faithful` when what a replay serves carries everything a
 * row reports (calls, text, stop, token usage, observed model) and everything the provider
 * would need sent back. With `restoredBy: 'wire-capture'` that holds because the recorder
 * keeps the provider's bodies beside AIMock's fixtures and a replay serves those: a
 * recording of such a wire that has no capture is not replayed.
 */
export const replaySupport: Readonly<
  Record<
    Wire,
    {
      readonly faithful: boolean;
      readonly lost: ReadonlyArray<string>;
      readonly restoredBy?: 'wire-capture';
    }
  >
> = {
  'anthropic-messages': { faithful: true, lost: [] },
  'openai-chat-completions': { faithful: true, lost: [] },
  'openai-responses': {
    faithful: true,
    lost: [
      'output item IDs (rs_…, fc_…, msg_… are minted anew on every replay)',
      'reasoning items (replay serves a synthetic item with synthetic encrypted content)',
    ],
  },
  'gemini-generate-content': {
    faithful: true,
    restoredBy: 'wire-capture',
    lost: [
      'thoughtSignature on function-call parts',
      'usageMetadata (token counts replay as 0)',
      'modelVersion (no observed model ID on replay)',
    ],
  },
};

/**
 * Wires whose recordings do not replay what a row reports or what the provider requires
 * to be sent back, with or without a wire capture. Cells on these wires cannot be claimed
 * as replayed.
 */
export const unsupportedReplayWires: ReadonlyArray<Wire> = WIRES.filter(
  wire => !replaySupport[wire].faithful
);

/** The path prefix a provider's base URL carries (`/api` for OpenRouter), kept on the mock. */
const pathPrefix = (provider: Provider): string =>
  new URL(firstTaskConfig.providers[provider].baseUrl).pathname.replace(/\/+$/, '');

const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');

const MatchRequest = Schema.Struct({
  model: Schema.optional(Schema.String),
  messages: Schema.Array(
    Schema.Struct({
      role: Schema.String,
      content: Schema.optional(Schema.Unknown),
      tool_call_id: Schema.optional(Schema.NullOr(Schema.String)),
      tool_calls: Schema.optional(
        Schema.NullOr(
          Schema.Array(
            Schema.Struct({
              id: Schema.String,
              function: Schema.Struct({
                name: Schema.String,
                arguments: Schema.optional(Schema.Unknown),
              }),
            })
          )
        )
      ),
      /** Responses `custom_tool_call` items, as AIMock's extended mode converts them. */
      custom_tool_calls: Schema.optional(
        Schema.NullOr(
          Schema.Array(
            Schema.Struct({
              id: Schema.String,
              name: Schema.String,
              input: Schema.optional(Schema.String),
            })
          )
        )
      ),
    })
  ),
  tools: Schema.optional(Schema.Unknown),
});
type MatchRequest = typeof MatchRequest.Type;

const decodeMatchRequest = Schema.decodeUnknownOption(MatchRequest);

const TextPart = Schema.Struct({ type: Schema.Literal('text'), text: Schema.String });
const isTextPart = Schema.is(TextPart);

/** The text AIMock itself matches on: a string, or the joined text parts of an array. */
const textOf = (content: unknown): string | null => {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return null;
  const texts = content.filter(isTextPart).map(part => part.text);
  return texts.length === 0 ? null : texts.join('');
};

const TurnKey = Schema.Struct({
  model: Schema.NullOr(Schema.String),
  turnIndex: Schema.Number,
  previousToolCallId: Schema.NullOr(Schema.String),
  toolResultsSha256: Schema.NullOr(Schema.String),
  userSha256: Schema.NullOr(Schema.String),
  systemSha256: Schema.NullOr(Schema.String),
});
export type TurnKey = typeof TurnKey.Type;

const sameKey = (left: TurnKey, right: TurnKey): boolean =>
  left.model === right.model &&
  left.turnIndex === right.turnIndex &&
  left.previousToolCallId === right.previousToolCallId &&
  left.toolResultsSha256 === right.toolResultsSha256 &&
  left.userSha256 === right.userSha256 &&
  left.systemSha256 === right.systemSha256;

const lastIndexOfRole = (messages: MatchRequest['messages'], role: string): number =>
  messages.reduce((found, message, index) => (message.role === role ? index : found), -1);

const unchanged = (text: string): string => text;

/**
 * The key a request is matched on. `normalize` is applied to every text before it is hashed;
 * `toolResult`, when given, to tool results instead.
 */
export const turnKeyOf = (
  request: MatchRequest,
  normalize: (text: string) => string = unchanged,
  toolResult: (text: string) => string = normalize
): TurnKey => {
  const { messages } = request;
  const last = messages.at(-1);
  const sinceAssistant = messages
    .slice(lastIndexOfRole(messages, 'assistant') + 1)
    .filter(message => message.role === 'tool');
  const lastUser = messages[lastIndexOfRole(messages, 'user')];
  const userText = lastUser === undefined ? null : textOf(lastUser.content);
  const systemTexts = messages
    .filter(message => message.role === 'system')
    .flatMap(message => textOf(message.content) ?? [])
    .map(normalize);
  return {
    model: request.model ?? null,
    turnIndex: messages.filter(message => message.role === 'assistant').length,
    previousToolCallId: last?.role === 'tool' ? (last.tool_call_id ?? null) : null,
    toolResultsSha256:
      sinceAssistant.length === 0
        ? null
        : sha256(
            JSON.stringify(
              sinceAssistant.map(message => {
                const text = textOf(message.content);
                return [message.tool_call_id ?? null, text === null ? null : toolResult(text)];
              })
            )
          ),
    userSha256: userText === null ? null : sha256(normalize(userText)),
    systemSha256: systemTexts.length === 0 ? null : sha256(systemTexts.join('\n')),
  };
};

const toolsDigest = (
  request: MatchRequest,
  normalize: (text: string) => string = unchanged
): string | null =>
  request.tools === undefined ? null : sha256(normalize(JSON.stringify(request.tools)));

/** An assistant answer in the form a recorded response and its echo in a later request share. */
interface Answer {
  readonly text: string;
  readonly calls: ReadonlyArray<{
    readonly id: string | null;
    readonly name: string;
    /** The arguments as JSON with sorted keys, so spacing and key order do not count. */
    readonly arguments: string;
  }>;
  /** Responses custom tool calls, whose input is free text compared as it is. */
  readonly custom: ReadonlyArray<{
    readonly id: string | null;
    readonly name: string;
    readonly input: string;
  }>;
}

const parseJson = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Unknown));

const sortedKeys = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(sortedKeys);
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value)
      .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
      .map(([key, inner]) => [key, sortedKeys(inner)])
  );
};

/** Arguments arrive as a JSON string or as the parsed object; no arguments is `{}`. */
const canonicalArguments = (value: unknown): string => {
  if (value === undefined || value === null || value === '') return '{}';
  const parsed =
    typeof value === 'string' ? Option.getOrElse(parseJson(value), () => value) : value;
  return JSON.stringify(sortedKeys(parsed));
};

/** The part of a recorded response an echo of it carries on every wire. */
const RecordedAnswer = Schema.Struct({
  content: Schema.optional(Schema.NullOr(Schema.String)),
  toolCalls: Schema.optional(
    Schema.NullOr(
      Schema.Array(
        Schema.Struct({
          id: Schema.optional(Schema.NullOr(Schema.String)),
          name: Schema.String,
          arguments: Schema.optional(Schema.Unknown),
        })
      )
    )
  ),
  customToolCalls: Schema.optional(
    Schema.NullOr(
      Schema.Array(
        Schema.Struct({
          id: Schema.optional(Schema.NullOr(Schema.String)),
          name: Schema.String,
          input: Schema.optional(Schema.String),
        })
      )
    )
  ),
});
const decodeRecordedAnswer = Schema.decodeUnknownOption(RecordedAnswer);

const answerOfResponse = (response: unknown): Answer | null =>
  Option.match(decodeRecordedAnswer(response), {
    onNone: () => null,
    onSome: recorded => ({
      text: recorded.content ?? '',
      calls: (recorded.toolCalls ?? []).map(call => ({
        id: call.id ?? null,
        name: call.name,
        arguments: canonicalArguments(call.arguments),
      })),
      custom: (recorded.customToolCalls ?? []).map(call => ({
        id: call.id ?? null,
        name: call.name,
        input: call.input ?? '',
      })),
    }),
  });

/** One answer can come back as several consecutive assistant messages, text first. */
const answerOfMessages = (messages: MatchRequest['messages']): Answer => ({
  text: messages.map(message => textOf(message.content) ?? '').join(''),
  calls: messages
    .flatMap(message => message.tool_calls ?? [])
    .map(call => ({
      id: call.id,
      name: call.function.name,
      arguments: canonicalArguments(call.function.arguments),
    })),
  custom: messages
    .flatMap(message => message.custom_tool_calls ?? [])
    .map(call => ({ id: call.id, name: call.name, input: call.input ?? '' })),
});

/** A recorded call without an ID was given one by AIMock, which no echo can be held to. */
const sameAnswer = (recorded: Answer, echoed: Answer): boolean =>
  recorded.text === echoed.text &&
  recorded.calls.length === echoed.calls.length &&
  recorded.calls.every((call, index) => {
    const other = echoed.calls[index];
    return (
      other !== undefined &&
      (call.id === null || call.id === other.id) &&
      call.name === other.name &&
      call.arguments === other.arguments
    );
  }) &&
  recorded.custom.length === echoed.custom.length &&
  recorded.custom.every((call, index) => {
    const other = echoed.custom[index];
    return (
      other !== undefined &&
      (call.id === null || call.id === other.id) &&
      call.name === other.name &&
      call.input === other.input
    );
  });

const answerOfCapture = (captured: CapturedAnswer): Answer => ({
  text: captured.text,
  calls: captured.calls.map(call => ({
    id: call.id,
    name: call.name,
    arguments: canonicalArguments(call.arguments),
  })),
  custom: [],
});

/** An echoed answer in the form a normalized fixture file stores answers in. */
const portableAnswer = (answer: Answer, normalizer: RequestNormalizer | undefined): Answer =>
  normalizer === undefined
    ? answer
    : {
        text: normalizer.portable(answer.text),
        calls: answer.calls.map(call => ({
          ...call,
          arguments: normalizer.portable(call.arguments),
        })),
        custom: answer.custom.map(call => ({ ...call, input: normalizer.portable(call.input) })),
      };

/** A recorded turn as the history of a later request is checked against it. */
interface KeyedTurn {
  readonly id: string;
  readonly key: TurnKey;
  /** Null when the recorded response is not text and tool calls, so no echo is compared with it. */
  readonly answer: Answer | null;
}

/**
 * Why the messages before the last assistant message are not the recorded conversation, or
 * null when they are. Each assistant answer is taken with the request it answered: the
 * messages before it must carry the key of a recorded turn, and the answer must be that
 * turn's.
 */
const historyProblem = (
  request: MatchRequest,
  turns: ReadonlyArray<KeyedTurn>,
  normalizer?: RequestNormalizer
): string | null => {
  const { messages } = request;
  const isAssistant = (index: number): boolean => messages[index]?.role === 'assistant';
  const starts = messages.flatMap((_, index) =>
    isAssistant(index) && !isAssistant(index - 1) ? [index] : []
  );
  for (const start of starts) {
    const after = messages.findIndex((_, index) => index > start && !isAssistant(index));
    const end = after === -1 ? messages.length : after;
    const key = turnKeyOf(
      { model: request.model, messages: messages.slice(0, start) },
      normalizer?.key,
      normalizer?.toolResultKey
    );
    const asked = turns.filter(turn => sameKey(turn.key, key));
    const [first] = asked;
    if (first === undefined) {
      return `the messages before the answer of turn ${key.turnIndex} are not a recorded request`;
    }
    const echoed = portableAnswer(answerOfMessages(messages.slice(start, end)), normalizer);
    if (!asked.some(turn => turn.answer === null || sameAnswer(turn.answer, echoed))) {
      return `the answer echoed for turn ${key.turnIndex} is not the one recorded as ${first.id}`;
    }
  }
  return null;
};

/** What `finish` stores beside a recorded turn's match. */
const RecordedKey = Schema.Struct({
  /** Stable across re-serialization: the turn's position and a digest of its key. */
  id: Schema.String,
  key: TurnKey,
  toolsSha256: Schema.NullOr(Schema.String),
});
type RecordedKey = typeof RecordedKey.Type;

const RawRecord = Schema.Record(Schema.String, Schema.Unknown);

const FixtureFile = Schema.fromJsonString(
  Schema.Struct({
    /** The `RequestNormalizer` the turns were keyed with. Absent when they were keyed as sent. */
    normalization: Schema.optional(Schema.String),
    fixtures: Schema.Array(
      Schema.Struct({
        match: RawRecord,
        response: RawRecord,
        metadata: Schema.optional(RawRecord),
        recordedTimings: Schema.optional(Schema.Unknown),
        firstTask: Schema.optional(RecordedKey),
      })
    ),
  })
);

type FileEntry = (typeof FixtureFile.Type)['fixtures'][number];

interface LoadedTurn {
  readonly id: string;
  readonly file: string;
  readonly recorded: RecordedKey | null;
}

export interface AimockHandle {
  readonly mode: 'record' | 'replay';
  /** The mock's own origin. */
  readonly url: string;
  /** The shape `Endpoints.providerBaseUrl` needs. */
  readonly providerBaseUrl: (provider: Provider) => string;
  /** The shape `Endpoints.providerCredential` needs: never a real key. */
  readonly providerCredential: (provider: Provider) => Effect.Effect<string, ModelError>;
}

export interface RecordingSummary {
  /** The fixture file written. */
  readonly file: string;
  /** IDs of the recorded turns, in the order the requests were made. */
  readonly turns: ReadonlyArray<string>;
  /**
   * Upstream failures the recorder saw. They are left out of the fixture file, so a run that
   * lists one here should be recorded again.
   */
  readonly upstreamErrors: ReadonlyArray<{
    readonly provider: string;
    readonly status: number | null;
    readonly message: string;
  }>;
  /**
   * The wire capture written beside the fixture file and the turns it holds a body for.
   * Null when the recorder relayed nothing on a captured wire.
   */
  readonly wireCapture: { readonly file: string; readonly turns: ReadonlyArray<string> } | null;
}

export interface AimockRecorder extends AimockHandle {
  readonly mode: 'record';
  /** Keys the turns recorded so far and writes them as one fixture file. Call once, last. */
  readonly finish: Effect.Effect<RecordingSummary, AimockError>;
}

export interface ReplayReport {
  /** IDs of every turn the fixture directory holds. */
  readonly present: ReadonlyArray<string>;
  /** IDs of the turns served, once per time served. */
  readonly served: ReadonlyArray<string>;
  /** Turns no request asked for. */
  readonly unused: ReadonlyArray<string>;
  /** One line per request that no turn answered. */
  readonly unmatched: ReadonlyArray<string>;
  /** Turns served to a request whose tool definitions differ from the recorded ones. */
  readonly toolDrift: ReadonlyArray<string>;
  /**
   * The wire capture the directory held, and the served turns whose body was the captured
   * one instead of AIMock's rebuilt one. Null when the directory held no capture.
   */
  readonly wireCapture: {
    readonly version: number;
    readonly wire: string;
    readonly served: ReadonlyArray<string>;
  } | null;
}

export interface AimockReplay extends AimockHandle {
  readonly mode: 'replay';
  readonly report: Effect.Effect<ReplayReport>;
}

/** Every way a replay departed from its fixtures. Empty when each turn was served once. */
export const replayProblems = (report: ReplayReport): ReadonlyArray<string> => [
  ...report.unmatched.map(request => `unmatched request: ${request}`),
  ...report.unused.map(turn => `unused fixture: ${turn}`),
  ...[...new Set(report.served)]
    .filter(turn => report.served.indexOf(turn) !== report.served.lastIndexOf(turn))
    .map(turn => `fixture served more than once: ${turn}`),
  ...report.toolDrift.map(turn => `tool definitions changed since recording: ${turn}`),
];

const handle = <Mode extends 'record' | 'replay'>(
  mode: Mode,
  url: string,
  clientApiKey = AIMOCK_PLACEHOLDER_KEY
) => ({
  mode,
  url,
  providerBaseUrl: (provider: Provider) => `${url}${pathPrefix(provider)}`,
  providerCredential: () => Effect.succeed(clientApiKey),
});

const start = (mock: LLMock): Effect.Effect<string, AimockError, Scope.Scope> =>
  Effect.acquireRelease(
    Effect.tryPromise({
      try: () => mock.start(),
      catch: cause =>
        new AimockError({ operation: 'start', message: 'AIMock did not start', cause }),
    }),
    () => Effect.promise(() => mock.stop().catch(() => undefined))
  );

/**
 * One line for a request nothing answered. When its last messages are those of a recorded
 * turn, the line also says what in its earlier messages kept that turn from being served.
 */
const describeRequest = (
  entry: JournalEntry,
  turns: ReadonlyArray<KeyedTurn>,
  normalizer?: RequestNormalizer
): string =>
  Option.match(decodeMatchRequest(entry.body), {
    onNone: () => `${entry.method} ${entry.path} -> ${entry.response.status}`,
    onSome: request => {
      const found = turnKeyOf(request, normalizer?.key, normalizer?.toolResultKey);
      const keyed = turns.find(turn => sameKey(turn.key, found));
      const history = keyed === undefined ? null : historyProblem(request, turns, normalizer);
      return (
        `${entry.method} ${entry.path} -> ${entry.response.status} ` +
        `(model ${found.model ?? '?'}, turn ${found.turnIndex}, ` +
        `after tool call ${found.previousToolCallId ?? 'none'})` +
        (keyed === undefined || history === null
          ? ''
          : `: its last messages are those of ${keyed.id}, and ${history}`)
      );
    },
  });

export interface ReplayOptions {
  /**
   * Directory whose `*.json` files are the fixtures of this replay. A file named
   * `WIRE_CAPTURE_FILE` is the wire capture of those fixtures and not one of them.
   */
  readonly fixturesDir: string;
  /** The normalization the fixtures were recorded with. A file keyed otherwise is refused. */
  readonly normalizer?: RequestNormalizer;
}

const CaptureFile = Schema.fromJsonString(WireCapture);

/** Reads a wire capture and refuses one this version cannot serve. */
const loadCapture = (file: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const refuse = (message: string, cause?: unknown) =>
      new AimockError({ operation: 'load-fixtures', message, cause });
    const text = yield* fs
      .readFileString(file)
      .pipe(Effect.mapError(cause => refuse(`cannot read ${WIRE_CAPTURE_FILE}`, cause)));
    const capture = yield* Schema.decodeUnknownEffect(CaptureFile)(text).pipe(
      Effect.mapError(cause => refuse(`${WIRE_CAPTURE_FILE} is not a wire capture`, cause))
    );
    if (capture.version !== WIRE_CAPTURE_VERSION) {
      return yield* refuse(
        `${WIRE_CAPTURE_FILE} has version ${capture.version}, not the supported version ${WIRE_CAPTURE_VERSION}; record again`
      );
    }
    const { wire } = capture;
    if (!isCapturedWire(wire)) {
      return yield* refuse(`${WIRE_CAPTURE_FILE} is for the wire ${wire}, which has no capture`);
    }
    const bodies = new Map(capture.turns.map(turn => [turn.id, turn.body]));
    if (bodies.size !== capture.turns.length) {
      return yield* refuse(`${WIRE_CAPTURE_FILE} holds more than one body for a turn`);
    }
    return { version: capture.version, wire, bodies };
  });

export const startReplay = (
  options: ReplayOptions
): Effect.Effect<AimockReplay, AimockError, Scope.Scope | FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const { normalizer } = options;
    const loadFailure = (message: string) => (cause: unknown) =>
      new AimockError({ operation: 'load-fixtures', message, cause });

    const names = yield* fs
      .readDirectory(options.fixturesDir)
      .pipe(Effect.mapError(loadFailure(`cannot read ${options.fixturesDir}`)));
    const files = names.filter(name => name.endsWith('.json') && name !== WIRE_CAPTURE_FILE).sort();
    const capture = names.includes(WIRE_CAPTURE_FILE)
      ? yield* loadCapture(path.join(options.fixturesDir, WIRE_CAPTURE_FILE))
      : null;
    const fromCapture = new Set<string>();

    // AIMock reads this from the environment on every match; without it a fixture's
    // turnIndex is only a preference.
    yield* Effect.sync(() => {
      process.env.AIMOCK_STRICT_TURN_INDEX = '1';
    });
    const mock = yield* Effect.try({
      // Extended: Codex sends its shell commands as Responses custom tool calls, which the
      // default mode leaves out of the match and strips from what a fixture serves.
      try: () =>
        new LLMock({
          port: 0,
          strict: true,
          logLevel: 'silent',
          journalMaxEntries: 0,
          responsesTools: 'extended',
        }),
      catch: loadFailure('AIMock rejected its options'),
    });

    const turns: Array<LoadedTurn> = [];
    // Every keyed turn of the directory, complete before the first request arrives.
    const keyed: Array<KeyedTurn> = [];
    const toolsSeen = new Map<string, string | null>();
    for (const name of files) {
      const text = yield* fs
        .readFileString(path.join(options.fixturesDir, name))
        .pipe(Effect.mapError(loadFailure(`cannot read ${name}`)));
      const file = yield* Schema.decodeUnknownEffect(FixtureFile)(text).pipe(
        Effect.mapError(loadFailure(`${name} is not a fixture file`))
      );
      // Keys made with another normalization than this replay's could never match, or could
      // match requests they were not recorded from.
      if (file.normalization !== normalizer?.id) {
        return yield* new AimockError({
          operation: 'load-fixtures',
          message: `${name} was keyed with normalization ${file.normalization ?? 'none'} and this replay normalizes with ${normalizer?.id ?? 'none'}`,
        });
      }
      const before = mock.getFixtures().length;
      // With a capture, every turn is answered with the provider's body, which must be the
      // answer the fixture recorded: the keys and the history check are read from the fixture.
      const entries = yield* Effect.forEach(file.fixtures, ({ firstTask, ...entry }) => {
        if (capture === null) return Effect.succeed(entry);
        const id = firstTask?.id;
        const body = id === undefined ? undefined : capture.bodies.get(id);
        if (id === undefined || body === undefined) {
          return Effect.fail(
            new AimockError({
              operation: 'load-fixtures',
              message: `${name}: ${WIRE_CAPTURE_FILE} holds no body for turn ${id ?? '(not keyed)'}`,
            })
          );
        }
        const recorded = answerOfResponse(entry.response);
        const captured = capturedAnswerOf(capture.wire, body);
        if (
          captured === null ||
          (recorded !== null && !sameAnswer(recorded, answerOfCapture(captured)))
        ) {
          return Effect.fail(
            new AimockError({
              operation: 'load-fixtures',
              message: `${name}: the body ${WIRE_CAPTURE_FILE} holds for turn ${id} does not carry the text and function calls recorded for that turn`,
            })
          );
        }
        fromCapture.add(id);
        return Effect.succeed({ ...entry, response: passthroughResponse(capture.wire, body) });
      });
      yield* Effect.try({
        try: () => mock.addFixturesFromJSON(JSON.stringify(entries)),
        catch: loadFailure(`AIMock rejected ${name}`),
      });
      const added = mock.getFixtures().slice(before);
      if (added.length !== file.fixtures.length) {
        return yield* new AimockError({
          operation: 'load-fixtures',
          message: `${name}: ${file.fixtures.length} entries loaded as ${added.length} fixtures`,
        });
      }
      file.fixtures.forEach((entry, index) => {
        const recorded = entry.firstTask ?? null;
        const fixture = added[index];
        if (fixture !== undefined && normalizer !== undefined) {
          // The fixture holds placeholders; the request that gets it is answered with this
          // run's paths, read when it is served.
          const stored = fixture.response;
          if (typeof stored !== 'function') {
            fixture.response = () => mapStrings(stored, normalizer.local);
          }
        }
        if (recorded !== null && fixture !== undefined) {
          keyed.push({
            id: recorded.id,
            key: recorded.key,
            answer: answerOfResponse(entry.response),
          });
          fixture.match.predicate = request =>
            Option.exists(decodeMatchRequest(request), decoded => {
              const same =
                sameKey(
                  recorded.key,
                  turnKeyOf(decoded, normalizer?.key, normalizer?.toolResultKey)
                ) && historyProblem(decoded, keyed, normalizer) === null;
              // The journal drops bodies over 64 KB, so the tools are read while the request is whole.
              if (same) toolsSeen.set(recorded.id, toolsDigest(decoded, normalizer?.key));
              return same;
            });
        }
        turns.push({ id: recorded?.id ?? `${name}#${index}`, file: name, recorded });
      });
    }
    const foreign =
      capture === null ? [] : [...capture.bodies.keys()].filter(id => !fromCapture.has(id));
    if (foreign.length > 0) {
      return yield* new AimockError({
        operation: 'load-fixtures',
        message: `${WIRE_CAPTURE_FILE} holds a body for ${foreign.join(', ')}, which no fixture file records`,
      });
    }

    const fixtures = mock.getFixtures();
    const url = yield* start(mock);

    const report = Effect.sync((): ReplayReport => {
      const served: Array<string> = [];
      const unmatched: Array<string> = [];
      const toolDrift = new Set<string>();
      for (const entry of mock.getRequests()) {
        const turn =
          entry.response.fixture === null
            ? undefined
            : turns[fixtures.indexOf(entry.response.fixture)];
        if (turn === undefined) {
          if (entry.response.status >= 400) {
            unmatched.push(describeRequest(entry, keyed, normalizer));
          }
          continue;
        }
        served.push(turn.id);
        const recordedTools = turn.recorded?.toolsSha256 ?? null;
        if (turn.recorded !== null && recordedTools !== (toolsSeen.get(turn.id) ?? null)) {
          toolDrift.add(turn.id);
        }
      }
      const present = turns.map(turn => turn.id);
      return {
        present,
        served,
        unused: present.filter(id => !served.includes(id)),
        unmatched,
        toolDrift: [...toolDrift],
        wireCapture:
          capture === null
            ? null
            : {
                version: capture.version,
                wire: capture.wire,
                served: served.filter(id => fromCapture.has(id)),
              },
      };
    });

    return { ...handle('replay', url), report };
  });

export interface RecordOptions {
  /** Directory the finished fixture file is written to. */
  readonly fixturesDir: string;
  /** Real provider keys. They stay in the recorder and are checked against the output. */
  readonly providerKeys: Readonly<Partial<Record<Provider, string>>>;
  /** An AIMock placeholder key unique to this recording, required from its clients when set. */
  readonly clientApiKey?: string;
  /** Origins to record from instead of the configured providers, for rehearsals and tests. */
  readonly upstreams?: Readonly<Partial<Record<Provider, string>>>;
  /** Name of the fixture file. */
  readonly fileName?: string;
  /** How the turns are keyed and stored, for a host cell. Absent: as sent and as answered. */
  readonly normalizer?: RequestNormalizer;
}

const DEFAULT_FIXTURE_FILE = 'recording.json';

/** Credential shapes that must never reach a fixture, whichever key produced them. */
const CREDENTIAL_MARKERS =
  /sk-ant-|sk-proj-|sk-or-v1-|AIza[0-9A-Za-z_-]{30,}|"(?:x-api-key|authorization|x-goog-api-key)"\s*:/i;

const providerOfPath = (pathname: string): Provider | null => {
  if (pathname.startsWith('/api/v1/')) return 'openrouter';
  if (pathname.startsWith('/v1beta/')) return 'gemini';
  if (pathname.startsWith('/v1/messages')) return 'anthropic';
  if (pathname.startsWith('/v1/')) return 'openai';
  return null;
};

const ErrorResponse = Schema.Struct({
  error: Schema.Struct({ message: Schema.optional(Schema.String) }),
  status: Schema.optional(Schema.Number),
});
const decodeErrorResponse = Schema.decodeUnknownOption(ErrorResponse);

interface Proxied {
  readonly order: number;
  readonly key: TurnKey;
  readonly userText: string | null;
  readonly toolsSha256: string | null;
  /** Digest of every message of the request. */
  readonly conversation: string;
  /** Digest of the messages before the last assistant message: the request that preceded it. */
  readonly precededBy: string | null;
  /** The calls of the last assistant message, as this request names them. */
  readonly answeredCalls: ReadonlyArray<{ readonly id: string; readonly name: string }>;
}

const RecordedToolCalls = Schema.Array(RawRecord);
const decodeRecordedToolCalls = Schema.decodeUnknownOption(RecordedToolCalls);

/** The ID AIMock invents for a Gemini call that has none; it is not the provider's. */
const AIMOCK_INVENTED_CALL_ID = /^call_gemini_/;

/**
 * The recorder drops the ID of a Gemini function call, and the next request is keyed on
 * that ID. The request that answered the call still names it, so it is put back.
 */
const withCallIds = (
  response: FileEntry['response'],
  calls: Proxied['answeredCalls']
): FileEntry['response'] =>
  Option.match(decodeRecordedToolCalls(response.toolCalls), {
    onNone: () => response,
    onSome: recorded => ({
      ...response,
      toolCalls: recorded.map((call, index) => {
        const answered = calls[index];
        return call.id === undefined &&
          answered !== undefined &&
          answered.name === call.name &&
          !AIMOCK_INVENTED_CALL_ID.test(answered.id)
          ? { ...call, id: answered.id }
          : call;
      }),
    }),
  });

export const startRecording = (
  options: RecordOptions
): Effect.Effect<AimockRecorder, AimockError, Scope.Scope | FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const failure = (message: string) => (cause: unknown) =>
      new AimockError({ operation: 'finish-recording', message, cause });

    // AIMock writes one file per answered request here; only `finish` reads them.
    const rawDirectory = yield* fs
      .makeTempDirectoryScoped({ prefix: 'first-task-aimock-' })
      .pipe(
        Effect.mapError(
          cause =>
            new AimockError({ operation: 'start', message: 'no directory to record into', cause })
        )
      );

    const requestTimeoutMs = Duration.toMillis(
      Duration.seconds(firstTaskConfig.budget.modelRequestTimeoutSeconds)
    );
    // AIMock's journal keeps a request body only while it is under 64 KB, and a journey's
    // requests outgrow that within a few tool results. The transform hook is handed every
    // request whole, so the requests are read there; the hook changes nothing.
    const proxied: Array<Proxied> = [];
    const known = new WeakSet<object>();
    const observe = <Request extends object>(body: Request): Request => {
      // AIMock keeps every turn it records and serves it to a later request with the same
      // match before proxying. A recording must send every request to the provider, so no
      // fixture may match. This hook runs before each match.
      for (const fixture of mock.getFixtures()) fixture.match.predicate = () => false;
      const request = Option.getOrUndefined(decodeMatchRequest(body));
      if (known.has(body) || request === undefined) return body;
      known.add(body);
      const lastUser = request.messages[lastIndexOfRole(request.messages, 'user')];
      const lastAssistant = lastIndexOfRole(request.messages, 'assistant');
      proxied.push({
        order: proxied.length,
        key: turnKeyOf(request, options.normalizer?.key, options.normalizer?.toolResultKey),
        userText: lastUser === undefined ? null : textOf(lastUser.content),
        toolsSha256: toolsDigest(request, options.normalizer?.key),
        conversation: sha256(JSON.stringify(request.messages)),
        precededBy:
          lastAssistant === -1
            ? null
            : sha256(JSON.stringify(request.messages.slice(0, lastAssistant))),
        answeredCalls: (request.messages[lastAssistant]?.tool_calls ?? []).map(call => ({
          id: call.id,
          name: call.function.name,
        })),
      });
      return body;
    };

    // On a captured wire AIMock records from a loopback proxy that keeps the provider's bodies.
    const captures = new Map<
      Provider,
      { readonly wire: CapturedWire; readonly proxy: CaptureProxy }
    >();
    for (const provider of PROVIDERS) {
      const { wire, baseUrl } = firstTaskConfig.providers[provider];
      if (!isCapturedWire(wire)) continue;
      const proxy = yield* startCaptureProxy({
        upstream: options.upstreams?.[provider] ?? new URL(baseUrl).origin,
        timeout: Duration.millis(requestTimeoutMs),
      }).pipe(
        Effect.mapError(
          cause => new AimockError({ operation: 'start', message: cause.message, cause })
        )
      );
      captures.set(provider, { wire, proxy });
    }

    const mock = yield* Effect.try({
      try: () =>
        new LLMock({
          port: 0,
          logLevel: 'silent',
          journalMaxEntries: 0,
          // As in replay: without it Codex's custom tool calls are neither keyed nor recorded.
          responsesTools: 'extended',
          requestTransform: observe,
          ...(options.clientApiKey === undefined
            ? {}
            : { auth: { apiKeys: [options.clientApiKey] } }),
          record: {
            // The request path already carries a provider's prefix, so upstream is an origin.
            providers: Object.fromEntries(
              PROVIDERS.map(provider => [
                provider,
                captures.get(provider)?.proxy.url ??
                  options.upstreams?.[provider] ??
                  new URL(firstTaskConfig.providers[provider].baseUrl).origin,
              ])
            ),
            providerKeys: { ...options.providerKeys },
            fixturePath: rawDirectory,
            recordFullModelVersion: true,
            // AIMock's 30 s default is shorter than a reasoning model's non-streaming reply.
            upstreamTimeoutMs: requestTimeoutMs,
            bodyTimeoutMs: requestTimeoutMs,
          },
        }),
      catch: cause =>
        new AimockError({ operation: 'start', message: 'AIMock rejected its options', cause }),
    });
    const url = yield* start(mock);

    const finish = Effect.gen(function* () {
      const names = yield* fs
        .readDirectory(rawDirectory, { recursive: true })
        .pipe(Effect.mapError(failure('cannot read what AIMock recorded')));
      // File names start with the provider and an ISO timestamp, so sorting is chronological.
      const rawFiles = names.filter(name => name.endsWith('.json')).sort();

      const claimed = new Set<number>();
      const paired: Array<{
        readonly request: Proxied;
        readonly entry: FileEntry;
        readonly provider: string;
      }> = [];
      const upstreamErrors: Array<RecordingSummary['upstreamErrors'][number]> = [];
      for (const name of rawFiles) {
        const provider = path.basename(name).split('-')[0] ?? '';
        const text = yield* fs
          .readFileString(path.join(rawDirectory, name))
          .pipe(Effect.mapError(failure(`cannot read ${name}`)));
        const file = yield* Schema.decodeUnknownEffect(FixtureFile)(text).pipe(
          Effect.mapError(failure(`${name} is not a fixture file`))
        );
        for (const entry of file.fixtures) {
          // The recorder keyed the turn on model, turn index and last user text; the same
          // three find the request it came from.
          const request = proxied.find(
            candidate =>
              !claimed.has(candidate.order) &&
              candidate.key.turnIndex === entry.match.turnIndex &&
              candidate.key.model === entry.match.model &&
              (entry.match.userMessage === undefined ||
                candidate.userText === entry.match.userMessage)
          );
          if (request === undefined) {
            const describe = (userText: unknown): string =>
              typeof userText === 'string'
                ? `${userText.length} chars ${sha256(userText).slice(0, 8)}`
                : 'none';
            const open = proxied
              .filter(candidate => !claimed.has(candidate.order))
              .map(
                candidate =>
                  `#${candidate.order} turn ${candidate.key.turnIndex} of ${candidate.key.model} (user text ${describe(candidate.userText)})`
              );
            return yield* new AimockError({
              operation: 'finish-recording',
              message: `${name}: no request matches the recorded turn ${String(entry.match.turnIndex)} of ${String(entry.match.model)} (user text ${describe(entry.match.userMessage)}); unclaimed requests: ${open.join('; ') || 'none'} of ${proxied.length}`,
            });
          }
          claimed.add(request.order);
          const upstreamError = decodeErrorResponse(entry.response);
          if (Option.isSome(upstreamError)) {
            upstreamErrors.push({
              provider,
              status: upstreamError.value.status ?? null,
              message: upstreamError.value.error.message ?? '',
            });
          } else {
            paired.push({ request, entry, provider });
          }
        }
      }
      // Every request the recorder saw must have reached the provider and been saved as a
      // turn. AIMock relays a stream without saving it when the client leaves before the
      // stream ends, or when the relay fails; such a recording cannot replay.
      const unsaved = proxied.filter(request => !claimed.has(request.order)).length;
      const fromMemory = mock.getRequests().filter(entry => entry.response.fixture !== null).length;
      if (unsaved > 0 || fromMemory > 0) {
        return yield* new AimockError({
          operation: 'finish-recording',
          message:
            fromMemory === 0
              ? `${unsaved} of ${proxied.length} model request(s) were relayed but not recorded; record again`
              : `${fromMemory} of ${proxied.length} model request(s) were answered from the recorder's memory instead of the provider; record again`,
        });
      }
      if (paired.length === 0 && upstreamErrors.length > 0) {
        return yield* new AimockError({
          operation: 'finish-recording',
          message: `all ${upstreamErrors.length} model request(s) failed upstream: ${upstreamErrors
            .map(error => `${error.provider} ${error.status ?? '?'} ${error.message}`)
            .join('; ')}`,
        });
      }
      if (paired.length === 0) {
        return yield* new AimockError({
          operation: 'finish-recording',
          message: 'no successful model response was recorded',
        });
      }

      paired.sort((left, right) => left.request.order - right.request.order);
      const fixtures = paired.map(({ request, entry }, ordinal) => ({
        match: {
          ...entry.match,
          ...(request.key.previousToolCallId === null
            ? {}
            : { toolCallId: request.key.previousToolCallId }),
        },
        response: withCallIds(
          entry.response,
          proxied.find(
            later =>
              later.key.model === request.key.model && later.precededBy === request.conversation
          )?.answeredCalls ?? []
        ),
        ...(entry.metadata === undefined ? {} : { metadata: entry.metadata }),
        ...(entry.recordedTimings === undefined ? {} : { recordedTimings: entry.recordedTimings }),
        firstTask: {
          id: `${String(ordinal).padStart(3, '0')}-${sha256(JSON.stringify(request.key)).slice(0, 12)}`,
          key: request.key,
          toolsSha256: request.toolsSha256,
        } satisfies RecordedKey,
      }));

      const { normalizer } = options;
      const output = `${JSON.stringify(
        {
          $comment:
            'Recorded through AIMock by first-task. Do not edit by hand; record again. ' +
            'Load with startReplay: the firstTask keys are enforced there.',
          format: firstTaskConfig.recording.format,
          ...(normalizer === undefined
            ? { fixtures }
            : {
                normalization: normalizer.id,
                // AIMock's own match on the user text would hold the replay to this run's
                // paths and date; the normalized key in `firstTask` stands in for it.
                fixtures: fixtures.map(({ match, ...rest }) =>
                  mapStrings(
                    {
                      match: Object.fromEntries(
                        Object.entries(match).filter(([key]) => key !== 'userMessage')
                      ),
                      ...rest,
                    },
                    normalizer.portable
                  )
                ),
              }),
        },
        null,
        2
      )}\n`;

      // Each body a capture proxy kept goes to the turn it answered: the first one not yet
      // taken that carries the text and the function calls AIMock recorded for the turn. A
      // turn left without a body is not in the capture, and a replay then refuses the capture.
      const captured: Array<{
        readonly wire: CapturedWire;
        readonly id: string;
        readonly body: Readonly<Record<string, unknown>>;
      }> = [];
      for (const [provider, { wire, proxy }] of captures) {
        const open = [...proxy.exchanges()];
        paired.forEach((turn, ordinal) => {
          const fixture = fixtures[ordinal];
          if (turn.provider !== provider || fixture === undefined) return;
          const recorded = answerOfResponse(fixture.response);
          const at = open.findIndex(exchange => {
            const answer = capturedAnswerOf(wire, exchange.body);
            return (
              recorded !== null && answer !== null && sameAnswer(recorded, answerOfCapture(answer))
            );
          });
          const body = at === -1 ? undefined : open.splice(at, 1)[0]?.body;
          if (body !== undefined) captured.push({ wire, id: fixture.firstTask.id, body });
        });
      }
      const [firstCaptured] = captured;
      if (captured.some(turn => turn.wire !== firstCaptured?.wire)) {
        return yield* new AimockError({
          operation: 'finish-recording',
          message: 'the recording holds turns of more than one captured wire',
        });
      }
      const captureOutput =
        firstCaptured === undefined
          ? null
          : `${JSON.stringify(
              {
                $comment:
                  'Provider response bodies as received, recorded by first-task beside the AIMock ' +
                  'fixtures. Do not edit by hand; record again. startReplay serves each body in ' +
                  'place of the one AIMock rebuilds for the turn.',
                version: WIRE_CAPTURE_VERSION,
                wire: firstCaptured.wire,
                turns: captured.map(({ id, body }) => ({
                  id,
                  body:
                    options.normalizer === undefined
                      ? body
                      : mapStrings(body, options.normalizer.portable),
                })),
              } satisfies WireCapture,
              null,
              2
            )}\n`;

      // Nothing that could carry a credential is written, whatever the recorder captured.
      const leaked = [output, captureOutput ?? ''].some(
        text =>
          (options.clientApiKey !== undefined && text.includes(options.clientApiKey)) ||
          Object.values(options.providerKeys).some(
            key => key !== undefined && text.includes(key)
          ) ||
          CREDENTIAL_MARKERS.test(text)
      );
      if (leaked) {
        return yield* new AimockError({
          operation: 'finish-recording',
          message: 'refusing to write: the recording contains a credential',
        });
      }

      const target = path.join(options.fixturesDir, options.fileName ?? DEFAULT_FIXTURE_FILE);
      yield* fs
        .makeDirectory(options.fixturesDir, { recursive: true })
        .pipe(Effect.mapError(failure(`cannot create ${options.fixturesDir}`)));
      yield* fs
        .writeFileString(target, output)
        .pipe(Effect.mapError(failure(`cannot write ${target}`)));
      const captureTarget = path.join(options.fixturesDir, WIRE_CAPTURE_FILE);
      if (captureOutput !== null) {
        yield* fs
          .writeFileString(captureTarget, captureOutput)
          .pipe(Effect.mapError(failure(`cannot write ${captureTarget}`)));
      }

      return {
        file: target,
        turns: fixtures.map(fixture => fixture.firstTask.id),
        upstreamErrors,
        wireCapture:
          captureOutput === null
            ? null
            : { file: captureTarget, turns: captured.map(turn => turn.id) },
      };
    });

    return { ...handle('record', url, options.clientApiKey), finish };
  });
