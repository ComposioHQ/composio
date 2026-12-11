import type { AuthFn } from 'eve/channels/auth';
import { z } from 'zod';

/**
 * Rate limiting for the public docs assistant (`POST /eve/v1/session*`).
 *
 * Every accepted message is a billed model call and the routes take no
 * credentials, so the caller's IP address (and, for follow-ups, the session id)
 * is the only identity there is. Counters live in this server instance's memory:
 * a request that lands on another instance is counted there, so the effective
 * ceiling is the limit times the number of warm instances. That bounds a single
 * script hammering one deployment; a hard global cap needs a shared store (the
 * `RateLimitStore` seam below) or the platform firewall in front.
 */

const SECOND_MS = 1000;
const MINUTE_MS = 60 * SECOND_MS;
const DAY_MS = 24 * 60 * MINUTE_MS;

const DEFAULT_PER_IP_PER_MINUTE = 20;
const DEFAULT_PER_IP_PER_DAY = 200;
const DEFAULT_PER_SESSION_PER_MINUTE = 10;
/** Distinct counters kept before the oldest are dropped, so spoofed keys cannot grow memory without bound. */
const MAX_TRACKED_KEYS = 50_000;

const UNKNOWN_CLIENT = 'unknown';

/** A positive integer from the environment; anything else (unset, empty, `0`, `abc`) falls back to the default. */
const limitSetting = (fallback: number) => z.coerce.number().int().positive().catch(fallback);

const RateLimitEnvSchema = z.object({
  DOCS_ASSISTANT_RATE_LIMIT_PER_MINUTE: limitSetting(DEFAULT_PER_IP_PER_MINUTE),
  DOCS_ASSISTANT_RATE_LIMIT_PER_DAY: limitSetting(DEFAULT_PER_IP_PER_DAY),
  DOCS_ASSISTANT_RATE_LIMIT_SESSION_PER_MINUTE: limitSetting(DEFAULT_PER_SESSION_PER_MINUTE),
});

export type RateLimitRule = {
  /** Stable name for the rule, used in the counter key and the 429 body. */
  name: 'ip-per-minute' | 'ip-per-day' | 'session-per-minute';
  limit: number;
  windowMs: number;
  /** Which part of the caller's identity the rule counts. */
  scope: 'ip' | 'session';
};

export type RateLimitIdentity = {
  ip: string;
  /** Present on follow-up messages, absent when a session is created. */
  sessionId?: string;
};

export type RateLimitDecision =
  | { allowed: true }
  | { allowed: false; rule: RateLimitRule; retryAfterSeconds: number };

export function rateLimitRulesFromEnv(
  env: Record<string, string | undefined> = process.env
): RateLimitRule[] {
  const settings = RateLimitEnvSchema.parse(env);
  return [
    {
      name: 'ip-per-minute',
      limit: settings.DOCS_ASSISTANT_RATE_LIMIT_PER_MINUTE,
      windowMs: MINUTE_MS,
      scope: 'ip',
    },
    {
      name: 'ip-per-day',
      limit: settings.DOCS_ASSISTANT_RATE_LIMIT_PER_DAY,
      windowMs: DAY_MS,
      scope: 'ip',
    },
    {
      name: 'session-per-minute',
      limit: settings.DOCS_ASSISTANT_RATE_LIMIT_SESSION_PER_MINUTE,
      windowMs: MINUTE_MS,
      scope: 'session',
    },
  ];
}

type Window = { count: number; resetAt: number };

/** Where counters live. In-memory by default; swap in a shared store to enforce limits across instances. */
export type RateLimitStore = {
  get(key: string): Window | undefined;
  set(key: string, window: Window): void;
  /** Called with the current time before a check, so a store can drop expired windows. */
  prune(now: number): void;
};

export function createMemoryStore(maxKeys: number = MAX_TRACKED_KEYS): RateLimitStore {
  const windows = new Map<string, Window>();
  return {
    get: key => windows.get(key),
    set(key, window) {
      windows.set(key, window);
    },
    prune(now) {
      if (windows.size <= maxKeys) return;
      for (const [key, window] of windows) {
        if (window.resetAt <= now) windows.delete(key);
      }
      // Still full of live windows: drop the oldest insertions first.
      for (const key of windows.keys()) {
        if (windows.size <= maxKeys) break;
        windows.delete(key);
      }
    },
  };
}

