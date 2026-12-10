/**
 * A local record/replay proxy for the Composio backend.
 *
 * SDK entry points are pointed at the proxy's loopback origin instead of the backend.
 *
 * - **Record** forwards every request to one configured staging origin (and to no other):
 *   the backend, or for the CLI also the dashboard, one recorder each. It answers with the
 *   upstream response and keeps the exchange. `finish()` scrubs the exchanges and writes them
 *   to a cassette.
 * - **Replay** answers from a cassette and never opens an upstream connection. A request is
 *   matched on method, path, canonical query and canonical JSON body (key order does not
 *   matter); exchanges that share a key are served in the order they were recorded. A request
 *   with no exchange left gets HTTP 599 and is reported by `finish()`, next to the exchanges
 *   nothing asked for.
 *
 * Per-run values. Two kinds of value differ between runs and would break matching:
 *
 * - The **user id** is chosen by the caller and appears in request bodies and queries. It is
 *   not rewritten: the caller passes the same deterministic user id in replay as was recorded.
 * - **Server-issued ids** (session ids, log ids) first appear in a response. Replay returns
 *   the recorded response, so the SDK goes on to use the recorded id and its later paths
 *   match as recorded.
 *
 * Secrets. A cassette holds no request headers at all and only an allowlist of response
 * headers, so `x-api-key`, `authorization` and cookies cannot reach it. Bodies pass through
 * `scrubSecrets`, which removes the literal secrets the caller names and anything key-shaped.
 * Replay scrubs an incoming body the same way before matching, so a scrubbed request still
 * finds its exchange.
 */
import * as BunHttpServer from '@effect/platform-bun/BunHttpServer';
import { arrayDeque, type Deque } from 'knotkit/deque';
import {
  Clock,
  Data,
  Effect,
  FileSystem,
  Option,
  Path,
  Predicate,
  Result,
  Schema,
  type Scope,
} from 'effect';
import {
  FetchHttpClient,
  HttpBody,
  HttpClient,
  HttpClientRequest,
  HttpMethod,
  HttpServerRequest,
  HttpServerResponse,
} from 'effect/http';
import { firstTaskConfig } from '../config';

/** Layout version of a cassette file. A cassette with another number is refused. */
export const CASSETTE_FORMAT = 1;

/** The status a replayed request gets when no recorded exchange is left for it. */
export const REPLAY_MISS_STATUS = 599;

export class BackendRecorderError extends Data.TaggedError('first-task/BackendRecorderError')<{
  readonly operation: 'start' | 'load-cassette' | 'write-cassette';
  readonly message: string;
  readonly cause?: unknown;
}> {}

/** A body as it is stored: parsed JSON when it was JSON, text otherwise, base64 for bytes. */
export const CassetteBody = Schema.Union([
  Schema.Struct({ json: Schema.Unknown }),
  Schema.Struct({ text: Schema.String }),
  Schema.Struct({ base64: Schema.String }),
]);
export type CassetteBody = typeof CassetteBody.Type;

export const Exchange = Schema.Struct({
  method: Schema.String,
  path: Schema.String,
  /** Query string with its parameters sorted, without the leading `?`; empty when there is none. */
  query: Schema.String,
  requestBody: Schema.NullOr(CassetteBody),
  status: Schema.Number,
  responseHeaders: Schema.Record(Schema.String, Schema.String),
  responseBody: Schema.NullOr(CassetteBody),
});
export type Exchange = typeof Exchange.Type;

export const Cassette = Schema.Struct({
  format: Schema.Number,
  /** The origin the exchanges were recorded from. */
  origin: Schema.String,
  recordedAt: Schema.String,
  /** What was recorded, by name or version only (entry point, SDK version, case). */
  meta: Schema.Record(Schema.String, Schema.String),
  exchanges: Schema.Array(Exchange),
});
export type Cassette = typeof Cassette.Type;

