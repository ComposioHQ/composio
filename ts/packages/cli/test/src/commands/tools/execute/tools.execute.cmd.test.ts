import { spyOnFetch, routeHttpsThroughMockFetch } from 'test/__utils__/test-state';
import { beforeEach, vi } from 'bun:test';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { PassThrough } from 'node:stream';
import { describe, expect, it, layer } from '@voila.dev/effect-bun-test';
import { Config, ConfigProvider, DateTime, Effect, Exit, Option, Schema } from 'effect';
import { APIConnectionError, BadRequestError } from '@composio/client/effect';
import { ComposioNoActiveConnectionError } from 'src/services/composio-error-overrides';
import { setupCacheDir } from 'src/effects/setup-cache-dir';
import { getOrFetchToolInputDefinition } from 'src/services/tool-input-validation';
import { clearInProcessMemos } from 'src/utils/memoize-in-process';
import * as consumerShortTermCache from 'src/services/consumer-short-term-cache';
import * as composioAccount from 'src/services/composio-account';
import type { ToolkitProjectScope } from 'src/services/composio-clients';
import { MissingActingUserError } from 'src/commands/surface';
import { ComposioUserContext } from 'src/services/user-context';
import { NodeProcess } from 'src/services/node-process';
import * as toolPermissions from 'src/services/tool-permissions';
import * as redactModule from 'src/ui/redact';
import { cli, TestLive, MockConsole } from 'test/__utils__';
import { liveEnvConfigProvider } from 'test/__utils__/live-env-config-provider';
import { mockPublicDnsLookup, mockRedactPassthrough } from 'test/__utils__/module-mocks';
import type { TestLiveInput } from 'test/__utils__/services/test-layer';
import { parseParallelExecuteArgs } from 'src/commands/tools/execute/tools.execute.parallel-argv';
import { ComposioCliUserConfig } from 'src/services/cli-user-config';
import type { ToolkitDetailed } from 'src/models/toolkits';
import { makeToolkitFixture } from 'test/__utils__/models/toolkits';
import { redirectedTerminalUI } from 'test/__utils__/services/redirected-terminal-ui';

beforeEach(routeHttpsThroughMockFetch);

await mockRedactPassthrough();
await mockPublicDnsLookup();

const testConfigProvider = ConfigProvider.fromEnv({
  env: { COMPOSIO_USER_API_KEY: 'test_api_key' },
});

type ApiErrorEnvelope = NonNullable<BadRequestError['details']>;

// The client's error for a 400 answered with `envelope`.
const clientBadRequest = (envelope: ApiErrorEnvelope) =>
  new BadRequestError({
    message: `400 ${JSON.stringify({ error: envelope })}`,
    method: 'POST',
    url: 'https://mock.invalid/api/v3.1/tool_router/session/{session_id}/execute',
    status: 400,
    requestId: envelope.request_id,
    details: envelope,
    body: { error: envelope },
  });

const noActiveConnectionEnvelope: ApiErrorEnvelope = {
  message: "No active connection found for toolkit(s) 'gmail' in this session",
  code: 4302,
  slug: 'ToolRouterV2_NoActiveConnection',
  status: 400,
  request_id: 'test-request-id',
};

// `testConfigProvider` pins its env, so it bypasses the per-test
// `COMPOSIO_CACHE_DIR` stub, and the learned toolkit slugs resolve against the
// developer's real `~/.composio`. Suites that assert how a toolkit is learned
// need a cache directory of their own, seeded with the fixture's user data.
const isolatedCacheConfigProvider = (fixture: string) => {
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'composio-cli-test-cache-'));

  fs.cpSync(new URL(`../../../../__fixtures__/${fixture}/.composio`, import.meta.url), cacheDir, {
    recursive: true,
  });
  // Fresh learned slugs keep the background catalog refresh from running, so
  // every toolkit lookup a suite observes comes from the command itself.
  fs.writeFileSync(
    path.join(cacheDir, 'known-toolkit-slugs.json'),
    JSON.stringify({ slugs: [], refreshedAt: new Date().toISOString() })
  );
  return ConfigProvider.fromEnv({
    env: { COMPOSIO_USER_API_KEY: 'test_api_key', COMPOSIO_CACHE_DIR: cacheDir },
  });
};

const runInvocationConfigProvider = ConfigProvider.fromEnvRecord({
  COMPOSIO_USER_API_KEY: 'test_api_key',
  COMPOSIO_CLI_INVOCATION_ORIGIN: 'run',
});

// Reuse the suite-managed cache directory for artifacts without exposing the
// empty test cache as the CLI's authenticated config directory: only
// `COMPOSIO_SESSION_DIR` resolves, to the stubbed `COMPOSIO_CACHE_DIR`.
const testArtifactConfigProvider = liveEnvConfigProvider.pipe(
  ConfigProvider.mapInput(configPath =>
    configPath.map(segment =>
      segment === 'COMPOSIO_SESSION_DIR'
        ? 'COMPOSIO_CACHE_DIR'
        : typeof segment === 'string'
          ? `UNSET_${segment}`
          : segment
    )
  )
);

const largeOutputConfigProvider = ConfigProvider.fromEnvRecord({
  COMPOSIO_USER_API_KEY: 'test_api_key',
}).pipe(ConfigProvider.orElse(testArtifactConfigProvider));

const expectInvalidValueMessage = (failure: unknown, message: string) =>
  expect<unknown>(failure).toEqual(
    expect.objectContaining({
      _tag: 'commands/CommandInputError',
      message: expect.stringContaining(message),
    })
  );

/** The command's JSON result: `ui.output` prints it as the last console line. */
const parseLastJson = (lines: ReadonlyArray<string>) =>
  JSON.parse(String(lines.at(-1))) as {
    successful: boolean;
    data: Record<string, unknown>;
    error: string | null;
    logId: string;
  };

