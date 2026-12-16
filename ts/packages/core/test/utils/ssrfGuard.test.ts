import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { isBlockedIp, assertSafeFetchTarget, ssrfSafeFetch } from '../../src/utils/ssrfGuard.node';
import { ComposioBlockedInternalUrlError } from '../../src/errors/SsrfErrors';

vi.mock('node:dns/promises', () => ({
  lookup: vi.fn(),
}));

vi.mock('../../src/utils/pinnedDispatcher.node', () => ({
  createPinnedDispatcher: vi.fn(() => Promise.resolve({ close: () => Promise.resolve() })),
  hasCustomGlobalDispatcher: vi.fn(() => false),
  pinnedHttpFetch: vi.fn(),
}));

import {
  createPinnedDispatcher,
  hasCustomGlobalDispatcher,
  pinnedHttpFetch,
} from '../../src/utils/pinnedDispatcher.node';

const mockCreatePinnedDispatcher = vi.mocked(createPinnedDispatcher);
const mockHasCustomGlobalDispatcher = vi.mocked(hasCustomGlobalDispatcher);
const mockPinnedHttpFetch = vi.mocked(pinnedHttpFetch);

// eslint-disable-next-line no-restricted-imports
import { lookup } from 'node:dns/promises';

const mockLookup = vi.mocked(lookup);
const resolvesTo = (...addresses: string[]) =>
  mockLookup.mockResolvedValue(
    addresses.map(address => ({ address, family: address.includes(':') ? 6 : 4 })) as never
  );

describe('isBlockedIp', () => {
  it('blocks IPv4 loopback, private, and link-local ranges', () => {
    for (const ip of [
      '127.0.0.1',
      '127.1.2.3',
      '10.0.0.5',
      '172.16.0.1',
      '172.31.255.255',
      '192.168.1.1',
      '169.254.169.254', // cloud metadata
      '100.64.0.1', // CGNAT
      '0.0.0.0',
      '224.0.0.1', // multicast
      '233.252.0.1', // MCAST-TEST-NET
      '192.88.99.1', // 6to4 relay anycast (deprecated)
      '168.63.129.16', // Azure WireServer
    ]) {
      expect(isBlockedIp(ip), ip).toBe(true);
    }
  });

  it('allows public IPv4 addresses', () => {
    for (const ip of [
      '8.8.8.8',
      '1.1.1.1',
      '93.184.216.34',
      '172.15.0.1',
      '172.32.0.1',
      '223.255.255.255',
      '192.88.100.1',
      // Neighbours of the Azure WireServer /32, so the entry does not overreach.
      '168.63.129.15',
      '168.63.129.17',
    ]) {
      expect(isBlockedIp(ip), ip).toBe(false);
    }
  });

  it('blocks IPv6 loopback, ULA, link-local, and mapped/compat internal addresses', () => {
    for (const ip of [
      '::1',
      '::',
      'fc00::1',
      'fd12:3456::1',
      'fe80::1',
      '::ffff:127.0.0.1',
      '::ffff:169.254.169.254',
      // IPv4-compatible ::/96 (deprecated) — the bypass Bugbot flagged
      '::127.0.0.1',
      '::169.254.169.254',
      '::10.0.0.1',
      // ...and their normalized hex forms (what dns.lookup / URL parsing yield)
      '::7f00:1', // ::127.0.0.1
      '::a9fe:a9fe', // ::169.254.169.254
      // Azure WireServer 168.63.129.16 in its embedded forms
      '::ffff:168.63.129.16',
      '::ffff:a83f:8110',
      '::168.63.129.16',
      '::a83f:8110',
      '64:ff9b::a83f:8110',
    ]) {
      expect(isBlockedIp(ip), ip).toBe(true);
    }
  });

  it('blocks the transition ranges that carry an arbitrary IPv4 address', () => {
    // A public-looking literal that still names internal space. The Python
    // guard rejects all of these through `ipaddress.is_global`.
    for (const ip of [
      '2002:7f00:1::', // 6to4 for 127.0.0.1
      '2002:c0a8:1::', // 6to4 for 192.168.0.1
      '2002:8080:8080::', // 6to4 for a public address — the range goes as a whole
      '2001::7f00:1', // Teredo 2001::/32
      '2001:2::1', // benchmarking
      '2001:10::1', // ORCHID
      '2001:db8::1', // documentation
      '64:ff9b:1::7f00:1', // local-use NAT64 for 127.0.0.1
      '100::1', // discard-only
      'fec0::1', // site-local (deprecated)
    ]) {
      expect(isBlockedIp(ip), ip).toBe(true);
    }
  });

  it('allows public IPv6 and public IPv4-mapped/compat addresses', () => {
    for (const ip of [
      '2606:4700:4700::1111',
      '::ffff:8.8.8.8',
      '::8.8.8.8',
      '::808:808',
      // Neighbours of the ranges above, so the list does not overreach.
      '2001:4860:4860::8888',
      '2a00:1450:4001:80f::200e',
    ]) {
      expect(isBlockedIp(ip), ip).toBe(false);
    }
  });

  it('fails closed for non-IP strings', () => {
    expect(isBlockedIp('not-an-ip')).toBe(true);

    // Encoded forms of 168.63.129.16 are not valid literals for `isIP`; they are
    // refused here, and a hostname spelled this way reaches the guard through
    // `lookup`, which returns the canonical address checked above.
    for (const encoded of ['2822734096', '0xa83f8110', '0250.0077.0201.0020']) {
      expect(isBlockedIp(encoded), encoded).toBe(true);
    }

    expect(isBlockedIp('')).toBe(true);
  });
});

