import { describe, expect, it } from '@effect/vitest';
import { afterEach, beforeEach, vi } from 'vitest';
import { APIConnectionError, APIError } from '@composio/client/effect';
import { ConfigProvider, Effect, Exit, Option, Schema } from 'effect';
import { ReportedToolExecutionError } from 'src/commands/tools/execute/tools.execute.errors';
import * as composioAccount from 'src/services/composio-account';
import * as consumerShortTermCache from 'src/services/consumer-short-term-cache';
import { ToolFileUploadError } from 'src/services/tool-file-uploads';
import type { OrganizationSummary } from 'src/services/composio-account';
import { cli, dashboardProcedureResult, TestLive, type DashboardTestRequest } from 'test/__utils__';
import { exitCodeOf } from 'test/__utils__/exit-code';
import type { AccountTestData, MockAccountRequest } from 'test/__utils__/layers/accounts';
import { makeSessionInfo } from 'test/__utils__/models/account';
import { redirectedTerminalUI } from 'test/__utils__/services/redirected-terminal-ui';
import type { TestLiveInput } from 'test/__utils__/services/test-layer';
import { eventsNamed, trackedEvents } from 'test/__utils__/tracked-events';

vi.mock('src/analytics/dispatch', async importOriginal => {
  const { recordTrackedEvent } = await import('test/__utils__/tracked-events');
  return {
    ...(await importOriginal<typeof import('src/analytics/dispatch')>()),
    trackCliEventEffect: recordTrackedEvent,
  };
});

vi.mock('node:dns/promises', () => ({
  lookup: vi.fn().mockResolvedValue([{ address: '93.184.216.34', family: 4 }]),
}));

const DASHBOARD = 'https://dashboard.composio.dev';
const ORG_ID = 'org_test';
const WORKSPACE = 'Acme Labs/EU';
const ENCODED_WORKSPACE = 'Acme%20Labs%2FEU';

/** The envelope Apollo answers an Instant call with when the org's wallet is empty. */
const walletEnvelope = {
  message:
    'Wallet balance is exhausted. Add credits to resume Instant tool calls or connect your account.',
  code: 5508,
  slug: 'Metering_WalletBalanceExhausted',
  status: 402,
  request_id: 'req_wallet',
  suggested_fix: '',
};

/** The client's own error for that response, as the backend transport fails with it. */
const walletClientError = () =>
  new APIError({
    message: `402 ${JSON.stringify({ error: walletEnvelope })}`,
    method: 'POST',
    url: 'https://backend.composio.dev/api/v3.1/tool_router/session/{session_id}/execute',
    status: 402,
    requestId: walletEnvelope.request_id,
    details: walletEnvelope,
    body: { error: walletEnvelope },
  });

const members = (...organizations: ReadonlyArray<OrganizationSummary>) => organizations;
const thisOrg: OrganizationSummary = { id: ORG_ID, name: WORKSPACE };

const accountDataFor = (params: {
  readonly role?: string;
  readonly organizations?: ReadonlyArray<OrganizationSummary>;
  readonly requests: Array<MockAccountRequest>;
  readonly sessionInfo?: AccountTestData['sessionInfo'];
}): AccountTestData => ({
  organizations: params.organizations ?? members(thisOrg),
  sessionInfo:
    params.sessionInfo ??
    (scope =>
      makeSessionInfo({
        orgId: scope.orgId ?? ORG_ID,
        orgName: WORKSPACE,
        role: params.role ?? 'ADMIN',
      })),
  onRequest: request => {
    params.requests.push(request);
  },
});

const JsonRecord = Schema.Record(Schema.String, Schema.Unknown);
const decodeJson = Schema.decodeUnknownSync(Schema.fromJsonString(JsonRecord));
const DashboardBody = Schema.Struct({
  json: Schema.Struct({ tool_slug: Schema.optional(Schema.String) }),
});

/** A Dashboard that refuses `refused` tools for an empty wallet and runs every other one. */
const walletDashboard =
  (refused: ReadonlySet<string>) =>
  (request: DashboardTestRequest): Response => {
    const slug = Schema.decodeUnknownSync(DashboardBody)(request.body).json.tool_slug ?? '';
    return refused.has(slug)
      ? dashboardProcedureResult({ ok: false, status: 402, error: walletEnvelope })
      : dashboardProcedureResult({
          ok: true,
          response: {
            result_type: 'completed',
            data: { ran: slug },
            error: null,
            log_id: 'log_ok',
          },
        });
  };

