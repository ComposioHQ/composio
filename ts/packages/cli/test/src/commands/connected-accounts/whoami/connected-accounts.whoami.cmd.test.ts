import assert from 'node:assert/strict';
import { describe, expect, layer } from '@voila.dev/effect-bun-test';
import { isUsageFailure } from 'src/commands/errors';
import { ConfigProvider, Effect } from 'effect';
import { cli, TestLive, MockConsole } from 'test/__utils__';
import { exitCodeOf } from 'test/__utils__/exit-code';
import type { TestLiveInput } from 'test/__utils__/services/test-layer';
import type { ConnectedAccountItem } from 'src/models/connected-accounts';
import {
  DIRECTORY_PROJECT_SCOPE,
  DEFAULT_PROJECT_SCOPE,
  defaultDeveloperProjectAccountData,
  inDeveloperProjectDirectory,
  loginWithoutDeveloperProject,
  OTHER_DEVELOPER_PROJECT,
  OTHER_PROJECT_SCOPE,
  runRecordingRepositoryScopes,
} from 'test/__utils__/layers/developer-project';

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

const testConfigProvider = ConfigProvider.fromEnv({
  env: { COMPOSIO_USER_API_KEY: 'test_api_key' },
});

// Logged in, in a directory set up for a developer project.
const inProject = { ...inDeveloperProjectDirectory, baseConfigProvider: testConfigProvider };

describe('CLI: composio dev connected-accounts whoami', () => {
  layer(TestLive({ ...inProject, connectedAccountsData }))(
    '[Given] active connection [Then] shows account details',
    it => {
      it.effect('displays whoami for active connection', () =>
        Effect.gen(function* () {
          yield* cli(['dev', 'connected-accounts', 'whoami', 'con_gmail_active']);
          const lines = yield* MockConsole.getLines({ stripAnsi: true });
          const output = lines.join('\n');

          expect(output).toContain('con_gmail_active');
          expect(output).toContain('gmail');
          expect(output).toContain('default');
          expect(output).toContain('ACTIVE');
        })
      );
    }
  );

  layer(TestLive({ ...inProject, connectedAccountsData }))(
    '[Given] expired connection [Then] shows details with status warning',
    it => {
      it.effect('shows warning for non-ACTIVE connection', () =>
        Effect.gen(function* () {
          yield* cli(['dev', 'connected-accounts', 'whoami', 'con_github_expired']);
          const lines = yield* MockConsole.getLines({ stripAnsi: true });
          const output = lines.join('\n');

          expect(output).toContain('con_github_expired');
          expect(output).toContain('EXPIRED');
          expect(output).toContain('status EXPIRED');
        })
      );
    }
  );

  layer(TestLive({ ...inProject, connectedAccountsData }))(
    '[Given] nonexistent ID [Then] shows error with hint',
    it => {
      it.effect('shows error for nonexistent account', () =>
        Effect.gen(function* () {
          const exit = yield* Effect.exit(
            cli(['dev', 'connected-accounts', 'whoami', 'con_nonexistent'])
          );
          const lines = yield* MockConsole.getLines({ stripAnsi: true });
          const output = lines.join('\n');

          expect(output).toContain('not found');
          expect(output).toContain('composio dev connected-accounts list');
          expect(exitCodeOf(exit)).toBe(1);
        })
      );
    }
  );

  layer(TestLive({ ...inProject, connectedAccountsData }))(
    '[Given] no ID argument [Then] fails with a usage error',
    it => {
      it.effect('raises a CommandInputError naming <id>', () =>
        Effect.gen(function* () {
          const failure = yield* cli(['dev', 'connected-accounts', 'whoami']).pipe(Effect.flip);

          expect<unknown>(failure).toEqual(
            expect.objectContaining({
              _tag: 'commands/CommandInputError',
              option: '<id>',
              message: expect.stringMatching(
                /^Missing required argument: <id>\n[^]*composio dev connected-accounts whoami /
              ),
            })
          );
          // The invocation prints the message on stderr, and nothing else.
          assert(isUsageFailure(failure));
          expect(yield* MockConsole.getLines()).toEqual([failure.message]);
        })
      );
    }
  );

  layer(TestLive())('[Given] no API key [Then] warns user to login', it => {
    it.effect('warns user to login', () =>
      Effect.gen(function* () {
        const error = yield* cli(['dev', 'connected-accounts', 'whoami', 'con_gmail_active']).pipe(
          Effect.flip
        );

        expect(error).toMatchObject({ _tag: 'commands/NotLoggedInError' });
      })
    );
  });
});

// The request goes to the developer project the command resolved, never to the one the backend
// would pick for the key.
describe('CLI: composio dev connected-accounts whoami acts on the developer project', () => {
  layer(TestLive({ ...inProject, connectedAccountsData }))(it => {
    it.effect.each([
      { given: 'a directory set up for a project', args: [], scope: DIRECTORY_PROJECT_SCOPE },
      {
        given: '--project-name',
        args: ['--project-name', OTHER_DEVELOPER_PROJECT.name],
        scope: OTHER_PROJECT_SCOPE,
      },
    ])('[Given] $given [Then] reads the account from that project', ({ args, scope }) =>
      Effect.gen(function* () {
        const { exitCode, calls } = yield* runRecordingRepositoryScopes([
          ...['dev', 'connected-accounts', 'whoami', 'con_gmail_active'],
          ...args,
        ]);

        expect(exitCode).toBe(0);
        expect(calls).toEqual([
          { method: 'getConnectedAccount', scope: expect.objectContaining(scope) },
        ]);
      })
    );
  });

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      connectedAccountsData,
      accountData: defaultDeveloperProjectAccountData(),
    })
  )(it => {
    it.effect(
      '[Given] a directory set up for no project [Then] acts on the default developer project',
      () =>
        Effect.gen(function* () {
          yield* loginWithoutDeveloperProject;
          const { exitCode, calls } = yield* runRecordingRepositoryScopes([
            'dev',
            'connected-accounts',
            'whoami',
            'con_gmail_active',
          ]);

          expect(exitCode).toBe(0);
          expect(calls).toEqual([
            {
              method: 'getConnectedAccount',
              scope: expect.objectContaining(DEFAULT_PROJECT_SCOPE),
            },
          ]);
        })
    );
  });
});