describe('assertSafeFetchTarget', () => {
  beforeEach(() => mockLookup.mockReset());

  it('rejects non-http(s) schemes', async () => {
    await expect(assertSafeFetchTarget('file:///etc/passwd')).rejects.toBeInstanceOf(
      ComposioBlockedInternalUrlError
    );
    await expect(assertSafeFetchTarget('ftp://example.com/x')).rejects.toBeInstanceOf(
      ComposioBlockedInternalUrlError
    );
  });

  it('rejects a host that resolves to an internal address', async () => {
    resolvesTo('169.254.169.254');
    await expect(assertSafeFetchTarget('http://metadata.internal/latest')).rejects.toBeInstanceOf(
      ComposioBlockedInternalUrlError
    );
  });

  it('rejects a host that resolves to the Azure WireServer address', async () => {
    resolvesTo('168.63.129.16');

    await expect(assertSafeFetchTarget('http://wireserver.example/machine')).rejects.toBeInstanceOf(
      ComposioBlockedInternalUrlError
    );
  });

  it.each(['2822734096', '0xa83f8110', '0250.0077.0201.0020', '[::ffff:a83f:8110]'])(
    'canonicalizes the encoded Azure WireServer host %s before resolving it',
    async host => {
      resolvesTo('168.63.129.16');

      await expect(assertSafeFetchTarget(`http://${host}/machine`)).rejects.toBeInstanceOf(
        ComposioBlockedInternalUrlError
      );
      // The URL parser rewrites every spelling, so the resolver only sees a
      // canonical literal.
      expect(mockLookup.mock.calls[0]?.[0]).toMatch(/^(168\.63\.129\.16|::ffff:a83f:8110)$/);
    }
  );

  it('rejects when ANY resolved address is internal (DNS pinning bypass)', async () => {
    resolvesTo('93.184.216.34', '127.0.0.1');
    await expect(assertSafeFetchTarget('http://evil.example/x')).rejects.toBeInstanceOf(
      ComposioBlockedInternalUrlError
    );
  });

  it('allows a host that resolves only to public addresses, returning the address to connect to', async () => {
    resolvesTo('93.184.216.34');
    await expect(assertSafeFetchTarget('https://example.com/file.pdf')).resolves.toEqual([
      '93.184.216.34',
    ]);
  });

  it('blocks an IPv6 literal loopback host', async () => {
    resolvesTo('::1');
    await expect(assertSafeFetchTarget('http://[::1]:8080/x')).rejects.toBeInstanceOf(
      ComposioBlockedInternalUrlError
    );
  });
});

