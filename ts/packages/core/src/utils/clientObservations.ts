/**
 * Client observations: what the SDK saw of its own API requests and of the
 * failures inside its own code, reported to the Composio API so it can see
 * latency, connection failures and local errors it cannot observe itself.
 *
 * Observations are buffered in memory and ride on the next request to the
 * client's API origin as the `x-composio-client-telemetry` header. There is
 * no other endpoint, no background send and no exit hook: observations still
 * buffered when the process exits are lost.
 *
 * Each observation carries only fixed-vocabulary fields: a method and a
 * normalized route, a status, an outcome, a duration, an error class name or
 * an SDK operation name. Messages, stacks, arguments, query strings and
 * identifiers in paths are never recorded.
 */
import { APIError } from '@composio/client';

/** Request header that carries the serialized observations. */
export const CLIENT_OBSERVATIONS_HEADER = 'x-composio-client-telemetry';

/** Environment variables that turn observations off when set to `1`, `true` or `yes`. */
export const CLIENT_OBSERVATIONS_OPT_OUT_ENV = [
  'COMPOSIO_DISABLE_TELEMETRY',
  'DO_NOT_TRACK',
  'TELEMETRY_DISABLED',
] as const;

const MAX_BUFFERED = 50;
const MAX_PER_HEADER = 10;
const MAX_HEADER_BYTES = 4096;
const ROUTE_SEGMENT = /^(v\d+(\.\d+)?|[a-z][a-z_-]{0,39})$/;
const ERROR_CLASS = /^[A-Za-z_][A-Za-z0-9_.]{0,63}$/;
const OPERATION = /^[a-z0-9_.]{1,64}$/;
const REQUEST_ID = /^[A-Za-z0-9._:-]{1,128}$/;
const METHOD = /^[A-Z]{1,16}$/;
const TRUTHY = new Set(['1', 'true', 'yes']);
/** How deep `cause` chains are followed when deciding whether an error came from the API. */
const MAX_CAUSE_DEPTH = 8;

export type RequestOutcome = 'ok' | 'http_error' | 'network_error' | 'timeout' | 'aborted';

type RequestObservation = {
  kind: 'request';
  method: string;
  route: string;
  request_id?: string;
  duration_ms: number;
  outcome: RequestOutcome;
  http_status?: number;
  error_class?: string;
  attempts: number;
};

type LocalObservation = {
  kind: 'local';
  operation: string;
  outcome: 'local_error';
  error_class: string;
  duration_ms: number;
};

type Observation = RequestObservation | LocalObservation;

type Entry = {
  observation: Observation;
  /** Monotonic time the observed call ended. */
  endedAt: number;
  /** Serialized into a header, or dropped from the buffer: no longer updatable. */
  settled: boolean;
};

const monotonicNow = (): number => globalThis.performance?.now?.() ?? Date.now();

const wholeMillis = (millis: number): number => Math.max(0, Math.round(millis));

/** `true` for `1`, `true` or `yes` in any case, ignoring surrounding whitespace. */
export const isTruthyEnvValue = (value: string | undefined): boolean =>
  value !== undefined && TRUTHY.has(value.trim().toLowerCase());

/**
 * Whether observations are on: `allowTracking` is not `false` and none of
 * {@link CLIENT_OBSERVATIONS_OPT_OUT_ENV} is truthy.
 */
export const clientObservationsEnabled = (
  allowTracking: boolean | undefined,
  readEnv: (name: string) => string | undefined
): boolean =>
  allowTracking !== false &&
  !CLIENT_OBSERVATIONS_OPT_OUT_ENV.some(name => isTruthyEnvValue(readEnv(name)));

/**
 * The route of a URL path: each non-empty segment kept when it looks like a
 * version or a resource name, otherwise replaced with `:id`.
 *
 * @example normalizeRoute('/api/v3/connected_accounts/ca_8xYz') // '/api/v3/connected_accounts/:id'
 */
export const normalizeRoute = (pathname: string): string =>
  `/${pathname
    .split('/')
    .filter(segment => segment.length > 0)
    .map(segment => (ROUTE_SEGMENT.test(segment) ? segment : ':id'))
    .join('/')}`;

/** The thrown value's class name when it is a safe identifier, otherwise `unknown`. */
export const errorClassOf = (error: unknown): string => {
  if (typeof error !== 'object' || error === null) return 'unknown';
  try {
    const name: unknown = Reflect.get(error, 'name');
    if (typeof name === 'string' && ERROR_CLASS.test(name)) return name;
    const constructorName: unknown = Reflect.get(error, 'constructor')?.name;
    return typeof constructorName === 'string' && ERROR_CLASS.test(constructorName)
      ? constructorName
      : 'unknown';
  } catch {
    // A throwing `name` getter leaves the class unknown.
    return 'unknown';
  }
};

/** `error` followed by the objects in its `cause` chain. */
const causeChain = (error: object): object[] => {
  const chain: object[] = [];
  let current: unknown = error;
  while (
    chain.length < MAX_CAUSE_DEPTH &&
    typeof current === 'object' &&
    current !== null &&
    !chain.includes(current)
  ) {
    chain.push(current);
    try {
      current = Reflect.get(current, 'cause');
    } catch {
      break;
    }
  }
  return chain;
};

