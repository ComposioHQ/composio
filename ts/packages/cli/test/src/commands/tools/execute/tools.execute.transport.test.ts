import { spyOnFetch, routeHttpsThroughMockFetch } from 'test/__utils__/test-state';
import { afterEach, beforeEach, mock, vi } from 'bun:test';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { PassThrough } from 'node:stream';
import { describe, expect, it } from '@voila.dev/effect-bun-test';
import {
  APIConnectionError,
  APIConnectionTimeoutError,
  APIError,
  RateLimitError,
  type ComposioError,
} from '@composio/client/effect';
import type { SessionExecuteResponse } from '@composio/client/resources/tool-router';
import { ConfigProvider, Deferred, Effect, Exit, Fiber, Option, Schema } from 'effect';
import { TestClock } from 'effect/testing';
import * as executeContext from 'src/commands/tools/execute/tools.execute.context';
import { TEMPORARY_FAILURE_EXIT_CODE } from 'src/effects/retry-advice';
import * as composioAccount from 'src/services/composio-account';
import * as consumerShortTermCache from 'src/services/consumer-short-term-cache';
import * as toolPermissions from 'src/services/tool-permissions';
import { ComposioUserContext } from 'src/services/user-context';
import { NodeProcess } from 'src/services/node-process';
import {
  cli,
  dashboardProcedureError,
  dashboardProcedureResult,
  MockConsole,
  TestLive,
  type DashboardTestRequest,
} from 'test/__utils__';
import { exitCodeOf } from 'test/__utils__/exit-code';
import type { TestLiveInput } from 'test/__utils__/services/test-layer';

beforeEach(routeHttpsThroughMockFetch);

// Keep command output assertions independent of the CI runner's redaction setting.
await mock.module('src/ui/redact', () => ({ redact: ({ value }: { value: string }) => value }));

await mock.module('node:dns/promises', () => ({
  lookup: vi.fn().mockResolvedValue([{ address: '93.184.216.34', family: 4 }]),
}));

const DEFAULT_DASHBOARD = 'https://dashboard.composio.dev';

const configProvider = (env: Record<string, string> = {}) =>
  ConfigProvider.fromEnv({ env: { COMPOSIO_USER_API_KEY: 'test_api_key', ...env } });

const temporaryCacheDirs: Array<string> = [];

/**
 * A cache directory whose `user_data.json` stores the given URLs, as a login
 * made under other `COMPOSIO_*_URL` values would have left it.
 */
const cacheDirWithStoredURLs = (stored: { base_url?: string; web_url?: string }) => {
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'composio-cli-test-cache-'));
  temporaryCacheDirs.push(cacheDir);
  fs.writeFileSync(
    path.join(cacheDir, 'user_data.json'),
    JSON.stringify({
      api_key: 'test_api_key',
      // Distinct from every fixture, so a request carrying it proves this file was read.
      org_id: 'org_stored',
      project_id: null,
      test_user_id: 'global-default',
      base_url: null,
      web_url: null,
      ...stored,
    })
  );
  return cacheDir;
};

/** A custom backend with no web URL: the one consumer setup that stays on the backend. */
const backendOnlyEnv = { COMPOSIO_BASE_URL: 'https://composio.internal.example' };

type ToolRouterCall = { readonly method: 'create' | 'execute' | 'executeMeta' } & Record<
  string,
  unknown
>;

/**
 * One isolated CLI world: a Dashboard that records what it is sent, and a
 * backend Tool Router that records what it is asked to do.
 */
