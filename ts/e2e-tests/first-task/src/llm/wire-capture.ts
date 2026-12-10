/**
 * The wire capture: the provider's own response bodies, kept beside a recording for the
 * wires whose answers AIMock's recorder does not keep whole (`replaySupport` in
 * `./aimock` lists what each wire loses).
 *
 * RECORD: AIMock is pointed at a loopback proxy instead of the provider. The proxy passes
 * every request on unchanged and every response back unchanged, and keeps the JSON body of
 * each successful response. `finish` in `./aimock` pairs those bodies with the turns AIMock
 * recorded and writes them as `WIRE_CAPTURE_FILE` beside the fixture file.
 *
 * REPLAY: `startReplay` serves a captured body in place of the one AIMock would rebuild
 * from its own recording. AIMock still matches the request, keeps the journal and refuses
 * what no turn answers; only the bytes of the answer come from the capture.
 *
 * The capture is a file of its own with a version of its own, so the AIMock fixture files
 * and the recording format of the bundles that have no capture stay as they are.
 */
import * as BunHttpServer from '@effect/platform-bun/BunHttpServer';
import { Data, type Duration, Effect, Option, Schema, type Scope } from 'effect';
import {
  FetchHttpClient,
  HttpBody,
  HttpClient,
  HttpClientRequest,
  HttpMethod,
  HttpServerRequest,
  HttpServerResponse,
} from 'effect/http';
import type { Wire } from '../config';

/** Layout version of a wire capture file. A capture with another number is refused. */
export const WIRE_CAPTURE_VERSION = 1;

/** The capture's name in a recorder's output directory and in a replayer's fixture directory. */
export const WIRE_CAPTURE_FILE = 'wire-capture.json';

/** The capture's name in a bundle, beside the channel's directory of AIMock fixture files. */
export const wireCaptureBundleFile = (channel: 'llm' | 'judge'): string => `${channel}.wire.json`;

/** The wires a capture is taken for and the name AIMock gives each as a passthrough wire. */
export const CAPTURED_WIRES = { 'gemini-generate-content': 'gemini' } as const satisfies Partial<
  Record<Wire, string>
>;
export type CapturedWire = keyof typeof CAPTURED_WIRES;

export const isCapturedWire = (wire: string): wire is CapturedWire => wire in CAPTURED_WIRES;

export const CapturedBody = Schema.Union([
  Schema.Record(Schema.String, Schema.Unknown),
  Schema.Array(Schema.Record(Schema.String, Schema.Unknown)),
]);
export type CapturedBody = typeof CapturedBody.Type;

export const isCapturedStream = (
  body: CapturedBody
): body is Extract<CapturedBody, ReadonlyArray<unknown>> => Array.isArray(body);

export const WireCapture = Schema.Struct({
  $comment: Schema.optional(Schema.String),
  version: Schema.Number,
  wire: Schema.String,
  turns: Schema.Array(
    Schema.Struct({
      /** The ID `finish` gave the recorded turn this body answered. */
      id: Schema.String,
      /** The provider's response body (JSON object) or SSE frames (JSON object array). */
      body: CapturedBody,
    })
  ),
});
export type WireCapture = typeof WireCapture.Type;

export class WireCaptureError extends Data.TaggedError('first-task/WireCaptureError')<{
  readonly message: string;
  readonly cause?: unknown;
}> {}

/** The text and the function calls of a captured body, for comparison with a recorded turn. */
export interface CapturedAnswer {
  readonly text: string;
  readonly calls: ReadonlyArray<{
    readonly id: string | null;
    readonly name: string;
    readonly arguments: unknown;
  }>;
}

const GeminiBody = Schema.Struct({
  candidates: Schema.optional(
    Schema.Array(
      Schema.Struct({
        content: Schema.optional(
          Schema.Struct({
            parts: Schema.optional(Schema.Array(Schema.Record(Schema.String, Schema.Unknown))),
          })
        ),
      })
    )
  ),
});
const decodeGeminiBody = Schema.decodeUnknownOption(GeminiBody);

const GeminiFunctionCall = Schema.Struct({
  name: Schema.String,
  args: Schema.optional(Schema.Unknown),
  id: Schema.optional(Schema.String),
});
const decodeGeminiFunctionCall = Schema.decodeUnknownOption(GeminiFunctionCall);

const geminiAnswerOfSingle = (body: unknown): CapturedAnswer | null =>
  Option.match(decodeGeminiBody(body), {
    onNone: () => null,
    onSome: decoded => {
      const parts = decoded.candidates?.[0]?.content?.parts ?? [];

      return {
        text: parts
          .flatMap(part =>
            typeof part.text === 'string' && part.thought !== true ? [part.text] : []
          )
          .join(''),
        calls: parts.flatMap(part =>
          Option.match(decodeGeminiFunctionCall(part.functionCall), {
            onNone: () => [],
            onSome: call => [{ id: call.id ?? null, name: call.name, arguments: call.args }],
          })
        ),
      };
    },
  });