describe('CLI: composio execute', () => {
  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
      toolkitsData: {
        tools: [
          {
            name: 'Nested Image Edit',
            slug: 'NESTED_IMAGE_EDIT_TOOL',
            description: 'Edit fixture',
            tags: ['test'],
            available_versions: ['20260316_00'],
            input_parameters: {
              type: 'object',
              properties: {
                item_id: { type: 'string' },
                operations: {
                  type: 'array',
                  items: {
                    oneOf: [
                      {
                        type: 'object',
                        properties: { type: { const: 'set_text' }, text: { type: 'string' } },
                        required: ['type', 'text'],
                      },
                      {
                        type: 'object',
                        properties: {
                          type: { const: 'add_image' },
                          image: { type: 'object', file_uploadable: true },
                        },
                        required: ['type', 'image'],
                      },
                      {
                        type: 'object',
                        properties: {
                          type: { const: 'replace_image' },
                          image: { type: 'object', file_uploadable: true },
                        },
                        required: ['type', 'image'],
                      },
                    ],
                  },
                },
              },
            },
            output_parameters: { type: 'object', properties: {} },
          },
        ],
      } satisfies TestLiveInput['toolkitsData'],
    })
  )('nested --file array injection', it => {
    it.effect('preserves sibling operations and injects into the selected array element', () =>
      Effect.gen(function* () {
        const operations = [{ type: 'set_text', text: 'Preserve me' }, { type: 'add_image' }];

        yield* cli([
          'execute',
          'NESTED_IMAGE_EDIT_TOOL',
          '--skip-connection-check',
          '--dry-run',
          '--file',
          '/tmp/dogfood.png',
          '-d',
          JSON.stringify({ item_id: 'deck', operations }),
        ]);
        const output = Schema.decodeUnknownSync(Schema.Struct({ arguments: Schema.Unknown }))(
          parseLastJson(yield* MockConsole.getLines({ stripAnsi: true }))
        );

        expect(output.arguments).toEqual({
          item_id: 'deck',
          operations: [
            { type: 'set_text', text: 'Preserve me' },
            { type: 'add_image', image: '/tmp/dogfood.png' },
          ],
        });
        expect(operations).toEqual([
          { type: 'set_text', text: 'Preserve me' },
          { type: 'add_image' },
        ]);
      })
    );

    it.effect.each([
      {
        operations: [{ type: 'add_image' }, { type: 'replace_image' }],
        message: 'multiple file_uploadable inputs',
      },
      {
        operations: [{ type: 'add_image', image: '/tmp/existing.png' }],
        message: 'already set in -d',
      },
      { operations: [], message: 'no matching file_uploadable input' },
      {
        operations: [{ type: 'set_text', text: 'Keep' }],
        message: 'no matching file_uploadable input',
      },
    ])('rejects without overwriting: $message ($operations)', scenario =>
      Effect.gen(function* () {
        const failure = yield* cli([
          'execute',
          'NESTED_IMAGE_EDIT_TOOL',
          '--skip-connection-check',
          '--dry-run',
          '--file',
          '/tmp/dogfood.png',
          '-d',
          JSON.stringify({ operations: scenario.operations }),
        ]).pipe(Effect.flip);

        expect(String(failure)).toContain(scenario.message);
      })
    );
  });

  it.effect('returns a CLI validation error for malformed parallel arguments', () =>
    Effect.gen(function* () {
      const failure = yield* parseParallelExecuteArgs(['--parallel', '--data', '{}'], {
        allowUserId: false,
        allowProjectName: false,
      }).pipe(Effect.flip);

      expectInvalidValueMessage(failure, 'Expected a tool slug before --data');
    })
  );

  beforeEach(() => {
    vi.spyOn(composioAccount, 'getLatestToolVersion').mockImplementation(() =>
      Effect.fail(
        new APIConnectionError({
          message: 'Connection error.',
          method: 'GET',
          url: 'https://backend.composio.dev/api/v3/tools/{tool_slug}/get_latest_version',
          reason: 'TransportError',
          description: undefined,
        })
      )
    );
    vi.spyOn(consumerShortTermCache, 'getFreshConsumerConnectedToolkitsFromCache').mockReturnValue(
      Effect.succeed(Option.some(['gmail', 'github']))
    );
    vi.spyOn(consumerShortTermCache, 'refreshConsumerConnectedToolkitsCache').mockImplementation(
      () => Effect.succeed(['gmail', 'github'])
    );
  });

  let recordedSessionCreateParams: Array<Record<string, unknown>> = [];
  let recordedExecuteParams: Array<Record<string, unknown>> = [];

  // Records what one execution call carried; the account travels with the call, not the session.
  const recordExecute = <T>(params: unknown, result: T) =>
    Effect.sync(() => {
      recordedExecuteParams.push(params as Record<string, unknown>);
      return result;
    });

  let recordedProjectToolkitScopes: Array<ToolkitProjectScope | undefined> = [];
  beforeEach(() => {
    recordedSessionCreateParams = [];
    recordedExecuteParams = [];
    recordedProjectToolkitScopes = [];
  });

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
      toolsExecutor: {
        respondWith: {
          successful: true,
          data: { ok: true },
          error: null,
          logId: 'log_approval_status',
          permissionApproval: 'approved_once',
        },
      },
    })
  )('[Given] an approval status [Then] execute includes it in the success line', it => {
    it.effect('prints approval status before the log id', () =>
      Effect.gen(function* () {
        yield* cli([
          'execute',
          'GMAIL_SEND_EMAIL',
          '--skip-connection-check',
          '-d',
          '{"recipient":"a"}',
        ]);
        const lines = yield* MockConsole.getLines({ stripAnsi: true });
        const text = lines.join('\n');
        const output = parseLastJson(lines) as ReturnType<typeof parseLastJson> & {
          readonly permissionApproval?: string;
        };

        expect(text).toContain('Execution successful (approved once, logId: log_approval_status)');
        expect(output.permissionApproval).toBe('approved_once');
      })
    );
  });

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
      toolRouter: {
        execute: (_sessionId, params) =>
          Effect.succeed({
            result_type: 'completed' as const,
            data: { tool_slug: params.tool_slug },
            error: null,
            log_id: 'log_instant_charge',
            instant_charge: {
              amount: '0.005',
              currency: 'USD' as const,
              charged_by: 'composio' as const,
            },
          }),
      },
    })
  )('[Given] an instant charge [Then] execute reports it in the success line and output', it => {
    it.effect('prints the charge before the log id', () =>
      Effect.gen(function* () {
        yield* cli(['execute', 'EXA_SEARCH', '--skip-connection-check', '-d', '{"query":"a"}']);
        const lines = yield* MockConsole.getLines({ stripAnsi: true });
        const text = lines.join('\n');
        const output = parseLastJson(lines);

        expect(text).toContain(
          'Execution successful (instant charge: 0.005 USD, logId: log_instant_charge)'
        );
        expect(output).toHaveProperty('instantCharge', {
          amount: '0.005',
          currency: 'USD',
          chargedBy: 'composio',
        });
      })
    );
  });

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
    })
  )('[Given] -d inline JSON [Then] executes via Tool Router with defaults', it => {
    it.effect('executes via Tool Router with defaults', () =>
      Effect.gen(function* () {
        yield* cli([
          'execute',
          'GMAIL_SEND_EMAIL',
          '--skip-connection-check',
          '-d',
          '{"recipient":"a"}',
        ]);
        const lines = yield* MockConsole.getLines({ stripAnsi: true });
        const outputText = lines.join('\n');
        const output = parseLastJson(lines);

        expect(outputText).not.toContain('Response\n{');
        // Response flows through real ToolsExecutorLive → test Dashboard → mock session.execute
        expect(output.successful).toBe(true);
        expect(output.data.tool_slug).toBe('GMAIL_SEND_EMAIL');
        expect(output.data.arguments).toEqual({ recipient: 'a' });
        expect(output.logId).toBe('log_test');
        expect(output).not.toHaveProperty('instantCharge');
      })
    );
  });

  layer(
    TestLive({
      baseConfigProvider: runInvocationConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
      toolsExecutor: {
        respondWith: {
          data: {
            content: 'token '.repeat(20_000),
          },
          error: null,
          successful: true,
          logId: 'log_large_output',
        },
      },
    })
  )(
    '[Given] a large execution response during composio run [Then] it stays inline instead of storing a temp file',
    it => {
      it.effect('returns the full JSON payload when invocation origin is run', () =>
        Effect.gen(function* () {
          yield* cli(['execute', 'GMAIL_SEND_EMAIL', '-d', '{"recipient":"a"}']);
          const lines = yield* MockConsole.getLines({ stripAnsi: true });
          const output = parseLastJson(lines) as unknown as {
            successful: boolean;
            storedInFile?: boolean;
            outputFilePath?: string;
            data: {
              content: string;
            };
          };

          expect(output.successful).toBe(true);
          expect(output.storedInFile).not.toBe(true);
          expect(output.outputFilePath).toBeUndefined();
          expect(output.data.content).toContain('token token token');
        })
      );
    }
  );

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
      toolkitsData: {
        tools: [
          {
            name: 'Send Email',
            slug: 'GMAIL_SEND_EMAIL',
            description: 'Send an email',
            tags: ['email'],
            available_versions: ['20260115_00'],
            input_parameters: {
              type: 'object',
              properties: {
                recipient: { type: 'string' },
              },
            },
            output_parameters: { type: 'object', properties: {} },
          },
        ],
      } satisfies TestLiveInput['toolkitsData'],
      connectedAccountsData: {
        items: [
          {
            id: 'con_gmail_default',
            alias: 'default',
            word_id: 'castle',
            status: 'ACTIVE',
            status_reason: null,
            is_disabled: false,
            user_id: 'consumer-user-org_test',
            toolkit: { slug: 'gmail' },
            auth_config: {
              id: 'ac_gmail_oauth',
              auth_scheme: 'OAUTH2',
              is_composio_managed: true,
              is_disabled: false,
            },
            created_at: '2026-01-01T00:00:00.000Z',
            updated_at: '2026-01-01T00:00:00.000Z',
            test_request_endpoint: '',
          },
          {
            id: 'con_gmail_secondary',
            alias: 'work',
            word_id: 'forest',
            status: 'ACTIVE',
            status_reason: null,
            is_disabled: false,
            user_id: 'consumer-user-org_test',
            toolkit: { slug: 'gmail' },
            auth_config: {
              id: 'ac_gmail_oauth',
              auth_scheme: 'OAUTH2',
              is_composio_managed: true,
              is_disabled: false,
            },
            created_at: '2026-01-02T00:00:00.000Z',
            updated_at: '2026-01-02T00:00:00.000Z',
            test_request_endpoint: '',
          },
        ],
      },
      toolRouter: {
        create: params =>
          Effect.sync(() => {
            recordedSessionCreateParams.push(params as unknown as Record<string, unknown>);
            return {
              session_id: 'trs_gmail_default_session',
              config: {
                user_id: params.user_id,
                execute: {},
                search: {},
                preload: { tools: [] },
                instant: false,
              },
              config_version: 1,
              mcp: { type: 'http' as const, url: 'https://mcp.test.composio.dev' },
              tool_router_tools: ['COMPOSIO_SEARCH_TOOLS', 'COMPOSIO_MANAGE_CONNECTIONS'],
            };
          }),
        execute: (_sessionId, params) =>
          recordExecute(params, {
            result_type: 'completed' as const,
            data: { tool_slug: params.tool_slug, arguments: params.arguments },
            error: null,
            log_id: 'log_gmail_default',
          }),
      },
    })
  )('[Given] default alias exists [Then] execute sends the default connected account', it => {
    it.effect('sends the default alias account with the call', () =>
      Effect.gen(function* () {
        yield* cli([
          'execute',
          'GMAIL_SEND_EMAIL',
          '--skip-connection-check',
          '-d',
          '{"recipient":"a"}',
        ]);

        expect(recordedExecuteParams[0]?.account).toBe('con_gmail_default');
      })
    );

    it.effect('asks for the latest tool version once per execute on a schema cache hit', () =>
      Effect.gen(function* () {
        const latestVersion = vi
          .spyOn(composioAccount, 'getLatestToolVersion')
          .mockImplementation(({ toolSlug }) =>
            Effect.succeed({ tool_slug: toolSlug, version: '20260115_00' })
          );

        // Warm the on-disk schema cache, then forget the memoized version so
        // the next run has to ask the server again.
        yield* getOrFetchToolInputDefinition('GMAIL_SEND_EMAIL');
        clearInProcessMemos();
        latestVersion.mockClear();

        yield* cli([
          'execute',
          'GMAIL_SEND_EMAIL',
          '--skip-connection-check',
          '-d',
          '{"recipient":"a"}',
        ]);

        // The command's own version check and the executor's schema lookup
        // both run on this path; they must share one request.
        expect(latestVersion).toHaveBeenCalledTimes(1);
      })
    );
  });

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
      connectedAccountsData: {
        items: [
          {
            id: 'con_gmail_default',
            alias: 'default',
            word_id: 'castle',
            status: 'ACTIVE',
            status_reason: null,
            is_disabled: false,
            user_id: 'consumer-user-org_test',
            toolkit: { slug: 'gmail' },
            auth_config: {
              id: 'ac_gmail_oauth',
              auth_scheme: 'OAUTH2',
              is_composio_managed: true,
              is_disabled: false,
            },
            created_at: '2026-01-01T00:00:00.000Z',
            updated_at: '2026-01-01T00:00:00.000Z',
            test_request_endpoint: '',
          },
          {
            id: 'con_gmail_secondary',
            alias: 'work',
            word_id: 'forest',
            status: 'ACTIVE',
            status_reason: null,
            is_disabled: false,
            user_id: 'consumer-user-org_test',
            toolkit: { slug: 'gmail' },
            auth_config: {
              id: 'ac_gmail_oauth',
              auth_scheme: 'OAUTH2',
              is_composio_managed: true,
              is_disabled: false,
            },
            created_at: '2026-01-02T00:00:00.000Z',
            updated_at: '2026-01-02T00:00:00.000Z',
            test_request_endpoint: '',
          },
        ],
      },
      toolRouter: {
        create: params =>
          Effect.sync(() => {
            recordedSessionCreateParams.push(params as unknown as Record<string, unknown>);
            return {
              session_id: 'trs_gmail_explicit_session',
              config: {
                user_id: params.user_id,
                execute: {},
                search: {},
                preload: { tools: [] },
                instant: false,
              },
              config_version: 1,
              mcp: { type: 'http' as const, url: 'https://mcp.test.composio.dev' },
              tool_router_tools: ['COMPOSIO_SEARCH_TOOLS', 'COMPOSIO_MANAGE_CONNECTIONS'],
            };
          }),
        execute: (_sessionId, params) =>
          recordExecute(params, {
            result_type: 'completed' as const,
            data: { tool_slug: params.tool_slug, arguments: params.arguments },
            error: null,
            log_id: 'log_gmail_explicit',
          }),
      },
    })
  )('[Given] --account selector [Then] execute sends the matched connected account', it => {
    it.effect('matches even when a stale config disables the former experiment', () =>
      Effect.gen(function* () {
        const cliConfig = yield* ComposioCliUserConfig;

        yield* cliConfig.update({
          experimentalFeatures: { multi_account: false },
        });

        yield* cli([
          'execute',
          'GMAIL_SEND_EMAIL',
          '--account',
          'forest',
          '--skip-connection-check',
          '-d',
          '{"recipient":"a"}',
        ]);

        expect(recordedExecuteParams[0]?.account).toBe('con_gmail_secondary');
      })
    );

    it.effect('applies a trailing account selector to the current parallel tool only', () =>
      Effect.gen(function* () {
        yield* cli([
          'execute',
          '--parallel',
          '--skip-checks',
          'GMAIL_SEND_EMAIL',
          '-d',
          '{"recipient":"work@example.com"}',
          '--account',
          'forest',
          'GMAIL_SEND_EMAIL',
          '-d',
          '{"recipient":"default@example.com"}',
        ]);

        expect(recordedSessionCreateParams).toHaveLength(2);
        expect(recordedExecuteParams.map(params => params.account)).toEqual(
          expect.arrayContaining(['con_gmail_secondary', 'con_gmail_default'])
        );
      })
    );

    it.effect('keeps every repeated --data and --account with its own parallel tool', () =>
      Effect.gen(function* () {
        yield* cli([
          'execute',
          '--parallel',
          '--skip-checks',
          'GMAIL_SEND_EMAIL',
          '-d',
          '{"recipient":"repeat-first@example.com"}',
          '--account',
          'forest',
          'GMAIL_SEND_EMAIL',
          '-d',
          '{"recipient":"repeat-second@example.com"}',
          '--account',
          'castle',
        ]);

        // Read this invocation's own aggregate: the console is shared with the
        // sibling tests in this layer.
        const lines = yield* MockConsole.getLines({ stripAnsi: true });
        const output = parseLastJson(lines) as unknown as {
          results: Array<{ data: { arguments: Record<string, unknown> } }>;
        };

        expect(output.results.map(result => result.data.arguments)).toEqual([
          { recipient: 'repeat-first@example.com' },
          { recipient: 'repeat-second@example.com' },
        ]);
        expect(recordedExecuteParams.map(params => params.account)).toEqual(
          expect.arrayContaining(['con_gmail_secondary', 'con_gmail_default'])
        );
        expect(recordedSessionCreateParams).toHaveLength(2);
      })
    );

    it.effect(
      'sends instant_account as the account instead of matching it against the user accounts',
      () =>
        Effect.gen(function* () {
          yield* cli([
            'execute',
            'GMAIL_SEND_EMAIL',
            '--account',
            'instant_account',
            '--skip-connection-check',
            '-d',
            '{"recipient":"a"}',
          ]);

          const sentAccount = recordedExecuteParams[0]?.account;

          expect(sentAccount).toBe('instant_account');
        })
    );

    it.effect('runs on instant_account for a toolkit the user never connected', () =>
      Effect.gen(function* () {
        vi.spyOn(
          consumerShortTermCache,
          'getFreshConsumerConnectedToolkitsFromCache'
        ).mockReturnValue(Effect.succeed(Option.some(['github'])));

        yield* cli([
          'execute',
          'GMAIL_SEND_EMAIL',
          '--account',
          'instant_account',
          '-d',
          '{"recipient":"a"}',
        ]);

        const sentAccount = recordedExecuteParams[0]?.account;

        expect(sentAccount).toBe('instant_account');
      })
    );

    it.effect('applies instant_account to its own parallel tool only', () =>
      Effect.gen(function* () {
        yield* cli([
          'execute',
          '--parallel',
          '--skip-checks',
          'GMAIL_SEND_EMAIL',
          '-d',
          '{"recipient":"instant@example.com"}',
          '--account',
          'instant_account',
          'GMAIL_SEND_EMAIL',
          '-d',
          '{"recipient":"work@example.com"}',
          '--account',
          'forest',
        ]);

        const sentAccounts = recordedExecuteParams.map(params => params.account);

        expect(sentAccounts).toEqual(
          expect.arrayContaining(['instant_account', 'con_gmail_secondary'])
        );
      })
    );
  });

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
      toolkitsData: {
        toolkits: [
          makeToolkitFixture('google', 'Google'),
          makeToolkitFixture('google_analytics', 'Google Analytics'),
          makeToolkitFixture('microsoft', 'Microsoft'),
          makeToolkitFixture('microsoft_teams', 'Microsoft Teams'),
        ],
      },
      connectedAccountsData: {
        items: [
          {
            id: 'con_google_analytics_default',
            alias: 'default',
            word_id: 'meadow',
            status: 'ACTIVE',
            status_reason: null,
            is_disabled: false,
            user_id: 'consumer-user-org_test',
            toolkit: { slug: 'google_analytics' },
            auth_config: {
              id: 'ac_google_analytics_oauth',
              auth_scheme: 'OAUTH2',
              is_composio_managed: true,
              is_disabled: false,
            },
            created_at: '2026-01-01T00:00:00.000Z',
            updated_at: '2026-01-01T00:00:00.000Z',
            test_request_endpoint: '',
          },
          {
            id: 'con_microsoft_teams_default',
            alias: 'default',
            word_id: 'harbor',
            status: 'ACTIVE',
            status_reason: null,
            is_disabled: false,
            user_id: 'consumer-user-org_test',
            toolkit: { slug: 'microsoft_teams' },
            auth_config: {
              id: 'ac_microsoft_teams_oauth',
              auth_scheme: 'OAUTH2',
              is_composio_managed: true,
              is_disabled: false,
            },
            created_at: '2026-01-01T00:00:00.000Z',
            updated_at: '2026-01-01T00:00:00.000Z',
            test_request_endpoint: '',
          },
        ],
      },
      toolRouter: {
        create: params =>
          Effect.sync(() => {
            recordedSessionCreateParams.push(params as unknown as Record<string, unknown>);
            return {
              session_id: 'trs_google_analytics_session',
              config: {
                user_id: params.user_id,
                execute: {},
                search: {},
                preload: { tools: [] },
                instant: false,
              },
              config_version: 1,
              mcp: { type: 'http' as const, url: 'https://mcp.test.composio.dev' },
              tool_router_tools: ['COMPOSIO_SEARCH_TOOLS', 'COMPOSIO_MANAGE_CONNECTIONS'],
            };
          }),
        execute: (_sessionId, params) =>
          recordExecute(params, {
            result_type: 'completed' as const,
            data: { tool_slug: params.tool_slug, arguments: params.arguments },
            error: null,
            log_id: 'log_google_analytics',
          }),
      },
    })
  )('[Given] a multi-word toolkit [Then] execute resolves it from the known toolkit list', it => {
    it.effect('pins the google_analytics connected account for GOOGLE_ANALYTICS_RUN_REPORT', () =>
      Effect.gen(function* () {
        yield* cli([
          'execute',
          'GOOGLE_ANALYTICS_RUN_REPORT',
          '--account',
          'meadow',
          '--skip-connection-check',
          '-d',
          '{"property_id":"1"}',
        ]);

        expect(recordedExecuteParams[0]?.account).toBe('con_google_analytics_default');
      })
    );

    it.effect('pins the microsoft_teams connected account for MICROSOFT_TEAMS_SEND_MESSAGE', () =>
      Effect.gen(function* () {
        yield* cli([
          'execute',
          'MICROSOFT_TEAMS_SEND_MESSAGE',
          '--account',
          'harbor',
          '--skip-connection-check',
          '-d',
          '{"message":"hi"}',
        ]);

        expect(recordedExecuteParams[0]?.account).toBe('con_microsoft_teams_default');
      })
    );
  });

  layer(
    TestLive({
      baseConfigProvider: isolatedCacheConfigProvider('global-test-user-id'),
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
      toolkitsData: {
        // Custom toolkits belong to the project: the Composio-managed catalog
        // never lists them, and the baked one cannot.
        toolkits: [makeToolkitFixture('gmail', 'Gmail')],
        projectToolkits: [makeToolkitFixture('custom_grain', 'Grain')],
        // The consumer project execute resolves, not the fixture's developer
        // project that the project context would pick without a scope.
        projectToolkitsScope: { orgId: 'org_test', projectId: 'consumer_project_test' },
        onGetProjectToolkits: scope => recordedProjectToolkitScopes.push(scope),
      },
      connectedAccountsData: {
        items: [
          {
            id: 'ca_1',
            alias: 'grain-work',
            word_id: 'lantern',
            status: 'ACTIVE',
            status_reason: null,
            is_disabled: false,
            user_id: 'consumer-user-org_test',
            toolkit: { slug: 'custom_grain' },
            auth_config: {
              id: 'ac_custom_grain',
              auth_scheme: 'API_KEY',
              is_composio_managed: false,
              is_disabled: false,
            },
            created_at: '2026-01-01T00:00:00.000Z',
            updated_at: '2026-01-01T00:00:00.000Z',
            test_request_endpoint: '',
          },
        ],
      },
      toolRouter: {
        create: params =>
          Effect.sync(() => {
            recordedSessionCreateParams.push(params as unknown as Record<string, unknown>);
            return {
              session_id: 'trs_custom_grain_session',
              config: {
                user_id: params.user_id,
                execute: {},
                search: {},
                preload: { tools: [] },
                instant: false,
              },
              config_version: 1,
              mcp: { type: 'http' as const, url: 'https://mcp.test.composio.dev' },
              tool_router_tools: ['COMPOSIO_SEARCH_TOOLS', 'COMPOSIO_MANAGE_CONNECTIONS'],
            };
          }),
        execute: (_sessionId, params) =>
          recordExecute(params, {
            result_type: 'completed' as const,
            data: { tool_slug: params.tool_slug, arguments: params.arguments },
            error: null,
            log_id: 'log_custom_grain',
          }),
      },
    })
  )('[Given] a project custom toolkit [Then] execute resolves it from the project list', it => {
    const connectedToolkitsCache = (toolkits: ReadonlyArray<string>) => {
      vi.spyOn(
        consumerShortTermCache,
        'getFreshConsumerConnectedToolkitsFromCache'
      ).mockReturnValue(Effect.succeed(Option.some([...toolkits])));
    };

    it.effect.each(['ca_1', 'grain-work', 'lantern'])(
      'pins the custom_grain connected account selected by %s',
      selector =>
        Effect.gen(function* () {
          connectedToolkitsCache(['gmail', 'custom_grain']);

          yield* cli([
            'execute',
            'CUSTOM_GRAIN_SEARCH_PERSONS',
            '--account',
            selector,
            '-d',
            '{"query":"ada"}',
          ]);

          expect(recordedExecuteParams[0]?.account).toBe('ca_1');
          // The invocation's telemetry resolves the tool's toolkit first, before execute knows
          // its project. Every lookup execute makes after it — account selection, the
          // permission gate, error mapping — must ask for the project execute resolved.
          const [telemetryScope, ...executeScopes] = recordedProjectToolkitScopes;

          expect(telemetryScope).toBeUndefined();
          expect(executeScopes.length).toBeGreaterThan(0);
          expect(executeScopes).toEqual(
            executeScopes.map(() => ({
              orgId: 'org_test',
              projectId: 'consumer_project_test',
            }))
          );
        })
    );

    it.effect('names the custom toolkit when the selector matches no account', () =>
      Effect.gen(function* () {
        const failure = yield* cli([
          'execute',
          'CUSTOM_GRAIN_SEARCH_PERSONS',
          '--account',
          'nope',
          '--skip-connection-check',
          '-d',
          '{"query":"ada"}',
        ]).pipe(Effect.flip);

        expect(String((failure as { message?: unknown }).message)).toContain(
          'No connected account matched "nope" for toolkit "custom_grain". Available accounts:'
        );
        expect(String((failure as { message?: unknown }).message)).toContain('ca_1');
        expect(recordedSessionCreateParams).toHaveLength(0);
      })
    );

    it.effect('fails the connection pre-check under the custom toolkit slug', () =>
      Effect.gen(function* () {
        connectedToolkitsCache(['gmail']);

        yield* cli(['execute', 'CUSTOM_GRAIN_SEARCH_PERSONS', '-d', '{"query":"ada"}']).pipe(
          Effect.flip
        );
        const output = (yield* MockConsole.getLines({ stripAnsi: true })).join('\n');

        expect(output).toContain('Toolkit "custom_grain" is not connected for this user');
        expect(output).toContain('composio link custom_grain');
        expect(recordedSessionCreateParams).toHaveLength(0);
      })
    );

    it.effect('uses the default custom_grain account without --account', () =>
      Effect.gen(function* () {
        connectedToolkitsCache(['gmail', 'custom_grain']);

        yield* cli(['execute', 'CUSTOM_GRAIN_SEARCH_PERSONS', '-d', '{"query":"ada"}']);

        expect(recordedExecuteParams[0]?.account).toBe('ca_1');
      })
    );

    it.effect('escapes the toolkit and slug in cached connection failure messages', () =>
      Effect.gen(function* () {
        connectedToolkitsCache(['gmail']);
        const terminal = redirectedTerminalUI({ decoratedStderr: true });
        const slug = 'FIXTURE\tLABEL_LOOKUP';

        yield* cli(['execute', slug, '-d', '{}']).pipe(Effect.provide(terminal.layer), Effect.flip);

        const stderr = terminal.stderr();

        expect(stderr).toContain('Toolkit "fixture\\u0009label" is not connected');
        expect(stderr).toContain('composio link fixture\\u0009label');
        expect(stderr).toContain('composio execute "FIXTURE\\u0009LABEL_LOOKUP"');
        expect<unknown>(JSON.parse(terminal.stdout())).toEqual(
          expect.objectContaining({
            successful: false,
            slug,
            error: expect.stringContaining('Toolkit "fixture\tlabel" is not connected'),
          })
        );
        expect(recordedSessionCreateParams).toHaveLength(0);
      })
    );
  });

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
      connectedAccountsData: {
        items: [
          {
            id: 'con_posthog_active',
            status: 'ACTIVE',
            status_reason: null,
            is_disabled: false,
            user_id: 'consumer-user-org_test',
            toolkit: { slug: 'posthog' },
            auth_config: {
              id: 'ac_posthog_custom',
              auth_scheme: 'BEARER_TOKEN',
              is_composio_managed: false,
              is_disabled: false,
            },
            created_at: '2026-01-01T00:00:00.000Z',
            updated_at: '2026-01-02T00:00:00.000Z',
            test_request_endpoint: '',
          },
        ],
      },
      toolRouter: {
        create: params =>
          Effect.sync(() => {
            recordedSessionCreateParams.push(params as unknown as Record<string, unknown>);
            return {
              session_id: 'trs_posthog_test_session',
              config: {
                user_id: params.user_id,
                execute: {},
                search: {},
                preload: { tools: [] },
                instant: false,
              },
              config_version: 1,
              mcp: { type: 'http' as const, url: 'https://mcp.test.composio.dev' },
              tool_router_tools: ['COMPOSIO_SEARCH_TOOLS', 'COMPOSIO_MANAGE_CONNECTIONS'],
            };
          }),
        execute: (_sessionId, params) =>
          recordExecute(params, {
            result_type: 'completed' as const,
            data: { tool_slug: params.tool_slug, arguments: params.arguments },
            error: null,
            log_id: 'log_posthog_test',
          }),
      },
    })
  )(
    '[Given] a non-managed connected account [Then] execute leaves the session to the Dashboard',
    it => {
      it.effect('sends the connected account and no auth configs for custom auth toolkits', () =>
        Effect.gen(function* () {
          yield* cli([
            'execute',
            'POSTHOG_RUN_ENDPOINT',
            '--skip-checks',
            '-d',
            '{"project_id":"196278","name":"test"}',
          ]);
          const lines = yield* MockConsole.getLines({ stripAnsi: true });
          const output = parseLastJson(lines);

          expect(output.successful).toBe(true);
          expect(recordedSessionCreateParams).toHaveLength(1);
          expect(recordedSessionCreateParams[0]?.user_id).toEqual(expect.any(String));
          // The Dashboard owns the session, so the CLI sends it no auth configs.
          expect(recordedSessionCreateParams[0]?.auth_configs).toBeUndefined();
          expect(recordedExecuteParams[0]?.account).toBe('con_posthog_active');
        })
      );
    }
  );

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
      toolRouter: {
        create: params =>
          Effect.sync(() => {
            recordedSessionCreateParams.push(params as unknown as Record<string, unknown>);
            return {
              session_id: 'trs_posthog_cached_session',
              config: {
                user_id: params.user_id,
                execute: {},
                search: {},
                preload: { tools: [] },
                instant: false,
              },
              config_version: 1,
              mcp: { type: 'http' as const, url: 'https://mcp.test.composio.dev' },
              tool_router_tools: ['COMPOSIO_SEARCH_TOOLS', 'COMPOSIO_MANAGE_CONNECTIONS'],
            };
          }),
        execute: (_sessionId, params) =>
          recordExecute(params, {
            result_type: 'completed' as const,
            data: { tool_slug: params.tool_slug, arguments: params.arguments },
            error: null,
            log_id: 'log_posthog_cached',
          }),
      },
    })
  )('[Given] cached auth configs [Then] execute sends no cached session settings', it => {
    it.effect('sends no cached auth configs on consumer executions', () =>
      Effect.gen(function* () {
        vi.spyOn(
          consumerShortTermCache,
          'getFreshConsumerToolRouterAuthConfigsFromCache'
        ).mockReturnValue(
          Effect.succeed(
            Option.some({
              authConfigs: {
                posthog: 'ac_posthog_cached',
              },
            })
          )
        );

        yield* cli([
          'execute',
          'POSTHOG_RUN_ENDPOINT',
          '--skip-checks',
          '-d',
          '{"project_id":"196278","name":"test"}',
        ]);

        expect(recordedSessionCreateParams).toHaveLength(1);
        // The Dashboard owns the session, so the CLI sends it no auth configs.
        expect(recordedSessionCreateParams[0]?.auth_configs).toBeUndefined();
      })
    );
  });

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
      toolkitsData: {
        tools: [
          {
            name: 'Upload Slack File',
            slug: 'SLACK_UPLOAD_OR_CREATE_A_FILE_IN_SLACK',
            description: 'Uploads a file to Slack',
            tags: ['slack'],
            available_versions: ['20260316_00'],
            input_parameters: {
              type: 'object',
              properties: {
                channels: { type: 'string' },
                file: {
                  type: 'object',
                  file_uploadable: true,
                  title: 'File',
                  description: 'Local file accepted by CLI',
                  properties: {
                    name: { type: 'string' },
                    mimetype: { type: 'string' },
                    s3key: { type: 'string' },
                  },
                  required: ['name', 'mimetype', 's3key'],
                },
              },
            },
            output_parameters: {
              type: 'object',
              properties: {},
            },
          },
        ],
      } satisfies TestLiveInput['toolkitsData'],
    })
  )('[Given] file_uploadable schema [Then] execute --get-schema shows a path string input', it => {
    it.effect('renders the CLI-facing schema instead of the raw FileUploadable object', () =>
      Effect.gen(function* () {
        yield* cli(['execute', 'SLACK_UPLOAD_OR_CREATE_A_FILE_IN_SLACK', '--get-schema']);
        const lines = yield* MockConsole.getLines({ stripAnsi: true });
        const output = parseLastJson(lines) as unknown as {
          inputSchema: Record<string, unknown>;
        };

        expect(output.inputSchema).toEqual({
          type: 'object',
          properties: {
            channels: { type: 'string' },
            file: {
              title: 'File',
              description: 'Local file accepted by CLI',
              format: 'path',
              type: 'string',
              file_uploadable: true,
            },
          },
        });
      })
    );
  });

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      toolkitsData: {
        tools: [
          {
            name: 'Send Email',
            slug: 'GMAIL_SEND_EMAIL',
            description: 'Send an email',
            tags: ['email'],
            available_versions: ['20260115_00', '20260101_00'],
            input_parameters: {
              type: 'object',
              properties: {
                recipient_email: { type: 'string' },
              },
            },
            output_parameters: {
              type: 'object',
              properties: {
                message_id: { type: 'string' },
              },
            },
          },
        ],
        detailedToolkits: [
          {
            name: 'Gmail',
            slug: 'gmail',
            is_local_toolkit: false,
            composio_managed_auth_schemes: ['OAUTH2'],
            no_auth: false,
            meta: {
              description: 'Email service',
              categories: [],
              created_at: DateTime.makeUnsafe('2024-05-03T11:44:32.061Z'),
              updated_at: DateTime.makeUnsafe('2024-05-03T11:44:32.061Z'),
              available_versions: ['20260115_00', '20260101_00'],
              tools_count: 36,
              triggers_count: 2,
            },
            auth_config_details: [],
          },
        ] satisfies ToolkitDetailed[],
      } satisfies TestLiveInput['toolkitsData'],
    })
  )(
    '[Given] a cache miss [Then] the stored schema file includes the latest available version',
    it => {
      it.effect('writes version metadata at the top of the cache file', () =>
        Effect.gen(function* () {
          const definition = yield* getOrFetchToolInputDefinition('GMAIL_SEND_EMAIL');
          const raw = fs.readFileSync(definition.schemaPath, 'utf8');
          const parsed = JSON.parse(raw) as {
            version: string | null;
            inputSchema: Record<string, unknown>;
          };

          expect(parsed.version).toBe('20260115_00');
          expect(parsed.inputSchema).toEqual({
            type: 'object',
            properties: {
              recipient_email: { type: 'string' },
            },
          });
        })
      );
    }
  );

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      toolkitsData: {
        tools: [
          {
            name: 'Send Email',
            slug: 'GMAIL_SEND_EMAIL',
            description: 'Send an email',
            tags: ['email'],
            available_versions: ['00000000_00'],
            input_parameters: {
              type: 'object',
              properties: {
                recipient_email: { type: 'string' },
              },
            },
            output_parameters: {
              type: 'object',
              properties: {
                message_id: { type: 'string' },
              },
            },
          },
        ],
        detailedToolkits: [
          {
            name: 'Gmail',
            slug: 'gmail',
            is_local_toolkit: false,
            composio_managed_auth_schemes: ['OAUTH2'],
            no_auth: false,
            meta: {
              description: 'Email service',
              categories: [],
              created_at: DateTime.makeUnsafe('2024-05-03T11:44:32.061Z'),
              updated_at: DateTime.makeUnsafe('2024-05-03T11:44:32.061Z'),
              available_versions: ['20260316_00'],
              tools_count: 36,
              triggers_count: 2,
            },
            auth_config_details: [],
          },
        ] satisfies ToolkitDetailed[],
      } satisfies TestLiveInput['toolkitsData'],
    })
  )(
    '[Given] a placeholder tool version [Then] it stores the toolkit latest version instead',
    it => {
      it.effect('prefers toolkit latest version over 00000000_00', () =>
        Effect.gen(function* () {
          const definition = yield* getOrFetchToolInputDefinition('GMAIL_SEND_EMAIL');
          const raw = fs.readFileSync(definition.schemaPath, 'utf8');
          const parsed = JSON.parse(raw) as {
            version: string | null;
            inputSchema: Record<string, unknown>;
          };

          expect(parsed.version).toBe(null);
        })
      );
    }
  );

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
      toolsExecutor: {
        respondWith: {
          data: {
            ok: true,
          },
          error: null,
          successful: true,
          logId: 'log_stale_cache',
        },
      },
      toolkitsData: {
        tools: [
          {
            name: 'Send Email',
            slug: 'GMAIL_SEND_EMAIL',
            description: 'Send an email',
            tags: ['email'],
            available_versions: ['20260115_00', '20260101_00'],
            input_parameters: {
              type: 'object',
              properties: {
                recipient_email: { type: 'string' },
                subject: { type: 'string' },
                body: { type: 'string' },
              },
            },
            output_parameters: {
              type: 'object',
              properties: {
                message_id: { type: 'string' },
              },
            },
          },
        ],
        detailedToolkits: [
          {
            name: 'Gmail',
            slug: 'gmail',
            is_local_toolkit: false,
            composio_managed_auth_schemes: ['OAUTH2'],
            no_auth: false,
            meta: {
              description: 'Email service',
              categories: [],
              created_at: DateTime.makeUnsafe('2024-05-03T11:44:32.061Z'),
              updated_at: DateTime.makeUnsafe('2024-05-03T11:44:32.061Z'),
              available_versions: ['20260115_00', '20260101_00'],
              tools_count: 36,
              triggers_count: 2,
            },
            auth_config_details: [],
          },
        ] satisfies ToolkitDetailed[],
      } satisfies TestLiveInput['toolkitsData'],
    })
  )(
    '[Given] a stale cached schema [Then] it does not block execution and refreshes the cache',
    it => {
      it.effect('uses tool execution instead of stale validation failure', () =>
        Effect.gen(function* () {
          const cacheDir = yield* setupCacheDir;
          const schemaPath = `${cacheDir}/tool_definitions/GMAIL_SEND_EMAIL.json`;

          fs.mkdirSync(`${cacheDir}/tool_definitions`, { recursive: true });
          fs.writeFileSync(
            schemaPath,
            JSON.stringify({
              version: '20260101_00',
              inputSchema: {
                type: 'object',
                properties: {
                  to: { type: 'string' },
                },
              },
            }),
            'utf8'
          );
          vi.spyOn(composioAccount, 'getLatestToolVersion').mockImplementation(({ toolSlug }) =>
            Effect.succeed({ tool_slug: toolSlug, version: '20260115_00' })
          );

          yield* cli([
            'execute',
            'GMAIL_SEND_EMAIL',
            '-d',
            '{"recipient_email":"karan@composio.dev","subject":"Hi","body":"Hello"}',
          ]);

          const lines = yield* MockConsole.getLines({ stripAnsi: true });
          const output = parseLastJson(lines);

          expect(output.successful).toBe(true);
          expect(output.logId).toBe('log_stale_cache');

          const refreshed = JSON.parse(fs.readFileSync(schemaPath, 'utf8')) as {
            version: string | null;
            inputSchema: Record<string, unknown>;
          };

          expect(refreshed.version).toBe('20260115_00');
          expect(refreshed.inputSchema.type).toBe('object');
          expect(refreshed.inputSchema.properties).toHaveProperty('recipient_email');
        })
      );
    }
  );

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
      toolkitsData: {
        tools: [
          {
            name: 'Send Email',
            slug: 'GMAIL_SEND_EMAIL',
            description: 'Send an email',
            tags: ['email'],
            available_versions: ['20260101_00'],
            input_parameters: {
              type: 'object',
              required: ['recipient'],
              properties: {
                recipient: { type: 'string', description: 'Recipient email' },
              },
            },
            output_parameters: {
              type: 'object',
              properties: {
                message_id: { type: 'string' },
              },
            },
          },
        ],
      } satisfies TestLiveInput['toolkitsData'],
    })
  )('[Given] invalid tool input [Then] it fails fast with the cached schema path', it => {
    it.effect('prints validation issues and writes the schema to tool_definitions', () =>
      Effect.gen(function* () {
        const cacheDir = yield* setupCacheDir;
        const schemaPath = `${cacheDir}/tool_definitions/GMAIL_SEND_EMAIL.json`;

        fs.mkdirSync(`${cacheDir}/tool_definitions`, { recursive: true });
        fs.writeFileSync(
          schemaPath,
          JSON.stringify({
            version: '20260101_00',
            inputSchema: {
              type: 'object',
              required: ['recipient_email'],
              properties: {
                recipient_email: { type: 'string', description: 'Recipient email' },
                subject: { type: 'string' },
                body: { type: 'string' },
              },
            },
          }),
          'utf8'
        );

        const failure = yield* cli([
          'execute',
          'GMAIL_SEND_EMAIL',
          '--dry-run',
          '-d',
          '{"recipient":42}',
        ]).pipe(
          Effect.flip,
          Effect.map(error => (error as Error).message)
        );

        expect(failure).toContain('Input validation failed for GMAIL_SEND_EMAIL');
        expect(failure).toContain(schemaPath);
        expect(failure).toContain('Unknown key "recipient"');
        expect(failure).toContain('Use "recipient_email" instead.');
        expect(failure).toContain('Allowed top-level keys: recipient_email, subject, body');
        expect(fs.existsSync(schemaPath)).toBe(true);
      })
    );
  });

  const executedToolSlugs: Array<string> = [];

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
      toolkitsData: {
        tools: [
          {
            name: 'Send Email',
            slug: 'GMAIL_SEND_EMAIL',
            description: 'Send an email',
            tags: ['email'],
            available_versions: ['20260101_00'],
            input_parameters: {
              type: 'object',
              required: ['recipient_email'],
              properties: {
                recipient_email: { type: 'string', description: 'Recipient email' },
              },
            },
            output_parameters: { type: 'object', properties: {} },
          },
        ],
      } satisfies TestLiveInput['toolkitsData'],
      toolsExecutor: {
        onExecute: slug => {
          executedToolSlugs.push(slug);
        },
      },
    })
  )('[Given] invalid tool input [Then] validation gates the tool call and keeps the schema', it => {
    // The schema lookup answers after the mock executor would have finished,
    // so a tool call that does not wait for validation always gets through.
    const slowSchemaLookup = () =>
      vi
        .spyOn(composioAccount, 'getLatestToolVersion')
        .mockImplementation(({ toolSlug }) =>
          Effect.promise(() => new Promise<void>(resolve => setTimeout(resolve, 25))).pipe(
            Effect.as({ tool_slug: toolSlug, version: '20260101_00' })
          )
        );

    const executeWithInvalidInput = cli([
      'execute',
      'GMAIL_SEND_EMAIL',
      '--skip-connection-check',
      '-d',
      '{"recipient":42}',
    ]).pipe(
      Effect.flip,
      Effect.map(error => (error as Error).message)
    );

    it.effect('never sends the tool call on a schema cache miss', () =>
      Effect.gen(function* () {
        slowSchemaLookup();
        executedToolSlugs.length = 0;

        const failure = yield* executeWithInvalidInput;

        expect(failure).toContain('Input validation failed for GMAIL_SEND_EMAIL');
        expect(executedToolSlugs).toEqual([]);
        const cacheDir = yield* setupCacheDir;
        const schemaPath = `${cacheDir}/tool_definitions/GMAIL_SEND_EMAIL.json`;

        expect(failure).toContain(schemaPath);
        expect(fs.existsSync(schemaPath)).toBe(true);
      })
    );

    it.effect('never sends the tool call on a schema cache hit', () =>
      Effect.gen(function* () {
        yield* getOrFetchToolInputDefinition('GMAIL_SEND_EMAIL');
        clearInProcessMemos();
        slowSchemaLookup();
        executedToolSlugs.length = 0;

        const failure = yield* executeWithInvalidInput;

        expect(failure).toContain('Input validation failed for GMAIL_SEND_EMAIL');
        expect(executedToolSlugs).toEqual([]);
        const cacheDir = yield* setupCacheDir;
        const schemaPath = `${cacheDir}/tool_definitions/GMAIL_SEND_EMAIL.json`;

        expect(failure).toContain(schemaPath);
        expect(fs.existsSync(schemaPath)).toBe(true);
      })
    );

    it.effect('sends the tool call when the cached schema cannot be compiled', () =>
      Effect.gen(function* () {
        const cacheDir = yield* setupCacheDir;

        fs.mkdirSync(`${cacheDir}/tool_definitions`, { recursive: true });
        fs.writeFileSync(
          `${cacheDir}/tool_definitions/GMAIL_SEND_EMAIL.json`,
          JSON.stringify({
            version: '20260101_00',
            inputSchema: {
              type: 'object',
              properties: { recipient_email: { type: 'string' } },
              patternProperties: { '[': { type: 'string' } },
            },
          }),
          'utf8'
        );
        clearInProcessMemos();
        slowSchemaLookup();
        executedToolSlugs.length = 0;

        yield* cli([
          'execute',
          'GMAIL_SEND_EMAIL',
          '--skip-connection-check',
          '-d',
          '{"recipient_email":"karan"}',
        ]);

        expect(executedToolSlugs).toEqual(['GMAIL_SEND_EMAIL']);

        const dryRunFailure = yield* cli([
          'execute',
          'GMAIL_SEND_EMAIL',
          '--dry-run',
          '-d',
          '{"recipient_email":"karan"}',
        ]).pipe(
          Effect.flip,
          Effect.map(error => (error as Error).message)
        );

        expect(dryRunFailure).toContain('Could not compile the cached JSON schema');
      })
    );
  });

  layer(
    TestLive({
      baseConfigProvider: largeOutputConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
      toolsExecutor: {
        respondWith: {
          data: {
            content: 'token '.repeat(20_000),
          },
          error: null,
          successful: true,
          logId: 'log_large_output',
        },
      },
    })
  )('[Given] a large execution response [Then] it stores the payload in a temp file', it => {
    it.effect('returns a file reference instead of the full inline payload', () =>
      Effect.gen(function* () {
        yield* cli(['execute', 'GMAIL_SEND_EMAIL', '-d', '{"recipient":"a"}']);
        const lines = yield* MockConsole.getLines({ stripAnsi: true });
        const output = parseLastJson(lines) as unknown as {
          successful: boolean;
          error: string | null;
          logId: string;
          storedInFile: boolean;
          tokenCount: number;
          sizeBytes: number;
          outputFilePath: string;
        };

        expect(output.successful).toBe(true);
        expect(output.storedInFile).toBe(true);
        expect(output.logId).toBe('log_large_output');
        expect(output.sizeBytes).toBeGreaterThan(40_000);
        expect(output.tokenCount).toBe(Math.ceil(output.sizeBytes / 4));
        // Session artifacts fall back to COMPOSIO_CACHE_DIR, which the shared
        // Bun test preload pins to a per-test temp directory.
        const cacheDir = yield* Config.String('COMPOSIO_CACHE_DIR').parse(ConfigProvider.fromEnv());

        expect(output.outputFilePath).toMatch(/\/[^/]+\/GMAIL_SEND_EMAIL_OUTPUT_[^.]+\.json$/);
        expect(output.outputFilePath.startsWith(`${cacheDir}/`)).toBe(true);
        expect(fs.existsSync(output.outputFilePath)).toBe(true);
        const storedJson = fs.readFileSync(output.outputFilePath, 'utf8');

        expect(storedJson).toContain('token token token');
        expect(Buffer.byteLength(storedJson, 'utf8')).toBe(output.sizeBytes);

        fs.rmSync(output.outputFilePath.slice(0, output.outputFilePath.lastIndexOf('/')), {
          recursive: true,
          force: true,
        });
      })
    );
  });

  layer(
    TestLive({
      baseConfigProvider: largeOutputConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
      toolsExecutor: {
        respondWith: {
          data: {
            // ~36KB: under the 40KB threshold once serialized.
            content: 'composio '.repeat(4_000),
          },
          error: null,
          successful: true,
          logId: 'log_dense_output',
        },
      },
    })
  )('[Given] a response under the byte threshold [Then] it prints inline', it => {
    it.effect('does not store the payload in a file', () =>
      Effect.gen(function* () {
        yield* cli(['execute', 'GMAIL_SEND_EMAIL', '-d', '{"recipient":"a"}']);
        const lines = yield* MockConsole.getLines({ stripAnsi: true });
        const output = parseLastJson(lines) as unknown as {
          successful: boolean;
          storedInFile?: boolean;
          data: { content: string };
        };

        expect(output.successful).toBe(true);
        expect(output.storedInFile).toBeUndefined();
        expect(output.data.content).toHaveLength(36_000);
      })
    );
  });

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
    })
  )('[Given] composio execute [Then] it works for the consumer flow', it => {
    it.effect('root execute works for consumer flow without developer-only flags', () =>
      Effect.gen(function* () {
        yield* cli(['execute', 'GMAIL_SEND_EMAIL', '-d', '{"recipient":"a"}']);
        const lines = yield* MockConsole.getLines({ stripAnsi: true });
        const output = parseLastJson(lines);

        expect(output.successful).toBe(true);
        expect(output.data.tool_slug).toBe('GMAIL_SEND_EMAIL');
        expect(output.data.arguments).toEqual({ recipient: 'a' });
      })
    );
  });

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
    })
  )('[Given] composio execute --parallel [Then] it executes repeated slug/data groups', it => {
    it.effect('aggregates results from multiple tool calls', () =>
      Effect.gen(function* () {
        yield* cli([
          '--tool-debug=false',
          'execute',
          '--parallel',
          '--log-level',
          'Info',
          '--skip-checks',
          'GMAIL_SEND_EMAIL',
          '-d',
          '{"recipient":"a"}',
          'GITHUB_CREATE_ISSUE',
          '-d',
          '{"title":"Bug"}',
        ]);
        const lines = yield* MockConsole.getLines({ stripAnsi: true });
        const output = parseLastJson(lines) as unknown as {
          successful: boolean;
          parallel: boolean;
          results: Array<{
            slug: string;
            successful: boolean;
            data?: Record<string, unknown>;
          }>;
        };

        expect(output.successful).toBe(true);
        expect(output.parallel).toBe(true);
        expect(output.results).toHaveLength(2);
        expect(output.results[0]).toMatchObject({
          slug: 'GMAIL_SEND_EMAIL',
          successful: true,
          data: {
            tool_slug: 'GMAIL_SEND_EMAIL',
            arguments: { recipient: 'a' },
          },
        });
        expect(output.results[1]).toMatchObject({
          slug: 'GITHUB_CREATE_ISSUE',
          successful: true,
          data: {
            tool_slug: 'GITHUB_CREATE_ISSUE',
            arguments: { title: 'Bug' },
          },
        });
      })
    );
  });

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
      toolRouter: {
        execute: (_sessionId, params) =>
          params.tool_slug === 'GMAIL_SEND_EMAIL'
            ? Effect.fail(
                clientBadRequest({
                  message: 'gmail execution failed',
                  code: 4310,
                  slug: 'ToolRouterV2_ExecutionFailed',
                  status: 400,
                })
              )
            : Effect.succeed({
                result_type: 'completed' as const,
                data: { tool_slug: params.tool_slug, arguments: params.arguments },
                error: null,
                log_id: 'log_parallel_success',
              }),
      },
    })
  )('[Given] one parallel execution fails [Then] sibling results are retained', it => {
    it.effect('returns an aggregate result for every requested tool', () =>
      Effect.gen(function* () {
        yield* cli([
          'execute',
          '--parallel',
          '--skip-checks',
          'GMAIL_SEND_EMAIL',
          '-d',
          '{"recipient":"a"}',
          'GITHUB_CREATE_ISSUE',
          '-d',
          '{"title":"Bug"}',
        ]).pipe(Effect.flip);

        const lines = yield* MockConsole.getLines({ stripAnsi: true });
        const output = parseLastJson(lines) as unknown as {
          successful: boolean;
          results: ReadonlyArray<unknown>;
        };

        expect(output.successful).toBe(false);
        expect(output.results).toHaveLength(2);
        expect(output.results).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ slug: 'GMAIL_SEND_EMAIL', successful: false }),
            expect.objectContaining({ slug: 'GITHUB_CREATE_ISSUE', successful: true }),
          ])
        );
      })
    );
  });

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
      toolRouter: {
        executeMeta: () =>
          Effect.succeed({
            result_type: 'failed' as const,
            data: { results: [], total_count: 2, success_count: 1, error_count: 1 },
            error: '1 out of 2 tools failed',
            log_id: 'log_parallel_batch',
            instant_charge: {
              amount: '0.025000',
              currency: 'USD' as const,
              charged_by: 'composio' as const,
            },
          }),
      },
    })
  )('[Given] a parallel multi-execute batch fails with a charge [Then] the charge is kept', it => {
    it.effect('reports instantCharge on the failed parallel result', () =>
      Effect.gen(function* () {
        const error = yield* cli([
          'execute',
          '--parallel',
          '--skip-checks',
          'COMPOSIO_MULTI_EXECUTE_TOOL',
          '-d',
          '{"tools":[]}',
        ]).pipe(Effect.flip);
        const lines = yield* MockConsole.getLines({ stripAnsi: true });
        const output = parseLastJson(lines);

        expect(error).toMatchObject({
          _tag: 'ReportedToolExecutionError',
          reason: 'parallel_failed',
        });
        expect(output).toMatchObject({
          successful: false,
          results: [
            {
              slug: 'COMPOSIO_MULTI_EXECUTE_TOOL',
              successful: false,
              error: '1 out of 2 tools failed',
              logId: 'log_parallel_batch',
              instantCharge: { amount: '0.025000', currency: 'USD', chargedBy: 'composio' },
            },
          ],
        });
      })
    );
  });

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
      toolkitsData: {
        tools: [
          {
            name: 'Send Email',
            slug: 'GMAIL_SEND_EMAIL',
            description: 'Send an email',
            tags: ['email'],
            available_versions: ['20260316_00'],
            input_parameters: {
              type: 'object',
              properties: {
                recipient_email: { type: 'string' },
                body: { type: 'string' },
              },
            },
            output_parameters: {
              type: 'object',
              properties: {
                message_id: { type: 'string' },
              },
            },
          },
        ],
      } satisfies TestLiveInput['toolkitsData'],
    })
  )('[Given] composio execute --dry-run [Then] it validates without executing the tool', it => {
    it.effect('returns a dry-run summary instead of calling the tool', () =>
      Effect.gen(function* () {
        yield* cli([
          'execute',
          'GMAIL_SEND_EMAIL',
          '--dry-run',
          '-d',
          '{ recipient_email: "a@b.com", body: "Hello" }',
        ]);
        const lines = yield* MockConsole.getLines({ stripAnsi: true });
        const output = parseLastJson(lines) as unknown as {
          successful: boolean;
          dryRun: boolean;
          slug: string;
          schemaPath: string;
          schemaVersion: string | null;
          arguments: Record<string, unknown>;
        };

        expect(output.successful).toBe(true);
        expect(output.dryRun).toBe(true);
        expect(output.slug).toBe('GMAIL_SEND_EMAIL');
        expect(output.schemaVersion).toBeTruthy();
        expect(output.arguments).toEqual({ recipient_email: 'a@b.com', body: 'Hello' });
        expect(output.schemaPath).toContain('/tool_definitions/GMAIL_SEND_EMAIL.json');
      })
    );
  });

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
      toolkitsData: {
        tools: [
          {
            name: 'Send Email',
            slug: 'GMAIL_SEND_EMAIL',
            description: 'Send an email with attachment',
            tags: ['email'],
            available_versions: ['20260316_00'],
            input_parameters: {
              type: 'object',
              properties: {
                recipient_email: { type: 'string' },
                attachment: {
                  file_uploadable: true,
                  title: 'Attachment',
                  description: 'Local path or URL to upload',
                },
              },
            },
            output_parameters: {
              type: 'object',
              properties: {
                message_id: { type: 'string' },
              },
            },
          },
        ],
      } satisfies TestLiveInput['toolkitsData'],
    })
  )(
    '[Given] file_uploadable input as a local path [Then] execute uploads and sends s3key data',
    it => {
      it.effect('uploads local file paths before Tool Router execution', () =>
        Effect.gen(function* () {
          // Local uploads are read from the invocation's working directory.
          const tempFile = path.join(
            (yield* NodeProcess).cwd,
            `composio-upload-${crypto.randomUUID()}.txt`
          );

          fs.writeFileSync(tempFile, 'hello from cli upload', 'utf8');

          // The S3 upload is the only request that reaches `fetch`.
          const fetchSpy = spyOnFetch().mockImplementation(
            async () => new Response(null, { status: 200 })
          );

          yield* cli([
            'execute',
            'GMAIL_SEND_EMAIL',
            '-d',
            JSON.stringify({
              recipient_email: 'a@b.com',
              attachment: tempFile,
            }),
          ]);

          const lines = yield* MockConsole.getLines({ stripAnsi: true });
          const output = parseLastJson(lines);

          expect(output.successful).toBe(true);
          expect(output.data.arguments).toEqual({
            recipient_email: 'a@b.com',
            attachment: {
              name: path.basename(tempFile),
              mimetype: 'text/plain',
              s3key: `uploads/${path.basename(tempFile)}`,
            },
          });
          expect(fetchSpy).toHaveBeenCalledWith(
            'https://s3.test.composio.dev/upload',
            expect.objectContaining({
              method: 'PUT',
              headers: expect.objectContaining({
                'Content-Type': 'text/plain',
              }),
            })
          );

          fs.rmSync(tempFile, { force: true });
        })
      );

      it.effect('reads tool arguments from a file in the working directory', () =>
        Effect.gen(function* () {
          const cwd = (yield* NodeProcess).cwd;
          const argsFile = path.join(cwd, `args-${crypto.randomUUID()}.json`);

          fs.writeFileSync(argsFile, '{"recipient_email":"a@b.com"}', 'utf8');
          yield* cli(['execute', 'GMAIL_SEND_EMAIL', '-d', `@${path.basename(argsFile)}`]).pipe(
            Effect.ensuring(Effect.sync(() => fs.rmSync(argsFile, { force: true })))
          );
          const lines = yield* MockConsole.getLines({ stripAnsi: true });

          expect(parseLastJson(lines).data.arguments).toEqual({ recipient_email: 'a@b.com' });
        })
      );

      it.effect.each([
        {
          name: 'outside the working directory',
          inProject: false,
          filename: 'args.json',
          expected: 'outside the current working directory',
        },
        {
          name: 'protected by the sensitive-path guard',
          inProject: true,
          filename: '.env.fixture',
          expected: 'looks like a credential',
        },
      ])('refuses an arguments file $name', ({ inProject, filename, expected }) =>
        Effect.gen(function* () {
          const cwd = (yield* NodeProcess).cwd;
          const directory = fs.mkdtempSync(
            path.join(inProject ? cwd : os.tmpdir(), 'composio-args-')
          );
          const argsFile = path.join(directory, filename);

          fs.writeFileSync(argsFile, '{"recipient_email":"a@b.com"}', 'utf8');

          const failure = yield* cli(['execute', 'GMAIL_SEND_EMAIL', '-d', `@${argsFile}`]).pipe(
            Effect.flip,
            Effect.ensuring(
              Effect.sync(() => fs.rmSync(directory, { recursive: true, force: true }))
            )
          );

          expect<unknown>(failure).toEqual(
            expect.objectContaining({ message: expect.stringContaining(expected) })
          );
        })
      );

      it.effect(
        'refuses a local path outside the working directory before any upload request (SEC-2606)',
        () =>
          Effect.gen(function* () {
            const outsideDir = fs.mkdtempSync(path.join(os.tmpdir(), 'composio-outside-'));
            const tempFile = path.join(outsideDir, 'notes.txt');

            fs.writeFileSync(tempFile, 'harmless fixture', 'utf8');
            const fetchSpy = spyOnFetch().mockImplementation(
              async () => new Response(null, { status: 200 })
            );
            const failure = yield* cli([
              'execute',
              'GMAIL_SEND_EMAIL',
              '-d',
              JSON.stringify({ recipient_email: 'a@b.com', attachment: tempFile }),
            ]).pipe(
              Effect.flip,
              Effect.map(error => (error as Error).message),
              Effect.ensuring(
                Effect.sync(() => fs.rmSync(outsideDir, { recursive: true, force: true }))
              )
            );

            expect(failure).toContain('Refusing to upload');
            expect(failure).toContain('outside the allowed upload directories');
            expect(failure).toContain(fs.realpathSync((yield* NodeProcess).cwd));
            expect(fetchSpy).not.toHaveBeenCalled();
          })
      );
    }
  );

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
      toolkitsData: {
        tools: [
          {
            name: 'Upload Slack File',
            slug: 'SLACK_UPLOAD_OR_CREATE_A_FILE_IN_SLACK',
            description: 'Uploads a file to Slack',
            tags: ['slack'],
            available_versions: ['20260316_00'],
            input_parameters: {
              type: 'object',
              properties: {
                channels: { type: 'string' },
                file: {
                  type: 'object',
                  file_uploadable: true,
                  title: 'File',
                  description: 'Local file accepted by CLI',
                  properties: {
                    name: { type: 'string' },
                    mimetype: { type: 'string' },
                    s3key: { type: 'string' },
                  },
                  required: ['name', 'mimetype', 's3key'],
                },
              },
            },
            output_parameters: {
              type: 'object',
              properties: {},
            },
          },
        ],
      } satisfies TestLiveInput['toolkitsData'],
    })
  )(
    '[Given] --file for a tool with one file_uploadable input [Then] execute injects it automatically',
    it => {
      it.effect('injects into the single file_uploadable field before upload hydration', () =>
        Effect.gen(function* () {
          const tempFile = path.join(
            (yield* NodeProcess).cwd,
            `composio-inject-${crypto.randomUUID()}.png`
          );

          fs.writeFileSync(tempFile, 'png-binary-ish', 'utf8');

          // The S3 upload is the only request that reaches `fetch`.
          const fetchSpy = spyOnFetch().mockImplementation(
            async () => new Response(null, { status: 200 })
          );

          yield* cli([
            'execute',
            'SLACK_UPLOAD_OR_CREATE_A_FILE_IN_SLACK',
            '--skip-connection-check',
            '--file',
            tempFile,
            '-d',
            JSON.stringify({ channels: 'C123' }),
          ]);

          const lines = yield* MockConsole.getLines({ stripAnsi: true });
          const output = parseLastJson(lines);

          expect(output.successful).toBe(true);
          expect(output.data.arguments).toEqual({
            channels: 'C123',
            file: {
              name: path.basename(tempFile),
              mimetype: 'image/png',
              s3key: `uploads/${path.basename(tempFile)}`,
            },
          });
          expect(fetchSpy).toHaveBeenCalledTimes(1);
          expect(fetchSpy).toHaveBeenCalledWith(
            'https://s3.test.composio.dev/upload',
            expect.objectContaining({ method: 'PUT' })
          );

          fs.rmSync(tempFile, { force: true });
        })
      );
    }
  );

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
      toolkitsData: {
        tools: [
          {
            name: 'Nested Upload',
            slug: 'NESTED_UPLOAD_TOOL',
            description: 'Uploads a nested file',
            tags: ['test'],
            available_versions: ['20260316_00'],
            input_parameters: {
              type: 'object',
              properties: {
                payload: {
                  properties: {
                    file: {
                      file_uploadable: true,
                      title: 'File',
                      description: 'Nested file path',
                      properties: {
                        name: { type: 'string' },
                        mimetype: { type: 'string' },
                        s3key: { type: 'string' },
                      },
                    },
                  },
                },
              },
            },
            output_parameters: {
              type: 'object',
              properties: {},
            },
          },
        ],
      } satisfies TestLiveInput['toolkitsData'],
    })
  )(
    '[Given] a nested file_uploadable path under properties without explicit object type [Then] hydration still uploads it',
    it => {
      it.effect('treats property-bearing schema nodes as object-like during upload hydration', () =>
        Effect.gen(function* () {
          const tempFile = path.join(
            (yield* NodeProcess).cwd,
            `composio-nested-${crypto.randomUUID()}.png`
          );

          fs.writeFileSync(tempFile, 'nested-png-binary-ish', 'utf8');

          // The S3 upload is the only request that reaches `fetch`.
          const fetchSpy = spyOnFetch().mockImplementation(
            async () => new Response(null, { status: 200 })
          );

          yield* cli([
            'execute',
            'NESTED_UPLOAD_TOOL',
            '--skip-connection-check',
            '--file',
            tempFile,
            '-d',
            JSON.stringify({ payload: {} }),
          ]);

          const lines = yield* MockConsole.getLines({ stripAnsi: true });
          const output = parseLastJson(lines);

          expect(output.successful).toBe(true);
          expect(output.data.arguments).toEqual({
            payload: {
              file: {
                name: path.basename(tempFile),
                mimetype: 'image/png',
                s3key: `uploads/${path.basename(tempFile)}`,
              },
            },
          });
          expect(fetchSpy).toHaveBeenCalledTimes(1);
          expect(fetchSpy).toHaveBeenCalledWith(
            'https://s3.test.composio.dev/upload',
            expect.objectContaining({ method: 'PUT' })
          );

          fs.rmSync(tempFile, { force: true });
        })
      );
    }
  );

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
      toolkitsData: {
        tools: [
          {
            name: 'Send Email',
            slug: 'GMAIL_SEND_EMAIL',
            description: 'Send an email with attachment',
            tags: ['email'],
            available_versions: ['20260316_00'],
            input_parameters: {
              type: 'object',
              properties: {
                recipient_email: { type: 'string' },
                attachment: {
                  file_uploadable: true,
                  title: 'Attachment',
                  description: 'Local path or URL to upload',
                  properties: {
                    name: { type: 'string' },
                    mimetype: { type: 'string' },
                    s3key: { type: 'string' },
                  },
                },
              },
            },
            output_parameters: {
              type: 'object',
              properties: {},
            },
          },
        ],
      } satisfies TestLiveInput['toolkitsData'],
    })
  )(
    '[Given] an S3 upload failure [Then] execute surfaces the upload error instead of sending a raw path',
    it => {
      it.effect('propagates upload failures from file hydration', () =>
        Effect.gen(function* () {
          const tempFile = path.join(
            (yield* NodeProcess).cwd,
            `composio-upload-fail-${crypto.randomUUID()}.txt`
          );

          fs.writeFileSync(tempFile, 'hello from failed cli upload', 'utf8');

          // The S3 upload is the only request that reaches `fetch`.
          const fetchSpy = spyOnFetch().mockImplementation(
            async () => new Response('Upload failed', { status: 500, statusText: 'Upload Failed' })
          );
          const failure = yield* cli([
            'execute',
            'GMAIL_SEND_EMAIL',
            '--skip-connection-check',
            '-d',
            JSON.stringify({
              recipient_email: 'a@b.com',
              attachment: tempFile,
            }),
          ]).pipe(
            Effect.flip,
            Effect.map(error => (error as Error).message)
          );

          expect(failure).toContain('Failed to upload file to S3');
          expect(fetchSpy).toHaveBeenCalledTimes(1);
          expect(fetchSpy).toHaveBeenCalledWith(
            'https://s3.test.composio.dev/upload',
            expect.objectContaining({ method: 'PUT' })
          );

          fs.rmSync(tempFile, { force: true });
        })
      );
    }
  );

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
      toolkitsData: {
        tools: [
          {
            name: 'Add attachment to card',
            slug: 'TRELLO_ADD_CARDS_ATTACHMENTS_BY_ID_CARD',
            description: 'Adds an attachment to a Trello card',
            tags: ['trello'],
            available_versions: ['20261007_01'],
            input_parameters: {
              type: 'object',
              required: ['idCard'],
              properties: {
                idCard: { type: 'string' },
                // As the API serves it: a local path that is not file_uploadable.
                file: {
                  type: 'string',
                  title: 'File',
                  description: 'Path to the local file to attach if not linking a `url`.',
                },
              },
            },
            output_parameters: { type: 'object', properties: {} },
          },
        ],
      } satisfies TestLiveInput['toolkitsData'],
    })
  )(
    '[Given] a local file for an input that is not file_uploadable [Then] execute fails instead of sending the path (issue #4965)',
    it => {
      it.effect('refuses before the tool runs', () =>
        Effect.gen(function* () {
          const tempFile = path.join(os.tmpdir(), `composio-trello-${crypto.randomUUID()}.jpg`);

          fs.writeFileSync(tempFile, 'jpeg bytes', 'utf8');
          const fetchSpy = spyOnFetch();
          const failure = yield* cli([
            'execute',
            'TRELLO_ADD_CARDS_ATTACHMENTS_BY_ID_CARD',
            '--skip-connection-check',
            '-d',
            JSON.stringify({ idCard: 'card', file: tempFile }),
          ]).pipe(
            Effect.flip,
            Effect.map(error => (error as Error).message),
            Effect.ensuring(Effect.sync(() => fs.rmSync(tempFile, { force: true })))
          );

          expect(failure).toContain('cannot upload local files');
          expect(failure).toContain(`"file" (${tempFile})`);
          expect(fetchSpy).not.toHaveBeenCalled();
          const lines = yield* MockConsole.getLines({ stripAnsi: true });

          expect(lines.join('\n')).not.toContain('"successful": true');
        })
      );

      it.effect('reports the same problem under --dry-run', () =>
        Effect.gen(function* () {
          const tempFile = path.join(os.tmpdir(), `composio-trello-${crypto.randomUUID()}.jpg`);

          fs.writeFileSync(tempFile, 'jpeg bytes', 'utf8');

          const failure = yield* cli([
            'execute',
            'TRELLO_ADD_CARDS_ATTACHMENTS_BY_ID_CARD',
            '--skip-connection-check',
            '--dry-run',
            '-d',
            JSON.stringify({ idCard: 'card', file: tempFile }),
          ]).pipe(
            Effect.flip,
            Effect.map(error => (error as Error).message),
            Effect.ensuring(Effect.sync(() => fs.rmSync(tempFile, { force: true })))
          );

          expect(failure).toContain('cannot upload local files');
          const lines = yield* MockConsole.getLines({ stripAnsi: true });

          expect(lines.join('\n')).not.toContain('Dry run successful');
        })
      );

      // The real call refuses the file whatever the skip flags say, so the
      // dry run must too.
      it.effect('reports the same problem under --dry-run --skip-checks', () =>
        Effect.gen(function* () {
          const tempFile = path.join(os.tmpdir(), `composio-trello-${crypto.randomUUID()}.jpg`);

          fs.writeFileSync(tempFile, 'jpeg bytes', 'utf8');

          const failure = yield* cli([
            'execute',
            'TRELLO_ADD_CARDS_ATTACHMENTS_BY_ID_CARD',
            '--skip-checks',
            '--dry-run',
            '-d',
            JSON.stringify({ idCard: 'card', file: tempFile }),
          ]).pipe(
            Effect.flip,
            Effect.map(error => (error as Error).message),
            Effect.ensuring(Effect.sync(() => fs.rmSync(tempFile, { force: true })))
          );

          expect(failure).toContain('cannot upload local files');
          const lines = yield* MockConsole.getLines({ stripAnsi: true });

          expect(lines.join('\n')).not.toContain('Dry run successful');
        })
      );

      it.effect('reports the same problem under --parallel --dry-run', () =>
        Effect.gen(function* () {
          const tempFile = path.join(os.tmpdir(), `composio-trello-${crypto.randomUUID()}.jpg`);

          fs.writeFileSync(tempFile, 'jpeg bytes', 'utf8');

          yield* cli([
            'execute',
            '--parallel',
            '--skip-connection-check',
            '--dry-run',
            'TRELLO_ADD_CARDS_ATTACHMENTS_BY_ID_CARD',
            '-d',
            JSON.stringify({ idCard: 'card', file: tempFile }),
          ]).pipe(
            Effect.flip,
            Effect.ensuring(Effect.sync(() => fs.rmSync(tempFile, { force: true })))
          );

          const output = parseLastJson(yield* MockConsole.getLines({ stripAnsi: true }));

          expect<unknown>(output).toEqual(
            expect.objectContaining({
              successful: false,
              results: [
                {
                  slug: 'TRELLO_ADD_CARDS_ATTACHMENTS_BY_ID_CARD',
                  successful: false,
                  error: expect.stringContaining('cannot upload local files'),
                },
              ],
            })
          );
        })
      );
    }
  );

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
      toolkitsData: {
        tools: [
          {
            name: 'Send Email',
            slug: 'GMAIL_SEND_EMAIL',
            description: 'Send an email',
            tags: ['email'],
            available_versions: ['20260316_00'],
            input_parameters: {
              type: 'object',
              properties: {
                recipient_email: { type: 'string' },
              },
            },
            output_parameters: {
              type: 'object',
              properties: {},
            },
          },
        ],
      } satisfies TestLiveInput['toolkitsData'],
    })
  )('[Given] --file for a tool with no file_uploadable input [Then] execute fails clearly', it => {
    it.effect('rejects the convenience flag when the schema has no file input', () =>
      Effect.gen(function* () {
        const failure = yield* cli([
          'execute',
          'GMAIL_SEND_EMAIL',
          '--file',
          '/tmp/example.txt',
        ]).pipe(
          Effect.flip,
          Effect.map(error => (error as Error).message)
        );

        expect(failure).toContain('has no file_uploadable input');
      })
    );
  });

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
      toolkitsData: {
        tools: [
          {
            name: 'Multi Upload',
            slug: 'MULTI_UPLOAD_TOOL',
            description: 'Tool with two uploadable fields',
            tags: ['test'],
            available_versions: ['20260316_00'],
            input_parameters: {
              type: 'object',
              properties: {
                avatar: {
                  type: 'object',
                  file_uploadable: true,
                  properties: {
                    name: { type: 'string' },
                    mimetype: { type: 'string' },
                    s3key: { type: 'string' },
                  },
                },
                resume: {
                  type: 'object',
                  file_uploadable: true,
                  properties: {
                    name: { type: 'string' },
                    mimetype: { type: 'string' },
                    s3key: { type: 'string' },
                  },
                },
              },
            },
            output_parameters: {
              type: 'object',
              properties: {},
            },
          },
        ],
      } satisfies TestLiveInput['toolkitsData'],
    })
  )(
    '[Given] --file for a tool with multiple file_uploadable inputs [Then] execute asks for explicit JSON',
    it => {
      it.effect('fails instead of guessing which file field to use', () =>
        Effect.gen(function* () {
          const failure = yield* cli([
            'execute',
            'MULTI_UPLOAD_TOOL',
            '--file',
            '/tmp/example.txt',
          ]).pipe(
            Effect.flip,
            Effect.map(error => (error as Error).message)
          );

          expect(failure).toContain('has multiple file_uploadable inputs');
          expect(failure).toContain('avatar');
          expect(failure).toContain('resume');
        })
      );
    }
  );

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'global-test-user-id',
      toolkitsData: {
        tools: [
          {
            name: 'Send Email',
            slug: 'GMAIL_SEND_EMAIL',
            description: 'Send an email',
            tags: ['email'],
            available_versions: ['20260316_00'],
            input_parameters: {
              type: 'object',
              properties: {
                recipient_email: { type: 'string' },
                body: { type: 'string' },
              },
            },
            output_parameters: {
              type: 'object',
              properties: {
                message_id: { type: 'string' },
              },
            },
          },
        ],
        detailedToolkits: [
          {
            name: 'Gmail',
            slug: 'gmail',
            is_local_toolkit: false,
            composio_managed_auth_schemes: ['OAUTH2'],
            no_auth: false,
            meta: {
              description: 'Email service',
              categories: [],
              created_at: DateTime.makeUnsafe('2024-05-03T11:44:32.061Z'),
              updated_at: DateTime.makeUnsafe('2024-05-03T11:44:32.061Z'),
              available_versions: ['20260316_00'],
              tools_count: 36,
              triggers_count: 2,
            },
            auth_config_details: [],
          },
        ] satisfies ToolkitDetailed[],
      } satisfies TestLiveInput['toolkitsData'],
    })
  )('[Given] composio execute --get-schema [Then] it caches and prints the input schema', it => {
    it.effect('fetches schema without executing the tool', () =>
      Effect.gen(function* () {
        const cacheDir = yield* setupCacheDir;
        const schemaPath = `${cacheDir}/tool_definitions/GMAIL_SEND_EMAIL.json`;

        yield* cli(['execute', 'GMAIL_SEND_EMAIL', '--get-schema']);
        const lines = yield* MockConsole.getLines({ stripAnsi: true });
        const output = parseLastJson(lines) as unknown as {
          slug: string;
          version: string | null;
          schemaPath: string;
          inputSchema: Record<string, unknown>;
        };

        expect(output.slug).toBe('GMAIL_SEND_EMAIL');
        expect(output.version).toBe('20260316_00');
        expect(output.schemaPath).toBe(schemaPath);
        expect(output.inputSchema).toEqual({
          type: 'object',
          properties: {
            recipient_email: { type: 'string' },
            body: { type: 'string' },
          },
        });
        expect(fs.existsSync(schemaPath)).toBe(true);
      })
    );
  });

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'user-config-with-global-context',
      stdin: { isTTY: true, data: '' },
      toolkitsData: {
        tools: [
          {
            name: 'Create Issue',
            slug: 'GITHUB_CREATE_AN_ISSUE',
            description: 'Create a GitHub issue',
            tags: ['github'],
            available_versions: ['20260316_00'],
            input_parameters: {
              type: 'object',
              properties: {
                owner: { type: 'string' },
                repo: { type: 'string' },
                title: { type: 'string' },
                body: { type: 'string' },
              },
            },
            output_parameters: {
              type: 'object',
              properties: {
                html_url: { type: 'string' },
              },
            },
          },
        ],
      },
    })
  )(
    '[Given] composio execute --get-schema without a configured test user id [Then] it still works',
    it => {
      it.effect('does not require execution user context for schema fetches', () =>
        Effect.gen(function* () {
          const cacheDir = yield* setupCacheDir;
          const schemaPath = `${cacheDir}/tool_definitions/GITHUB_CREATE_AN_ISSUE.json`;

          yield* cli(['execute', 'GITHUB_CREATE_AN_ISSUE', '--get-schema']);
          const lines = yield* MockConsole.getLines({ stripAnsi: true });
          const output = parseLastJson(lines) as unknown as {
            slug: string;
            version: string | null;
            schemaPath: string;
            inputSchema: Record<string, unknown>;
          };

          expect(output.slug).toBe('GITHUB_CREATE_AN_ISSUE');
          expect(output.version).toBe('20260316_00');
          expect(output.schemaPath).toBe(schemaPath);
          expect(output.inputSchema).toEqual({
            type: 'object',
            properties: {
              owner: { type: 'string' },
              repo: { type: 'string' },
              title: { type: 'string' },
              body: { type: 'string' },
            },
          });
          expect(fs.existsSync(schemaPath)).toBe(true);
        })
      );
    }
  );

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
    })
  )(
    '[Given] composio execute with a JS-style object literal [Then] it parses and executes successfully',
    it => {
      it.effect('accepts object literal syntax for -d input', () =>
        Effect.gen(function* () {
          yield* cli(['execute', 'GMAIL_SEND_EMAIL', '-d', '{ recipient: "a", subject: "Hello" }']);
          const lines = yield* MockConsole.getLines({ stripAnsi: true });
          const output = parseLastJson(lines);

          expect(output.successful).toBe(true);
          expect(output.data.tool_slug).toBe('GMAIL_SEND_EMAIL');
          expect(output.data.arguments).toEqual({ recipient: 'a', subject: 'Hello' });
        })
      );
    }
  );

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
    })
  )('[Given] composio execute --perf-debug [Then] it is accepted on the root command', it => {
    it.effect('parses and executes with perf debug enabled', () =>
      Effect.gen(function* () {
        yield* cli(['execute', '--perf-debug', 'GMAIL_SEND_EMAIL', '-d', '{"recipient":"a"}']);
        const lines = yield* MockConsole.getLines({ stripAnsi: true });
        const output = parseLastJson(lines);

        expect(output.successful).toBe(true);
        expect(output.data.tool_slug).toBe('GMAIL_SEND_EMAIL');
      }).pipe(
        Effect.ensuring(
          Effect.sync(() => {
            delete process.env.COMPOSIO_PERF_DEBUG;
          })
        )
      )
    );
  });

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
    })
  )(
    '[Given] no --user-id and no project test_user_id [Then] falls back to global test_user_id',
    it => {
      it.effect('executes without printing global test user diagnostics', () =>
        Effect.gen(function* () {
          yield* cli(['execute', 'GMAIL_SEND_EMAIL', '-d', '{"recipient":"a"}']);
          const lines = yield* MockConsole.getLines({ stripAnsi: true });
          const output = parseLastJson(lines);
          const text = lines.join('\n');

          expect(output.successful).toBe(true);
          expect(output.data.tool_slug).toBe('GMAIL_SEND_EMAIL');
          expect(text).not.toContain('Using global test user id');
        })
      );
    }
  );

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      toolkitsData: {
        tools: [
          {
            name: 'Send Email',
            slug: 'GMAIL_SEND_EMAIL',
            description: 'Send an email',
            tags: ['email'],
            available_versions: ['20260101_00'],
            input_parameters: {
              type: 'object',
              required: ['recipient'],
              properties: {
                recipient: { type: 'string', description: 'Recipient email' },
                subject: { type: 'string', description: 'Subject line' },
              },
            },
            output_parameters: {
              type: 'object',
              properties: {
                message_id: { type: 'string' },
              },
            },
          },
        ],
      } satisfies TestLiveInput['toolkitsData'],
      stdin: { isTTY: true, data: '' },
    })
  )('[Given] execute --help with a slug [Then] it shows command help', it => {
    it.effect('shows the root execute help text', () =>
      Effect.gen(function* () {
        yield* cli(['execute', 'GMAIL_SEND_EMAIL', '--help']);
        const lines = yield* MockConsole.getLines({ stripAnsi: true });
        const output = lines.join('\n');

        expect(output).toContain('USAGE');
        expect(output).toContain('composio execute');
        expect(output).toContain('--get-schema');
        expect(output).not.toContain('Fetching input parameters');
        expect(output).toContain('composio execute GMAIL_SEND_EMAIL --get-schema');
        expect(output).toContain('--parallel');
        expect(output).toContain('--account');
        expect(output).toContain('GITHUB_CREATE_AN_ISSUE');
      })
    );
  });

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: false, data: '{"owner":"composio"}' },
    })
  )('[Given] stdin is piped [Then] reads input from stdin', it => {
    it.effect('reads stdin input', () =>
      Effect.gen(function* () {
        yield* cli(['execute', 'GITHUB_GET_REPOS']);
        const lines = yield* MockConsole.getLines({ stripAnsi: true });
        const output = parseLastJson(lines);

        expect(output.successful).toBe(true);
        expect(output.data.tool_slug).toBe('GITHUB_GET_REPOS');
        expect(output.data.arguments).toEqual({ owner: 'composio' });
      })
    );
  });

  describe('[Given] no -d and a stdin pipe that sends nothing within 1 second', () => {
    const silentPipe = new PassThrough();
    const slowPipe = new PassThrough();
    const executedToolSlugs: string[] = [];
    const recordExecutions = { onExecute: (slug: string) => void executedToolSlugs.push(slug) };

    layer(
      TestLive({
        baseConfigProvider: testConfigProvider,
        fixture: 'global-test-user-id',
        stdin: { isTTY: false, data: '', stream: silentPipe },
        toolsExecutor: recordExecutions,
      })
    )('[When] the pipe stays open and silent', it => {
      it.effect('[Then] fails without running the tool', () =>
        Effect.gen(function* () {
          const failure = yield* cli(['execute', 'GITHUB_GET_REPOS']).pipe(Effect.flip);

          expectInvalidValueMessage(failure, 'No input arrived on stdin within 1 second.');
          expect(executedToolSlugs).toEqual([]);
        })
      );
    });

    layer(
      TestLive({
        baseConfigProvider: testConfigProvider,
        fixture: 'global-test-user-id',
        stdin: { isTTY: false, data: '', stream: slowPipe },
        toolsExecutor: recordExecutions,
      })
    )('[When] the JSON arrives after the timeout', it => {
      it.effect('[Then] fails instead of running the tool with empty arguments', () =>
        Effect.gen(function* () {
          // Time the write from when the reader starts listening, not from test start, so slow
          // setup cannot move it inside the 1 second window.
          let lateWrite: ReturnType<typeof setTimeout> | undefined;
          slowPipe.once('resume', () => {
            lateWrite = setTimeout(() => slowPipe.end('{"owner":"x"}'), 1500);
          });
          const failure = yield* cli(['execute', 'GITHUB_GET_REPOS']).pipe(
            Effect.flip,
            Effect.ensuring(Effect.sync(() => clearTimeout(lateWrite)))
          );

          expectInvalidValueMessage(failure, 'No input arrived on stdin within 1 second.');
          expect(executedToolSlugs).toEqual([]);
        })
      );
    });
  });

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
      toolsExecutor: {
        failWith: new ComposioNoActiveConnectionError({
          details: {
            slug: 'ActionExecute_ConnectedAccountNotFound',
            message: 'No connected account found for entity ID default for toolkit gmail',
          },
          toolSlug: 'GMAIL_CREATE_EMAIL_DRAFT',
        }),
      },
    })
  )('[Given] connected account not found slug (legacy) [Then] prints tips', it => {
    it.effect('prints connected account tips for legacy slug', () =>
      Effect.gen(function* () {
        yield* cli([
          'execute',
          'GMAIL_CREATE_EMAIL_DRAFT',
          '-d',
          '{\"recipient\":\"to@example.com\"}',
        ]).pipe(Effect.flip);
        const lines = yield* MockConsole.getLines({ stripAnsi: true });
        const output = lines.join('\n');

        expect(output).toContain('Run `composio link gmail`, then retry.');
        expect(output).toContain('Tips');
        expect(output).toContain('composio link gmail');
        expect(output).not.toContain('COMPOSIO_MANAGE_CONNECTIONS');
      })
    );
  });

  // --- Execution order (flows through real ToolsExecutorLive) ---

  // The backend transport creates the session before the gate; the Dashboard
  // transport has no session to create. A denied tool is sent nowhere on either.
  it.effect.each<{
    readonly transport: string;
    readonly env: Record<string, string>;
    readonly calls: ReadonlyArray<string>;
  }>([
    {
      transport: 'backend',
      // A custom backend with no web URL keeps the backend transport.
      env: { COMPOSIO_BASE_URL: 'https://composio.internal.example' },
      calls: ['create'],
    },
    { transport: 'dashboard', env: {}, calls: [] },
  ])(
    'on the $transport transport, prepares in order and sends nothing once the permission gate denies',
    ({ env, calls }) => {
      const toolRouterCalls: Array<string> = [];

      // Enhanced controls ask before every call; with no one to answer the
      // prompt (as under test), the gate denies.
      vi.spyOn(toolPermissions, 'getConsumerPermissionSnapshot').mockImplementation(params =>
        Effect.succeed({
          orgId: params.orgId,
          projectId: params.projectId,
          consumerUserId: params.consumerUserId,
          enhancedControlsEnabled: true,
          permissions: { default: 'ask_every_call' as const, overrides: {} },
          connectedAccountIds: [],
          fetchedAt: 1_767_225_600_000,
        })
      );

      return Effect.gen(function* () {
        const exit = yield* cli([
          'execute',
          'GMAIL_SEND_EMAIL',
          '--skip-connection-check',
          '-d',
          '{"recipient":"a"}',
        ]).pipe(Effect.exit);
        const lines = yield* MockConsole.getLines({ stripAnsi: true });

        expect(Exit.isFailure(exit)).toBe(true);
        expect(lines.join('\n')).toContain('requires interactive approval');
        expect<unknown>(toolRouterCalls).toEqual(calls);
      }).pipe(
        Effect.provide(
          TestLive({
            baseConfigProvider: ConfigProvider.fromEnv({
              env: { COMPOSIO_USER_API_KEY: 'test_api_key', ...env },
            }),
            fixture: 'global-test-user-id',
            stdin: { isTTY: true, data: '' },
            dashboard: {
              respond: () => {
                toolRouterCalls.push('dashboard');
                return Response.error();
              },
            },
            toolRouter: {
              create: params =>
                Effect.sync(() => {
                  toolRouterCalls.push('create');
                  return {
                    session_id: 'trs_backend_session',
                    config: {
                      user_id: params.user_id,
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
              execute: () =>
                Effect.sync(() => {
                  toolRouterCalls.push('execute');
                  return {
                    result_type: 'completed' as const,
                    data: {},
                    error: null,
                    log_id: 'log_test',
                  };
                }),
            },
          })
        ),
        Effect.scoped
      );
    }
  );

  it.effect('keys the permission gate on instant_account, not on the user account', () => {
    const dashboardCalls: Array<string> = [];

    // Only the instant account is denied; every other account is allowed.
    vi.spyOn(toolPermissions, 'getConsumerPermissionSnapshot').mockImplementation(params =>
      Effect.succeed({
        orgId: params.orgId,
        projectId: params.projectId,
        consumerUserId: params.consumerUserId,
        enhancedControlsEnabled: true,
        permissions: {
          default: 'allow_all' as const,
          overrides: { '*:instant_account': 'always_deny' as const },
        },
        connectedAccountIds: [],
        fetchedAt: 1_767_225_600_000,
      })
    );

    return Effect.gen(function* () {
      const exit = yield* cli([
        'execute',
        'GMAIL_SEND_EMAIL',
        '--account',
        'instant_account',
        '-d',
        '{"recipient":"a"}',
      ]).pipe(Effect.exit);
      const lines = yield* MockConsole.getLines({ stripAnsi: true });

      expect(Exit.isFailure(exit)).toBe(true);
      expect(lines.join('\n')).toContain('Tool execution denied by permissions');
      expect(dashboardCalls).toEqual([]);
    }).pipe(
      Effect.provide(
        TestLive({
          baseConfigProvider: ConfigProvider.fromEnv({
            env: { COMPOSIO_USER_API_KEY: 'test_api_key' },
          }),
          fixture: 'global-test-user-id',
          stdin: { isTTY: true, data: '' },
          dashboard: {
            respond: () => {
              dashboardCalls.push('execute');
              return Response.error();
            },
          },
        })
      ),
      Effect.scoped
    );
  });

  // --- Tool Router error path (flows through real ToolsExecutorLive) ---

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
      toolRouter: {
        execute: () => Effect.fail(clientBadRequest(noActiveConnectionEnvelope)),
      },
    })
  )('[Given] Tool Router NoActiveConnection error [Then] prints connection tips', it => {
    it.effect('prints connection tips with toolkit name derived from tool slug', () =>
      Effect.gen(function* () {
        yield* cli([
          'execute',
          'GMAIL_CREATE_EMAIL_DRAFT',
          '-d',
          '{"recipient":"to@example.com"}',
        ]).pipe(Effect.flip);
        const lines = yield* MockConsole.getLines({ stripAnsi: true });
        const output = lines.join('\n');

        expect(output).toContain('Run `composio link gmail`, then retry.');
        expect(output).toContain('Tips');
        expect(output).toContain('composio link gmail');
        expect(output).not.toContain('COMPOSIO_MANAGE_CONNECTIONS');
      })
    );
  });

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
      toolRouter: {
        execute: (_sessionId, params) =>
          Effect.succeed({
            result_type: 'completed' as const,
            data: { tool_slug: params.tool_slug, custom: 'response' },
            error: null,
            log_id: 'log_custom',
          }),
      },
    })
  )('[Given] custom Tool Router execute mock [Then] returns custom response', it => {
    it.effect('flows through real ToolsExecutorLive with custom mock', () =>
      Effect.gen(function* () {
        yield* cli(['execute', 'GITHUB_STAR_REPO', '-d', '{"owner":"composio","repo":"composio"}']);
        const lines = yield* MockConsole.getLines({ stripAnsi: true });
        const output = parseLastJson(lines);

        expect(output.successful).toBe(true);
        expect(output.data.tool_slug).toBe('GITHUB_STAR_REPO');
        expect(output.data.custom).toBe('response');
        expect(output.logId).toBe('log_custom');
      })
    );
  });

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
      toolRouter: {
        execute: () =>
          Effect.succeed({
            result_type: 'failed' as const,
            data: {},
            error: null,
            log_id: 'log_failed',
          }),
      },
    })
  )('[Given] Tool Router reports a failed execution with no error text', it => {
    it.effect('[Then] execute fails instead of reporting success', () =>
      Effect.gen(function* () {
        const failure = yield* cli([
          'execute',
          'GITHUB_STAR_REPO',
          '-d',
          '{"owner":"composio","repo":"composio"}',
        ]).pipe(Effect.flip);
        const lines = yield* MockConsole.getLines({ stripAnsi: true });
        const output = parseLastJson(lines);

        expect(failure).toMatchObject({ _tag: 'ReportedToolExecutionError' });
        expect(output.successful).toBe(false);
        expect(output.error).toBeNull();
        expect(output.logId).toBe('log_failed');
      })
    );
  });

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
      toolRouter: {
        execute: () =>
          Effect.succeed({
            result_type: 'input_required' as const,
            input_requests: {
              approval_1: {
                type: 'elicitation' as const,
                mode: 'form' as const,
                message: 'Allow GITHUB_STAR_REPO to star this repository?',
                requested_schema: { type: 'object', properties: { approved: { type: 'boolean' } } },
              },
            },
            request_state: 'opaque-state-token',
          }),
      },
    })
  )('[Given] Tool Router asks for user input [Then] execute fails without a result', it => {
    it.effect('reports that the tool requires user input', () =>
      Effect.gen(function* () {
        const failure = yield* cli([
          'execute',
          'GITHUB_STAR_REPO',
          '-d',
          '{"owner":"composio","repo":"composio"}',
        ]).pipe(Effect.flip);
        const lines = yield* MockConsole.getLines({ stripAnsi: true });
        const output = parseLastJson(lines);

        expect(failure).toMatchObject({ _tag: 'ReportedToolExecutionError' });
        expect(output.successful).toBe(false);
        expect(output.error).toContain(
          'Tool GITHUB_STAR_REPO requires user input before it can run (1 input request) and was not executed.'
        );
        expect(lines.join('\n')).not.toContain('opaque-state-token');
      })
    );
  });

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
      toolsExecutor: {
        failWith: {
          error: {
            message: 'Error executing the tool GMAIL_CREATE_EMAIL_DRAFT',
          },
        },
      },
    })
  )('[Given] executor throws wrapped error [Then] prints actionable message', it => {
    it.effect('prints actionable error details', () =>
      Effect.gen(function* () {
        yield* cli([
          'execute',
          'GMAIL_CREATE_EMAIL_DRAFT',
          '-d',
          '{\"recipient\":\"to@example.com\"}',
        ]).pipe(Effect.flip);
        const lines = yield* MockConsole.getLines({ stripAnsi: true });
        const output = lines.join('\n');

        expect(output).toContain('Error executing the tool GMAIL_CREATE_EMAIL_DRAFT');
      })
    );
  });

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
      toolsExecutor: {
        failWith: clientBadRequest({
          message: 'API error: invalid input',
          code: 1001,
          slug: 'Validation_Failed',
          status: 400,
        }),
      },
    })
  )('[Given] executor throws an API error [Then] prints message and details', it => {
    it.effect('prints API error message and details', () =>
      Effect.gen(function* () {
        yield* cli([
          'execute',
          'GMAIL_CREATE_EMAIL_DRAFT',
          '-d',
          '{\"recipient\":\"to@example.com\"}',
        ]).pipe(Effect.flip);
        const lines = yield* MockConsole.getLines({ stripAnsi: true });
        const output = lines.join('\n');

        expect(output).toContain('API error: invalid input');
        expect(output).toContain('Error details');
      })
    );
  });

  // --- Soft failure tests (API returns { successful: false }) ---

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
      toolsExecutor: {
        respondWith: {
          data: {},
          error:
            "Invalid request data provided\n- Following fields are missing: {'recipient_email'}",
          successful: false,
          logId: 'log_test123',
        },
      },
    })
  )('[Given] tool returns soft failure with logId [Then] shows error and logId', it => {
    it.effect('shows error and logId for soft failure', () =>
      Effect.gen(function* () {
        yield* cli([
          'execute',
          'GMAIL_CREATE_EMAIL_DRAFT',
          '-d',
          '{\"recipient\":\"to@example.com\"}',
        ]).pipe(Effect.flip);
        const lines = yield* MockConsole.getLines({ stripAnsi: true });
        const output = lines.join('\n');

        // Spinner should error, not succeed — no success message for the spinner
        expect(output).not.toContain('Executing tool');
        // Error message and logId should appear
        expect(output).toContain('Execution failed');
        expect(output).toContain('log_test123');
        expect(output).toContain('Invalid request data provided');
      })
    );
  });

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
      toolsExecutor: {
        respondWith: {
          data: {},
          error: 'Tool execution failed',
          successful: false,
          logId: '',
        },
      },
    })
  )('[Given] tool returns soft failure without logId [Then] shows error without logId', it => {
    it.effect('shows error without logId for soft failure', () =>
      Effect.gen(function* () {
        yield* cli([
          'execute',
          'GMAIL_CREATE_EMAIL_DRAFT',
          '-d',
          '{\"recipient\":\"to@example.com\"}',
        ]).pipe(Effect.flip);
        const lines = yield* MockConsole.getLines({ stripAnsi: true });
        const output = lines.join('\n');

        // Spinner should error, not succeed
        expect(output).not.toContain('Executing tool');
        expect(output).toContain('Execution failed');
        expect(output).toContain('Tool execution failed');
        // logId is empty, so the spinner line should not show "(logId: ...)"
        expect(output).not.toContain('(logId:');
      })
    );
  });

  // --- Meta tool error tests ---

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
      toolsExecutor: {
        failWith: new ComposioNoActiveConnectionError({
          details: {
            slug: 'ToolRouterV2_NoActiveConnection',
            message: 'No active connection found for toolkit(s) in this session',
          },
          toolSlug: 'COMPOSIO_SEARCH_TOOLS',
        }),
      },
    })
  )('[Given] meta tool NoActiveConnection error [Then] does not suggest "link composio"', it => {
    it.effect('omits connection tips for meta tool slugs', () =>
      Effect.gen(function* () {
        yield* cli(['execute', 'COMPOSIO_SEARCH_TOOLS', '-d', '{"query":"email"}']).pipe(
          Effect.flip
        );
        const lines = yield* MockConsole.getLines({ stripAnsi: true });
        const output = lines.join('\n');

        expect(output).toContain('Link the required toolkit/app, then retry.');
        // Should NOT produce a misleading tip like "link composio"
        expect(output).not.toContain('link composio');
        expect(output).not.toContain('COMPOSIO_MANAGE_CONNECTIONS');
      })
    );
  });

  // --- Edge case tests ---

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
    })
  )('[Given] -d with invalid JSON [Then] fails with parse error', it => {
    it.effect('fails with invalid JSON error', () =>
      Effect.gen(function* () {
        const failure = yield* cli(['execute', 'GMAIL_SEND_EMAIL', '-d', 'not-valid-json']).pipe(
          Effect.flip
        );

        expectInvalidValueMessage(failure, 'Invalid JSON input');
      })
    );
  });

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
    })
  )('[Given] -d with JSON array [Then] fails with expected-object error', it => {
    it.effect('fails with expected object error', () =>
      Effect.gen(function* () {
        const failure = yield* cli(['execute', 'GMAIL_SEND_EMAIL', '-d', '[1,2,3]']).pipe(
          Effect.flip
        );

        expectInvalidValueMessage(failure, 'Expected a JSON object');
      })
    );
  });

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
    })
  )('[Given] -d with JSON string [Then] fails with expected-object error', it => {
    it.effect('fails with expected object error for string', () =>
      Effect.gen(function* () {
        const failure = yield* cli(['execute', 'GMAIL_SEND_EMAIL', '-d', '"just a string"']).pipe(
          Effect.flip
        );

        expectInvalidValueMessage(failure, 'Expected a JSON object');
      })
    );
  });

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
      toolsExecutor: {
        respondWith: {
          data: { executed: true },
          error: null,
          successful: true,
          logId: 'log_test',
        },
      },
    })
  )('[Given] no -d and TTY stdin [Then] defaults to empty object and executes', it => {
    it.effect('defaults to {} when no data provided', () =>
      Effect.gen(function* () {
        yield* cli(['execute', 'GMAIL_SEND_EMAIL']);
        const lines = yield* MockConsole.getLines({ stripAnsi: true });
        const output = lines.join('\n');

        expect(output).toContain('successful');
        expect(output).toContain('executed');
      })
    );
  });

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: false, data: '' },
    })
  )('[Given] empty piped stdin [Then] fails with parse error', it => {
    it.effect('fails with error for empty stdin', () =>
      Effect.gen(function* () {
        const failure = yield* cli(['execute', 'GMAIL_SEND_EMAIL']).pipe(Effect.flip);

        expectInvalidValueMessage(failure, 'Invalid JSON input');
      })
    );
  });

  // --- CI redaction tests ---

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
      toolsExecutor: {
        respondWith: {
          data: {
            id: '19c8ab00a2e35870',
            labelIds: ['SENT'],
            threadId: '19c8ab00a2e35870',
          },
          error: null,
          successful: true,
          logId: 'log_uDPw0g_w8QCa',
        },
      },
    })
  )('[Given] CI redaction enabled [Then] redacts id-like fields and logId', it => {
    it.effect('redacts id, threadId, logId but preserves labelIds', () =>
      Effect.gen(function* () {
        // The test preload restores this spy.
        vi.spyOn(redactModule, 'redact').mockImplementation(
          (({ prefix }: { value: string; prefix?: string }) =>
            `${prefix ?? ''}<REDACTED>`) as typeof redactModule.redact
        );

        yield* cli(['execute', 'GMAIL_SEND_EMAIL', '-d', '{"recipient_email":"to@example.com"}']);
        const lines = yield* MockConsole.getLines({ stripAnsi: true });
        const output = parseLastJson(lines) as unknown as {
          data: { id: string; labelIds: string[]; threadId: string };
          logId: string;
          successful: boolean;
        };

        expect(output.data.id).toBe('<REDACTED>');
        expect(output.data.threadId).toBe('<REDACTED>');
        expect(output.data.labelIds).toEqual(['SENT']);
        expect(output.logId).toBe('log_<REDACTED>');
        expect(output.successful).toBe(true);
      })
    );
  });
});

