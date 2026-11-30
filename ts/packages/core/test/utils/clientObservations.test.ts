import { APIConnectionError, APIError } from '@composio/client';
import { describe, expect, it } from 'vitest';
import { ComposioError } from '../../src/errors/ComposioError';
import {
  CLIENT_OBSERVATIONS_HEADER,
  ClientObservations,
  clientObservationsEnabled,
  createObservingFetch,
  normalizeRoute,
  observeLocalFailures,
} from '../../src/utils/clientObservations';

const API = 'https://backend.composio.test';
const SECRET = 'sk-live-0123456789abcdef';

/** A buffer on a clock the test moves by hand. */
const manualClock = () => {
  const clock = { now: 1_000 };
  return { clock, observations: new ClientObservations(() => clock.now) };
};

type Header = { v: number; dropped: number; observations: Array<Record<string, unknown>> };
const parse = (value: string | undefined): Header => {
  expect(value).toBeDefined();
  return JSON.parse(value ?? '');
};

const recordOk = (observations: ClientObservations, path: string) =>
  observations.recordRequest({
    method: 'get',
    url: new URL(path, API),
    startedAt: observations.now(),
    outcome: 'ok',
    httpStatus: 200,
  });

describe('normalizeRoute', () => {
  it.each([
    ['/api/v3/connected_accounts/ca_8xYz', '/api/v3/connected_accounts/:id'],
    ['/api/v3/tools/execute/GMAIL_SEND_EMAIL', '/api/v3/tools/execute/:id'],
    ['/api/v3.1/tools', '/api/v3.1/tools'],
    ['/api/v10/trigger-instances/manage', '/api/v10/trigger-instances/manage'],
    ['/api/v3/auth_configs/ac_123', '/api/v3/auth_configs/:id'],
    ['/api/v3/files/user@example.com', '/api/v3/files/:id'],
    ['/api/v3/Tools', '/api/v3/:id'],
    ['/api/v3/connected_accounts/ca%20x', '/api/v3/connected_accounts/:id'],
    [`/api/${'a'.repeat(40)}`, `/api/${'a'.repeat(40)}`],
    [`/api/${'a'.repeat(41)}`, '/api/:id'],
    ['/api/v3.1.2/x', '/api/:id/x'],
    ['//api//v3/', '/api/v3'],
    ['/', '/'],
    ['', '/'],
  ])('%s -> %s', (pathname, route) => {
    expect(normalizeRoute(pathname)).toBe(route);
  });
});

describe('clientObservationsEnabled', () => {
  const env =
    (values: Record<string, string>) =>
    (name: string): string | undefined =>
      values[name];

  it('is on by default', () => {
    expect(clientObservationsEnabled(undefined, env({}))).toBe(true);
    expect(clientObservationsEnabled(true, env({}))).toBe(true);
  });

  it('is off with allowTracking: false', () => {
    expect(clientObservationsEnabled(false, env({}))).toBe(false);
  });

  it.each(['COMPOSIO_DISABLE_TELEMETRY', 'DO_NOT_TRACK', 'TELEMETRY_DISABLED'])(
    'is off when %s is truthy',
    name => {
      for (const value of ['1', 'true', 'TRUE', 'yes', ' Yes ']) {
        expect(clientObservationsEnabled(undefined, env({ [name]: value }))).toBe(false);
      }
      for (const value of ['0', 'false', 'no', '']) {
        expect(clientObservationsEnabled(undefined, env({ [name]: value }))).toBe(true);
      }
    }
  );
});

