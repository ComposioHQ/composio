import { describe, expect, layer } from '@voila.dev/effect-bun-test';
import { ConfigProvider, Effect } from 'effect';
import { ComposioUserContext } from 'src/services/user-context';
import { cli, TestLive, MockConsole } from 'test/__utils__';
import type { TestLiveInput } from 'test/__utils__/services/test-layer';
import type { ConnectedAccountItem } from 'src/models/connected-accounts';

const testConnectedAccounts: ConnectedAccountItem[] = [
  {
    id: 'con_gmail_active',
    status: 'ACTIVE',
    status_reason: null,
    is_disabled: false,
    user_id: 'default',
    toolkit: { slug: 'gmail' },
    auth_config: {
      id: 'ac_gmail_oauth',
      auth_scheme: 'OAUTH2',
      is_composio_managed: true,
      is_disabled: false,
    },
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-15T00:00:00Z',
    test_request_endpoint: 'https://gmail.googleapis.com/gmail/v1/users/me/profile',
  },
  {
    id: 'con_slack_active',
    status: 'ACTIVE',
    status_reason: null,
    is_disabled: false,
    user_id: 'user-123',
    toolkit: { slug: 'slack' },
    auth_config: {
      id: 'ac_slack_oauth',
      auth_scheme: 'OAUTH2',
      is_composio_managed: true,
      is_disabled: false,
    },
    created_at: '2026-01-10T00:00:00Z',
    updated_at: '2026-01-20T00:00:00Z',
    test_request_endpoint: '',
  },
  {
    id: 'con_github_expired',
    status: 'EXPIRED',
    status_reason: 'Token expired',
    is_disabled: false,
    user_id: 'default',
    toolkit: { slug: 'github' },
    auth_config: {
      id: 'ac_github_oauth',
      auth_scheme: 'OAUTH2',
      is_composio_managed: true,
      is_disabled: false,
    },
    created_at: '2026-02-01T00:00:00Z',
    updated_at: '2026-02-10T00:00:00Z',
    test_request_endpoint: '',
  },
];

const connectedAccountsData = {
  items: testConnectedAccounts,
} satisfies TestLiveInput['connectedAccountsData'];

const testDevConfigProvider = ConfigProvider.fromEnv({
  env: {
    COMPOSIO_USER_API_KEY: 'test_api_key',
    COMPOSIO_ORG_ID: 'org_test',
    COMPOSIO_PROJECT_ID: 'dev_project_test',
  },
});