/**
 * The entry recorded for each thrown error, process-wide, so nested public
 * calls report a failure once: the outermost call that lets it escape, as
 * itself or as the `cause` of an error that wraps it, replaces the operation,
 * class and duration the inner call recorded.
 */
const entriesByError = new WeakMap<object, Entry>();

/** One SDK instance's observation buffer. */
export class ClientObservations {
  readonly #now: () => number;
  #entries: Entry[] = [];
  #dropped = 0;

  constructor(now: () => number = monotonicNow) {
    this.#now = now;
  }

  /** Monotonic milliseconds, from the clock this buffer measures with. */
  now(): number {
    return this.#now();
  }

  /** Records one HTTP attempt that ended now and started at `startedAt`. */
  recordRequest(fields: {
    method: string;
    url: URL;
    startedAt: number;
    outcome: RequestOutcome;
    httpStatus?: number;
    requestId?: string | null;
    error?: unknown;
  }): void {
    const endedAt = this.#now();
    const method = fields.method.toUpperCase();
    const observation: RequestObservation = {
      kind: 'request',
      method: METHOD.test(method) ? method : 'UNKNOWN',
      route: normalizeRoute(fields.url.pathname),
      ...(fields.requestId && REQUEST_ID.test(fields.requestId)
        ? { request_id: fields.requestId }
        : {}),
      duration_ms: wholeMillis(endedAt - fields.startedAt),
      outcome: fields.outcome,
      ...(fields.httpStatus !== undefined ? { http_status: fields.httpStatus } : {}),
      ...(fields.error !== undefined ? { error_class: errorClassOf(fields.error) } : {}),
      attempts: 1,
    };
    this.#push({ observation, endedAt, settled: false });
  }

  /**
   * Records `error` escaping the public SDK method `operation`, which started
   * at `startedAt`. Not recorded: thrown values that are not objects, and
   * errors with a `@composio/client` `APIError` in their `cause` chain, which
   * came from an API response or a transport failure the request observation
   * already covers.
   */
  recordLocalFailure(operation: string, error: unknown, startedAt: number): void {
    if (typeof error !== 'object' || error === null || !OPERATION.test(operation)) return;
    const chain = causeChain(error);
    if (chain.some(link => link instanceof APIError)) return;
    const endedAt = this.#now();
    const observation: LocalObservation = {
      kind: 'local',
      operation,
      outcome: 'local_error',
      error_class: errorClassOf(error),
      duration_ms: wholeMillis(endedAt - startedAt),
    };
    const existing = chain.map(link => entriesByError.get(link)).find(entry => entry !== undefined);
    if (existing !== undefined) {
      entriesByError.set(error, existing);
      if (!existing.settled) {
        existing.observation = observation;
        existing.endedAt = endedAt;
      }
      return;
    }
    const entry: Entry = { observation, endedAt, settled: false };
    entriesByError.set(error, entry);
    this.#push(entry);
  }

  /**
   * Removes the oldest observations that fit in one header (at most 10 and
   * 4096 bytes) and returns the header value, or `undefined` when nothing is
   * buffered.
   */
  takeHeader(): string | undefined {
    const now = this.#now();
    const parts: string[] = [];
    let partsLength = 0;
    let taken = 0;
    while (taken < this.#entries.length && parts.length < MAX_PER_HEADER) {
      const entry = this.#entries[taken];
      const part = JSON.stringify({
        ...entry.observation,
        age_ms: wholeMillis(now - entry.endedAt),
      });
      const length = this.#envelopeLength() + partsLength + parts.length + part.length;
      if (length > MAX_HEADER_BYTES) {
        if (parts.length > 0) break;
        // Too large to ever fit: drop it rather than block the queue.
        entry.settled = true;
        this.#entries.splice(taken, 1);
        this.#dropped++;
        continue;
      }
      parts.push(part);
      partsLength += part.length;
      taken++;
    }
    if (parts.length === 0) return undefined;
    for (const entry of this.#entries.splice(0, taken)) entry.settled = true;
    const header = `{"v":1,"dropped":${this.#dropped},"observations":[${parts.join(',')}]}`;
    this.#dropped = 0;
    return header;
  }

  #envelopeLength(): number {
    return `{"v":1,"dropped":${this.#dropped},"observations":[]}`.length;
  }

  #push(entry: Entry): void {
    this.#entries.push(entry);
    if (this.#entries.length > MAX_BUFFERED) {
      const oldest = this.#entries.shift();
      if (oldest !== undefined) oldest.settled = true;
      this.#dropped++;
    }
  }
}

const originOf = (url: string): string | undefined => {
  try {
    return new URL(url).origin;
  } catch {
    return undefined;
  }
};

const urlOf = (input: RequestInfo | URL): URL | undefined => {
  try {
    if (input instanceof URL) return input;
    if (typeof input === 'string') return new URL(input);
    return new URL(input.url);
  } catch {
    return undefined;
  }
};

const describeError = (value: unknown): string =>
  value instanceof Error
    ? `${value.name}: ${value.message}`
    : typeof value === 'string'
      ? value
      : '';

