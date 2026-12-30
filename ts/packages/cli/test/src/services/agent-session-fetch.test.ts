import { describe, expect, it, vi } from 'bun:test';
import { fetchWithAgentSessionRedirects } from 'src/services/agent-session-fetch';
import { stubGlobal } from 'test/__utils__/test-state';

const BACKEND = 'https://backend.example.test';
const credentials = {
  'x-user-api-key': 'test-key',
  'x-org-id': 'test-org',
  'x-project-id': 'test-project',
};
const session = {
  'x-cli-agent-session-host': 'claude',
  'x-cli-agent-session-id': 'session-1',
  'x-cli-agent-compaction-count': '2',
};

const redirect = (status: number, location: string) =>
  new Response(null, { status, headers: { location } });

describe('fetchWithAgentSessionRedirects', () => {
  it('[Given] a redirect to another origin [Then] only the backend receives the session and credentials', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(redirect(307, '/moved'))
      .mockResolvedValueOnce(redirect(302, 'https://storage.example.test/result'))
      .mockResolvedValueOnce(new Response('{}'));

    stubGlobal('fetch', fetchMock);
    await fetchWithAgentSessionRedirects(`${BACKEND}/api`, {
      method: 'POST',
      headers: { ...credentials, ...session, 'content-type': 'application/json' },
      body: '{}',
    });
    const [sameOrigin, crossOrigin] = fetchMock.mock.calls.slice(1);

    expect(sameOrigin?.[0]).toBe(`${BACKEND}/moved`);
    expect(sameOrigin?.[1]).toMatchObject({ method: 'POST', body: '{}' });
    expect(Object.fromEntries(new Headers(sameOrigin?.[1].headers))).toMatchObject({
      ...credentials,
      ...session,
    });
    expect(crossOrigin?.[0]).toBe('https://storage.example.test/result');
    expect(crossOrigin?.[1]).toMatchObject({ method: 'GET', body: undefined });
    expect(Object.fromEntries(new Headers(crossOrigin?.[1].headers))).toEqual({});
  });
});