describe('CLI: composio dev connected-accounts list', () => {
  layer(TestLive({ baseConfigProvider: testDevConfigProvider, connectedAccountsData }))(
    '[Given] no flags [Then] lists all connected accounts',
    it => {
      it.effect('lists all connected accounts with table', () =>
        Effect.gen(function* () {
          const userContext = yield* ComposioUserContext;

          yield* userContext.login('test_api_key', 'org_test');
          yield* cli(['dev', 'connected-accounts', 'list']);
          const lines = yield* MockConsole.getLines({ stripAnsi: true });
          const output = lines.join('\n');

          expect(output).toContain('con_gmail_active');
          expect(output).toContain('con_slack_active');
          expect(output).toContain('con_github_expired');
          expect(output).toContain('Listing 3 of 3 connected accounts');
        })
      );
    }
  );

  layer(TestLive({ baseConfigProvider: testDevConfigProvider, connectedAccountsData }))(
    '[Given] --toolkits "gmail" [Then] lists only gmail connected accounts',
    it => {
      it.effect('filters by toolkit', () =>
        Effect.gen(function* () {
          const userContext = yield* ComposioUserContext;

          yield* userContext.login('test_api_key', 'org_test');
          yield* cli(['dev', 'connected-accounts', 'list', '--toolkits', 'gmail']);
          const lines = yield* MockConsole.getLines({ stripAnsi: true });
          const output = lines.join('\n');

          expect(output).toContain('con_gmail_active');
          expect(output).not.toContain('con_slack_active');
          expect(output).toContain('Listing 1 of 1 connected accounts');
        })
      );
    }
  );

  layer(TestLive({ baseConfigProvider: testDevConfigProvider, connectedAccountsData }))(
    '[Given] --user-id "default" [Then] lists only default user accounts',
    it => {
      it.effect('filters by user ID', () =>
        Effect.gen(function* () {
          const userContext = yield* ComposioUserContext;

          yield* userContext.login('test_api_key', 'org_test');
          yield* cli(['dev', 'connected-accounts', 'list', '--user-id', 'default']);
          const lines = yield* MockConsole.getLines({ stripAnsi: true });
          const output = lines.join('\n');

          expect(output).toContain('con_gmail_active');
          expect(output).toContain('con_github_expired');
          expect(output).not.toContain('con_slack_active');
          expect(output).toContain('Listing 2 of 2 connected accounts');
        })
      );
    }
  );

  layer(TestLive({ baseConfigProvider: testDevConfigProvider, connectedAccountsData }))(
    '[Given] --status ACTIVE [Then] lists only active accounts',
    it => {
      it.effect('filters by status', () =>
        Effect.gen(function* () {
          const userContext = yield* ComposioUserContext;

          yield* userContext.login('test_api_key', 'org_test');
          yield* cli(['dev', 'connected-accounts', 'list', '--status', 'ACTIVE']);
          const lines = yield* MockConsole.getLines({ stripAnsi: true });
          const output = lines.join('\n');

          expect(output).toContain('con_gmail_active');
          expect(output).toContain('con_slack_active');
          expect(output).not.toContain('con_github_expired');
          expect(output).toContain('Listing 2 of 2 connected accounts');
        })
      );
    }
  );

  layer(TestLive({ baseConfigProvider: testDevConfigProvider, connectedAccountsData }))(
    '[Given] --limit 1 [Then] respects limit',
    it => {
      it.effect('respects limit', () =>
        Effect.gen(function* () {
          const userContext = yield* ComposioUserContext;

          yield* userContext.login('test_api_key', 'org_test');
          yield* cli(['dev', 'connected-accounts', 'list', '--limit', '1']);
          const lines = yield* MockConsole.getLines({ stripAnsi: true });
          const output = lines.join('\n');

          expect(output).toContain('Listing 1 of 3 connected accounts');
        })
      );
    }
  );

  // A key from `COMPOSIO_USER_API_KEY` stores no org; the directory's project names its own.
  layer(
    TestLive({
      baseConfigProvider: testDevConfigProvider,
      connectedAccountsData,
      // The directory's org is checked against the key's orgs.
      accountData: { organizations: [{ id: 'org_test', name: 'Test Org' }] },
    })
  )('[Given] no stored org [Then] lists the accounts of the directory project', it => {
    it.effect('lists the accounts of the directory project', () =>
      Effect.gen(function* () {
        yield* cli(['dev', 'connected-accounts', 'list']);
        const output = (yield* MockConsole.getLines({ stripAnsi: true })).join('\n');

        expect(output).not.toContain('No current org configured');
        expect(output).toContain('Listing 3 of 3 connected accounts');
      })
    );
  });

  layer(TestLive())('[Given] no API key [Then] warns user to login', it => {
    it.effect('warns user to login', () =>
      Effect.gen(function* () {
        const error = yield* cli(['dev', 'connected-accounts', 'list']).pipe(Effect.flip);

        expect(error).toMatchObject({ _tag: 'commands/NotLoggedInError' });
      })
    );
  });

  layer(TestLive({ baseConfigProvider: testDevConfigProvider }))(
    '[Given] empty results [Then] shows no connected accounts found',
    it => {
      it.effect('shows no connected accounts found', () =>
        Effect.gen(function* () {
          const userContext = yield* ComposioUserContext;

          yield* userContext.login('test_api_key', 'org_test');
          yield* cli(['dev', 'connected-accounts', 'list']);
          const lines = yield* MockConsole.getLines({ stripAnsi: true });
          const output = lines.join('\n');

          expect(output).toContain('No connected accounts found');
        })
      );
    }
  );

  layer(TestLive({ baseConfigProvider: testDevConfigProvider, connectedAccountsData }))(
    '[Given] --toolkits "nonexistent" [Then] shows hint about toolkit slug',
    it => {
      it.effect('shows toolkit hint', () =>
        Effect.gen(function* () {
          const userContext = yield* ComposioUserContext;

          yield* userContext.login('test_api_key', 'org_test');
          yield* cli(['dev', 'connected-accounts', 'list', '--toolkits', 'nonexistent']);
          const lines = yield* MockConsole.getLines({ stripAnsi: true });
          const output = lines.join('\n');

          expect(output).toContain('No connected accounts found');
          expect(output).toContain('composio dev toolkits list');
        })
      );
    }
  );

  // Forward-compat: server returns a status the CLI doesn't know about.
  const unknownStatusAccounts = [
    {
      ...testConnectedAccounts[0],
      id: 'con_future_status',
      // Open enum: a status newer than this build decodes as a plain string.
      status: 'FUTURE_NOT_YET_KNOWN',
    },
  ];

  layer(
    TestLive({
      baseConfigProvider: testDevConfigProvider,
      connectedAccountsData: { items: unknownStatusAccounts },
    })
  )('[Given] server returns unknown status [Then] warns and degrades instead of crashing', it => {
    it.effect('does not crash on unknown status', () =>
      Effect.gen(function* () {
        const userContext = yield* ComposioUserContext;

        yield* userContext.login('test_api_key', 'org_test');
        yield* cli(['dev', 'connected-accounts', 'list']);
        const lines = yield* MockConsole.getLines({ stripAnsi: true });
        const output = lines.join('\n');

        expect(output).toContain('composio upgrade');
        expect(output).toContain('con_future_status');
      })
    );
  });

  // Credential-bearing fields the API may send must never reach stdout.
  const credentialBearingAccounts = [
    {
      ...testConnectedAccounts[0],
      state: { authScheme: 'OAUTH2', val: { access_token: 'tok_secret_state' } },
      data: { access_token: 'tok_secret_data' },
      params: { refresh_token: 'tok_secret_params' },
    },
  ];

  layer(
    TestLive({
      baseConfigProvider: testDevConfigProvider,
      connectedAccountsData: { items: credentialBearingAccounts },
    })
  )('[Given] an account payload with tokens [Then] prints it without them', it => {
    it.effect('keeps state, data, and params out of the output', () =>
      Effect.gen(function* () {
        const userContext = yield* ComposioUserContext;

        yield* userContext.login('test_api_key', 'org_test');
        yield* cli(['dev', 'connected-accounts', 'list']);
        const output = (yield* MockConsole.getLines({ stripAnsi: true })).join('\n');

        expect(output).toContain('con_gmail_active');
        expect(output).not.toContain('tok_secret');
      })
    );
  });
});
