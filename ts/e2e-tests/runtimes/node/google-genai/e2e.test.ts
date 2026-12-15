/**
 * @composio/google with @google/genai against the live Composio API and a real
 * Gemini model. The fixture runs the manual tool loop twice: once with
 * HACKERNEWS_GET_USER executed for a user ID, once with the meta tools of a
 * Hacker News session executed for that session. Each run makes the model call
 * a tool on its first turn, executes its calls with executeToolCall, and sends
 * each result back as a functionResponse until the model replies with text. A
 * fixed HACKERNEWS_GET_USER call through the same executeToolCall checks the
 * returned data, so no assertion depends on the slug or arguments the model
 * picks. Hacker News needs no connected account.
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

type Summary = {
  name: string;
  successful: unknown;
  error: unknown;
  results: { slug: unknown; successful: boolean; error: unknown; payloadBytes: number }[];
};

type Run = {
  calls: { name: string; args: unknown }[];
  responses: Summary[];
  fixed: Summary;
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
    isExpectedCall: (name: string) => name === 'HACKERNEWS_GET_USER',
  },
  {
    label: 'SESSION',
    title: 'session.tools() of a Hacker News session, executed for the session',
    calls: 'a session meta tool',
    isExpectedCall: (name: string) => name.startsWith('COMPOSIO_'),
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

          expect(calls.length).toBeGreaterThan(0);
          expect(calls.map(call => call.name).filter(name => !run.isExpectedCall(name))).toEqual(
            []
          );
        });

        // Which slug and arguments the model sends varies between runs, so only the
        // round trip is checked here; the data check below uses a fixed call.
        it('gets a Composio response for every tool call the model makes', () => {
          const { calls, responses } = line<Run>(result.stdout, run.label);

          expect(responses).toHaveLength(calls.length);

          for (const response of responses) {
            expect(typeof response.successful).toBe('boolean');
          }
        });

        it('gets Hacker News data from a fixed HACKERNEWS_GET_USER call', () => {
          const { fixed } = line<Run>(result.stdout, run.label);

          expect(fixed).toMatchObject({
            successful: true,
            results: [{ slug: 'HACKERNEWS_GET_USER', successful: true }],
          });
          // An empty response would also report success. pg's profile is about 50
          // bytes; {} and null are 2 and 4.
          expect(fixed.results[0]?.payloadBytes).toBeGreaterThan(20);
        });

        it('replies with text', () => {
          expect(line<Run>(result.stdout, run.label).text.trim()).not.toBe('');
        });
      });
    }
  },
});