const CassetteFromJson = Schema.fromJsonString(Cassette);

export interface RecordedRequest {
  readonly method: string;
  readonly path: string;
  readonly query: string;
  readonly requestBody: CassetteBody | null;
}

export interface UnmatchedRequest extends RecordedRequest {
  /** `no-recorded-exchange` in replay; `upstream-failed` when a recording got no answer. */
  readonly reason: 'no-recorded-exchange' | 'upstream-failed';
  readonly detail: string;
}

export interface UnusedExchange extends RecordedRequest {
  /** Position of the exchange in the cassette. */
  readonly index: number;
}

export interface RecorderReport {
  /** Exchanges recorded (record) or served (replay). */
  readonly exchanges: number;
  /** Requests the proxy could not answer. A caller fails the run when this is not empty. */
  readonly unmatched: ReadonlyArray<UnmatchedRequest>;
  /** Recorded exchanges no request consumed. Always empty in record mode. */
  readonly unused: ReadonlyArray<UnusedExchange>;
}

export interface BackendRecorder {
  readonly mode: 'record' | 'replay';
  /** The loopback origin to hand an SDK entry point as its base URL. */
  readonly baseUrl: string;
  /**
   * Record: scrubs the exchanges and writes the cassette. Replay: reports what did not line
   * up. Call it after the subjects have stopped sending requests.
   */
  readonly finish: () => Effect.Effect<RecorderReport, BackendRecorderError>;
}

/**
 * A second, caller-supplied scrub (the suite's secret and personal-data scanner). When a
 * recording is made with one, the subject is answered with the sanitized body too, so what it
 * saw while recording is byte for byte what a replay of the cassette serves.
 */
export interface BodySanitizer {
  readonly json: <A>(value: A) => A;
  readonly text: (text: string) => string;
  /**
   * A last look at the finished cassette text: why it must not be written, or null. Paths,
   * queries and kept headers do not pass through `json` and `text`, so this is what covers
   * them.
   */
  readonly refuse?: (cassetteText: string) => string | null;
  /**
   * Record: the real values back in place of the placeholders `json` and `text` put in a
   * response. A subject answered with a sanitized body sends those placeholders back (an org
   * ID inside a user ID, in the `x-org-id` header, in a path segment); the request goes
   * upstream with the real values in its path, query, headers and body, and is kept as the
   * subject sent it, which is what a replay of the cassette will be sent. A cassette holds no
   * request headers, so a restored header value is never written.
   */
  readonly restore?: (text: string) => string;
}

export interface RecordOptions {
  readonly mode: 'record';
  readonly cassettePath: string;
  /**
   * The origin to forward to: the configured staging backend (the default) or the configured
   * staging dashboard, which `composio execute` goes through. No other origin is accepted.
   */
  readonly origin?: string;
  readonly sanitize?: BodySanitizer;
  /**
   * Exchange the per-recording client key for the real project key before forwarding.
   */
  readonly projectCredentials?: { readonly clientKey: string; readonly upstreamKey: string };
  /** Literal values that must never be written, typically the project key in use. */
  readonly secrets?: ReadonlyArray<string>;
  readonly meta?: Readonly<Record<string, string>>;
}

export interface ReplayOptions {
  readonly mode: 'replay';
  /** A cassette file, or a cassette already in memory. */
  readonly cassette: string | Cassette;
  /** The sanitizer the cassette was recorded with, applied to a request before it is matched. */
  readonly sanitize?: BodySanitizer;
  /**
   * Serve a GET whose recorded exchanges are used up again from the last one served, and do
   * not report a recorded GET as unused when the same request and answer were already
   * served. For a subject that reads the same catalog page a number of times that depends on
   * its own cache timers, as the CLI does; every other request still matches exactly once.
   */
  readonly repeatableReads?: boolean;
}

export type BackendRecorderOptions = RecordOptions | ReplayOptions;

const REDACTED = '[REDACTED]';

