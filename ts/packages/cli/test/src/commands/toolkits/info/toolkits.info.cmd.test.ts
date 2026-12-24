import assert from 'node:assert/strict';
import { describe, expect, layer } from '@voila.dev/effect-bun-test';
import { isUsageFailure } from 'src/commands/errors';
import { ConfigProvider, DateTime, Effect, Layer } from 'effect';
import { cli, TestLive, MockConsole } from 'test/__utils__';
import { exitCodeOf } from 'test/__utils__/exit-code';
import { redirectedTerminalUI } from 'test/__utils__/services/redirected-terminal-ui';
import { stubClientResources } from 'test/__utils__/services/stub-composio-client';
import type { TestLiveInput } from 'test/__utils__/services/test-layer';
import type { Toolkits, ToolkitDetailed } from 'src/models/toolkits';

const testToolkits: Toolkits = [
  {
    name: 'Gmail',
    slug: 'gmail',
    auth_schemes: ['OAUTH2', 'BEARER_TOKEN'],
    composio_managed_auth_schemes: ['OAUTH2'],
    is_local_toolkit: false,
    no_auth: false,
    meta: {
      description: 'Email service to send and receive emails',
      categories: [],
      created_at: DateTime.makeUnsafe('2024-05-03T11:44:32.061Z'),
      updated_at: DateTime.makeUnsafe('2024-05-03T11:44:32.061Z'),
      available_versions: ['20250101', '20250601', '20250909'],
      tools_count: 36,
      triggers_count: 2,
    },
  },
  {
    name: 'Code Interpreter',
    slug: 'codeinterpreter',
    auth_schemes: [],
    composio_managed_auth_schemes: [],
    is_local_toolkit: false,
    no_auth: true,
    meta: {
      description: 'Execute code in a sandboxed environment',
      categories: [],
      created_at: DateTime.makeUnsafe('2024-05-03T11:44:32.061Z'),
      updated_at: DateTime.makeUnsafe('2024-05-03T11:44:32.061Z'),
      available_versions: [],
      tools_count: 1,
      triggers_count: 0,
    },
  },
];

const detailedToolkits: ToolkitDetailed[] = [
  {
    name: 'Gmail',
    slug: 'gmail',
    is_local_toolkit: false,
    composio_managed_auth_schemes: ['OAUTH2'],
    no_auth: false,
    meta: {
      description: 'Email service to send and receive emails',
      categories: [],
      created_at: DateTime.makeUnsafe('2024-05-03T11:44:32.061Z'),
      updated_at: DateTime.makeUnsafe('2024-05-03T11:44:32.061Z'),
      available_versions: ['20250101', '20250601', '20250909'],
      tools_count: 36,
      triggers_count: 2,
    },
    auth_config_details: [
      {
        mode: 'OAUTH2',
        name: 'OAuth 2.0',
        fields: {
          auth_config_creation: { required: [], optional: [] },
          connected_account_initiation: { required: [], optional: [] },
        },
      },
      {
        mode: 'BEARER_TOKEN',
        name: 'Bearer Token',
        fields: {
          auth_config_creation: {
            required: [
              {
                name: 'apiKey',
                displayName: 'API Key',
                description: 'Your API key',
                type: 'string',
                required: true,
                default: null,
              },
            ],
            optional: [],
          },
          connected_account_initiation: {
            required: [
              {
                name: 'apiKey',
                displayName: 'API Key',
                description: 'Your API key',
                type: 'string',
                required: true,
                default: null,
              },
            ],
            optional: [],
          },
        },
      },
    ],
  },
  {
    name: 'Code Interpreter',
    slug: 'codeinterpreter',
    is_local_toolkit: false,
    composio_managed_auth_schemes: [],
    no_auth: true,
    meta: {
      description: 'Execute code snippets',
      categories: [],
      created_at: DateTime.makeUnsafe('2024-05-03T11:44:32.061Z'),
      updated_at: DateTime.makeUnsafe('2024-05-03T11:44:32.061Z'),
      available_versions: [],
      tools_count: 5,
      triggers_count: 0,
    },
    auth_config_details: [],
  },
];

const toolkitsData = {
  toolkits: testToolkits,
  detailedToolkits,
} satisfies TestLiveInput['toolkitsData'];

const testConfigProvider = ConfigProvider.fromEnv({
  env: { COMPOSIO_USER_API_KEY: 'test_api_key' },
});

