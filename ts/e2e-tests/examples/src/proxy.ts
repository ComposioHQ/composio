/**
 * A loopback pass-through that holds the real credential so the example process never does.
 *
 * A published snippet is started with a placeholder key and a base URL pointing here. The
 * proxy swaps the placeholder for the real key and forwards to exactly one upstream origin.
 * That makes the effective destination a fact instead of an assumption: if the snippet's SDK
 * ignored the base URL variable, nothing would arrive here, and the only credential that
 * could reach another host is the placeholder. Every exchange is kept so assertions read the
 * typed response the SDK received, not the snippet's formatted stdout.
 */
import * as BunHttpServer from '@effect/platform-bun/BunHttpServer';
import { Data, Effect, Option, Schema, type Scope } from 'effect';
import {
  HttpBody,
  HttpClient,
  HttpClientRequest,
  HttpMethod,
  HttpServerRequest,
  HttpServerResponse,
} from 'effect/http';

export class ProxyError extends Data.TaggedError('first-task/examples/ProxyError')<{
  readonly message: string;
  readonly cause?: unknown;
}> {}

export interface CapturedExchange {
  readonly method: string;
  /** The path and query as forwarded, after any rewrite. */
  readonly path: string;
  readonly query: string;
  /** The request body as JSON, or null when it was empty or not JSON. */
  readonly request: unknown;
  readonly status: number;
  readonly response: unknown;
  readonly responseText: string;
  /** True when the caller authenticated with the placeholder it was given. */
  readonly sentPlaceholder: boolean;
  readonly ms: number;
}

export interface CaptureProxyOptions {
  /** The single origin requests are forwarded to. Must be https. */
  readonly upstream: string;
  /** The value the example process was given instead of the credential. */
  readonly placeholder: string;
  /** Credential headers to set on the forwarded request, replacing whatever arrived. */
  readonly credentialHeaders: Readonly<Record<string, string>>;
  /** Rewrites a JSON request body before it is forwarded (a recorded model override). */
  readonly rewrite?: (path: string, body: unknown) => unknown;
  /** Rewrites the path and query before forwarding, for a model or user ID carried in the URL. */
  readonly rewriteUrl?: (pathAndQuery: string) => string;
}

export interface CaptureProxy {
  /** The loopback origin to put in the base URL variable. */
  readonly baseUrl: string;
  readonly exchanges: () => ReadonlyArray<CapturedExchange>;
}

const CREDENTIAL_HEADERS = ['x-api-key', 'authorization', 'x-goog-api-key', 'x-user-api-key'];

const HOP_HEADERS = new Set([
  'host',
  'connection',
  'keep-alive',
  'content-length',
  'transfer-encoding',
  'accept-encoding',
  'upgrade',
  'te',
  'trailer',
  'expect',
  ...CREDENTIAL_HEADERS,
]);

const parseJson = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Unknown));
const jsonOrNull = (text: string): unknown =>
  text === '' ? null : Option.getOrNull(parseJson(text));

/** `value` with every string equal to `from` replaced by `to`, at any depth. */
export const substituteValue = (value: unknown, from: string, to: string): unknown => {
  if (typeof value === 'string') return value === from ? to : value;

  if (Array.isArray(value)) return value.map(item => substituteValue(item, from, to));

  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, substituteValue(item, from, to)])
    );
  }

  return value;
};

const decoded = (text: string): string =>
  /%(?![0-9a-fA-F]{2})/.test(text) ? text : decodeURIComponent(text);

/** A path and query with every path segment and query value equal to `from` replaced by `to`. */
export const substituteInUrl = (pathAndQuery: string, from: string, to: string): string => {
  const [path = '', query] = pathAndQuery.split('?', 2);
  const segments = path
    .split('/')
    .map(segment => (decoded(segment) === from ? encodeURIComponent(to) : segment));

  if (query === undefined) return segments.join('/');

  const pairs = query.split('&').map(pair => {
    const [name = '', value] = pair.split('=', 2);

    return value !== undefined && decoded(value.replaceAll('+', ' ')) === from
      ? `${name}=${encodeURIComponent(to)}`
      : pair;
  });

  return `${segments.join('/')}?${pairs.join('&')}`;
};

const fail = (status: number, message: string) =>
  HttpServerResponse.text(JSON.stringify({ error: { code: 'first-task/proxy', message } }), {
    status,
    contentType: 'application/json',
    // Generated API clients retry 5xx unless told otherwise; a proxy failure is final.
    headers: { 'x-should-retry': 'false' },
  });

export const OFFLINE_FIXTURE_LABEL =
  'offline fixture: a loopback server stood in for the backend and the model providers, refused every request and recorded it';

/**
 * The offline fixture. It forwards nothing: every request is answered 503 with a body that
 * names the fixture, and kept, so a run can show that a snippet which claims to need no
 * backend sent none. Listens on a loopback port for the lifetime of the scope.
 */