describe('ssrfSafeFetch', () => {
  const mockFetch = vi.fn();

  beforeEach(() => {
    mockLookup.mockReset();
    mockFetch.mockReset();
    mockCreatePinnedDispatcher.mockClear();
    mockHasCustomGlobalDispatcher.mockReturnValue(false);
    mockPinnedHttpFetch.mockReset();
    // Deterministic even on machines that carry the runtime env-proxy opt-in.
    vi.stubEnv('NODE_USE_ENV_PROXY', '');
    vi.stubGlobal('fetch', mockFetch);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('connects to the address it validated, rather than resolving the host again', async () => {
    resolvesTo('93.184.216.34');
    mockFetch.mockResolvedValue(new Response('data', { status: 200 }));

    await ssrfSafeFetch('https://example.com/file.pdf');

    // Without this the host is resolved twice — once to validate, once to
    // connect — and a short-TTL record can answer those two lookups
    // differently (DNS rebinding, issue #4151).
    expect(mockCreatePinnedDispatcher).toHaveBeenCalledWith(['93.184.216.34']);
    expect(mockFetch.mock.calls[0][1].dispatcher).toBeDefined();
  });

  it("re-pins each redirect hop to that hop's own validated address", async () => {
    mockLookup
      .mockResolvedValueOnce([{ address: '93.184.216.34', family: 4 }] as never)
      .mockResolvedValueOnce([{ address: '151.101.1.140', family: 4 }] as never);
    mockFetch
      .mockResolvedValueOnce(
        new Response(null, { status: 302, headers: { location: 'https://cdn.example.com/f' } })
      )
      .mockResolvedValueOnce(new Response('data', { status: 200 }));

    await ssrfSafeFetch('https://example.com/file.pdf');

    expect(mockCreatePinnedDispatcher.mock.calls).toEqual([
      [['93.184.216.34']],
      [['151.101.1.140']],
    ]);
  });

  it('respects a caller-supplied dispatcher instead of pinning', async () => {
    resolvesTo('93.184.216.34');
    mockFetch.mockResolvedValue(new Response('data', { status: 200 }));
    const callerDispatcher = { close: () => Promise.resolve() };

    await ssrfSafeFetch('https://example.com/file.pdf', {
      dispatcher: callerDispatcher,
    } as RequestInit);

    // An explicit dispatcher is a routing choice by the caller (e.g. a proxy);
    // overriding it would dial the validated origin instead of that route.
    expect(mockCreatePinnedDispatcher).not.toHaveBeenCalled();
    expect(mockFetch.mock.calls[0][1].dispatcher).toBe(callerDispatcher);
  });

  it('does not pin when a non-stock global dispatcher is configured', async () => {
    resolvesTo('93.184.216.34');
    mockFetch.mockResolvedValue(new Response('data', { status: 200 }));
    mockHasCustomGlobalDispatcher.mockReturnValue(true);

    await ssrfSafeFetch('https://example.com/file.pdf');

    // The configured route (a ProxyAgent and friends) resolves the hostname
    // itself; fetch falls back to it when no dispatcher is passed.
    expect(mockCreatePinnedDispatcher).not.toHaveBeenCalled();
    expect(mockFetch.mock.calls[0][1].dispatcher).toBeUndefined();
  });

  it('does not pin while the runtime env-proxy mode is active', async () => {
    resolvesTo('93.184.216.34');
    mockFetch.mockResolvedValue(new Response('data', { status: 200 }));
    vi.stubEnv('NODE_USE_ENV_PROXY', '1');
    vi.stubEnv('HTTPS_PROXY', 'http://proxy.example:3128');

    await ssrfSafeFetch('https://example.com/file.pdf');

    expect(mockCreatePinnedDispatcher).not.toHaveBeenCalled();
    expect(mockFetch.mock.calls[0][1].dispatcher).toBeUndefined();
  });

  it('pins again when NO_PROXY=* bypasses every host', async () => {
    resolvesTo('93.184.216.34');
    mockFetch.mockResolvedValue(new Response('data', { status: 200 }));
    vi.stubEnv('NODE_USE_ENV_PROXY', '1');
    vi.stubEnv('HTTPS_PROXY', 'http://proxy.example:3128');
    vi.stubEnv('NO_PROXY', '*');

    await ssrfSafeFetch('https://example.com/file.pdf');

    expect(mockCreatePinnedDispatcher).toHaveBeenCalledWith(['93.184.216.34']);
  });

  it('keeps Bun fetch on an explicitly configured environment proxy', async () => {
    resolvesTo('93.184.216.34');
    mockFetch.mockResolvedValue(new Response('data', { status: 200 }));
    vi.stubEnv('HTTPS_PROXY', 'http://proxy.example:3128');
    vi.stubEnv('NO_PROXY', '');
    const bunDescriptor = Object.getOwnPropertyDescriptor(process.versions, 'bun');

    Object.defineProperty(process.versions, 'bun', {
      configurable: true,
      value: '1.4.0',
    });

    try {
      await ssrfSafeFetch('https://example.com/file.pdf');
    } finally {
      if (bunDescriptor) {
        Object.defineProperty(process.versions, 'bun', bunDescriptor);
      } else {
        delete (process.versions as NodeJS.ProcessVersions & { bun?: string }).bun;
      }
    }

    expect(mockPinnedHttpFetch).not.toHaveBeenCalled();
    expect(mockFetch).toHaveBeenCalledWith(
      'https://example.com/file.pdf',
      expect.objectContaining({ redirect: 'manual' })
    );
  });

  it('fails closed in strict mode when a caller dispatcher prevents pinning', async () => {
    resolvesTo('93.184.216.34');

    await expect(
      ssrfSafeFetch('https://example.com/file.pdf', { dispatcher: {} } as RequestInit, {
        requirePinnedConnection: true,
      })
    ).rejects.toBeInstanceOf(ComposioBlockedInternalUrlError);

    expect(mockCreatePinnedDispatcher).not.toHaveBeenCalled();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('fails closed in strict mode when a custom global dispatcher prevents pinning', async () => {
    resolvesTo('93.184.216.34');
    mockHasCustomGlobalDispatcher.mockReturnValue(true);

    await expect(
      ssrfSafeFetch('https://example.com/file.pdf', {}, { requirePinnedConnection: true })
    ).rejects.toBeInstanceOf(ComposioBlockedInternalUrlError);

    expect(mockCreatePinnedDispatcher).not.toHaveBeenCalled();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('fails closed in strict mode when Bun would use an environment proxy', async () => {
    resolvesTo('93.184.216.34');
    vi.stubEnv('HTTPS_PROXY', 'http://proxy.example:3128');
    vi.stubEnv('NO_PROXY', '');
    const bunDescriptor = Object.getOwnPropertyDescriptor(process.versions, 'bun');

    Object.defineProperty(process.versions, 'bun', {
      configurable: true,
      value: '1.4.0',
    });

    try {
      await expect(
        ssrfSafeFetch('https://example.com/file.pdf', {}, { requirePinnedConnection: true })
      ).rejects.toBeInstanceOf(ComposioBlockedInternalUrlError);
    } finally {
      if (bunDescriptor) {
        Object.defineProperty(process.versions, 'bun', bunDescriptor);
      } else {
        delete (process.versions as NodeJS.ProcessVersions & { bun?: string }).bun;
      }
    }

    expect(mockPinnedHttpFetch).not.toHaveBeenCalled();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('applies strict pinning requirements to every redirect hop', async () => {
    mockLookup
      .mockResolvedValueOnce([{ address: '93.184.216.34', family: 4 }] as never)
      .mockResolvedValueOnce([{ address: '151.101.1.140', family: 4 }] as never);
    mockFetch.mockResolvedValueOnce(
      new Response(null, {
        status: 302,
        headers: { location: 'https://cdn.example.com/file.pdf' },
      })
    );
    vi.stubEnv('NODE_USE_ENV_PROXY', '1');
    vi.stubEnv('HTTP_PROXY', '');
    vi.stubEnv('HTTPS_PROXY', 'http://proxy.example:3128');
    vi.stubEnv('NO_PROXY', '');

    await expect(
      ssrfSafeFetch('http://example.com/file.pdf', {}, { requirePinnedConnection: true })
    ).rejects.toBeInstanceOf(ComposioBlockedInternalUrlError);

    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockCreatePinnedDispatcher).toHaveBeenCalledTimes(1);
  });

  it('validates and fetches a public URL', async () => {
    resolvesTo('93.184.216.34');
    const ok = new Response('data', { status: 200 });

    mockFetch.mockResolvedValue(ok);

    const res = await ssrfSafeFetch('https://example.com/file.pdf');

    expect(res.status).toBe(200);
    expect(mockFetch).toHaveBeenCalledWith(
      'https://example.com/file.pdf',
      expect.objectContaining({ redirect: 'manual' })
    );
  });

  it('re-validates redirect hops and blocks a redirect into internal space', async () => {
    // First host is public; it 302-redirects to an internal metadata endpoint.
    mockLookup
      .mockResolvedValueOnce([{ address: '93.184.216.34', family: 4 }] as never)
      .mockResolvedValueOnce([{ address: '169.254.169.254', family: 4 }] as never);
    mockFetch.mockResolvedValueOnce(
      new Response(null, {
        status: 302,
        headers: { location: 'http://169.254.169.254/latest/meta-data/' },
      })
    );

    await expect(ssrfSafeFetch('https://public.example/redirect')).rejects.toBeInstanceOf(
      ComposioBlockedInternalUrlError
    );
    // Only the first (public) fetch runs; the internal hop is blocked before fetching.
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('throws after exceeding the redirect budget', async () => {
    resolvesTo('93.184.216.34');
    mockFetch.mockResolvedValue(
      new Response(null, { status: 302, headers: { location: 'https://example.com/again' } })
    );

    await expect(ssrfSafeFetch('https://example.com/start', {}, 2)).rejects.toBeInstanceOf(
      ComposioBlockedInternalUrlError
    );
  });

  it('releases the redirect body before following the hop', async () => {
    resolvesTo('93.184.216.34');
    const fetchCallsWhenReleased: number[] = [];
    const cancel = vi.fn(() => {
      fetchCallsWhenReleased.push(mockFetch.mock.calls.length);
    });
    const redirect = new Response(new ReadableStream({ cancel }), {
      status: 302,
      headers: { location: 'https://example.com/final' },
    });

    mockFetch
      .mockResolvedValueOnce(redirect)
      .mockResolvedValueOnce(new Response('data', { status: 200 }));

    const res = await ssrfSafeFetch('https://example.com/start');

    expect(res.status).toBe(200);
    expect(cancel).toHaveBeenCalledOnce();
    expect(redirect.bodyUsed).toBe(true);
    // Released while following the first hop, not left dangling for the rest of the call.
    expect(fetchCallsWhenReleased).toEqual([1]);
  });

  it('releases every hop body when the redirect budget is exhausted', async () => {
    resolvesTo('93.184.216.34');
    const cancel = vi.fn();

    // A fresh body per hop: cancelling the same stream twice is a no-op the second time.
    mockFetch.mockImplementation(
      async () =>
        new Response(new ReadableStream({ cancel }), {
          status: 302,
          headers: { location: 'https://example.com/again' },
        })
    );

    await expect(ssrfSafeFetch('https://example.com/start', {}, 2)).rejects.toBeInstanceOf(
      ComposioBlockedInternalUrlError
    );
    // maxRedirects = 2 => hops 0, 1, 2 are fetched before the budget throws.
    expect(cancel).toHaveBeenCalledTimes(3);
  });

  // `redirect: 'manual'` means `fetch` never applies its own redirect rules, so
  // the guard applies them: a 303 sends every method to a bodiless result
  // request, 301/302 do that to a POST only, and 307/308 replay both. The
  // Python guard follows the same table in `safe_request`.
  it.each([
    { status: 301, method: 'POST', expected: 'GET', replays: false },
    { status: 301, method: 'PUT', expected: 'PUT', replays: true },
    { status: 302, method: 'POST', expected: 'GET', replays: false },
    { status: 302, method: 'PUT', expected: 'PUT', replays: true },
    { status: 303, method: 'POST', expected: 'GET', replays: false },
    { status: 303, method: 'PUT', expected: 'GET', replays: false },
    { status: 303, method: 'HEAD', expected: 'HEAD', replays: false },
    { status: 307, method: 'POST', expected: 'POST', replays: true },
    { status: 308, method: 'PUT', expected: 'PUT', replays: true },
  ])(
    'sends $method as $expected after a $status',
    async ({ status, method, expected, replays }) => {
      resolvesTo('93.184.216.34');
      mockFetch
        .mockResolvedValueOnce(
          new Response(null, { status, headers: { location: 'https://example.com/result' } })
        )
        .mockResolvedValueOnce(new Response('data', { status: 200 }));

      await ssrfSafeFetch('https://example.com/create', {
        method,
        body: 'payload',
        headers: { 'Content-Type': 'application/octet-stream', 'X-Test': 'kept' },
      });

      const [url, init] = mockFetch.mock.calls[1];

      expect(url).toBe('https://example.com/result');
      expect(init.method).toBe(expected);
      expect(init.body).toBe(replays ? 'payload' : undefined);
      expect(new Headers(init.headers).get('content-type')).toBe(
        replays ? 'application/octet-stream' : null
      );
      // Only the headers that describe the body go with it.
      expect(new Headers(init.headers).get('x-test')).toBe('kept');
    }
  );

  it('keeps the downgrade across later hops', async () => {
    resolvesTo('93.184.216.34');
    mockFetch
      .mockResolvedValueOnce(
        new Response(null, { status: 303, headers: { location: 'https://example.com/result' } })
      )
      .mockResolvedValueOnce(
        new Response(null, { status: 307, headers: { location: 'https://example.com/final' } })
      )
      .mockResolvedValueOnce(new Response('data', { status: 200 }));

    await ssrfSafeFetch('https://example.com/create', { method: 'POST', body: 'payload' });

    // A 307 replays whatever the request is *now*, not what it started as.
    expect(mockFetch.mock.calls[2][1].method).toBe('GET');
    expect(mockFetch.mock.calls[2][1].body).toBeUndefined();
  });

  // A credential header is addressed to the origin the caller named, so a hop
  // that leaves that origin must not carry it: `redirect: 'manual'` means
  // `fetch` never strips it for us. The Python guard applies the same rule.
  const credentialed = {
    Authorization: 'Bearer token',
    'Proxy-Authorization': 'Basic cHJveHk=',
    Cookie: 'session=abc',
    'X-Test': 'kept',
  };

  it.each([
    { location: 'https://other.example.com/elsewhere', differs: 'host' },
    { location: 'http://example.com/elsewhere', differs: 'scheme' },
    { location: 'https://example.com:8443/elsewhere', differs: 'port' },
  ])('drops credential headers on a redirect to a different $differs', async ({ location }) => {
    resolvesTo('93.184.216.34');
    mockFetch
      .mockResolvedValueOnce(new Response(null, { status: 307, headers: { location } }))
      .mockResolvedValueOnce(new Response('data', { status: 200 }));

    await ssrfSafeFetch('https://example.com/download', { headers: credentialed });

    const [url, init] = mockFetch.mock.calls[1];

    expect(url).toBe(location);
    const headers = new Headers(init.headers);

    expect(headers.get('authorization')).toBeNull();
    expect(headers.get('proxy-authorization')).toBeNull();
    expect(headers.get('cookie')).toBeNull();
    expect(headers.get('x-test')).toBe('kept');
  });

  it('keeps credential headers on a same-origin redirect', async () => {
    resolvesTo('93.184.216.34');
    mockFetch
      .mockResolvedValueOnce(
        new Response(null, { status: 307, headers: { location: 'https://example.com:443/moved' } })
      )
      .mockResolvedValueOnce(new Response('data', { status: 200 }));

    await ssrfSafeFetch('https://example.com/download', { headers: credentialed });

    const headers = new Headers(mockFetch.mock.calls[1][1].headers);

    expect(headers.get('authorization')).toBe('Bearer token');
    expect(headers.get('proxy-authorization')).toBe('Basic cHJveHk=');
    expect(headers.get('cookie')).toBe('session=abc');
    expect(headers.get('x-test')).toBe('kept');
  });

  it('drops credential headers together with the body on a cross-origin 303', async () => {
    resolvesTo('93.184.216.34');
    mockFetch
      .mockResolvedValueOnce(
        new Response(null, {
          status: 303,
          headers: { location: 'https://other.example.com/result' },
        })
      )
      .mockResolvedValueOnce(new Response('data', { status: 200 }));

    await ssrfSafeFetch('https://example.com/create', {
      method: 'POST',
      body: 'payload',
      headers: { ...credentialed, 'Content-Type': 'application/octet-stream' },
    });

    const init = mockFetch.mock.calls[1][1];

    expect(init.method).toBe('GET');
    expect(init.body).toBeUndefined();
    const headers = new Headers(init.headers);

    expect(headers.get('content-type')).toBeNull();
    expect(headers.get('authorization')).toBeNull();
    expect(headers.get('x-test')).toBe('kept');
  });

  it.each([300, 304, 305, 306])(
    'returns a %i without following its location',
    async (status: number) => {
      resolvesTo('93.184.216.34');
      // Only 301/302/303/307/308 are redirects to follow; a `location` on any
      // other 3xx does not make it one.
      mockFetch.mockResolvedValue(
        new Response(null, { status, headers: { location: 'https://example.com/elsewhere' } })
      );

      const res = await ssrfSafeFetch('https://example.com/file.pdf');

      expect(res.status).toBe(status);
      expect(mockFetch).toHaveBeenCalledTimes(1);
    }
  );
});
