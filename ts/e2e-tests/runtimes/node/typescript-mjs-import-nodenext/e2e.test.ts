/**
 * `composio generate` e2e test
 *
 * Runs the compiled CLI against the fake backend and type-checks the generated
 * TypeScript with moduleResolution: "nodenext".
 */

import { startFakeComposio, USER_API_KEY } from '@e2e-tests/cli-fake-backend';
import { e2e, type E2ETestResult } from '@e2e-tests/utils';
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';

const fake = await startFakeComposio();
afterAll(() => fake.close());

e2e(import.meta.url, {
  versions: { node: ['22.23.5', '24.22.3', '26.13.1'] },
  env: {
    ...fake.cliEnv({ dashboard: false }),
    COMPOSIO_API_KEY: '',
    COMPOSIO_USER_API_KEY: '',
    COMPOSIO_CLI_TELEMETRY_DISABLED: '1',
    FAKE_USER_API_KEY: USER_API_KEY,
  },
  defineTests: ({ runFixture }) => {
    let result: E2ETestResult;

    beforeAll(async () => {
      result = await runFixture({ filename: 'fixtures/index.mjs' });
    }, 300_000);

    describe('composio generate', () => {
      it('exits successfully', () => {
        expect(result.exitCode, result.stderr).toBe(0);
      });

      it('generates TypeScript and Python', () => {
        expect(result.stdout).toContain('generate ts passed');
        expect(result.stdout).toContain('generate ts --type-tools passed');
        expect(result.stdout).toContain('generate py passed');
      });

      it('generates TypeScript that compiles', () => {
        expect(result.stdout).toContain('TypeScript compilation passed');
      });
    });
  },
});