/** Key-shaped strings: provider and platform credential formats, bearer tokens and JWTs. */
const SECRET_PATTERNS: ReadonlyArray<RegExp> = [
  /\b(?:ak|uak|oak|sk|pk|rk)[-_][A-Za-z0-9][A-Za-z0-9_-]{15,}/g,
  /\bAIza[0-9A-Za-z_-]{30,}/g,
  /\b(?:gh[pousr]|github_pat)_[A-Za-z0-9_]{20,}/g,
  /\bxox[abeprs]-[A-Za-z0-9-]{10,}/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g,
  /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{16,}/gi,
];

/** JSON keys whose string value is a credential whatever it looks like. */
const SECRET_KEY =
  /^(?:x-api-key|x-user-api-key|x-org-api-key|api[-_]?key|authorization|cookie|set-cookie|password|client[-_]?secret|access[-_]?token|refresh[-_]?token|id[-_]?token|secret)$/i;

/**
 * Replaces every literal in `literals` and every key-shaped substring with a placeholder.
 * Deterministic, so the same text scrubs to the same result on record and on replay.
 */
export const scrubSecrets = (text: string, literals: ReadonlyArray<string> = []): string => {
  let scrubbed = text;

  for (const literal of literals) {
    if (literal.length >= 4) scrubbed = scrubbed.split(literal).join(REDACTED);
  }

  for (const pattern of SECRET_PATTERNS) scrubbed = scrubbed.replace(pattern, REDACTED);

  return scrubbed;
};

/** Scrubbing replaces strings with strings and keeps every other shape, so the type holds. */
function scrubJson<A>(value: A, literals: ReadonlyArray<string>, key?: string): A;

function scrubJson(value: unknown, literals: ReadonlyArray<string>, key?: string) {
  if (typeof value === 'string') {
    return key !== undefined && SECRET_KEY.test(key) && value !== ''
      ? REDACTED
      : scrubSecrets(value, literals);
  }

  if (Array.isArray(value)) return value.map(item => scrubJson(item, literals));

  if (Predicate.isObject(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([name, item]) => [name, scrubJson(item, literals, name)])
    );
  }

  return value;
}

/**
 * A body the recorder could not read as text is kept base64-encoded, and that is exactly the
 * form no value comparison can check. Decode it when it is UTF-8, scrub what it says, and
 * encode it again; when it is not UTF-8, scrub the base64 text itself, which still catches a
 * credential whose whole base64 form stands in it.
 */
const scrubBase64Body = (
  base64: string,
  literals: ReadonlyArray<string>,
  sanitize?: BodySanitizer
): CassetteBody => {
  let text: string | null = null;

  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(
      new Uint8Array(Buffer.from(base64, 'base64'))
    );
  } catch {
    text = null;
  }

  if (text === null) {
    const scrubbed = scrubSecrets(base64, literals);

    return { base64: sanitize === undefined ? scrubbed : sanitize.text(scrubbed) };
  }

  const scrubbed = scrubSecrets(text, literals);
  const safe = sanitize === undefined ? scrubbed : sanitize.text(scrubbed);

  return { base64: Buffer.from(safe, 'utf8').toString('base64') };
};

const scrubBody = (
  body: CassetteBody | null,
  literals: ReadonlyArray<string>,
  sanitize?: BodySanitizer
): CassetteBody | null => {
  if (body === null) return null;

  if ('base64' in body) return scrubBase64Body(body.base64, literals, sanitize);

  if ('json' in body) {
    const scrubbed = scrubJson(body.json, literals);

    // A cassette is written with sorted keys. The body is sorted here already, so the one a
    // subject is answered with while recording has its keys in the order a replay serves.
    return { json: sortKeys(sanitize === undefined ? scrubbed : sanitize.json(scrubbed)) };
  }

  const scrubbed = scrubSecrets(body.text, literals);

  return { text: sanitize === undefined ? scrubbed : sanitize.text(scrubbed) };
};