const makeWorld = (options: {
  readonly env?: Record<string, string>;
  readonly dashboard?: (request: DashboardTestRequest) => Response | Promise<Response>;
  readonly backendExecute?: () => Effect.Effect<SessionExecuteResponse, ComposioError>;
  readonly input?: Partial<TestLiveInput>;
}) => {
  const dashboardRequests: Array<DashboardTestRequest> = [];
  const toolRouterCalls: Array<ToolRouterCall> = [];
  const backendResponse = (
    data: Record<string, unknown>
  ): Effect.Effect<SessionExecuteResponse, ComposioError> =>
    options.backendExecute
      ? options.backendExecute()
      : Effect.succeed({ result_type: 'completed', data, error: null, log_id: 'log_test' });

  const layer = TestLive({
    baseConfigProvider: configProvider(options.env),
    fixture: 'global-test-user-id',
    stdin: { isTTY: true, data: '' },
    dashboard: {
      respond: request => {
        dashboardRequests.push(request);
        return options.dashboard
          ? options.dashboard(request)
          : dashboardProcedureResult({
              ok: true,
              response: {
                result_type: 'completed',
                data: { id: 'msg_1' },
                error: null,
                log_id: 'log_test',
              },
            });
      },
    },
    toolRouter: {
      create: params =>
        Effect.sync(() => {
          toolRouterCalls.push({ method: 'create', params });
          return {
            session_id: 'trs_backend_session',
            config: { user_id: params.user_id },
            mcp: { type: 'http' as const, url: 'https://mcp.test.composio.dev' },
            tool_router_tools: [],
          } as never;
        }),
      execute: (sessionId, params, requestOptions) =>
        Effect.suspend(() => {
          toolRouterCalls.push({ method: 'execute', sessionId, params, requestOptions });
          return backendResponse({ id: 'msg_1' });
        }),
      executeMeta: (sessionId, params, requestOptions) =>
        Effect.suspend(() => {
          toolRouterCalls.push({ method: 'executeMeta', sessionId, params, requestOptions });
          return backendResponse({ id: 'msg_1' });
        }),
    },
    ...options.input,
  });

  /**
   * Runs the CLI and returns everything it printed, how it exited, and the
   * URLs in effect: `baseURL` is what the backend client is built with,
   * `webURL` what the Dashboard request is built from.
   */
  const run = (args: ReadonlyArray<string> | ((cwd: string) => ReadonlyArray<string>)) =>
    Effect.gen(function* () {
      const argv = typeof args === 'function' ? args((yield* NodeProcess).cwd) : args;
      const exit = yield* cli(argv).pipe(Effect.exit);
      const lines = yield* MockConsole.getLines({ stripAnsi: true });
      const { baseURL, webURL } = (yield* ComposioUserContext).data;
      return { exit, lines, output: lines.join('\n'), baseURL, webURL };
    }).pipe(Effect.provide(layer), Effect.scoped);

  return { run, dashboardRequests, toolRouterCalls };
};

const JsonRecord = Schema.Record(Schema.String, Schema.Unknown);
const decodeJsonRecord = Schema.decodeUnknownSync(Schema.fromJsonString(JsonRecord));
const decodeProcedureBody = Schema.decodeUnknownSync(Schema.Struct({ json: JsonRecord }));

const lastJson = (lines: ReadonlyArray<string>): Record<string, unknown> => {
  const line = lines.findLast(candidate => candidate.trimStart().startsWith('{'));
  if (line === undefined) throw new Error('Expected JSON output but none found');
  return decodeJsonRecord(line);
};

const requestJson = (request: DashboardTestRequest | undefined) =>
  request === undefined ? undefined : decodeProcedureBody(request.body).json;

const EXECUTE_GMAIL = [
  'execute',
  'GMAIL_SEND_EMAIL',
  '--skip-connection-check',
  '-d',
  '{"recipient":"a"}',
] as const;

const walletExhausted = {
  message: 'Your wallet balance is too low to run this tool.',
  code: 5508,
  slug: 'Metering_WalletBalanceExhausted',
  status: 402,
  request_id: 'req_wallet',
  suggested_fix: 'Add credits in the dashboard, then retry.',
};