describe('CLI: composio dev toolkits info', () => {
  layer(TestLive({ baseConfigProvider: testConfigProvider, toolkitsData }))(
    '[Given] valid slug "gmail"',
    it => {
      it.effect('shows detailed info with connection status', () =>
        Effect.gen(function* () {
          yield* cli(['dev', 'toolkits', 'info', 'gmail']);
          const lines = yield* MockConsole.getLines({ stripAnsi: true });
          const output = lines.join('\n');

          expect(output).toContain('Gmail');
          expect(output).toContain('gmail');
          expect(output).toContain('Email service to send and receive emails');
          expect(output).toContain('Latest Version:');
          expect(output).toContain('20250909');
          expect(output).toContain('Tools Count: 36');
          expect(output).toContain('Triggers Count: 2');
          expect(output).toContain('Auth Modes: OAUTH2, BEARER_TOKEN');
          // Connection status
          expect(output).toContain('Not connected');
        })
      );
    }
  );

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      toolkitsData,
      fixture: 'global-test-user-id',
    })
  )(
    '[Given] no --user-id and no project test_user_id [Then] falls back to global test_user_id',
    it => {
      it.effect('uses global test user id for toolkit info', () =>
        Effect.gen(function* () {
          yield* cli(['dev', 'toolkits', 'info', 'gmail']);
          const lines = yield* MockConsole.getLines({ stripAnsi: true });
          const output = lines.join('\n');

          expect(output).toContain('Using global test user id "global-default"');
          expect(output).toContain('Gmail');
        })
      );
    }
  );

  layer(TestLive({ baseConfigProvider: testConfigProvider, toolkitsData }))(
    '[Given] toolkit with no_auth=true',
    it => {
      it.effect('shows "no auth"', () =>
        Effect.gen(function* () {
          yield* cli(['dev', 'toolkits', 'info', 'codeinterpreter']);
          const lines = yield* MockConsole.getLines({ stripAnsi: true });
          const output = lines.join('\n');

          expect(output).toContain('Code Interpreter');
          expect(output).toContain('Execute code snippets');
          expect(output).toContain('Tools Count: 5');
          expect(output).toContain('No authentication required');
        })
      );
    }
  );

  layer(TestLive({ baseConfigProvider: testConfigProvider, toolkitsData }))(
    '[Given] --all flag',
    it => {
      it.effect('shows full auth config setup fields', () =>
        Effect.gen(function* () {
          yield* cli(['dev', 'toolkits', 'info', 'gmail', '--all']);
          const lines = yield* MockConsole.getLines({ stripAnsi: true });
          const output = lines.join('\n');

          expect(output).toContain('Auth Config Details:');
          expect(output).toContain('auth_config_creation.required');
          expect(output).toContain('connected_account_initiation.required');
          expect(output).toContain('apiKey');
          expect(output).toContain('API Key');
        })
      );
    }
  );

  layer(TestLive({ baseConfigProvider: testConfigProvider, toolkitsData }))(
    '[Given] invalid slug',
    it => {
      it.effect('prints the error on a redirected stderr and exits 1', () =>
        Effect.gen(function* () {
          const terminal = redirectedTerminalUI();
          const exit = yield* Effect.exit(
            cli(['dev', 'toolkits', 'info', 'gmal']).pipe(Effect.provide(terminal.layer))
          );

          expect(terminal.stderr()).toContain('Toolkit "gmal" not found.\nDid you mean "gmail"?\n');
          expect(terminal.stdout()).toBe('');
          expect(exitCodeOf(exit)).toBe(1);
        })
      );
    }
  );

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      toolkitsData: {
        ...toolkitsData,
        toolkits: testToolkits.map(toolkit =>
          toolkit.slug === 'gmail'
            ? {
                ...toolkit,
                slug: 'gmail\textra',
                meta: { ...toolkit.meta, description: 'Email\nservice' },
              }
            : toolkit
        ),
      },
    })
  )('[Given] an invalid slug with a matching catalog suggestion', it => {
    it.effect('escapes the suggestion label and command on redirected stderr', () =>
      Effect.gen(function* () {
        const terminal = redirectedTerminalUI();
        const exit = yield* Effect.exit(
          cli(['dev', 'toolkits', 'info', 'gma']).pipe(Effect.provide(terminal.layer))
        );

        expect(terminal.stderr()).toBe(
          'Toolkit "gma" not found.\nDid you mean?\n  gmail\\u0009extra — Email\\u000aservice\n\n> composio dev toolkits info "gmail\\u0009extra"\n'
        );
        expect(exitCodeOf(exit)).toBe(1);
      })
    );
  });

  layer(TestLive({ baseConfigProvider: testConfigProvider, toolkitsData }))(
    '[Given] no slug argument',
    it => {
      it.effect('fails with a usage error naming <slug>, with a tip', () =>
        Effect.gen(function* () {
          const failure = yield* cli(['dev', 'toolkits', 'info']).pipe(Effect.flip);

          expect(failure).toMatchObject({
            _tag: 'commands/CommandInputError',
            command: 'dev toolkits info',
            option: '<slug>',
            message:
              'Missing required argument: <slug>\nTry specifying a toolkit slug, e.g.:\n> composio dev toolkits info "gmail"',
          });
          // The invocation prints the message on stderr, and nothing else.
          assert(isUsageFailure(failure));
          expect(yield* MockConsole.getLines()).toEqual([failure.message]);
        })
      );
    }
  );

  layer(TestLive())('[Given] no API key', it => {
    it.effect('warns user to login', () =>
      Effect.gen(function* () {
        const error = yield* cli(['dev', 'toolkits', 'info', 'gmail']).pipe(Effect.flip);

        expect(error).toMatchObject({ _tag: 'commands/NotLoggedInError' });
      })
    );
  });

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      toolkitsData,
      fixture: 'global-test-user-id',
    })
  )('[Given] the tool-router fetch fails', it => {
    it.effect('reports the failure on a redirected stderr and exits 1', () =>
      Effect.gen(function* () {
        const stub = stubClientResources(['toolRouter'], () =>
          Response.json({ error: { message: 'Tool Router is down' } }, { status: 500 })
        );
        const terminal = redirectedTerminalUI();
        const exit = yield* Effect.exit(
          cli(['dev', 'toolkits', 'info', 'gmail']).pipe(
            Effect.provide(Layer.mergeAll(stub.layer, terminal.layer))
          )
        );

        expect(terminal.stderr()).toBe(
          'Tool Router is down\nBrowse available toolkits:\n> composio dev toolkits list\n'
        );
        expect(terminal.stdout()).toBe('');
        expect(exitCodeOf(exit)).toBe(1);
      })
    );
  });
});