/** Sorts object keys at every level; arrays and leaves keep their shape, so the type holds. */
function sortKeys<A>(value: A): A;

function sortKeys(value: unknown) {
  if (Array.isArray(value)) return value.map(sortKeys);

  if (Predicate.isObject(value)) {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map(name => [name, sortKeys(value[name])])
    );
  }

  return value;
}

/** JSON with object keys sorted at every level, so two recordings of the same data diff cleanly. */
export const stableStringify = (value: unknown): string =>
  `${JSON.stringify(sortKeys(value), null, 2)}\n`;

const canonicalQuery = (search: URLSearchParams): string => {
  const pairs = [...search.entries()].sort(
    ([nameA, valueA], [nameB, valueB]) => nameA.localeCompare(nameB) || valueA.localeCompare(valueB)
  );

  return new URLSearchParams(pairs).toString();
};

const matchKey = (request: RecordedRequest): string =>
  [
    request.method,
    request.path,
    request.query,
    request.requestBody === null ? '' : JSON.stringify(sortKeys(request.requestBody)),
  ].join('\n');

const responseKey = (exchange: Exchange): string =>
  [
    matchKey(exchange),
    exchange.status,
    stableStringify(exchange.responseHeaders),
    stableStringify(exchange.responseBody),
  ].join('\n');

const isTextual = (contentType: string): boolean =>
  /^(?:text\/|application\/(?:[\w.+-]*json|xml|x-www-form-urlencoded|javascript))/i.test(
    contentType
  );

const decodeJsonText = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Unknown));

const bodyOf = (bytes: Uint8Array, contentType: string): CassetteBody | null => {
  if (bytes.byteLength === 0) return null;

  if (contentType !== '' && !isTextual(contentType)) {
    return { base64: Buffer.from(bytes).toString('base64') };
  }

  const text = new TextDecoder().decode(bytes);

  return Option.match(decodeJsonText(text), {
    onSome: json => ({ json }),
    onNone: () => ({ text }),
  });
};

const bytesOf = (body: CassetteBody): Uint8Array => {
  if ('base64' in body) return new Uint8Array(Buffer.from(body.base64, 'base64'));

  return new TextEncoder().encode('json' in body ? JSON.stringify(body.json) : body.text);
};

/** Response headers worth keeping. Nothing that can carry a credential is listed. */
const RESPONSE_HEADERS_KEPT = ['content-type', 'retry-after', 'location'];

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

const respond = (status: number, headers: Record<string, string>, body: CassetteBody | null) => {
  const { 'content-type': contentType, ...rest } = headers;
  // Generated API clients retry 5xx responses unless told otherwise. Every answer here is final:
  // a replay has nothing else to offer, and a recording should hold one exchange per call.
  const options = { status, headers: { ...rest, 'x-should-retry': 'false' } };

  return body === null
    ? HttpServerResponse.empty(options)
    : HttpServerResponse.uint8Array(bytesOf(body), {
        ...options,
        contentType: contentType ?? 'application/json',
      });
};

/**
 * The query as a cassette keeps it and a replay matches it: sanitized like a body, so a value
 * the sanitizer replaces in a response is the same placeholder when it comes back in a query.
 */
const recordedQuery = (search: URLSearchParams, sanitize?: BodySanitizer): string =>
  canonicalQuery(
    sanitize === undefined
      ? search
      : new URLSearchParams(
          [...search.entries()].map(([name, value]) => [sanitize.text(name), sanitize.text(value)])
        )
  );

/** Applies `restore` to every string; strings stay strings, so every shape is kept. */
function restoreStrings<A>(value: A, restore: (text: string) => string): A;

function restoreStrings(value: unknown, restore: (text: string) => string) {
  if (typeof value === 'string') return restore(value);

  if (Array.isArray(value)) return value.map(item => restoreStrings(item, restore));

  if (Predicate.isObject(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([name, item]) => [name, restoreStrings(item, restore)])
    );
  }

  return value;
}