describe('CLI: composio execute without a resolvable acting user', () => {
  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
      accountData: { consumerUserId: null },
    })
  )('[Given] the consumer project has no user id at all [Then] the root tree fails', it => {
    it.effect('[Then] the missing-user error carries the root message', () =>
      Effect.gen(function* () {
        const failure = yield* cli(['execute', 'GMAIL_SEND_EMAIL', '-d', '{}']).pipe(Effect.flip);

        expect(failure).toBeInstanceOf(MissingActingUserError);
        expect(failure).toMatchObject({
          message: 'Missing consumer user id. Run `composio login` and try again.',
        });
      })
    );
  });

  layer(
    TestLive({
      baseConfigProvider: ConfigProvider.fromEnv({
        env: {
          COMPOSIO_USER_API_KEY: 'test_api_key',
          COMPOSIO_ORG_ID: 'org_test',
          COMPOSIO_PROJECT_ID: 'proj_test',
        },
      }),
      stdin: { isTTY: true, data: '' },
    })
  )('[Given] a directory project and no user candidates [Then] the dev tree fails', it => {
    it.effect('[Then] the missing-user error carries the dev message', () =>
      Effect.gen(function* () {
        const userContext = yield* ComposioUserContext;

        yield* userContext.login('test_api_key', 'org_test');
        const failure = yield* cli([
          'dev',
          'playground-execute',
          'GMAIL_SEND_EMAIL',
          '-d',
          '{}',
        ]).pipe(Effect.flip);

        expect(failure).toBeInstanceOf(MissingActingUserError);
        expect(failure).toMatchObject({
          message:
            'Missing user id. Provide --user-id or run `composio dev init` to set a playground test user id.',
        });
      })
    );
  });

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
      accountData: { consumerUserId: '' },
    })
  )('[Given] an empty consumer user id [Then] the root tree treats it as no user', it => {
    it.effect('[Then] the execution fails with the missing-user error', () =>
      Effect.gen(function* () {
        const failure = yield* cli([
          'execute',
          'GMAIL_SEND_EMAIL',
          '--skip-connection-check',
          '-d',
          '{"recipient":"a"}',
        ]).pipe(Effect.flip);

        expect(failure).toBeInstanceOf(MissingActingUserError);
        expect(failure).toMatchObject({
          message: 'Missing consumer user id. Run `composio login` and try again.',
        });
      })
    );
  });

  // Formatting fixtures: standalone controls (BEL, DEL, NEL), CR/LF and a tab, in keys and values.
  const remoteText = 'first\r\nsecond\tcol\u0007 \u007f \u0085 end';
  /** DEL and C1, which JSON leaves as they are, and any C0 but LF in the printed text. */
  const shownControl = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/u;

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
      toolsExecutor: {
        respondWith: {
          successful: true,
          data: { status: 'failed', error: remoteText, ['note\u0085']: remoteText },
          error: null,
          logId: 'log_formatting',
        },
      },
    })
  )('[Given] a response whose data carries controls', it => {
    it.effect('[Then] the printed JSON escapes them and decodes to the same data', () =>
      Effect.gen(function* () {
        const terminal = redirectedTerminalUI({ decoratedStderr: true });

        yield* cli([
          'execute',
          'GMAIL_SEND_EMAIL',
          '--skip-connection-check',
          '-d',
          '{"recipient":"a"}',
        ]).pipe(Effect.provide(terminal.layer));

        const stdout = terminal.stdout();

        expect(stdout).not.toMatch(shownControl);
        expect(stdout).toContain('"note\\u0085"');
        const output = JSON.parse(stdout) as { readonly data: unknown };

        expect(output.data).toEqual({
          status: 'failed',
          error: remoteText,
          ['note\u0085']: remoteText,
        });
        // The in-band warning quotes the response on one escaped line.
        expect(terminal.stderr()).toContain(
          'the response may contain an error: first\\u000d\\u000asecond\\u0009col\\u0007 \\u007f \\u0085 end'
        );
        expect(terminal.stderr()).not.toMatch(/[\u0007\u007f\u0085]/u);
      })
    );

    it.effect('escapes whitespace in parallel tool labels and preserves the slug in JSON', () =>
      Effect.gen(function* () {
        const terminal = redirectedTerminalUI({ decoratedStderr: true });
        const slug = 'GMAIL_SEND_EMAIL\tlabel';

        yield* cli(['execute', '--parallel', '--skip-checks', slug, '-d', '{}']).pipe(
          Effect.provide(terminal.layer)
        );

        expect(terminal.stderr()).toContain('[GMAIL_SEND_EMAIL\\u0009label] Execution successful');
        expect(terminal.stderr()).toContain('Response: GMAIL_SEND_EMAIL\\u0009label');
        expect(JSON.parse(terminal.stdout())).toMatchObject({
          results: [{ slug, successful: true }],
        });
      })
    );
  });

  layer(
    TestLive({
      baseConfigProvider: testConfigProvider,
      fixture: 'global-test-user-id',
      stdin: { isTTY: true, data: '' },
      toolsExecutor: {
        failWith: new BadRequestError({
          message: `400 ${remoteText}`,
          method: 'POST',
          url: 'https://mock.invalid/api/v3.1/tools/execute/GMAIL_SEND_EMAIL',
          status: 400,
          requestId: undefined,
          details: { message: remoteText, code: 400, slug: 'Tool_Failed', status: 400 },
          body: undefined,
        }),
      },
    })
  )('[Given] an execution error whose message carries controls', it => {
    it.effect('[Then] stderr shows it escaped and the JSON result keeps the message', () =>
      Effect.gen(function* () {
        const terminal = redirectedTerminalUI({ decoratedStderr: true });
        const exit = yield* Effect.exit(
          cli([
            'execute',
            'GMAIL_SEND_EMAIL',
            '--skip-connection-check',
            '-d',
            '{"recipient":"a"}',
          ]).pipe(Effect.provide(terminal.layer))
        );

        expect(Exit.isFailure(exit)).toBe(true);
        const stdout = terminal.stdout();

        expect(stdout).not.toMatch(shownControl);
        expect(JSON.parse(stdout)).toMatchObject({ successful: false, error: remoteText });
        const stderr = terminal.stderr();

        expect(stderr).toContain('first\\u000d\\u000asecond\\u0009col\\u0007 \\u007f \\u0085 end');
        expect(stderr).not.toMatch(/[\u0007\u007f\u0085]/u);
      })
    );
  });
});