describe('ClientObservations buffer', () => {
  it('returns nothing when empty', () => {
    expect(new ClientObservations().takeHeader()).toBeUndefined();
  });

  it('reports age and duration in whole milliseconds', () => {
    const { clock, observations } = manualClock();
    const startedAt = clock.now;
    clock.now += 812.4;
    observations.recordRequest({
      method: 'post',
      url: new URL('/api/v3/tools/execute/GMAIL_SEND_EMAIL?user_id=u1', API),
      startedAt,
      outcome: 'ok',
      httpStatus: 200,
      requestId: 'req_123',
    });
    clock.now += 1_500;

    expect(parse(observations.takeHeader())).toEqual({
      v: 1,
      dropped: 0,
      observations: [
        {
          kind: 'request',
          method: 'POST',
          route: '/api/v3/tools/execute/:id',
          request_id: 'req_123',
          duration_ms: 812,
          outcome: 'ok',
          http_status: 200,
          attempts: 1,
          age_ms: 1_500,
        },
      ],
    });
    expect(observations.takeHeader()).toBeUndefined();
  });

  it('omits a request id that is not a plain token', () => {
    const { observations } = manualClock();
    observations.recordRequest({
      method: 'GET',
      url: new URL('/api/v3/tools', API),
      startedAt: observations.now(),
      outcome: 'ok',
      requestId: 'id with "quotes"',
    });
    expect(parse(observations.takeHeader()).observations[0]).not.toHaveProperty('request_id');
  });

  it('keeps the newest 50 and counts the dropped ones once', () => {
    const { observations } = manualClock();
    for (let index = 0; index < 55; index++)
      recordOk(observations, `/api/v3/n${'x'.repeat(index % 3)}/${index}`);

    const first = parse(observations.takeHeader());
    expect(first.dropped).toBe(5);
    expect(first.observations).toHaveLength(10);

    const rest: Header[] = [];
    for (
      let value = observations.takeHeader();
      value !== undefined;
      value = observations.takeHeader()
    ) {
      rest.push(parse(value));
    }
    expect(rest).toHaveLength(4);
    expect(rest.every(header => header.dropped === 0)).toBe(true);
    expect(
      first.observations.length + rest.reduce((sum, h) => sum + h.observations.length, 0)
    ).toBe(50);
  });

  it('sends at most 10 observations per header, oldest first', () => {
    const { observations } = manualClock();
    for (let index = 0; index < 12; index++) {
      observations.recordRequest({
        method: 'GET',
        url: new URL('/api/v3/tools', API),
        startedAt: observations.now() - index,
        outcome: 'ok',
      });
    }
    const first = parse(observations.takeHeader());
    expect(first.observations.map(entry => entry.duration_ms)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7, 8, 9,
    ]);
    expect(parse(observations.takeHeader()).observations.map(entry => entry.duration_ms)).toEqual([
      10, 11,
    ]);
  });

  it('splits across requests to stay within 4096 bytes', () => {
    const { observations } = manualClock();
    // Each route segment is kept, so each observation is a little over 1000 bytes.
    const longPath = `/${Array.from({ length: 24 }, () => 'a'.repeat(40)).join('/')}`;
    for (let index = 0; index < 5; index++) recordOk(observations, longPath);

    const sizes: number[] = [];
    const counts: number[] = [];
    for (
      let value = observations.takeHeader();
      value !== undefined;
      value = observations.takeHeader()
    ) {
      sizes.push(value.length);
      counts.push(parse(value).observations.length);
    }
    expect(counts).toEqual([3, 2]);
    expect(Math.max(...sizes)).toBeLessThanOrEqual(4096);
  });

  it('drops an observation too large for any header instead of blocking the queue', () => {
    const { observations } = manualClock();
    recordOk(observations, `/${Array.from({ length: 120 }, () => 'a'.repeat(40)).join('/')}`);
    recordOk(observations, '/api/v3/tools');

    const header = parse(observations.takeHeader());
    expect(header.dropped).toBe(1);
    expect(header.observations.map(entry => entry.route)).toEqual(['/api/v3/tools']);
  });

  it('serializes ASCII only', () => {
    const { observations } = manualClock();
    recordOk(observations, '/api/v3/files/r\u00e9sum\u00e9.pdf');
    expect(observations.takeHeader()).toMatch(/^[\x20-\x7e]+$/);
  });
});