/**
 * Mirrors how `@composio/client` tells a timeout from other transport
 * failures. The text is only matched here, never recorded.
 */
const looksLikeTimeout = (error: unknown): boolean => {
  if (errorClassOf(error) === 'TimeoutError') return true;
  const cause: unknown = error instanceof Error ? error.cause : undefined;
  return /timed? ?out/i.test(`${describeError(error)} ${describeError(cause)}`);
};

/**
 * Wraps `baseFetch` so requests to `baseURL`'s origin carry buffered
 * observations and record their own when they end. Requests to any other
 * origin (presigned storage URLs, redirect targets) pass through untouched.
 *
 * `@composio/client` retries above its transport, so each attempt is a
 * separate observation with `attempts: 1`. The client aborts an attempt the
 * same way for a caller's signal and for its own timeout; an aborted attempt
 * that ran for at least 95% of `timeoutMs()` counts as a timeout.
 */
export function createObservingFetch(
  baseFetch: typeof globalThis.fetch,
  options: { observations: ClientObservations; baseURL: string; timeoutMs: () => number }
): typeof globalThis.fetch {
  const { observations } = options;
  const apiOrigin = originOf(options.baseURL);
  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = urlOf(input);
    if (apiOrigin === undefined || url === undefined || url.origin !== apiOrigin) {
      return baseFetch(input, init);
    }
    const request = input instanceof Request ? input : undefined;
    const header = observations.takeHeader();
    let sentInit = init;
    if (header !== undefined) {
      const headers = new Headers(init?.headers ?? request?.headers);
      headers.set(CLIENT_OBSERVATIONS_HEADER, header);
      sentInit = { ...init, headers };
    }
    const method = init?.method ?? request?.method ?? 'GET';
    const signal = init?.signal ?? request?.signal;
    const startedAt = observations.now();
    try {
      const response = await baseFetch(input, sentInit);
      observations.recordRequest({
        method,
        url,
        startedAt,
        outcome: response.status < 400 ? 'ok' : 'http_error',
        httpStatus: response.status,
        requestId: response.headers.get('x-request-id'),
      });
      return response;
    } catch (error) {
      let outcome: RequestOutcome;
      if (signal?.aborted) {
        const elapsed = observations.now() - startedAt;
        outcome = elapsed >= options.timeoutMs() * 0.95 ? 'timeout' : 'aborted';
      } else {
        outcome = looksLikeTimeout(error) ? 'timeout' : 'network_error';
      }
      observations.recordRequest({ method, url, startedAt, outcome, error });
      throw error;
    }
  };
}

/** Wrappers this module installed, so an object shared by two SDK instances is wrapped once. */
const installedWrappers = new WeakSet<object>();

const snakeCase = (name: string): string =>
  name.replace(/[A-Z]/g, letter => `_${letter.toLowerCase()}`);

const isAsyncFunction = (value: object): boolean =>
  Object.getPrototypeOf(value)?.constructor?.name === 'AsyncFunction';

/** Every method name `target` has, own or inherited, except `constructor`. */
const methodNames = (target: object): string[] => {
  const names = new Set<string>();
  for (
    let source: object | null = target;
    source !== null && source !== Object.prototype;
    source = Object.getPrototypeOf(source)
  ) {
    for (const name of Object.getOwnPropertyNames(source)) {
      if (
        name !== 'constructor' &&
        typeof Object.getOwnPropertyDescriptor(source, name)?.value === 'function'
      ) {
        names.add(name);
      }
    }
  }
  return [...names];
};

/**
 * Records a local failure when an error escapes one of `target`'s methods: by
 * default every async method (the public methods of an SDK namespace), or
 * only `names` when given. Each method is replaced by an own property, as
 * `bindAsyncMethods` does; a sync method stays sync and its return value is
 * passed through untouched.
 */
export function observeLocalFailures(
  target: object,
  namespace: string,
  observations: ClientObservations,
  names?: readonly string[]
): void {
  for (const name of names ?? methodNames(target)) {
    const original: unknown = Reflect.get(target, name);
    if (typeof original !== 'function' || installedWrappers.has(original)) continue;
    const isAsync = isAsyncFunction(original);
    if (names === undefined && !isAsync) continue;
    const operation = `${namespace}.${snakeCase(name)}`;
    if (!OPERATION.test(operation)) continue;
    const wrapper = isAsync
      ? async function (this: unknown, ...args: unknown[]): Promise<unknown> {
          const startedAt = observations.now();
          try {
            return await Reflect.apply(original, this, args);
          } catch (error) {
            observations.recordLocalFailure(operation, error, startedAt);
            throw error;
          }
        }
      : function (this: unknown, ...args: unknown[]): unknown {
          const startedAt = observations.now();
          try {
            return Reflect.apply(original, this, args);
          } catch (error) {
            observations.recordLocalFailure(operation, error, startedAt);
            throw error;
          }
        };
    installedWrappers.add(wrapper);
    Object.defineProperty(target, name, {
      value: wrapper,
      writable: true,
      enumerable: true,
      configurable: true,
    });
  }
}