/** As AIMock's recorder reads a generateContent or streamGenerateContent body: thought parts are not answer text. */
const geminiAnswerOf = (body: unknown): CapturedAnswer | null => {
  if (!Array.isArray(body)) return geminiAnswerOfSingle(body);

  const parsed = body
    .map(geminiAnswerOfSingle)
    .filter((item): item is CapturedAnswer => item !== null);

  if (parsed.length === 0) return null;

  return {
    // On macOS, `/private/var/...` can split across two SSE text chunks as `.../private` + `<cell:root>...`.
    // `<cell:` is the persisted placeholder prefix (see PLACEHOLDERS in normalize.ts), not the suite's term.
    text: parsed
      .map(item => item.text)
      .join('')
      .replace(/\/private(?=<cell:)/g, ''),
    calls: parsed.flatMap(item => item.calls),
  };
};

/** Null for a body that is not a response of the wire. */
export const capturedAnswerOf = (wire: CapturedWire, body: unknown): CapturedAnswer | null =>
  ({ 'gemini-generate-content': geminiAnswerOf })[wire](body);

/** The fixture response that has AIMock send a captured body (JSON or SSE frames) as it is. */
export const passthroughResponse = (
  wire: CapturedWire,
  body: CapturedBody
): Record<string, unknown> =>
  isCapturedStream(body)
    ? { raw: { wire: CAPTURED_WIRES[wire], events: body } }
    : { raw: { wire: CAPTURED_WIRES[wire], json: body } };

/** One successful upstream response the proxy relayed. */
export interface CapturedExchange {
  /** The request path, which on the Gemini wire names the model. */
  readonly path: string;
  readonly body: CapturedBody;
}

export interface CaptureProxy {
  /** The origin AIMock records from in place of the provider's. */
  readonly url: string;
  /** The JSON bodies of the 2xx responses relayed so far, in the order the requests arrived. */
  readonly exchanges: () => ReadonlyArray<CapturedExchange>;
}

/** Request headers the proxy sets itself or that describe the hop, not the request. */
const REQUEST_HEADERS_DROPPED = new Set([
  'host',
  'connection',
  'keep-alive',
  'content-length',
  'transfer-encoding',
  'accept-encoding',
  'upgrade',
  'te',
  'trailer',
  'proxy-authorization',
  'proxy-connection',
  'expect',
]);

const decodeJsonObject = Schema.decodeUnknownOption(
  Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown))
);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/** The only element of `list` when it is an array of exactly one object; null otherwise. */
const soleRecord = (list: unknown): Record<string, unknown> | null => {
  if (!Array.isArray(list) || list.length !== 1) return null;

  const [only]: ReadonlyArray<unknown> = list;

  return isRecord(only) ? only : null;
};

/** A Gemini SSE frame whose single candidate carries a single non-thought text part. */
interface PlainTextFrame {
  readonly text: string;
  readonly candidate: Record<string, unknown>;
  readonly content: Record<string, unknown>;
}

/** The text of a Gemini SSE frame that carries only a single non-thought text part; null otherwise. */
const plainTextOf = (frame: Readonly<Record<string, unknown>>): PlainTextFrame | null => {
  const candidate = soleRecord(frame.candidates);
  const content = candidate?.content;

  if (candidate === null || !isRecord(content)) return null;

  const part = soleRecord(content.parts);

  if (
    part === null ||
    typeof part.text !== 'string' ||
    part.thought === true ||
    part.functionCall !== undefined ||
    part.thoughtSignature !== undefined
  ) {
    return null;
  }

  return { text: part.text, candidate, content };
};

/**
 * Coalesces consecutive plain-text Gemini SSE frames into one frame so redaction and path
 * normalization see complete tokens (paths, URLs, secrets) rather than fragments split across
 * stream chunks. Preserves thought frames, function calls, thought signatures, finishReason,
 * and usageMetadata.
 */
export const coalesceSseFrames = (
  frames: ReadonlyArray<Readonly<Record<string, unknown>>>
): ReadonlyArray<Readonly<Record<string, unknown>>> => {
  const merged: Array<Readonly<Record<string, unknown>>> = [];

  for (const frame of frames) {
    const curr = plainTextOf(frame);
    const prev = merged.at(-1);
    const prevPlain = prev === undefined ? null : plainTextOf(prev);

    if (curr !== null && prev !== undefined && prevPlain !== null) {
      merged[merged.length - 1] = {
        ...prev,
        ...frame,
        candidates: [
          {
            ...prevPlain.candidate,
            ...curr.candidate,
            content: { ...prevPlain.content, parts: [{ text: prevPlain.text + curr.text }] },
          },
        ],
      };
    } else {
      merged.push(frame);
    }
  }

  return merged;
};