/**
 * The path a recording forwards, with `restore` applied to each decoded segment. A segment
 * `restore` leaves alone is forwarded exactly as it was sent.
 */
const upstreamPath = (pathname: string, restore: ((text: string) => string) | undefined): string =>
  restore === undefined
    ? pathname
    : pathname
        .split('/')
        .map(segment => {
          const decoded = Result.try(() => decodeURIComponent(segment));

          if (Result.isFailure(decoded)) return segment;

          const restored = restore(decoded.success);

          return restored === decoded.success ? segment : encodeURIComponent(restored);
        })
        .join('/');

/** The search part of the URL a recording forwards, with `restore` applied to each value. */
const upstreamSearch = (url: URL, restore: ((text: string) => string) | undefined): string => {
  if (restore === undefined) return url.search;

  const pairs = [...url.searchParams.entries()];
  const restored = pairs.map(([name, value]): [string, string] => [name, restore(value)]);

  return restored.every(([, value], index) => value === pairs[index]?.[1])
    ? url.search
    : '?' + new URLSearchParams(restored).toString();
};

/** The body a recording forwards, with `restore` applied to each string of a JSON or text body. */
const upstreamBytes = (
  bytes: Uint8Array,
  contentType: string,
  restore: ((text: string) => string) | undefined
): Uint8Array => {
  if (restore === undefined) return bytes;

  const body = bodyOf(bytes, contentType);

  if (body === null || 'base64' in body) return bytes;

  const text =
    'json' in body ? JSON.stringify(restoreStrings(body.json, restore)) : restore(body.text);
  const original = 'json' in body ? JSON.stringify(body.json) : body.text;

  return text === original ? bytes : new TextEncoder().encode(text);
};

const readRequest = (literals: ReadonlyArray<string>, sanitize?: BodySanitizer) =>
  Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;
    const url = new URL(request.url, 'http://recorder.invalid');
    const bytes =
      request.method === 'GET' || request.method === 'HEAD'
        ? new Uint8Array()
        : new Uint8Array(yield* request.arrayBuffer);
    const recorded: RecordedRequest = {
      method: request.method,
      path: url.pathname,
      query: recordedQuery(url.searchParams, sanitize),
      requestBody: scrubBody(
        bodyOf(bytes, request.headers['content-type'] ?? ''),
        literals,
        sanitize
      ),
    };

    return { request, url, bytes, recorded };
  });

const listen = Effect.gen(function* () {
  const server = yield* BunHttpServer.make({
    hostname: '127.0.0.1',
    port: 0,
    // SDK processes keep connections alive; do not wait on them when the scope closes.
    gracefulShutdownTimeout: '1 second',
  });
  const address = server.address;

  if (address._tag === 'UnixPathAddress') {
    return yield* new BackendRecorderError({
      operation: 'start',
      message: 'the recorder listens on TCP only',
    });
  }

  return { server, baseUrl: `http://127.0.0.1:${address.port}` };
}).pipe(
  Effect.catchTag('ServeError', cause =>
    Effect.fail(
      new BackendRecorderError({
        operation: 'start',
        message: 'cannot listen on a loopback port',
        cause,
      })
    )
  )
);

const loadCassette = (source: string | Cassette) =>
  Effect.gen(function* () {
    if (typeof source !== 'string') return source;

    const fs = yield* FileSystem.FileSystem;
    const text = yield* fs.readFileString(source);

    return yield* Schema.decodeUnknownEffect(CassetteFromJson)(text);
  }).pipe(
    Effect.mapError(
      cause =>
        new BackendRecorderError({
          operation: 'load-cassette',
          message: `cannot read cassette ${typeof source === 'string' ? source : '(in memory)'}`,
          cause,
        })
    ),
    Effect.filterOrFail(
      cassette => cassette.format === CASSETTE_FORMAT,
      cassette =>
        new BackendRecorderError({
          operation: 'load-cassette',
          message: `cassette format ${cassette.format} is not the supported format ${CASSETTE_FORMAT}; record it again`,
        })
    )
  );