describe('CLI: composio execute transport', () => {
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
  afterEach(() => {
    vi.restoreAllMocks();
    temporaryCacheDirs.forEach(directory => fs.rmSync(directory, { recursive: true, force: true }));
    temporaryCacheDirs.length = 0;
  });

  it.effect('sends a consumer execution to the Dashboard and prints what the backend prints', () =>
    Effect.gen(function* () {
      const viaDashboard = makeWorld({});
      const viaBackend = makeWorld({ env: backendOnlyEnv });

      const dashboardRun = yield* viaDashboard.run(EXECUTE_GMAIL);
      const backendRun = yield* viaBackend.run(EXECUTE_GMAIL);

      expect(viaDashboard.dashboardRequests).toHaveLength(1);
      const [request] = viaDashboard.dashboardRequests;
      expect(request?.method).toBe('POST');
      expect(request?.url).toBe(`${DEFAULT_DASHBOARD}/api/cli/trpc/execute`);
      expect(request?.headers['authorization']).toBe('Bearer test_api_key');
      expect(request?.headers['x-org-id']).toBe('org_test');
      expect(requestJson(request)).toEqual({
        tool_slug: 'GMAIL_SEND_EMAIL',
        arguments: { recipient: 'a' },
      });
      // The Dashboard owns the session: none is created or executed on the backend.
      expect(viaDashboard.toolRouterCalls).toEqual([]);

      expect(Exit.isSuccess(dashboardRun.exit)).toBe(true);
      expect(lastJson(dashboardRun.lines)).toEqual({
        successful: true,
        data: { id: 'msg_1' },
        error: null,
        logId: 'log_test',
      });
      expect(dashboardRun.lines).toEqual(backendRun.lines);
    })
  );

  describe.each(['GMAIL_SEND_EMAIL', 'COMPOSIO_SEARCH_TOOLS'])('%s', slug => {
    describe.each(['failed', 'input_required'] as const)('%s', resultType => {
      it.effect(`preserves ${resultType} replies for ${slug} on both transports`, () =>
        Effect.gen(function* () {
          const response: SessionExecuteResponse =
            resultType === 'failed'
              ? { result_type: 'failed', data: {}, error: null, log_id: 'log_failed' }
              : {
                  result_type: 'input_required',
                  input_requests: {
                    approval: {
                      type: 'elicitation',
                      mode: 'form',
                      message: 'Approve this tool?',
                      requested_schema: { type: 'object' },
                    },
                  },
                  request_state: 'opaque-state-token',
                };
          const viaDashboard = makeWorld({
            dashboard: () => dashboardProcedureResult({ ok: true, response }),
          });
          const viaBackend = makeWorld({
            env: backendOnlyEnv,
            backendExecute: () => Effect.succeed(response),
          });
          const args = ['execute', slug, '--skip-connection-check', '-d', '{}'];
          const dashboardRun = yield* viaDashboard.run(args);
          const backendRun = yield* viaBackend.run(args);

          expect(Exit.isFailure(dashboardRun.exit)).toBe(true);
          expect(Exit.isFailure(backendRun.exit)).toBe(true);
          expect(dashboardRun.lines).toEqual(backendRun.lines);
          expect(lastJson(dashboardRun.lines)).toMatchObject({ successful: false });
          if (resultType === 'input_required') {
            expect(dashboardRun.output).toContain('requires user input before it can run');
            expect(dashboardRun.output).not.toContain('opaque-state-token');
          } else {
            expect(lastJson(dashboardRun.lines)).toMatchObject({
              error: null,
              logId: 'log_failed',
            });
          }
          expect(viaDashboard.dashboardRequests).toHaveLength(1);
          expect(viaDashboard.toolRouterCalls).toEqual([]);
          expect(viaBackend.toolRouterCalls.map(call => call.method)).toEqual([
            'create',
            slug === 'COMPOSIO_SEARCH_TOOLS' ? 'executeMeta' : 'execute',
          ]);
          expect(viaBackend.toolRouterCalls.at(-1)?.requestOptions).toBeUndefined();
        })
      );
    });
  });

  it.effect('keeps the backend transport for a custom backend with no web URL', () =>
    Effect.gen(function* () {
      const world = makeWorld({ env: backendOnlyEnv });

      const { exit } = yield* world.run(EXECUTE_GMAIL);

      expect(Exit.isSuccess(exit)).toBe(true);
      expect(world.dashboardRequests).toEqual([]);
      expect(world.toolRouterCalls.map(call => call.method)).toEqual(['create', 'execute']);
      // An execution does not ask for retries, so the client sends it once: a
      // retry after the backend already acted would duplicate the side effect.
      expect(world.toolRouterCalls.at(-1)?.requestOptions).toBeUndefined();
    })
  );

  it.effect('never retries a meta tool execution on the backend transport', () =>
    Effect.gen(function* () {
      const world = makeWorld({ env: backendOnlyEnv });

      yield* world.run(['execute', 'COMPOSIO_SEARCH_TOOLS', '-d', '{"query":"email"}']);

      expect(world.dashboardRequests).toEqual([]);
      expect(world.toolRouterCalls.at(-1)).toMatchObject({ method: 'executeMeta' });
      expect(world.toolRouterCalls.at(-1)?.requestOptions).toBeUndefined();
    })
  );

  describe.each(['https://dashboard.internal.example', 'https://dashboard.internal.example/'])(
    '%s',
    webURL => {
      it.effect(`uses the Dashboard at ${webURL} when both URLs are overridden`, () =>
        Effect.gen(function* () {
          // This is also the environment a `composio run` script's `execute()`
          // gives its child CLI: the parent forwards both URLs.
          const world = makeWorld({ env: { ...backendOnlyEnv, COMPOSIO_WEB_URL: webURL } });

          yield* world.run(EXECUTE_GMAIL);

          expect(world.dashboardRequests.map(request => request.url)).toEqual([
            'https://dashboard.internal.example/api/cli/trpc/execute',
          ]);
          expect(world.toolRouterCalls).toEqual([]);
        })
      );
    }
  );

  it.effect('sends a meta tool to the executeMeta procedure', () =>
    Effect.gen(function* () {
      const world = makeWorld({});

      const { exit } = yield* world.run([
        'execute',
        'COMPOSIO_SEARCH_TOOLS',
        '-d',
        '{"query":"email"}',
      ]);

      expect(Exit.isSuccess(exit)).toBe(true);
      expect(world.dashboardRequests.map(request => request.url)).toEqual([
        `${DEFAULT_DASHBOARD}/api/cli/trpc/executeMeta`,
      ]);
      expect(requestJson(world.dashboardRequests[0])).toMatchObject({
        slug: 'COMPOSIO_SEARCH_TOOLS',
        arguments: { query: 'email' },
      });
      expect(world.toolRouterCalls).toEqual([]);
    })
  );

  it.effect('waits for every parallel input before sending any tool', () =>
    Effect.gen(function* () {
      const stdin = new PassThrough();
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => {
          stdin.destroy();
        })
      );
      const readingStdin = new Promise<void>(resolve => stdin.once('resume', resolve));
      const firstPrepared = yield* Deferred.make<void>();
      const prepare = executeContext.prepareExecuteCall;
      vi.spyOn(executeContext, 'prepareExecuteCall').mockImplementation((params, user) =>
        prepare(params, user).pipe(Effect.tap(() => Deferred.succeed(firstPrepared, undefined)))
      );

      const executed: string[] = [];
      const world = makeWorld({
        input: {
          stdin: { isTTY: false, data: '', stream: stdin },
          toolsExecutor: { onExecute: slug => void executed.push(slug) },
        },
      });
      const fiber = yield* Effect.forkChild(
        world.run([
          'execute',
          '--parallel',
          '--skip-checks',
          'GMAIL_SEND_EMAIL',
          '-d',
          '{"recipient":"a"}',
          'GITHUB_CREATE_ISSUE',
          '-d',
          '-',
        ])
      );

      yield* Effect.promise(() => readingStdin);
      yield* Deferred.await(firstPrepared);
      yield* TestClock.adjust(0);
      expect(executed).toEqual([]);
      stdin.end('{');
      const { exit, output } = yield* Fiber.join(fiber);

      expect(exitCodeOf(exit)).toBe(1);
      expect(output).toContain('Invalid JSON input');
      expect(executed).toEqual([]);
    })
  );

  it.effect('allows single execution to proceed without a schema but fails the parallel item', () =>
    Effect.gen(function* () {
      const single = makeWorld({});
      const parallel = makeWorld({});
      const slug = 'GMAIL_TOOL_WITHOUT_SCHEMA';
      const args = [slug, '--skip-connection-check', '-d', '{}'];

      const singleRun = yield* single.run(['execute', ...args]);
      const parallelRun = yield* parallel.run(['execute', '--parallel', ...args]);

      expect(Exit.isSuccess(singleRun.exit)).toBe(true);
      expect(single.dashboardRequests.map(request => requestJson(request)?.tool_slug)).toEqual([
        slug,
      ]);
      expect(exitCodeOf(parallelRun.exit)).toBe(1);
      expect(parallel.dashboardRequests).toEqual([]);
      expect(parallel.toolRouterCalls).toEqual([]);
      expect(lastJson(parallelRun.lines)).toMatchObject({
        successful: false,
        parallel: true,
        results: [{ slug, successful: false, error: `Tool "${slug}" not found` }],
      });
    })
  );

  it.effect('validates each parallel item unless tool parameter checks are skipped', () =>
    Effect.gen(function* () {
      const slug = 'GMAIL_SEND_EMAIL';
      const input: TestLiveInput = {
        toolkitsData: {
          tools: [
            {
              slug,
              name: 'Send Email',
              description: 'Send an email',
              tags: [],
              available_versions: ['20260101_00'],
              input_parameters: {
                type: 'object',
                required: ['recipient'],
                properties: { recipient: { type: 'string' } },
              },
              output_parameters: { type: 'object', properties: {} },
            },
          ],
        },
      };
      const checked = makeWorld({ input });
      const skipped = makeWorld({ input });
      const args = [
        slug,
        '-d',
        '{"recipient":42}',
        slug,
        '-d',
        '{"recipient":"alice@example.test"}',
      ];

      const checkedRun = yield* checked.run(['execute', '--parallel', ...args]);
      expect(exitCodeOf(checkedRun.exit)).toBe(1);
      expect(lastJson(checkedRun.lines).results).toMatchObject([
        {
          slug,
          successful: false,
          error: 'recipient: Instance type "number" is invalid. Expected "string".',
        },
        { slug, successful: true },
      ]);
      expect(checked.dashboardRequests.map(request => requestJson(request)?.arguments)).toEqual([
        { recipient: 'alice@example.test' },
      ]);

      const skippedRun = yield* skipped.run([
        'execute',
        '--parallel',
        '--skip-tool-params-check',
        ...args,
      ]);
      expect(exitCodeOf(skippedRun.exit)).toBe(0);
      expect(lastJson(skippedRun.lines).results).toMatchObject([
        { slug, successful: true },
        { slug, successful: true },
      ]);
      expect(skipped.dashboardRequests.map(request => requestJson(request)?.arguments)).toEqual(
        expect.arrayContaining([{ recipient: 42 }, { recipient: 'alice@example.test' }])
      );
      expect(skipped.dashboardRequests).toHaveLength(2);
    })
  );

  it.effect('sends each parallel tool on its own and keeps the siblings of a failed one', () =>
    Effect.gen(function* () {
      const world = makeWorld({
        dashboard: request =>
          requestJson(request)?.tool_slug === 'GITHUB_CREATE_ISSUE'
            ? dashboardProcedureResult({
                ok: false,
                status: 400,
                error: {
                  message: 'Repository not found',
                  code: 1803,
                  slug: 'Tool_Failed',
                  status: 400,
                  request_id: 'req_parallel',
                },
              })
            : dashboardProcedureResult({
                ok: true,
                response: {
                  result_type: 'completed',
                  data: { ran: requestJson(request)?.tool_slug },
                  error: null,
                  log_id: 'log_parallel',
                },
              }),
      });

      const { exit, lines } = yield* world.run([
        'execute',
        '--parallel',
        '--skip-checks',
        'GMAIL_SEND_EMAIL',
        '-d',
        '{"recipient":"a"}',
        'GITHUB_CREATE_ISSUE',
        '-d',
        '{"title":"Bug"}',
        'GMAIL_CREATE_EMAIL_DRAFT',
        '-d',
        '{"recipient":"b"}',
      ]);

      expect(Exit.isFailure(exit)).toBe(true);
      expect(
        world.dashboardRequests
          .map(request => requestJson(request)?.tool_slug)
          .sort((a, b) => String(a).localeCompare(String(b)))
      ).toEqual(['GITHUB_CREATE_ISSUE', 'GMAIL_CREATE_EMAIL_DRAFT', 'GMAIL_SEND_EMAIL']);
      expect(world.toolRouterCalls).toEqual([]);
      expect(lastJson(lines).results).toEqual([
        expect.objectContaining({ slug: 'GMAIL_SEND_EMAIL', successful: true }),
        { slug: 'GITHUB_CREATE_ISSUE', successful: false, error: 'Repository not found' },
        expect.objectContaining({ slug: 'GMAIL_CREATE_EMAIL_DRAFT', successful: true }),
      ]);
    })
  );

  it.effect('keeps `dev playground-execute` on the backend', () =>
    Effect.gen(function* () {
      const world = makeWorld({});

      const { exit, output } = yield* world.run([
        'dev',
        'playground-execute',
        'GMAIL_SEND_EMAIL',
        '--skip-connection-check',
        '-d',
        '{"recipient":"a"}',
      ]);

      expect(output).toContain('msg_1');
      expect(Exit.isSuccess(exit)).toBe(true);
      expect(world.dashboardRequests).toEqual([]);
      expect(world.toolRouterCalls.map(call => call.method)).toEqual(['create', 'execute']);
    })
  );

  it.effect('resolves the project and uploads files on the backend before the Dashboard call', () =>
    Effect.gen(function* () {
      const events: Array<string> = [];
      const filename = 'composio-upload.txt';
      const originalFetch = globalThis.fetch;
      spyOnFetch().mockImplementation((input, init) => {
        const url =
          typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        if (url === 'https://s3.test.composio.dev/upload') {
          events.push('backend:file-upload');
          return Promise.resolve(new Response(null, { status: 200 }));
        }
        return originalFetch(input, init);
      });

      const world = makeWorld({
        dashboard: () => {
          events.push('dashboard:execute');
          return dashboardProcedureResult({
            ok: true,
            response: { result_type: 'completed', data: {}, error: null, log_id: 'log_upload' },
          });
        },
        input: {
          accountData: { onRequest: request => events.push(`backend:${request.operation}`) },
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
                    attachment: { file_uploadable: true, title: 'Attachment' },
                  },
                },
                output_parameters: { type: 'object', properties: {} },
              },
            ],
          } satisfies TestLiveInput['toolkitsData'],
        },
      });

      const { exit } = yield* world.run(cwd => {
        fs.writeFileSync(path.join(cwd, filename), 'hello from cli upload', 'utf8');
        return [
          'execute',
          'GMAIL_SEND_EMAIL',
          '-d',
          JSON.stringify({ recipient_email: 'a@b.com', attachment: filename }),
        ];
      });

      expect(Exit.isSuccess(exit)).toBe(true);
      expect(events).toContain('backend:org.consumer.project.resolve');
      expect(events).toContain('backend:file-upload');
      expect(events.at(-1)).toBe('dashboard:execute');
      expect(events.filter(event => event === 'dashboard:execute')).toHaveLength(1);
      // The Dashboard receives the uploaded file reference, not the local path.
      expect(requestJson(world.dashboardRequests[0])?.arguments).toEqual({
        recipient_email: 'a@b.com',
        attachment: {
          name: filename,
          mimetype: 'text/plain',
          s3key: `uploads/${filename}`,
        },
      });
    })
  );

  it.effect('sends nothing to the Dashboard when the permission gate denies the tool', () =>
    Effect.gen(function* () {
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
      const world = makeWorld({});

      const { exit, output } = yield* world.run(EXECUTE_GMAIL);

      expect(Exit.isFailure(exit)).toBe(true);
      expect(output).toContain('requires interactive approval');
      expect(world.dashboardRequests).toEqual([]);
      expect(world.toolRouterCalls).toEqual([]);
    })
  );

  it.effect('says to check first when an execution timed out, since the tool may have run', () =>
    Effect.gen(function* () {
      const world = makeWorld({
        env: backendOnlyEnv,
        backendExecute: () =>
          Effect.fail(
            new APIConnectionTimeoutError({
              message: 'Request timed out.',
              method: 'POST',
              url: 'https://mock.invalid/api/v3.1/tool_router/session/{session_id}/execute',
            })
          ),
      });

      const { exit, lines } = yield* world.run(EXECUTE_GMAIL);

      expect(lastJson(lines)).toMatchObject({ successful: false, retry: 'check-first' });
      expect(exitCodeOf(exit)).toBe(1);
      // Sent once: the client never repeats an execution.
      expect(world.toolRouterCalls.filter(call => call.method === 'execute')).toHaveLength(1);
    })
  );

  it.effect('says a rate-limited execution is safe to run again and exits 75', () =>
    Effect.gen(function* () {
      const world = makeWorld({
        env: backendOnlyEnv,
        backendExecute: () =>
          Effect.fail(
            new RateLimitError({
              message: '429 Too many requests',
              method: 'POST',
              url: 'https://mock.invalid/api/v3.1/tool_router/session/{session_id}/execute',
              status: 429,
              requestId: 'req_rate',
              details: undefined,
              body: undefined,
            })
          ),
      });

      const { exit, lines } = yield* world.run(EXECUTE_GMAIL);

      expect(lastJson(lines)).toMatchObject({ successful: false, retry: 'safe' });
      expect(exitCodeOf(exit)).toBe(TEMPORARY_FAILURE_EXIT_CODE);
    })
  );

  it.effect('reports a relayed wallet failure exactly as the backend transport does', () =>
    Effect.gen(function* () {
      const viaDashboard = makeWorld({
        dashboard: () =>
          dashboardProcedureResult({ ok: false, status: 402, error: walletExhausted }),
      });
      const viaBackend = makeWorld({
        env: backendOnlyEnv,
        backendExecute: () =>
          Effect.fail(
            new APIError({
              message: `402 ${JSON.stringify({ error: walletExhausted })}`,
              method: 'POST',
              url: 'https://mock.invalid/api/v3.1/tool_router/session/{session_id}/execute',
              status: 402,
              requestId: walletExhausted.request_id,
              details: walletExhausted,
              body: { error: walletExhausted },
            })
          ),
      });

      const dashboardRun = yield* viaDashboard.run(EXECUTE_GMAIL);
      const backendRun = yield* viaBackend.run(EXECUTE_GMAIL);

      expect(Exit.isFailure(dashboardRun.exit)).toBe(true);
      expect(dashboardRun.output).toContain(walletExhausted.message);
      expect(dashboardRun.output).toContain('Error details');
      expect(dashboardRun.output).toContain(walletExhausted.suggested_fix);
      expect<unknown>(lastJson(dashboardRun.lines)).toEqual(
        expect.objectContaining({
          successful: false,
          error: expect.stringContaining(walletExhausted.message),
          slug: walletExhausted.slug,
        })
      );
      expect(dashboardRun.lines).toEqual(backendRun.lines);
      expect(viaDashboard.dashboardRequests).toHaveLength(1);
    })
  );

  it.effect('shows the `composio link` tip for a relayed missing-connection error', () =>
    Effect.gen(function* () {
      const world = makeWorld({
        dashboard: () =>
          dashboardProcedureResult({
            ok: false,
            status: 400,
            error: {
              message: "No active connection found for toolkit(s) 'gmail' in this session",
              code: 4302,
              slug: 'ToolRouterV2_NoActiveConnection',
              status: 400,
              request_id: 'req_no_connection',
            },
          }),
      });

      const { exit, output } = yield* world.run(EXECUTE_GMAIL);

      expect(Exit.isFailure(exit)).toBe(true);
      expect(output).toContain('Run `composio link gmail`, then retry.');
      expect(output).toContain('Tips');
    })
  );

  it.effect('suggests `composio login` when the Dashboard rejects the credentials', () =>
    Effect.gen(function* () {
      const world = makeWorld({
        dashboard: () =>
          dashboardProcedureError({
            code: 'UNAUTHORIZED',
            httpStatus: 401,
            message: 'Invalid API key',
          }),
      });

      const { exit, lines, output } = yield* world.run(EXECUTE_GMAIL);

      expect(Exit.isFailure(exit)).toBe(true);
      expect(output).toContain('Authentication failed: Invalid API key');
      expect(output).toContain('composio login');
      expect(lastJson(lines)).toMatchObject({ successful: false });
      expect(world.dashboardRequests).toHaveLength(1);
      expect(world.toolRouterCalls).toEqual([]);
    })
  );

  // Stored URLs never take effect: the backend client and the Dashboard request
  // both use the environment (or the defaults), which is also what the
  // transport choice reads. These pin that the three cannot disagree.
  const STORED_BACKEND = 'https://stored-backend.internal.example';
  const STORED_DASHBOARD = 'https://stored-dashboard.internal.example';
  const storedURLCases: ReadonlyArray<{
    readonly name: string;
    readonly stored: { base_url?: string; web_url?: string };
    readonly env: Record<string, string>;
    readonly baseURL: string;
    /** The one Dashboard origin that receives the key, or none on the backend transport. */
    readonly dashboard: string | undefined;
  }> = [
    {
      name: 'a stored custom backend URL and no environment override',
      stored: { base_url: STORED_BACKEND },
      env: {},
      baseURL: 'https://backend.composio.dev',
      dashboard: DEFAULT_DASHBOARD,
    },
    {
      name: 'stored custom backend and web URLs and no environment override',
      stored: { base_url: STORED_BACKEND, web_url: STORED_DASHBOARD },
      env: {},
      baseURL: 'https://backend.composio.dev',
      dashboard: DEFAULT_DASHBOARD,
    },
    {
      name: 'a custom backend URL in the environment and a stored default web URL',
      stored: { web_url: 'https://dashboard.composio.dev/' },
      env: backendOnlyEnv,
      baseURL: backendOnlyEnv.COMPOSIO_BASE_URL,
      dashboard: undefined,
    },
    {
      name: 'a stored web URL that differs from the one in the environment',
      stored: { web_url: STORED_DASHBOARD },
      env: { COMPOSIO_WEB_URL: 'https://env-dashboard.internal.example' },
      baseURL: 'https://backend.composio.dev',
      dashboard: 'https://env-dashboard.internal.example',
    },
  ];

  describe.each(storedURLCases)('$name', testCase => {
    it.effect(`sends the key to one consistent environment given ${testCase.name}`, () =>
      Effect.gen(function* () {
        const world = makeWorld({
          env: { ...testCase.env, COMPOSIO_CACHE_DIR: cacheDirWithStoredURLs(testCase.stored) },
        });

        const { exit, baseURL, webURL } = yield* world.run(EXECUTE_GMAIL);

        expect(Exit.isSuccess(exit)).toBe(true);
        expect(baseURL).toBe(testCase.baseURL);
        expect(webURL).not.toContain('stored-dashboard');
        if (testCase.dashboard === undefined) {
          expect(world.dashboardRequests).toEqual([]);
          expect(world.toolRouterCalls.map(call => call.method)).toEqual(['create', 'execute']);
        } else {
          expect(
            world.dashboardRequests.map(request => [
              request.url,
              request.headers['authorization'],
              request.headers['x-org-id'],
            ])
          ).toEqual([
            [`${testCase.dashboard}/api/cli/trpc/execute`, 'Bearer test_api_key', 'org_stored'],
          ]);
          expect(world.toolRouterCalls).toEqual([]);
        }
      })
    );
  });

  const unsafeWebURLs: ReadonlyArray<{ readonly name: string; readonly webURL: string }> = [
    { name: 'plain http to a remote host', webURL: 'http://dashboard.internal.example' },
    {
      name: 'credentials, a query string and a fragment',
      webURL: 'https://user:s3cret-pass@dashboard.internal.example/?token=s3cret-token#s3cret-frag',
    },
  ];

  describe.each(unsafeWebURLs)('$name', testCase => {
    it.effect(`refuses a web URL with ${testCase.name} without sending or echoing it`, () =>
      Effect.gen(function* () {
        const world = makeWorld({ env: { COMPOSIO_WEB_URL: testCase.webURL } });

        const { exit, lines, output } = yield* world.run(EXECUTE_GMAIL);

        expect(Exit.isFailure(exit)).toBe(true);
        expect(world.dashboardRequests).toEqual([]);
        expect(world.toolRouterCalls).toEqual([]);
        // Covers both the human lines and the JSON summary.
        expect(output).toContain('COMPOSIO_WEB_URL');
        expect(output).not.toContain('s3cret');
        expect(output).not.toContain('dashboard.internal.example');
        expect(lastJson(lines)).toMatchObject({ successful: false });
      })
    );
  });

  it.effect('reports a Dashboard timeout once, saying the tool may still have run', () =>
    Effect.gen(function* () {
      const requested = yield* Deferred.make<void>();
      const world = makeWorld({
        dashboard: () => {
          Deferred.doneUnsafe(requested, Effect.void);
          return new Promise<Response>(() => undefined);
        },
      });

      const fiber = yield* Effect.forkChild(world.run(EXECUTE_GMAIL));
      // Let the command reach the Dashboard call, then pass the deadline.
      yield* Deferred.await(requested);
      yield* TestClock.adjust('15 minutes');
      const { exit, output } = yield* Fiber.join(fiber);

      expect(Exit.isFailure(exit)).toBe(true);
      expect(output).toContain('did not answer within 15 minutes');
      expect(output).toContain('The tool may still have run; check before running it again.');
      expect(world.dashboardRequests).toHaveLength(1);
      expect(world.toolRouterCalls).toEqual([]);
    })
  );

  const unreachable: ReadonlyArray<{
    readonly name: string;
    readonly dashboard: () => Response | Promise<Response>;
  }> = [
    {
      name: 'the Dashboard cannot be reached',
      dashboard: () => Promise.reject(new Error('connect ECONNREFUSED')),
    },
    {
      name: 'the Dashboard answers with something other than JSON',
      dashboard: () => new Response('<html>Bad gateway</html>', { status: 502 }),
    },
  ];

  describe.each(unreachable)('$name', testCase => {
    it.effect(`names the Dashboard and does not resend or fall back when ${testCase.name}`, () =>
      Effect.gen(function* () {
        const world = makeWorld({ dashboard: testCase.dashboard });

        const { exit, output } = yield* world.run(EXECUTE_GMAIL);

        expect(Exit.isFailure(exit)).toBe(true);
        expect(output).toContain('dashboard.composio.dev');
        expect(output).toContain('was not retried');
        expect(world.dashboardRequests).toHaveLength(1);
        expect(world.toolRouterCalls).toEqual([]);
      })
    );
  });
});