describe('createObservingFetch', () => {
  const respond =
    (response: () => Response) =>
    async (_input: RequestInfo | URL, _init?: RequestInit): Promise<Response> =>
      response();

  const setup = (base: typeof fetch, timeoutMs = 60_000) => {
    const { clock, observations } = manualClock();
    const calls: Array<{ url: string; headers: Headers }> = [];
    const recording: typeof fetch = async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      calls.push({
        url,
        headers: new Headers(
          init?.headers ?? (input instanceof Request ? input.headers : undefined)
        ),
      });
      return base(input, init);
    };
    const observedFetch = createObservingFetch(recording, {
      observations,
      baseURL: `${API}/`,
      timeoutMs: () => timeoutMs,
    });
    return { clock, observations, calls, observedFetch };
  };

  it('attaches the buffered observations to the next API request only', async () => {
    const { calls, observedFetch } = setup(
      respond(() => new Response('{}', { status: 200, headers: { 'x-request-id': 'req_1' } }))
    );

    await observedFetch(`${API}/api/v3/tools/GMAIL_SEND_EMAIL`, {
      method: 'GET',
      headers: { accept: 'application/json' },
    });
    await observedFetch('https://storage.example.com/upload/abc', { method: 'PUT' });
    await observedFetch(`${API}/api/v3/toolkits`, {
      method: 'GET',
      headers: { accept: 'application/json' },
    });

    expect(calls[0].headers.has(CLIENT_OBSERVATIONS_HEADER)).toBe(false);
    expect(calls[1].headers.has(CLIENT_OBSERVATIONS_HEADER)).toBe(false);
    expect(calls[2].headers.get('accept')).toBe('application/json');
    const header = parse(calls[2].headers.get(CLIENT_OBSERVATIONS_HEADER) ?? undefined);
    // The storage request is neither carried nor recorded.
    expect(header.observations).toEqual([
      expect.objectContaining({
        kind: 'request',
        method: 'GET',
        route: '/api/v3/tools/:id',
        request_id: 'req_1',
        outcome: 'ok',
        http_status: 200,
        attempts: 1,
      }),
    ]);
  });

  it('keeps the headers of a Request input', async () => {
    const { calls, observations, observedFetch } = setup(respond(() => new Response('{}')));
    recordOk(observations, '/api/v3/tools');

    await observedFetch(new Request(`${API}/api/v3/toolkits`, { headers: { 'x-api-key': 'k' } }));

    expect(calls[0].headers.get('x-api-key')).toBe('k');
    expect(calls[0].headers.has(CLIENT_OBSERVATIONS_HEADER)).toBe(true);
  });

  const outcomeOf = async (
    base: typeof fetch,
    init: RequestInit = {},
    options: { timeoutMs?: number; before?: (clock: { now: number }) => void } = {}
  ) => {
    const { clock, observations, observedFetch } = setup(async (input, requestInit) => {
      options.before?.(clock);
      return base(input, requestInit);
    }, options.timeoutMs);
    await observedFetch(`${API}/api/v3/tools`, init).catch(() => undefined);
    return parse(observations.takeHeader()).observations[0];
  };

  it('classifies a response below 400 as ok', async () => {
    expect(await outcomeOf(respond(() => new Response(null, { status: 302 })))).toMatchObject({
      outcome: 'ok',
      http_status: 302,
    });
  });

  it('classifies a response of 400 or more as http_error', async () => {
    expect(await outcomeOf(respond(() => new Response('{}', { status: 503 })))).toMatchObject({
      outcome: 'http_error',
      http_status: 503,
    });
  });

  it('classifies a failure before any response as network_error', async () => {
    const observation = await outcomeOf(async () => {
      throw new TypeError('fetch failed', { cause: new Error(`connect ECONNRESET ${SECRET}`) });
    });
    expect(observation).toMatchObject({ outcome: 'network_error', error_class: 'TypeError' });
    expect(observation).not.toHaveProperty('http_status');
    expect(JSON.stringify(observation)).not.toContain(SECRET);
  });

  it('classifies a transport timeout as timeout', async () => {
    const observation = await outcomeOf(async () => {
      throw new TypeError('fetch failed', { cause: new Error('Connect Timeout Error') });
    });
    expect(observation).toMatchObject({ outcome: 'timeout' });
  });

  it('classifies an early abort as aborted', async () => {
    const controller = new AbortController();
    const observation = await outcomeOf(
      async () => {
        controller.abort();
        throw new DOMException('This operation was aborted', 'AbortError');
      },
      { signal: controller.signal },
      { timeoutMs: 60_000, before: clock => (clock.now += 10) }
    );
    expect(observation).toMatchObject({ outcome: 'aborted', error_class: 'AbortError' });
  });

  it('classifies an abort at the client timeout as timeout', async () => {
    const controller = new AbortController();
    const observation = await outcomeOf(
      async () => {
        controller.abort();
        throw new DOMException('This operation was aborted', 'AbortError');
      },
      { signal: controller.signal },
      { timeoutMs: 1_000, before: clock => (clock.now += 1_000) }
    );
    expect(observation).toMatchObject({ outcome: 'timeout', duration_ms: 1_000 });
  });
});