/**
 * Runs the CLI with stdout redirected (as under an agent) and stderr on a terminal, and returns
 * both, how it exited, and the account lookups it made.
 */
const runCli = (args: ReadonlyArray<string>, input: Partial<TestLiveInput>) =>
  Effect.gen(function* () {
    const terminal = redirectedTerminalUI({ decoratedStderr: true });
    const exit = yield* cli(args).pipe(Effect.provide(terminal.layer), Effect.exit);
    return { exit, stdout: terminal.stdout(), stderr: terminal.stderr() };
  }).pipe(
    Effect.provide(
      TestLive({
        baseConfigProvider: ConfigProvider.fromEnv({
          env: { COMPOSIO_USER_API_KEY: 'test_api_key' },
        }),
        fixture: 'global-test-user-id',
        stdin: { isTTY: true, data: '' },
        ...input,
      })
    ),
    Effect.scoped
  );

const lookupsOf = (requests: ReadonlyArray<MockAccountRequest>) =>
  requests
    .filter(
      request =>
        request.operation === 'org.list' || request.operation === 'auth.session.retrieveInfo'
    )
    .map(request => request.operation);

const EXECUTE = ['execute', 'GMAIL_SEND_EMAIL', '--skip-connection-check', '-d', '{}'] as const;

const failureOf = (exit: Exit.Exit<unknown, unknown>) =>
  Exit.isFailure(exit) ? Option.getOrUndefined(Exit.findErrorOption(exit)) : undefined;