/** Parses JSON payloads from an SSE `text/event-stream` response body. */
export const parseSseJsonFrames = (
  text: string
): ReadonlyArray<Readonly<Record<string, unknown>>> => {
  const frames: Array<Readonly<Record<string, unknown>>> = [];

  for (const block of text.split(/\r?\n\r?\n/)) {
    const dataLines = block
      .split(/\r?\n/)
      .filter(line => line.startsWith('data:'))
      .map(line => line.slice('data:'.length).trimStart());

    if (dataLines.length === 0) continue;

    const payload = dataLines.join('\n').trim();

    if (payload === '' || payload === '[DONE]') continue;

    const decoded = decodeJsonObject(payload);

    if (Option.isSome(decoded)) frames.push(decoded.value);
  }

  return coalesceSseFrames(frames);
};

const failed = (message: string) =>
  HttpServerResponse.text(
    JSON.stringify({ error: { code: 'first-task/wire-capture', message, status: 502 } }),
    { status: 502, contentType: 'application/json' }
  );

/**
 * A loopback proxy in front of one provider origin. It changes nothing in either direction:
 * the credential AIMock put on the request goes upstream with it and is never kept, and the
 * response body is relayed byte for byte. A streamed response is relayed once it has ended
 * and is not captured.
 */
export const startCaptureProxy = (options: {
  /** The provider's origin. The request path and query are appended to it. */
  readonly upstream: string;
  /** How long one upstream response may take. */
  readonly timeout: Duration.Duration;
}): Effect.Effect<CaptureProxy, WireCaptureError, Scope.Scope> =>
  Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient;
    const server = yield* BunHttpServer.make({
      hostname: '127.0.0.1',
      port: 0,
      gracefulShutdownTimeout: '1 second',
    });
    const address = server.address;

    if (address._tag === 'UnixPathAddress') {
      return yield* new WireCaptureError({ message: 'the capture proxy listens on TCP only' });
    }

    // A slot is reserved when a request arrives, so bodies keep the order of the requests.
    const slots: Array<CapturedExchange | null> = [];

    yield* server.serve(
      Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest;
        const url = new URL(request.url, 'http://capture.invalid');

        if (!HttpMethod.isHttpMethod(request.method)) {
          return HttpServerResponse.empty({ status: 405 });
        }

        const bytes =
          request.method === 'GET' || request.method === 'HEAD'
            ? new Uint8Array()
            : new Uint8Array(yield* request.arrayBuffer);
        const slot = slots.push(null) - 1;
        const upstream = HttpClientRequest.make(request.method)(
          `${options.upstream}${url.pathname}${url.search}`,
          {
            headers: Object.fromEntries(
              Object.entries(request.headers).filter(
                ([name]) => !REQUEST_HEADERS_DROPPED.has(name.toLowerCase())
              )
            ),
            ...(bytes.byteLength !== 0 && {
              body: HttpBody.uint8Array(bytes, request.headers['content-type']),
            }),
          }
        );
        const response = yield* client.execute(upstream);
        const body = new Uint8Array(yield* response.arrayBuffer);
        const contentType = response.headers['content-type'] ?? 'application/json';

        if (response.status >= 200 && response.status < 300) {
          const text = new TextDecoder().decode(body);

          if (/json/i.test(contentType)) {
            const decoded = decodeJsonObject(text);

            if (Option.isSome(decoded)) slots[slot] = { path: url.pathname, body: decoded.value };
          } else if (/event-stream/i.test(contentType)) {
            const frames = parseSseJsonFrames(text);

            if (frames.length > 0) slots[slot] = { path: url.pathname, body: frames };
          }
        }

        return body.byteLength === 0
          ? HttpServerResponse.empty({ status: response.status })
          : HttpServerResponse.uint8Array(body, { status: response.status, contentType });
      }).pipe(
        Effect.timeout(options.timeout),
        // The cause can quote the request, which carries the credential: only its tag is shown.
        Effect.catch(cause => Effect.succeed(failed(`the upstream request failed (${cause._tag})`)))
      )
    );

    return {
      url: `http://127.0.0.1:${address.port}`,
      exchanges: () => slots.filter(slot => slot !== null),
    };
  }).pipe(
    Effect.provide(FetchHttpClient.layer),
    Effect.provideService(FetchHttpClient.RequestInit, { redirect: 'manual' }),
    Effect.catchTag('ServeError', cause =>
      Effect.fail(
        new WireCaptureError({
          message: 'the capture proxy cannot listen on a loopback port',
          cause,
        })
      )
    )
  );
