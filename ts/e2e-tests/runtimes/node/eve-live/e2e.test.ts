/**
 * @composio/eve against the live Composio API and a real Claude model, inside a
 * built eve server. The model finds a Hacker News tool with
 * COMPOSIO_SEARCH_TOOLS and runs it with COMPOSIO_MULTI_EXECUTE_TOOL, so the
 * provider's tool wrapping, argument normalization, and execution reach the
 * real backend. Hacker News needs no connected account.
 *
 * Requires COMPOSIO_API_KEY and ANTHROPIC_API_KEY.
 */
import { e2e, type E2ETestResult } from '@e2e-tests/utils';
import { describe, it, expect, beforeAll } from 'bun:test';

declare module 'bun' {
  interface Env {
    COMPOSIO_API_KEY: string;
    ANTHROPIC_API_KEY: string;
  }
}

type Call = {
  slug: string;
  successful: boolean;
  error: string | null;
  requestedTools: unknown[];
  results: { slug: unknown; successful: boolean; payloadBytes: number }[];
};

const line = <T>(stdout: string, label: string): T => {
  const found = stdout.split('\n').find(entry => entry.startsWith(`${label} `));

  if (!found) throw new Error(`${label} missing from fixture output`);

  return JSON.parse(found.slice(label.length + 1)) as T;
};

e2e(import.meta.url, {
  versions: { node: ['current'] },
  usesFixtures: true,
  env: {
    COMPOSIO_API_KEY: Bun.env.COMPOSIO_API_KEY,
    ANTHROPIC_API_KEY: Bun.env.ANTHROPIC_API_KEY,
  },
  defineTests: ({ runFixture }) => {
    let result: E2ETestResult;

    beforeAll(async () => {
      result = await runFixture({ filename: 'live.mjs' });
    }, 300_000);

    describe('@composio/eve with the live Composio API', () => {
      it('exits successfully', () => {
        expect(result.exitCode).toBe(0);
      });

      it('completes the turn', () => {
        expect(line<{ status: string }>(result.stdout, 'TURN').status).toBe('completed');
      });

      it('searches through COMPOSIO_SEARCH_TOOLS', () => {
        const calls = line<Call[]>(result.stdout, 'CALLS');

        expect(calls).toContainEqual(
          expect.objectContaining({ slug: 'COMPOSIO_SEARCH_TOOLS', successful: true })
        );
      });

      it('runs a Hacker News tool through COMPOSIO_MULTI_EXECUTE_TOOL and gets data back', () => {
        const ran = line<Call[]>(result.stdout, 'CALLS')
          .filter(call => call.slug === 'COMPOSIO_MULTI_EXECUTE_TOOL')
          .flatMap(call => call.results);

        // An empty batch, an unrelated tool, or an empty response would also report success.
        expect(
          ran.some(
            item =>
              typeof item.slug === 'string' &&
              item.slug.startsWith('HACKERNEWS_') &&
              item.successful &&
              item.payloadBytes > 100
          )
        ).toBe(true);
      });

      it('replies with text', () => {
        expect(line<{ reply?: string }>(result.stdout, 'TURN').reply?.trim()).toBeTruthy();
      });
    });
  },
});
