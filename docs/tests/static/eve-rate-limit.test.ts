import { describe, expect, test } from 'bun:test';
import { none, routeAuth } from 'eve/channels/auth';
import {
  clientIp,
  createMemoryStore,
  createRateLimiter,
  messageIdentity,
  rateLimitAuth,
  rateLimitRulesFromEnv,
  type RateLimitRule,
} from '../../agent/lib/rate-limit';

const ORIGIN = 'https://docs.composio.dev';

function post(path: string, headers: Record<string, string> = {}): Request {
  return new Request(`${ORIGIN}${path}`, { method: 'POST', headers });
}

function clock(start = 1_000_000) {
  let time = start;
  return {
    now: () => time,
    advance(ms: number) {
      time += ms;
    },
  };
}

const rules = (overrides: Partial<Record<RateLimitRule['name'], number>> = {}): RateLimitRule[] =>
  rateLimitRulesFromEnv({
    DOCS_ASSISTANT_RATE_LIMIT_PER_MINUTE: String(overrides['ip-per-minute'] ?? 3),
    DOCS_ASSISTANT_RATE_LIMIT_PER_DAY: String(overrides['ip-per-day'] ?? 5),
    DOCS_ASSISTANT_RATE_LIMIT_SESSION_PER_MINUTE: String(overrides['session-per-minute'] ?? 2),
  });

describe('docs assistant rate limits from the environment', () => {
  test('use conservative defaults when nothing is set', () => {
    const byName = Object.fromEntries(rateLimitRulesFromEnv({}).map(r => [r.name, r.limit]));
    expect(byName).toEqual({
      'ip-per-minute': 20,
      'ip-per-day': 200,
      'session-per-minute': 10,
    });
  });

  test('read overrides and ignore values that are not positive integers', () => {
    const byName = Object.fromEntries(
      rateLimitRulesFromEnv({
        DOCS_ASSISTANT_RATE_LIMIT_PER_MINUTE: '5',
        DOCS_ASSISTANT_RATE_LIMIT_PER_DAY: '0',
        DOCS_ASSISTANT_RATE_LIMIT_SESSION_PER_MINUTE: 'lots',
      }).map(r => [r.name, r.limit])
    );
    expect(byName).toEqual({
      'ip-per-minute': 5,
      'ip-per-day': 200,
      'session-per-minute': 10,
    });
  });
});

describe('which requests are counted', () => {
  test('counts session create and follow-up sends, per IP and session', () => {
    expect(messageIdentity(post('/eve/v1/session', { 'x-real-ip': '203.0.113.7' }))).toEqual({
      ip: '203.0.113.7',
    });
    expect(
      messageIdentity(post('/eve/v1/session/ses_123', { 'x-real-ip': '203.0.113.7' }))
    ).toEqual({ ip: '203.0.113.7', sessionId: 'ses_123' });
  });

  test('does not count stream, cancel, health or non-POST requests', () => {
    expect(messageIdentity(post('/eve/v1/session/ses_123/cancel'))).toBeNull();
    expect(messageIdentity(post('/eve/v1/health'))).toBeNull();
    expect(messageIdentity(post('/docs/quickstart'))).toBeNull();
    expect(
      messageIdentity(new Request(`${ORIGIN}/eve/v1/session/ses_123/stream`, { method: 'GET' }))
    ).toBeNull();
    expect(
      messageIdentity(new Request(`${ORIGIN}/eve/v1/session`, { method: 'OPTIONS' }))
    ).toBeNull();
  });
});

describe('client address', () => {
  test('prefers the headers Vercel controls over a client-supplied forwarded-for chain', () => {
    expect(
      clientIp(
        new Headers({
          'x-vercel-forwarded-for': '198.51.100.1',
          'x-real-ip': '198.51.100.2',
          'x-forwarded-for': '198.51.100.3, 10.0.0.1',
        })
      )
    ).toBe('198.51.100.1');
    expect(clientIp(new Headers({ 'x-forwarded-for': '198.51.100.3, 10.0.0.1' }))).toBe(
      '198.51.100.3'
    );
  });

  test('puts callers with no address in one shared bucket', () => {
    expect(clientIp(new Headers())).toBe('unknown');
  });
});