/**
 * Drops each recorded GET that repeats an earlier one: the same request answered with the same
 * status and body. Replayed with `repeatableReads`, the remaining exchange answers every repeat.
 * A repeat answered differently is kept, and is served in its recorded order.
 */
export const collapseRepeatedReads = (cassette: Cassette): Cassette => {
  const seen = new Set<string>();

  return {
    ...cassette,
    exchanges: cassette.exchanges.filter(exchange => {
      if (exchange.method.toUpperCase() !== 'GET') return true;

      const answer = responseKey(exchange);

      if (seen.has(answer)) return false;

      seen.add(answer);
      return true;
    }),
  };
};

/** Serves a cassette. Nothing here can reach the network. */
export const replayBackend = (
  options: ReplayOptions
): Effect.Effect<BackendRecorder, BackendRecorderError, Scope.Scope | FileSystem.FileSystem> =>
  Effect.gen(function* () {
    const cassette = yield* loadCassette(options.cassette);
    const queues = new Map<string, Deque<number>>();

    cassette.exchanges.forEach((exchange, index) => {
      const key = matchKey(exchange);
      const queue = queues.get(key) ?? arrayDeque<number>();

      queue.pushBack(index);
      queues.set(key, queue);
    });
    const routes = new Map<string, number>();

    for (const exchange of cassette.exchanges) {
      const route = `${exchange.method} ${exchange.path}`;

      routes.set(route, (routes.get(route) ?? 0) + 1);
    }

    const served = new Set<number>();
    const answeredReads = new Set<string>();
    const unmatched: Array<UnmatchedRequest> = [];
    /** For `repeatableReads`: the last exchange served for each GET request. */
    const lastRead = new Map<string, number>();

    const repeatable = (method: string): boolean =>
      options.repeatableReads === true && method.toUpperCase() === 'GET';

    const { server, baseUrl } = yield* listen;

    yield* server.serve(
      readRequest([], options.sanitize).pipe(
        Effect.map(({ recorded }) => {
          const key = matchKey(recorded);
          const canRepeat = repeatable(recorded.method);
          const queue = queues.get(key);
          const index = queue?.popFront() ?? (canRepeat ? lastRead.get(key) : undefined);

          if (queue?.size === 0) queues.delete(key);

          const exchange = index === undefined ? undefined : cassette.exchanges[index];

          if (index === undefined || exchange === undefined) {
            const sameRoute = routes.get(`${recorded.method} ${recorded.path}`) ?? 0;
            const detail =
              sameRoute === 0
                ? 'the cassette has no exchange for this method and path'
                : `the cassette has ${sameRoute} exchange(s) for this method and path, none left with this query and body`;

            unmatched.push({ ...recorded, reason: 'no-recorded-exchange', detail });
            return respond(
              REPLAY_MISS_STATUS,
              { 'content-type': 'application/json' },
              {
                json: {
                  error: {
                    code: 'first-task/no-recorded-exchange',
                    message: `no recorded exchange for ${recorded.method} ${recorded.path}: ${detail}`,
                    request: recorded,
                  },
                },
              }
            );
          }

          const alreadyServed = served.has(index);

          served.add(index);

          if (canRepeat) {
            lastRead.set(key, index);

            if (!alreadyServed) answeredReads.add(responseKey(exchange));
          }

          return respond(exchange.status, exchange.responseHeaders, exchange.responseBody);
        }),
        Effect.catch(cause =>
          Effect.succeed(
            respond(
              REPLAY_MISS_STATUS,
              { 'content-type': 'application/json' },
              { json: { error: { code: 'first-task/unreadable-request', message: String(cause) } } }
            )
          )
        )
      )
    );

    return {
      mode: 'replay' as const,
      baseUrl,
      finish: () =>
        Effect.sync(() => ({
          exchanges: served.size,
          unmatched: [...unmatched],
          unused: cassette.exchanges.flatMap((exchange, index) =>
            served.has(index) ||
            (repeatable(exchange.method) && answeredReads.has(responseKey(exchange)))
              ? []
              : [
                  {
                    index,
                    method: exchange.method,
                    path: exchange.path,
                    query: exchange.query,
                    requestBody: exchange.requestBody,
                  },
                ]
          ),
        })),
    };
  });