describe('CLI: composio execute after an empty-wallet refusal', () => {
  beforeEach(() => {
    trackedEvents.length = 0;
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
      Effect.succeed(Option.some(['gmail', 'github', 'slack']))
    );
    vi.spyOn(consumerShortTermCache, 'refreshConsumerConnectedToolkitsCache').mockImplementation(
      () => Effect.succeed(['gmail', 'github', 'slack'])
    );
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.effect(
    '[Given] a workspace admin [Then] stdout and stderr carry the add-credits link of that workspace',
    () =>
      Effect.gen(function* () {
        const requests: Array<MockAccountRequest> = [];
        const { exit, stdout, stderr } = yield* runCli(EXECUTE, {
          dashboard: { respond: walletDashboard(new Set(['GMAIL_SEND_EMAIL'])) },
          accountData: accountDataFor({ role: 'ADMIN', requests }),
        });

        const url = `${DASHBOARD}/${ENCODED_WORKSPACE}/~/connect/team/budget?add-funds=true`;
        const result = decodeJson(stdout);
        expect(result).toEqual({
          successful: false,
          error: [
            walletEnvelope.message,
            `Add credits to the wallet of the "${WORKSPACE}" workspace, then retry.`,
            `Open: ${url}`,
          ].join('\n'),
          slug: walletEnvelope.slug,
        });
        expect(stderr).toContain(walletEnvelope.message);
        expect(stderr.split('\n').some(line => line.trim().endsWith(`Open: ${url}`))).toBe(true);
        expect(stderr).not.toContain('/~/org/');
        // The same exit as any other failed execution: printed once, exit 1.
        expect(failureOf(exit)).toBeInstanceOf(ReportedToolExecutionError);
        expect(exitCodeOf(exit)).toBe(1);
        // Looked up after the refusal, scoped to the org the call ran in.
        expect(lookupsOf(requests).sort()).toEqual(['auth.session.retrieveInfo', 'org.list']);
        expect(
          requests.find(request => request.operation === 'auth.session.retrieveInfo')?.scope.orgId
        ).toBe(ORG_ID);
      })
  );

  it.effect('[Given] a workspace member [Then] it says to ask an admin, with the budget page', () =>
    Effect.gen(function* () {
      const { stdout } = yield* runCli(EXECUTE, {
        dashboard: { respond: walletDashboard(new Set(['GMAIL_SEND_EMAIL'])) },
        accountData: accountDataFor({ role: 'DEVELOPER', requests: [] }),
      });

      expect(decodeJson(stdout).error).toBe(
        [
          walletEnvelope.message,
          `Only a workspace admin can add credits. Ask an admin of the "${WORKSPACE}" workspace to add credits to its wallet, then retry.`,
          `Open: ${DASHBOARD}/${ENCODED_WORKSPACE}/~/connect/team/budget`,
        ].join('\n')
      );
    })
  );

  it.effect('[Given] a viewer [Then] it says to ask an admin and links no page', () =>
    Effect.gen(function* () {
      const { stdout, stderr } = yield* runCli(EXECUTE, {
        dashboard: { respond: walletDashboard(new Set(['GMAIL_SEND_EMAIL'])) },
        accountData: accountDataFor({ role: 'VIEWER', requests: [] }),
      });

      expect(decodeJson(stdout).error).toBe(
        [
          walletEnvelope.message,
          `Ask an admin of the "${WORKSPACE}" workspace to add credits to its wallet, then retry.`,
        ].join('\n')
      );
      expect(stderr).not.toContain('Open:');
    })
  );

  it.effect(
    '[Given] another membership with the same name [Then] it names the org and guesses no link',
    () =>
      Effect.gen(function* () {
        const { stdout } = yield* runCli(EXECUTE, {
          dashboard: { respond: walletDashboard(new Set(['GMAIL_SEND_EMAIL'])) },
          accountData: accountDataFor({
            role: 'ADMIN',
            organizations: members(thisOrg, { id: 'org_twin', name: 'acme labs/eu' }),
            requests: [],
          }),
        });

        const error = decodeJson(stdout).error;
        expect(error).toBe(
          [
            walletEnvelope.message,
            `Add credits to the wallet of the "${WORKSPACE}" Composio workspace (org ID ${ORG_ID}) in the Composio dashboard, or ask a workspace admin to, then retry.`,
          ].join('\n')
        );
      })
  );

  it.effect(
    '[Given] session info reports another org [Then] the org is unverified and no link is given',
    () =>
      Effect.gen(function* () {
        const { stdout } = yield* runCli(EXECUTE, {
          dashboard: { respond: walletDashboard(new Set(['GMAIL_SEND_EMAIL'])) },
          accountData: accountDataFor({
            requests: [],
            sessionInfo: () => makeSessionInfo({ orgId: 'org_other', orgName: 'Other' }),
          }),
        });

        expect(decodeJson(stdout).error).toBe(
          [
            walletEnvelope.message,
            `Add credits to the wallet of the Composio workspace this call ran in (org ID ${ORG_ID}) in the Composio dashboard, or ask a workspace admin to, then retry.`,
          ].join('\n')
        );
      })
  );

  it.effect(
    '[Given] the lookups fail [Then] the failure is reported as before, with the manual direction',
    () =>
      Effect.gen(function* () {
        // No account data: every lookup fails with a connection error.
        const { exit, stdout } = yield* runCli(EXECUTE, {
          dashboard: { respond: walletDashboard(new Set(['GMAIL_SEND_EMAIL'])) },
        });

        expect(decodeJson(stdout)).toMatchObject({
          successful: false,
          error: expect.stringContaining(`(org ID ${ORG_ID})`),
        });
        expect(decodeJson(stdout).error).not.toContain('Open:');
        expect(failureOf(exit)).toBeInstanceOf(ReportedToolExecutionError);
        expect(exitCodeOf(exit)).toBe(1);
      })
  );

  it.effect('[Given] a refusal [Then] telemetry records the 402 and no missing connection', () =>
    Effect.gen(function* () {
      yield* runCli(EXECUTE, {
        dashboard: { respond: walletDashboard(new Set(['GMAIL_SEND_EMAIL'])) },
        accountData: accountDataFor({ requests: [] }),
      });

      const [failed] = eventsNamed('CLI_TOOL_INVOCATION_FAILED');
      expect(failed?.properties).toMatchObject({
        http_status: 402,
        api_error_code: 5508,
        error_slug: 'Metering_WalletBalanceExhausted',
        is_no_connection_error: false,
      });
    })
  );

  it.effect('[Given] an unrelated 402 [Then] it is reported as before, with no lookup', () =>
    Effect.gen(function* () {
      const requests: Array<MockAccountRequest> = [];
      const other402 = { ...walletEnvelope, code: 4020, slug: 'Wallet_InsufficientBalance' };
      const { stdout, stderr } = yield* runCli(EXECUTE, {
        dashboard: {
          respond: () => dashboardProcedureResult({ ok: false, status: 402, error: other402 }),
        },
        accountData: accountDataFor({ requests }),
      });

      expect(decodeJson(stdout)).toEqual({
        successful: false,
        error: other402.message,
        slug: other402.slug,
      });
      expect(stderr).not.toContain('Open:');
      expect(lookupsOf(requests)).toEqual([]);
    })
  );

  it.effect(
    '[Given] a tool result that only quotes the wallet sentence [Then] it stays as it was',
    () =>
      Effect.gen(function* () {
        const requests: Array<MockAccountRequest> = [];
        const { stdout, stderr } = yield* runCli(EXECUTE, {
          dashboard: {
            respond: () =>
              dashboardProcedureResult({
                ok: true,
                response: {
                  result_type: 'failed',
                  data: {},
                  error: `${walletEnvelope.message} (code 5508, Metering_WalletBalanceExhausted)`,
                  log_id: 'log_failed',
                },
              }),
          },
          accountData: accountDataFor({ requests }),
        });

        expect(decodeJson(stdout)).toMatchObject({
          successful: false,
          error: `${walletEnvelope.message} (code 5508, Metering_WalletBalanceExhausted)`,
        });
        expect(stderr).not.toContain('Open:');
        expect(lookupsOf(requests)).toEqual([]);
      })
  );

  it.effect(
    '[Given] `dev playground-execute` in a developer project [Then] it links the billing page',
    () =>
      Effect.gen(function* () {
        const { exit, stdout, stderr } = yield* runCli(
          ['dev', 'playground-execute', 'GMAIL_SEND_EMAIL', '--skip-connection-check', '-d', '{}'],
          {
            toolsExecutor: { failWith: walletClientError() },
            accountData: accountDataFor({ role: 'DEVELOPER', requests: [] }),
          }
        );

        const url = `${DASHBOARD}/${ENCODED_WORKSPACE}/~/settings/billing`;
        expect(decodeJson(stdout).error).toBe(
          [
            walletEnvelope.message,
            `If you manage billing for the "${WORKSPACE}" workspace, add credits on its billing page; otherwise ask a workspace admin to. Then retry.`,
            `Open: ${url}`,
          ].join('\n')
        );
        expect(stderr).toContain(`Open: ${url}`);
        expect(exitCodeOf(exit)).toBe(1);
      })
  );

  it.effect(
    '[Given] a refusal wrapped as another error’s cause [Then] it is still recognized',
    () =>
      Effect.gen(function* () {
        const { stdout } = yield* runCli(EXECUTE, {
          toolsExecutor: {
            // How the executor reports an API refusal of a file upload.
            failWith: new ToolFileUploadError({
              cause: walletClientError(),
              message: walletEnvelope.message,
              reason: 'source-read',
            }),
          },
          accountData: accountDataFor({ requests: [] }),
        });

        expect(decodeJson(stdout).error).toContain(
          `Open: ${DASHBOARD}/${ENCODED_WORKSPACE}/~/connect/team/budget?add-funds=true`
        );
      })
  );

  it.effect(
    '[Given] `--parallel` with refused and successful tools [Then] successes are kept and the action is shown once',
    () =>
      Effect.gen(function* () {
        const requests: Array<MockAccountRequest> = [];
        const { exit, stdout, stderr } = yield* runCli(
          [
            'execute',
            '--parallel',
            '--skip-checks',
            'GMAIL_SEND_EMAIL',
            '-d',
            '{}',
            'GITHUB_GET_THE_AUTHENTICATED_USER',
            '-d',
            '{}',
            'SLACK_SEND_MESSAGE',
            '-d',
            '{}',
          ],
          {
            dashboard: {
              respond: walletDashboard(new Set(['GMAIL_SEND_EMAIL', 'SLACK_SEND_MESSAGE'])),
            },
            accountData: accountDataFor({ role: 'ADMIN', requests }),
          }
        );

        const url = `${DASHBOARD}/${ENCODED_WORKSPACE}/~/connect/team/budget?add-funds=true`;
        const result = decodeJson(stdout);
        expect(result).toMatchObject({
          successful: false,
          parallel: true,
          userActionRequired: [
            walletEnvelope.message,
            `Add credits to the wallet of the "${WORKSPACE}" workspace, then retry.`,
            `Open: ${url}`,
          ].join('\n'),
          results: [
            { slug: 'GMAIL_SEND_EMAIL', successful: false, error: walletEnvelope.message },
            {
              slug: 'GITHUB_GET_THE_AUTHENTICATED_USER',
              successful: true,
              data: { ran: 'GITHUB_GET_THE_AUTHENTICATED_USER' },
            },
            { slug: 'SLACK_SEND_MESSAGE', successful: false, error: walletEnvelope.message },
          ],
        });
        expect(stderr.split('Open: ').length - 1).toBe(1);
        // One lookup for the batch, however many tools were refused.
        expect(lookupsOf(requests).sort()).toEqual(['auth.session.retrieveInfo', 'org.list']);
        expect(exitCodeOf(exit)).toBe(1);
      })
  );
});