describe('observeLocalFailures', () => {
  class Namespace {
    calls = 0;

    async outer(): Promise<void> {
      this.calls++;
      await this.inner();
    }

    async inner(): Promise<void> {
      throw new Error(`invalid token ${SECRET}`);
    }

    async wrapping(): Promise<void> {
      try {
        await this.inner();
      } catch (error) {
        throw new ComposioError(`wrapped: ${SECRET}`, { cause: error });
      }
    }

    async apiFailure(): Promise<void> {
      throw new ComposioError('request failed', {
        cause: new APIError(404, { error: { message: SECRET } }, SECRET, new Headers()),
      });
    }

    async transportFailure(): Promise<void> {
      throw new APIConnectionError({ message: SECRET });
    }

    async primitive(): Promise<void> {
      throw SECRET;
    }

    async badName(): Promise<void> {
      const error = new Error(SECRET);
      error.name = 'not a class name';
      throw error;
    }

    async nameless(): Promise<void> {
      throw Object.assign(Object.create(null), { name: `${SECRET} name`, message: SECRET });
    }

    syncWrap(value: object): object {
      if (!('ok' in value)) throw new RangeError(SECRET);
      return value;
    }
  }

  const setup = (names?: readonly string[]) => {
    const { observations } = manualClock();
    const target = new Namespace();
    observeLocalFailures(target, 'things', observations, names);
    return { target, observations };
  };

  const localObservations = (observations: ClientObservations) => {
    const value = observations.takeHeader();
    if (value === undefined) return [];
    expect(value).not.toContain(SECRET);
    expect(value).not.toContain('invalid token');
    expect(value).not.toContain('stack');
    return parse(value).observations;
  };

  it('records a failure once, under the outermost public call', async () => {
    const { target, observations } = setup();

    await expect(target.outer()).rejects.toThrow(SECRET);

    expect(target.calls).toBe(1);
    expect(localObservations(observations)).toEqual([
      {
        kind: 'local',
        operation: 'things.outer',
        outcome: 'local_error',
        error_class: 'Error',
        duration_ms: 0,
        age_ms: 0,
      },
    ]);
  });

  it('records a wrapped failure once, under the wrapper class', async () => {
    const { target, observations } = setup();

    await expect(target.wrapping()).rejects.toThrow(ComposioError);

    expect(localObservations(observations)).toEqual([
      expect.objectContaining({ operation: 'things.wrapping', error_class: 'ComposioError' }),
    ]);
  });

  it('does not record API or transport errors', async () => {
    const { target, observations } = setup();

    await expect(target.apiFailure()).rejects.toThrow();
    await expect(target.transportFailure()).rejects.toThrow();

    expect(localObservations(observations)).toEqual([]);
  });

  it('ignores thrown values that are not objects', async () => {
    const { target, observations } = setup();
    await expect(target.primitive()).rejects.toBe(SECRET);
    expect(localObservations(observations)).toEqual([]);
  });

  it('falls back to the constructor name, then to unknown', async () => {
    const { target, observations } = setup();
    await expect(target.badName()).rejects.toThrow();
    await expect(target.nameless()).rejects.toBeDefined();
    expect(localObservations(observations)).toEqual([
      expect.objectContaining({ operation: 'things.bad_name', error_class: 'Error' }),
      expect.objectContaining({ operation: 'things.nameless', error_class: 'unknown' }),
    ]);
  });

  it('leaves sync methods alone unless named, and keeps them sync', () => {
    const { target, observations } = setup();
    expect(Object.hasOwn(target, 'syncWrap')).toBe(false);

    observeLocalFailures(target, 'things', observations, ['syncWrap']);
    const value = { ok: true };
    expect(target.syncWrap(value)).toBe(value);
    expect(() => target.syncWrap({})).toThrow(RangeError);
    expect(localObservations(observations)).toEqual([
      expect.objectContaining({ operation: 'things.sync_wrap', error_class: 'RangeError' }),
    ]);
  });

  it('wraps an object once when two SDK instances share it', async () => {
    const { target, observations } = setup();
    const wrapped: unknown = Reflect.get(target, 'outer');
    observeLocalFailures(target, 'things', new ClientObservations());
    expect(Reflect.get(target, 'outer')).toBe(wrapped);

    await expect(target.outer()).rejects.toThrow();
    expect(localObservations(observations)).toHaveLength(1);
  });
});
