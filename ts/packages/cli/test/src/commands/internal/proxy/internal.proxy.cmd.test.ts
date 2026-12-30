import { describe, expect, it } from '@voila.dev/effect-bun-test';
import type { SessionProxyExecuteParams } from '@composio/client/resources/tool-router/session';
import { ConfigProvider, Effect, Exit } from 'effect';
import { vi } from 'bun:test';
import type { RunProxyRequest } from 'src/services/run-proxy-protocol';
import * as toolPermissions from 'src/services/tool-permissions';
import { cli, TestLive } from 'test/__utils__';
import type { TestLiveInput } from 'test/__utils__/services/test-layer';
import { redirectedTerminalUI } from 'test/__utils__/services/redirected-terminal-ui';

const gmailAccount = (id: string, alias: string) => ({
  id,
  alias,
  word_id: `gmail-${alias}`,
  status: 'ACTIVE' as const,
  status_reason: null,
  is_disabled: false,
  user_id: 'consumer-user-org_test',
  toolkit: { slug: 'gmail' },
  auth_config: {
    id: 'ac_gmail_oauth',
    auth_scheme: 'OAUTH2' as const,
    is_composio_managed: true,
    is_disabled: false,
  },
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
  test_request_endpoint: '',
});

const ENDPOINT = 'https://gmail.googleapis.com/gmail/v1/users/me/drafts';

/** Sends one request for Gmail with `overrides` over an allow-all policy. */
const sendRequest = (params: {
  readonly accounts: ReadonlyArray<ReturnType<typeof gmailAccount>>;
  readonly request?: Partial<RunProxyRequest>;
  readonly accountData?: TestLiveInput['accountData'];
  readonly overrides?: toolPermissions.ToolRouterPermissionsConfig['overrides'];
}) => {
  const request: RunProxyRequest = {
    toolkit: 'Gmail',
    endpoint: ENDPOINT,
    method: 'POST',
    parameters: [{ name: 'accept', type: 'header', value: 'application/json' }],
    body: '{ "raw": true }',
    ...params.request,
  };
  const sent: Array<SessionProxyExecuteParams> = [];
  const sessionAccounts: Array<unknown> = [];

  return Effect.gen(function* () {
    vi.spyOn(toolPermissions, 'getConsumerPermissionSnapshot').mockImplementation(scope =>
      Effect.succeed({
        orgId: scope.orgId,
        projectId: scope.projectId,
        consumerUserId: scope.consumerUserId,
        enhancedControlsEnabled: true,
        permissions: { default: 'allow_all', overrides: params.overrides },
        connectedAccountIds: [],
        fetchedAt: 1_767_225_600_000,
      })
    );
    const terminal = redirectedTerminalUI();
    const exit = yield* cli(['internal', 'proxy']).pipe(
      Effect.provide(terminal.layer),
      Effect.exit
    );
    const answer: unknown = JSON.parse(terminal.stdout());

    return { exit, answer, sent, sessionAccounts };
  }).pipe(
    Effect.provide(
      TestLive({
        baseConfigProvider: ConfigProvider.fromEnv({
          env: { COMPOSIO_USER_API_KEY: 'test_api_key' },
        }),
        fixture: 'global-test-user-id',
        stdin: { isTTY: false, data: JSON.stringify(request) },
        accountData: params.accountData,
        connectedAccountsData: { items: [...params.accounts] },
        toolRouter: {
          create: session =>
            Effect.sync(() => {
              sessionAccounts.push(session.connected_accounts);
              return {
                session_id: 'trs_proxy_test',
                config: {
                  user_id: session.user_id,
                  execute: {},
                  search: {},
                  preload: { tools: [] },
                  instant: false,
                },
                config_version: 1,
                mcp: { type: 'http' as const, url: 'https://mcp.test.composio.dev' },
                tool_router_tools: [],
              };
            }),
          proxyExecute: (_sessionId, call) =>
            Effect.sync(() => {
              sent.push(call);
              return {
                result_type: 'completed' as const,
                status: 201,
                data: { id: 'draft_1' },
                headers: { 'content-type': 'application/json' },
              };
            }),
        },
      })
    )
  );
};

describe('CLI: composio internal proxy', () => {
  it.effect(
    '[Given] the policy allows the call [Then] sends it as given and prints the response',
    () =>
      Effect.gen(function* () {
        const result = yield* sendRequest({ accounts: [gmailAccount('con_work', 'work')] });

        expect(Exit.isSuccess(result.exit)).toBe(true);
        expect(result.sessionAccounts).toEqual([{ gmail: 'con_work' }]);
        // The body stays the text the script passed, JSON or not.
        expect(result.sent).toEqual([
          {
            toolkit_slug: 'gmail',
            endpoint: ENDPOINT,
            method: 'POST',
            parameters: [{ name: 'accept', type: 'header', value: 'application/json' }],
            body: '{ "raw": true }',
          },
        ]);
        expect(result.answer).toMatchObject({
          successful: true,
          status: 201,
          data: { id: 'draft_1' },
          headers: { 'content-type': 'application/json' },
        });
      })
  );

  it.effect(
    '[Given] the policy denies the account [Then] sends nothing and prints the reason',
    () =>
      Effect.gen(function* () {
        const result = yield* sendRequest({
          accounts: [gmailAccount('con_work', 'work')],
          overrides: { '*:con_work': 'always_deny' },
        });

        expect(Exit.isFailure(result.exit)).toBe(true);
        expect(result.answer).toMatchObject({
          successful: false,
          error: expect.stringContaining('denied by permissions'),
        });
        expect(result.sessionAccounts).toEqual([]);
        expect(result.sent).toEqual([]);
      })
  );

  const twoAccounts = [gmailAccount('con_work', 'work'), gmailAccount('con_home', 'home')];

  it.effect('[Given] several accounts and one named [Then] uses that account', () =>
    Effect.gen(function* () {
      const result = yield* sendRequest({ accounts: twoAccounts, request: { account: 'home' } });

      expect(result.sessionAccounts).toEqual([{ gmail: 'con_home' }]);
      expect(result.answer).toMatchObject({ successful: true });
    })
  );

  it.effect('[Given] several accounts and no default [Then] refuses to pick one', () =>
    Effect.gen(function* () {
      const result = yield* sendRequest({ accounts: twoAccounts });

      expect(result.answer).toMatchObject({
        successful: false,
        error: expect.stringContaining('Multiple connected accounts exist for toolkit "gmail"'),
      });
      expect(result.sent).toEqual([]);
    })
  );

  it.effect('[Given] no user to act as [Then] prints the reason', () =>
    Effect.gen(function* () {
      const result = yield* sendRequest({ accounts: [], accountData: { consumerUserId: null } });

      expect(Exit.isFailure(result.exit)).toBe(true);
      expect(result.answer).toMatchObject({
        successful: false,
        error: 'Missing consumer user id. Run `composio login` and try again.',
      });
      expect(result.sent).toEqual([]);
    })
  );
});
