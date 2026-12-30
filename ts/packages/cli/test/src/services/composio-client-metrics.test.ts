import { afterAll, describe, expect, it } from 'bun:test';
import { makeClientMetricsCollector } from 'src/services/composio-client-metrics';

// The configured backend redirects every request to another origin, which records what reached it.
const elsewhere: Array<Headers> = [];
const otherOrigin = Bun.serve({
  port: 0,
  fetch: request => {
    elsewhere.push(request.headers);
    return new Response('{}');
  },
});
const backend = Bun.serve({
  port: 0,
  fetch: () => Response.redirect(`${otherOrigin.url.origin}/api/v3/cli/get-session`, 302),
});

afterAll(() => {
  void backend.stop(true);
  void otherOrigin.stop(true);
});

describe('makeClientMetricsCollector fetch', () => {
  it.each([
    ['without agent session headers', {}],
    ['with agent session headers', { 'x-cli-agent-session-id': 'session-1' }],
  ])('never follows a redirect with the login verifier, %s', async (_, agentHeaders) => {
    elsewhere.length = 0;
    const { fetch } = makeClientMetricsCollector();
    const request = fetch(`${backend.url.origin}/api/v3/cli/get-session?id=1`, {
      headers: { ...agentHeaders, 'x-cli-session-secret': 'verifier' },
    });

    await expect(request).rejects.toThrow();
    await request.catch(() => undefined);
    expect(elsewhere).toEqual([]);
  });

  it('still follows a redirect without the login verifier', async () => {
    elsewhere.length = 0;
    const { fetch } = makeClientMetricsCollector();
    const response = await fetch(`${backend.url.origin}/api/v3/cli/get-session?id=1`);

    expect(response.status).toBe(200);
    expect(elsewhere).toHaveLength(1);
  });
});