export type RateLimiter = {
  /** Counts one request against every applicable rule, or rejects it without counting it anywhere. */
  check(identity: RateLimitIdentity): RateLimitDecision;
};

export function createRateLimiter(options: {
  rules: readonly RateLimitRule[];
  store?: RateLimitStore;
  now?: () => number;
}): RateLimiter {
  const store = options.store ?? createMemoryStore();
  const now = options.now ?? Date.now;

  const keyFor = (rule: RateLimitRule, identity: RateLimitIdentity): string | undefined => {
    if (rule.scope === 'ip') return `${rule.name}:${identity.ip}`;
    return identity.sessionId === undefined ? undefined : `${rule.name}:${identity.sessionId}`;
  };

  return {
    check(identity) {
      const time = now();
      store.prune(time);

      const applicable = options.rules.flatMap(rule => {
        const key = keyFor(rule, identity);
        return key === undefined ? [] : [{ rule, key }];
      });

      const current = applicable.map(({ rule, key }) => {
        const existing = store.get(key);
        const window: Window =
          existing !== undefined && existing.resetAt > time
            ? existing
            : { count: 0, resetAt: time + rule.windowMs };
        return { rule, key, window };
      });

      // Reject before counting so a blocked caller does not burn the other windows.
      const exceeded = current
        .filter(({ rule, window }) => window.count >= rule.limit)
        .sort((a, b) => b.window.resetAt - a.window.resetAt)[0];
      if (exceeded !== undefined) {
        return {
          allowed: false,
          rule: exceeded.rule,
          retryAfterSeconds: Math.max(1, Math.ceil((exceeded.window.resetAt - time) / SECOND_MS)),
        };
      }

      for (const { key, window } of current) {
        store.set(key, { count: window.count + 1, resetAt: window.resetAt });
      }
      return { allowed: true };
    },
  };
}

/** Routes that start a billed model turn: session create and session follow-up. Stream, cancel and health are not counted. */
const MESSAGE_ROUTE = /^\/eve\/v1\/session(?:\/([^/]+))?\/?$/;

/** The identity to count for a request, or `null` when the request is not a message send. */
export function messageIdentity(request: Request): RateLimitIdentity | null {
  if (request.method !== 'POST') return null;
  const match = MESSAGE_ROUTE.exec(new URL(request.url).pathname);
  if (match === null) return null;

  const sessionId = match[1];
  return {
    ip: clientIp(request.headers),
    ...(sessionId === undefined ? {} : { sessionId: decodeURIComponent(sessionId) }),
  };
}

/**
 * The caller's address. Vercel sets `x-vercel-forwarded-for` and overwrites
 * `x-forwarded-for` / `x-real-ip` at its edge, so those cannot be spoofed by the
 * client there. Callers without any of them share one bucket (`unknown`), which
 * fails closed rather than letting header-less requests bypass the limit.
 */
export function clientIp(headers: Headers): string {
  const candidate =
    headers.get('x-vercel-forwarded-for') ??
    headers.get('x-real-ip') ??
    headers.get('x-forwarded-for')?.split(',')[0];
  const ip = candidate?.trim();
  return ip === undefined || ip === '' ? UNKNOWN_CLIENT : ip;
}

/** Thrown from the auth walk: eve returns `response` as the HTTP response. */
export class RateLimitedError extends Error {
  readonly response: Response;

  constructor(decision: Extract<RateLimitDecision, { allowed: false }>) {
    super('Rate limit exceeded.');
    this.name = 'RateLimitedError';
    this.response = Response.json(
      {
        code: 'rate_limited',
        error: `Too many requests. Try again in ${decision.retryAfterSeconds} seconds.`,
        ok: false,
      },
      {
        status: 429,
        headers: {
          'cache-control': 'no-store',
          'retry-after': String(decision.retryAfterSeconds),
          'ratelimit-limit': String(decision.rule.limit),
          'ratelimit-remaining': '0',
          'ratelimit-reset': String(decision.retryAfterSeconds),
        },
      }
    );
  }
}

/**
 * An eve route-auth entry that never authenticates: it passes allowed requests
 * to the next entry (`none()`), and answers 429 with `Retry-After` otherwise.
 * It runs before any model work.
 */
export function rateLimitAuth(limiter: RateLimiter): AuthFn<Request> {
  return request => {
    const identity = messageIdentity(request);
    if (identity === null) return null;

    const decision = limiter.check(identity);
    if (!decision.allowed) throw new RateLimitedError(decision);
    return null;
  };
}
