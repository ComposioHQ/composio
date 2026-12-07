import { describe, expect, it } from '@voila.dev/effect-bun-test';
import { afterEach, vi } from 'bun:test';
import { APIError } from '@composio/client/effect';
import { ConfigProvider, Effect, Exit, Schema } from 'effect';
import type { MockAccountRequest } from 'test/__utils__/layers/accounts';
import { makeSessionInfo } from 'test/__utils__/models/account';
import { cli, TestLive } from 'test/__utils__';
import { redirectedTerminalUI } from 'test/__utils__/services/redirected-terminal-ui';
import type { TestLiveInput } from 'test/__utils__/services/test-layer';

const walletEnvelope = {
  message:
    'Wallet balance is exhausted. Add credits to resume Instant tool calls or connect your account.',
  code: 5508,
  slug: 'Metering_WalletBalanceExhausted',
  status: 402,
  request_id: 'req_wallet',
};

const decodeJson = Schema.decodeUnknownSync(
  Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown))
);

const runProxy = (input: Partial<TestLiveInput>) =>
  Effect.gen(function* () {
    const terminal = redirectedTerminalUI({ decoratedStderr: true });
    const exit = yield* cli([
      'proxy',
      'https://gmail.googleapis.com/gmail/v1/users/me/profile',
      '--toolkit',
      'gmail',
      '--skip-connection-check',
    ]).pipe(Effect.provide(terminal.layer), Effect.exit);
    return { exit, stdout: terminal.stdout(), stderr: terminal.stderr() };
  }).pipe(
    Effect.provide(
      TestLive({
        baseConfigProvider: ConfigProvider.fromEnv({
          env: { COMPOSIO_USER_API_KEY: 'test_api_key' },
        }),
        fixture: 'global-test-user-id',
        ...input,
      })
    ),
    Effect.scoped
  );

describe('CLI: composio proxy after an empty-wallet refusal', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.effect('[Given] Composio refuses the call [Then] it gives the workspace wallet link', () =>
    Effect.gen(function* () {
      const requests: Array<MockAccountRequest> = [];
      const { exit, stdout, stderr } = yield* runProxy({
        toolRouter: {
          proxyExecute: () =>
            Effect.fail(
              new APIError({
                message: `402 ${JSON.stringify({ error: walletEnvelope })}`,
                method: 'POST',
                url: 'https://backend.composio.dev/api/v3.1/tool_router/session/{session_id}/proxy_execute',
                status: 402,
                requestId: walletEnvelope.request_id,
                details: walletEnvelope,
                body: { error: walletEnvelope },
              })
            ),
        },
        accountData: {
          organizations: [{ id: 'org_test', name: 'Acme' }],
          sessionInfo: scope =>
            makeSessionInfo({ orgId: scope.orgId ?? 'org_test', orgName: 'Acme', role: 'ADMIN' }),
          onRequest: request => {
            requests.push(request);
          },
        },
      });

      const url = 'https://dashboard.composio.dev/Acme/~/connect/team/budget?add-funds=true';
      expect(decodeJson(stdout)).toMatchObject({
        successful: false,
        error: [
          walletEnvelope.message,
          'Add credits to the wallet of the "Acme" workspace, then retry.',
          `Open: ${url}`,
        ].join('\n'),
        slug: walletEnvelope.slug,
        action_url: url,
      });
      expect(stderr).toContain(`Open: ${url}`);
      expect(Exit.isFailure(exit)).toBe(true);
      expect(requests.some(request => request.operation === 'org.list')).toBe(true);
    })
  );

  it.effect(
    '[Given] the proxied API itself answers 402 with the same body [Then] it is its response, not a refusal',
    () =>
      Effect.gen(function* () {
        const requests: Array<MockAccountRequest> = [];
        const { exit, stdout, stderr } = yield* runProxy({
          toolRouter: {
            proxyExecute: () =>
              Effect.succeed({
                result_type: 'completed' as const,
                status: 402,
                data: { error: walletEnvelope },
                headers: {},
              }),
          },
          accountData: {
            onRequest: request => {
              requests.push(request);
            },
          },
        });

        expect(Exit.isSuccess(exit)).toBe(true);
        expect(decodeJson(stdout)).toEqual({ error: walletEnvelope });
        expect(stderr).not.toContain('Open:');
        expect(requests.filter(request => request.operation === 'org.list')).toEqual([]);
      })
  );
});
