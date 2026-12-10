/**
 * CLI `composio dev toolkits info` e2e test
 *
 * Verifies that the info subcommand returns detailed toolkit JSON in piped mode,
 * reports an invalid or missing slug on stderr with exit 1, and supports stdout redirection.
 */

import {
  e2e,
  sanitizeOutput,
  parseJsonStdout,
  type E2ETestResult,
  type E2ETestResultWithFiles,
} from '@e2e-tests/utils';
import { TIMEOUTS } from '@e2e-tests/utils/const';
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import {
  startMockToolkitsListServer,
  type MockToolkitsServer,
} from '../../../../packages/cli/scripts/mock-toolkits-server';

e2e(import.meta.url, {
  versions: {
    cli: ['current'],
  },
  defineTests: ({ runCmd }) => {
    let server: MockToolkitsServer;
    let validResult: E2ETestResult;
    let redirectResult: E2ETestResultWithFiles<'out.json'>;
    let invalidResult: E2ETestResult;
    let missingSlugResult: E2ETestResult;

    beforeAll(async () => {
      server = await startMockToolkitsListServer();

      const envPrefix = [
        `COMPOSIO_BASE_URL=${server.dockerBaseUrl}`,
        'COMPOSIO_CACHE_DIR=/tmp/composio-toolkits-info',
        'COMPOSIO_USER_API_KEY=uak_mock_toolkits_info',
      ].join(' ');

      validResult = await runCmd(`${envPrefix} composio dev toolkits info gmail`);
      redirectResult = await runCmd({
        command: `${envPrefix} composio dev toolkits info gmail > out.json`,
        files: ['out.json'],
      });
      invalidResult = await runCmd(
        `${envPrefix} composio dev toolkits info nonexistent_toolkit_xyz12345`
      );
      missingSlugResult = await runCmd(`${envPrefix} composio dev toolkits info`);
    }, TIMEOUTS.FIXTURE);

    afterAll(async () => {
      await server.close();
    });

    describe('composio dev toolkits info gmail (valid slug)', () => {
      it('exits successfully', () => {
        expect(validResult.exitCode).toBe(0);
      });

      it('stderr is empty', () => {
        expect(validResult.stderr).toBe('');
      });

      it('stdout is a valid JSON object', () => {
        const obj = parseJsonStdout(validResult);

        expect(typeof obj).toBe('object');
        expect(Array.isArray(obj)).toBe(false);
      });

      it('has the correct name and slug', () => {
        const obj = parseJsonStdout(validResult) as Record<string, unknown>;

        expect(obj.name).toBe('Gmail');
        expect(obj.slug).toBe('gmail');
      });

      it('has meta with description and logo', () => {
        const obj = parseJsonStdout(validResult) as Record<string, Record<string, unknown>>;

        expect(obj.meta).toHaveProperty('description');
        expect(typeof obj.meta.description).toBe('string');
        expect(obj.meta).toHaveProperty('logo');
      });

      it('has is_no_auth and enabled', () => {
        const obj = parseJsonStdout(validResult) as Record<string, unknown>;

        expect(typeof obj.is_no_auth).toBe('boolean');
        expect(typeof obj.enabled).toBe('boolean');
      });

      it('has composio_managed_auth_schemes array', () => {
        const obj = parseJsonStdout(validResult) as Record<string, unknown>;

        expect(Array.isArray(obj.composio_managed_auth_schemes)).toBe(true);
      });

      it('has connected_account (object or null)', () => {
        const obj = parseJsonStdout(validResult) as Record<string, unknown>;

        expect(obj).toHaveProperty('connected_account');
      });
    });

    describe('composio dev toolkits info gmail > out.json (stdout redirection)', () => {
      it('exits successfully', () => {
        expect(redirectResult.exitCode).toBe(0);
      });

      it('stdout is empty', () => {
        expect(redirectResult.stdout).toBe('');
      });

      it('stderr is empty', () => {
        expect(redirectResult.stderr).toBe('');
      });

      it('out.json contains valid JSON with slug "gmail"', () => {
        const content = redirectResult.files['out.json'];
        const obj = JSON.parse(sanitizeOutput(content));

        expect(obj.slug).toBe('gmail');
      });
    });

    describe('composio dev toolkits info nonexistent_toolkit_xyz12345 (invalid slug)', () => {
      it('exits 1', () => {
        expect(invalidResult.exitCode).toBe(1);
      });

      it('stdout is empty (no data on error)', () => {
        expect(sanitizeOutput(invalidResult.stdout)).toBe('');
      });

      it('stderr names the toolkit and the browse hint as plain lines', () => {
        expect(invalidResult.stderr).toBe(
          'Toolkit "nonexistent_toolkit_xyz12345" not found.\nBrowse available toolkits:\n> composio dev toolkits list\n'
        );
      });
    });

    describe('composio dev toolkits info (missing slug)', () => {
      it('exits 1 (usage error)', () => {
        expect(missingSlugResult.exitCode).toBe(1);
      });

      it('stdout is empty', () => {
        expect(sanitizeOutput(missingSlugResult.stdout)).toBe('');
      });

      it('stderr asks for the slug with an example', () => {
        expect(missingSlugResult.stderr).toBe(
          'Missing required argument: <slug>\nTry specifying a toolkit slug, e.g.:\n> composio dev toolkits info "gmail"\n'
        );
      });
    });

    describe('mock API usage', () => {
      it('requests the detailed toolkit route for known and unknown slugs', () => {
        expect(server.requests).toContain('GET /api/v3.1/toolkits/gmail');
        expect(server.requests).toContain('GET /api/v3.1/toolkits/nonexistent_toolkit_xyz12345');
      });
    });
  },
});
