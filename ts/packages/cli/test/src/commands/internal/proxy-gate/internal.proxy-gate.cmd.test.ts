import { describe, expect, it } from '@voila.dev/effect-bun-test';
import { ConfigProvider, Effect } from 'effect';
import { vi } from 'bun:test';
import { ReportedProxyGateError } from 'src/commands/internal/proxy-gate/internal.proxy-gate.errors';
import * as toolPermissions from 'src/services/tool-permissions';
import { cli, MockConsole, TestLive } from 'test/__utils__';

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

/** Runs the gate for Gmail with `overrides` over an allow-all policy. */
const gate = (params: {
  readonly accounts: ReadonlyArray<ReturnType<typeof gmailAccount>>;
  readonly args?: ReadonlyArray<string>;
  readonly overrides?: toolPermissions.ToolRouterPermissionsConfig['overrides'];
}) =>
  Effect.gen(function* () {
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

    const result = yield* cli(['internal', 'proxy-gate', 'Gmail', ...(params.args ?? [])]).pipe(
      Effect.result
    );
    const lines = yield* MockConsole.getLines({ stripAnsi: true });
    const answer: unknown = JSON.parse(lines.join('\n'));

    return { result, answer };
  }).pipe(
    Effect.provide(
      TestLive({
        baseConfigProvider: ConfigProvider.fromEnv({
          env: { COMPOSIO_USER_API_KEY: 'test_api_key' },
        }),
        fixture: 'global-test-user-id',
        connectedAccountsData: { items: [...params.accounts] },
      })
    )
  );

describe('CLI: composio internal proxy-gate', () => {
  it.effect('[Given] the policy allows the account [Then] prints the account to call with', () =>
    Effect.gen(function* () {
      const { result, answer } = yield* gate({ accounts: [gmailAccount('con_work', 'work')] });

      expect(result._tag).toBe('Success');
      expect(answer).toEqual({ successful: true, connected_account_id: 'con_work' });
    })
  );

  it.effect('[Given] the policy denies the account [Then] prints the reason and fails', () =>
    Effect.gen(function* () {
      const { result, answer } = yield* gate({
        accounts: [gmailAccount('con_work', 'work')],
        overrides: { '*:con_work': 'always_deny' },
      });

      expect(result).toMatchObject({
        _tag: 'Failure',
        failure: expect.any(ReportedProxyGateError),
      });
      expect(answer).toEqual({
        successful: false,
        error: expect.stringContaining('denied by permissions'),
      });
    })
  );

  it.effect('[Given] several accounts and --account [Then] prints the account it names', () =>
    Effect.gen(function* () {
      const { answer } = yield* gate({
        accounts: [gmailAccount('con_work', 'work'), gmailAccount('con_home', 'home')],
        args: ['--account', 'home'],
      });

      expect(answer).toEqual({ successful: true, connected_account_id: 'con_home' });
    })
  );

  it.effect('[Given] several accounts and no default [Then] refuses to pick one', () =>
    Effect.gen(function* () {
      const { answer } = yield* gate({
        accounts: [gmailAccount('con_work', 'work'), gmailAccount('con_home', 'home')],
      });

      expect(answer).toEqual({
        successful: false,
        error: expect.stringContaining('Multiple connected accounts exist for toolkit "gmail"'),
      });
    })
  );
});
