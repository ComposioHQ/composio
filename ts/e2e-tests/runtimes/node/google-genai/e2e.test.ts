/**
 * @composio/google with @google/genai against the live Composio API and a real
 * Gemini model. The fixture runs the manual tool loop (generateContent, then
 * executeToolCall, then a functionResponse back to the model) twice: once with
 * HACKERNEWS_GET_USER executed for a user ID, once with the meta tools of a
 * Hacker News session executed for that session. Hacker News needs no
 * connected account.
 *
 * Requires COMPOSIO_API_KEY and GEMINI_API_KEY.
 */
import { e2e, type E2ETestResultWithSetup } from '@e2e-tests/utils';
import { describe, it, expect, beforeAll } from 'bun:test';

declare module 'bun' {
  interface Env {
    COMPOSIO_API_KEY: string;
    GEMINI_API_KEY: string;
  }
}

type Run = {
  calls: { name: string; args: unknown }[];
  responses: {
    name: string;
    successful: unknown;
    error: unknown;
    results: { slug: unknown; successful: boolean; payloadBytes: number }[];
  }[];
  text: string;
};

const line = <T>(stdout: string, label: string): T => {
  const found = stdout.split('\n').find(entry => entry.startsWith(`${label} `));
  if (!found) throw new Error(`${label} missing from fixture output`);
  return JSON.parse(found.slice(label.length + 1)) as T;
};

const RUNS = [
  {
    label: 'DIRECT',
    title: 'HACKERNEWS_GET_USER from composio.tools.get, executed for a user ID',
    calls: 'HACKERNEWS_GET_USER',
  },
  {
    label: 'SESSION',
    title: 'session.tools() of a Hacker News session, executed for the session',
    calls: 'COMPOSIO_MULTI_EXECUTE_TOOL',
  },
] as const;

e2e(import.meta.url, {
  versions: { node: ['current'] },
  usesFixtures: true,
  env: {
    COMPOSIO_API_KEY: Bun.env.COMPOSIO_API_KEY,
    GEMINI_API_KEY: Bun.env.GEMINI_API_KEY,
  },
  defineTests: ({ runFixture }) => {
    let result: E2ETestResultWithSetup;

    beforeAll(async () => {
      result = await runFixture({
        filename: 'index.mjs',
        // `install:google` packs and installs the provider tarball, which reifies
        // the full fixture dependency tree, so no separate `npm install` is needed.
        setup: 'npm run install:google && npm run typecheck',
      });
    }, 600_000);

    describe('setup', () => {
      it('installs and typechecks successfully', () => {
        expect(result.setup.exitCode).toBe(0);
        expect(result.setup.stdout).toContain('google genai typecheck passed');
      });
    });

    it('exits successfully', () => {
      expect(result.exitCode).toBe(0);
    });

    for (const run of RUNS) {
      describe(run.title, () => {
        it(`calls ${run.calls}`, () => {
          const { calls } = line<Run>(result.stdout, run.label);
          expect(calls.map(call => call.name)).toContain(run.calls);
        });

        it('gets a successful response for every tool call', () => {
          const { calls, responses } = line<Run>(result.stdout, run.label);
          expect(responses).toHaveLength(calls.length);
          for (const response of responses) {
            expect(response).toMatchObject({ successful: true });
          }
        });

        it('gets data back from a Hacker News tool', () => {
          const results = line<Run>(result.stdout, run.label).responses.flatMap(
            response => response.results
          );
          // An empty batch, an unrelated tool, or an empty response would also report
          // success. pg's profile is about 50 bytes; {} and null are 2 and 4.
          expect(
            results.some(
              item =>
                typeof item.slug === 'string' &&
                item.slug.startsWith('HACKERNEWS_') &&
                item.successful &&
                item.payloadBytes > 20
            )
          ).toBe(true);
        });

        it('replies with text', () => {
          expect(line<Run>(result.stdout, run.label).text.trim()).not.toBe('');
        });
      });
    }
  },
});