/**
 * The origins a recording may be taken from: the configured staging backend and dashboard,
 * over https. The backend is the default.
 */
const recordingOrigin = (requested: string | undefined) =>
  Effect.gen(function* () {
    const { composioBaseUrl, composioWebUrl } = firstTaskConfig.environment;
    const allowed = [composioBaseUrl, composioWebUrl].map(each => new URL(each).origin);
    const url = new URL(requested ?? composioBaseUrl);

    if (!allowed.includes(url.origin)) {
      return yield* new BackendRecorderError({
        operation: 'start',
        message: `refusing to record from ${url.origin}: only the configured backend and dashboard origins are recorded`,
      });
    }

    if (url.protocol !== 'https:') {
      return yield* new BackendRecorderError({
        operation: 'start',
        message: `refusing to record from ${url.origin}: the origin must be https`,
      });
    }

    return url.origin;
  });

/**
 * Forwards to one configured staging origin and keeps what passes. The upstream request goes
 * through the `HttpClient` in context; `startBackendRecorder` supplies the real one.
 */
export const recordBackend = (
  options: RecordOptions
): Effect.Effect<
  BackendRecorder,
  BackendRecorderError,
  Scope.Scope | FileSystem.FileSystem | Path.Path | HttpClient.HttpClient
> =>
  Effect.gen(function* () {
    const origin = yield* recordingOrigin(options.origin);
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const client = yield* HttpClient.HttpClient;
    const credentials = options.projectCredentials;
    const literals = [
      ...(options.secrets ?? []),
      credentials?.clientKey ?? '',
      credentials?.upstreamKey ?? '',
    ].filter(secret => secret !== '');

    const redact = (text: string): string => {
      const scrubbed = scrubSecrets(text, literals);

      return options.sanitize?.text(scrubbed) ?? scrubbed;
    };

    // A slot is reserved when a request arrives, so exchanges keep arrival order even when
    // responses complete out of order.
    const slots: Array<Exchange | null> = [];
    const unmatched: Array<UnmatchedRequest> = [];
    const { server, baseUrl } = yield* listen;

    yield* server.serve(
      Effect.gen(function* () {
        const inbound = yield* HttpServerRequest.HttpServerRequest;

        if (credentials !== undefined && inbound.headers['x-api-key'] !== credentials.clientKey) {
          return respond(401, {}, null);
        }

        const { request, url, bytes, recorded } = yield* readRequest(literals, options.sanitize);
        const restore = options.sanitize?.restore;
        const headers = {
          ...Object.fromEntries(
            Object.entries(request.headers)
              .filter(([name]) => !REQUEST_HEADERS_DROPPED.has(name.toLowerCase()))
              .map(([name, value]) => [name, restore === undefined ? value : restore(value)])
          ),
          ...(credentials !== undefined && { 'x-api-key': credentials.upstreamKey }),
        };

        if (!HttpMethod.isHttpMethod(request.method)) {
          return respond(405, {}, null);
        }

        const slot = slots.push(null) - 1;
        const forwarded = upstreamBytes(bytes, request.headers['content-type'] ?? '', restore);
        const upstream = HttpClientRequest.make(request.method)(
          `${origin}${upstreamPath(url.pathname, restore)}${upstreamSearch(url, restore)}`,
          {
            headers,
            ...(forwarded.byteLength !== 0 && {
              body: HttpBody.uint8Array(forwarded, request.headers['content-type']),
            }),
          }
        );

        return yield* client.execute(upstream).pipe(
          Effect.flatMap(response =>
            Effect.map(response.arrayBuffer, buffer => {
              const contentType = response.headers['content-type'] ?? '';
              const body = bodyOf(new Uint8Array(buffer), contentType);
              const responseHeaders = Object.fromEntries(
                RESPONSE_HEADERS_KEPT.flatMap(name => {
                  const value = response.headers[name];

                  return value === undefined ? [] : [[name, redact(value)]];
                })
              );
              const stored = scrubBody(body, literals, options.sanitize);

              slots[slot] = {
                ...recorded,
                status: response.status,
                responseHeaders,
                responseBody: stored,
              };
              // Without a sanitizer the subject gets the upstream body untouched and only the
              // cassette is scrubbed; with one, both get the body a replay will serve.
              return respond(
                response.status,
                responseHeaders,
                options.sanitize === undefined ? body : stored
              );
            })
          ),
          Effect.catch(cause => {
            const detail = `upstream request failed: ${redact(String(cause))}`;

            unmatched.push({ ...recorded, reason: 'upstream-failed', detail });
            return Effect.succeed(
              respond(
                502,
                { 'content-type': 'application/json' },
                { json: { error: { code: 'first-task/upstream-failed', message: detail } } }
              )
            );
          })
        );
      }).pipe(
        Effect.catch(cause =>
          Effect.succeed(
            respond(
              502,
              { 'content-type': 'application/json' },
              {
                json: {
                  error: { code: 'first-task/unreadable-request', message: redact(String(cause)) },
                },
              }
            )
          )
        )
      )
    );

    const finish = () =>
      Effect.gen(function* () {
        const exchanges = slots.filter(slot => slot !== null);
        const cassette: Cassette = {
          format: CASSETTE_FORMAT,
          origin,
          recordedAt: new Date(yield* Clock.currentTimeMillis).toISOString(),
          meta: { ...options.meta },
          exchanges,
        };
        const text = stableStringify(cassette);
        const leaked = literals.find(literal => literal.length >= 4 && text.includes(literal));

        if (leaked !== undefined) {
          return yield* new BackendRecorderError({
            operation: 'write-cassette',
            message: 'a named secret survived scrubbing; the cassette was not written',
          });
        }

        const refused = options.sanitize?.refuse?.(text) ?? null;

        if (refused !== null) {
          return yield* new BackendRecorderError({
            operation: 'write-cassette',
            message: `the scanner refused the cassette, which was not written: ${refused}`,
          });
        }

        yield* Effect.all([
          fs.makeDirectory(path.dirname(options.cassettePath), { recursive: true }),
          fs.writeFileString(options.cassettePath, text),
        ]).pipe(
          Effect.mapError(
            cause =>
              new BackendRecorderError({
                operation: 'write-cassette',
                message: `cannot write cassette ${options.cassettePath}`,
                cause,
              })
          )
        );
        return { exchanges: exchanges.length, unmatched: [...unmatched], unused: [] };
      });

    return { mode: 'record' as const, baseUrl, finish };
  });

/**
 * Starts the proxy for the scope it is called in and returns its loopback base URL.
 * Record mode reaches staging through `fetch` without following redirects, so a redirect
 * can never carry the project key to another host.
 */
export const startBackendRecorder = (
  options: BackendRecorderOptions
): Effect.Effect<
  BackendRecorder,
  BackendRecorderError,
  Scope.Scope | FileSystem.FileSystem | Path.Path
> =>
  options.mode === 'replay'
    ? replayBackend(options)
    : recordBackend(options).pipe(
        Effect.provide(FetchHttpClient.layer),
        Effect.provideService(FetchHttpClient.RequestInit, { redirect: 'manual' })
      );