describe('rate limiter', () => {
  test('allows up to the per-minute limit per IP, then rejects with the wait', () => {
    const time = clock();
    const limiter = createRateLimiter({ rules: rules(), now: time.now });
    const ip = '203.0.113.7';

    expect([1, 2, 3].map(() => limiter.check({ ip }).allowed)).toEqual([true, true, true]);

    time.advance(10_000);
    const decision = limiter.check({ ip });
    expect(decision.allowed).toBe(false);
    if (!decision.allowed) {
      expect(decision.rule.name).toBe('ip-per-minute');
      expect(decision.retryAfterSeconds).toBe(50);
    }
  });

  test('lets a client back in once the window has passed', () => {
    const time = clock();
    const limiter = createRateLimiter({ rules: rules(), now: time.now });
    for (let i = 0; i < 3; i++) limiter.check({ ip: 'a' });
    expect(limiter.check({ ip: 'a' }).allowed).toBe(false);

    time.advance(60_001);
    expect(limiter.check({ ip: 'a' }).allowed).toBe(true);
  });

  test('tracks each IP separately', () => {
    const limiter = createRateLimiter({ rules: rules(), now: clock().now });
    for (let i = 0; i < 3; i++) limiter.check({ ip: 'a' });

    expect(limiter.check({ ip: 'a' }).allowed).toBe(false);
    expect(limiter.check({ ip: 'b' }).allowed).toBe(true);
  });

  test('caps one session below the per-IP limit, without affecting other sessions', () => {
    const limiter = createRateLimiter({ rules: rules(), now: clock().now });
    const ip = 'a';

    expect(limiter.check({ ip, sessionId: 's1' }).allowed).toBe(true);
    expect(limiter.check({ ip, sessionId: 's1' }).allowed).toBe(true);
    const third = limiter.check({ ip, sessionId: 's1' });
    expect(third.allowed).toBe(false);
    if (!third.allowed) expect(third.rule.name).toBe('session-per-minute');

    expect(limiter.check({ ip, sessionId: 's2' }).allowed).toBe(true);
  });

  test('enforces the daily cap after the minute window resets, and reports the longer wait', () => {
    const time = clock();
    const limiter = createRateLimiter({ rules: rules({ 'ip-per-minute': 3, 'ip-per-day': 5 }), now: time.now });

    for (let i = 0; i < 3; i++) limiter.check({ ip: 'a' });
    time.advance(61_000);
    limiter.check({ ip: 'a' });
    limiter.check({ ip: 'a' });

    const decision = limiter.check({ ip: 'a' });
    expect(decision.allowed).toBe(false);
    if (!decision.allowed) {
      expect(decision.rule.name).toBe('ip-per-day');
      expect(decision.retryAfterSeconds).toBe(24 * 60 * 60 - 61);
    }
  });

  test('does not spend the other windows on a rejected request', () => {
    const time = clock();
    const limiter = createRateLimiter({
      rules: rules({ 'ip-per-minute': 100, 'ip-per-day': 100, 'session-per-minute': 1 }),
      now: time.now,
    });

    limiter.check({ ip: 'a', sessionId: 's1' });
    for (let i = 0; i < 50; i++) limiter.check({ ip: 'a', sessionId: 's1' });

    // Only the one accepted request counts against the per-IP windows.
    let accepted = 0;
    for (let i = 0; i < 100; i++) {
      if (limiter.check({ ip: 'a', sessionId: `fresh-${i}` }).allowed) accepted++;
    }
    expect(accepted).toBe(99);
  });

  test('drops the oldest counters rather than growing without bound', () => {
    const limiter = createRateLimiter({
      rules: rules(),
      store: createMemoryStore(2),
      now: clock().now,
    });
    for (let i = 0; i < 3; i++) limiter.check({ ip: 'first' });
    expect(limiter.check({ ip: 'first' }).allowed).toBe(false);

    // Two fresh IPs fill the store past its cap, evicting 'first' (counters for
    // the rule keys of 'first' are the oldest insertions).
    for (const ip of ['b', 'c', 'd']) limiter.check({ ip });
    limiter.check({ ip: 'e' });

    expect(limiter.check({ ip: 'first' }).allowed).toBe(true);
  });
});

describe('route auth entry', () => {
  const walk = (limiter: ReturnType<typeof createRateLimiter>) => [rateLimitAuth(limiter), none()];

  test('lets requests within the limit reach the next auth entry', async () => {
    const limiter = createRateLimiter({ rules: rules(), now: clock().now });
    const result = await routeAuth(post('/eve/v1/session', { 'x-real-ip': '203.0.113.7' }), walk(limiter));

    expect(result).not.toBeInstanceOf(Response);
  });

  test('answers 429 with Retry-After and the rate-limit headers once the limit is hit', async () => {
    const time = clock();
    const limiter = createRateLimiter({ rules: rules(), now: time.now });
    const request = () => post('/eve/v1/session', { 'x-real-ip': '203.0.113.7' });

    for (let i = 0; i < 3; i++) await routeAuth(request(), walk(limiter));
    time.advance(20_000);
    const result = await routeAuth(request(), walk(limiter));

    expect(result).toBeInstanceOf(Response);
    const response = result as Response;
    expect(response.status).toBe(429);
    expect(response.headers.get('retry-after')).toBe('40');
    expect(response.headers.get('ratelimit-limit')).toBe('3');
    expect(response.headers.get('ratelimit-remaining')).toBe('0');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toMatchObject({ ok: false, code: 'rate_limited' });
  });

  test('never throttles streaming or cancelling an existing session', async () => {
    const limiter = createRateLimiter({ rules: rules({ 'ip-per-minute': 1 }), now: clock().now });
    const headers = { 'x-real-ip': '203.0.113.7' };
    await routeAuth(post('/eve/v1/session', headers), walk(limiter));

    const cancel = await routeAuth(post('/eve/v1/session/ses_1/cancel', headers), walk(limiter));
    const stream = await routeAuth(
      new Request(`${ORIGIN}/eve/v1/session/ses_1/stream`, { headers }),
      walk(limiter)
    );

    expect(cancel).not.toBeInstanceOf(Response);
    expect(stream).not.toBeInstanceOf(Response);
  });
});