export const startOfflineFixture: Effect.Effect<CaptureProxy, ProxyError, Scope.Scope> = Effect.gen(
  function* () {
    const captured: Array<CapturedExchange> = [];
    const server = yield* BunHttpServer.make({
      hostname: '127.0.0.1',
      port: 0,
      gracefulShutdownTimeout: '1 second',
    }).pipe(
      Effect.mapError(
        cause => new ProxyError({ message: 'cannot listen on a loopback port', cause })
      )
    );

    if (server.address._tag === 'UnixPathAddress') {
      return yield* new ProxyError({ message: 'the offline fixture listens on TCP only' });
    }

    const baseUrl = `http://127.0.0.1:${server.address.port}`;

    yield* server.serve(
      Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest;
        const url = new URL(request.url, baseUrl);
        const responseText = JSON.stringify({
          error: { code: 'first-task/offline-fixture', message: OFFLINE_FIXTURE_LABEL },
        });

        captured.push({
          method: request.method,
          path: url.pathname,
          query: url.search.replace(/^\?/, ''),
          request: null,
          status: 503,
          response: jsonOrNull(responseText),
          responseText,
          sentPlaceholder: false,
          ms: 0,
        });
        return HttpServerResponse.text(responseText, {
          status: 503,
          contentType: 'application/json',
          headers: { 'x-should-retry': 'false' },
        });
      })
    );
    return { baseUrl, exchanges: () => [...captured] };
  }
);

/** Listens on a loopback port for the lifetime of the scope. */
export const startCaptureProxy = (
  options: CaptureProxyOptions
): Effect.Effect<CaptureProxy, ProxyError, Scope.Scope | HttpClient.HttpClient> =>
  Effect.gen(function* () {
    const upstream = new URL(options.upstream);

    if (upstream.protocol !== 'https:') {
      return yield* new ProxyError({
        message: `refusing to forward a credential to ${upstream.origin}: not https`,
      });
    }

    const client = yield* HttpClient.HttpClient;
    const captured: Array<CapturedExchange> = [];
    const server = yield* BunHttpServer.make({
      hostname: '127.0.0.1',
      port: 0,
      gracefulShutdownTimeout: '1 second',
    }).pipe(
      Effect.mapError(
        cause => new ProxyError({ message: 'cannot listen on a loopback port', cause })
      )
    );

    if (server.address._tag === 'UnixPathAddress') {
      return yield* new ProxyError({ message: 'the proxy listens on TCP only' });
    }

    const baseUrl = `http://127.0.0.1:${server.address.port}`;
    // A base URL such as https://openrouter.ai/api carries a path prefix the caller does not send.
    const prefix = upstream.pathname.replace(/\/$/, '');

    yield* server.serve(
      Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest;
        const started = Date.now();
        const url = new URL(request.url, baseUrl);
        const sentPlaceholder =
          CREDENTIAL_HEADERS.some(name => {
            const value = request.headers[name];

            return value === options.placeholder || value === `Bearer ${options.placeholder}`;
          }) || url.searchParams.get('key') === options.placeholder;

        if (!sentPlaceholder) return fail(401, 'missing capture proxy credential');

        if (url.searchParams.get('key') === options.placeholder) url.searchParams.delete('key');

        if (!HttpMethod.isHttpMethod(request.method)) return fail(405, 'unsupported method');

        const incoming =
          request.method === 'GET' || request.method === 'HEAD' ? '' : yield* request.text;
        const parsed = jsonOrNull(incoming);
        const rewritten =
          parsed !== null && options.rewrite !== undefined
            ? options.rewrite(url.pathname, parsed)
            : parsed;
        const outgoing = rewritten === parsed ? incoming : JSON.stringify(rewritten);
        const headers = {
          ...Object.fromEntries(
            Object.entries(request.headers).filter(
              ([name]) =>
                !HOP_HEADERS.has(name.toLowerCase()) &&
                !CREDENTIAL_HEADERS.includes(name.toLowerCase())
            )
          ),
          ...options.credentialHeaders,
        };
        const target = new URL(
          options.rewriteUrl?.(`${url.pathname}${url.search}`) ?? `${url.pathname}${url.search}`,
          baseUrl
        );
        const forwarded = HttpClientRequest.make(request.method)(
          `${upstream.origin}${prefix}${target.pathname}${target.search}`,
          {
            headers,
            ...(outgoing === ''
              ? {}
              : {
                  body: HttpBody.text(
                    outgoing,
                    request.headers['content-type'] ?? 'application/json'
                  ),
                }),
          }
        );
        const response = yield* client.execute(forwarded);
        const text = yield* response.text;

        captured.push({
          method: request.method,
          path: target.pathname,
          query: target.search.replace(/^\?/, ''),
          request: rewritten,
          status: response.status,
          response: jsonOrNull(text),
          responseText: text,
          sentPlaceholder,
          ms: Date.now() - started,
        });
        return HttpServerResponse.text(text, {
          status: response.status,
          contentType: response.headers['content-type'] ?? 'application/json',
        });
        // The cause can quote the forwarded request, credential header included: never echo it.
      }).pipe(Effect.catch(() => Effect.succeed(fail(502, 'the upstream request failed'))))
    );

    return { baseUrl, exchanges: () => [...captured] };
  });
