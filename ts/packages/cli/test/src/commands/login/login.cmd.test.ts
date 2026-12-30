import { spyOnFetch } from 'test/__utils__/test-state';
import { afterEach } from 'bun:test';
import { describe, expect, layer } from '@voila.dev/effect-bun-test';
import { ConfigProvider, Console, DateTime, Effect, Exit, Fiber, Option } from 'effect';
import { TestClock } from 'effect/testing';
import path from 'node:path';
import * as FileSystem from 'effect/FileSystem';
import { AUTHORIZATION_TIMEOUT_SECONDS } from 'src/effects/authorization-poll';
import {
  invalidTimeoutMessage,
  TIMEOUT_WITHOUT_POLL_MESSAGE,
} from 'src/commands/login/login.format';
import { cli, cliExit, MockConsole, TestLive } from 'test/__utils__';
import { mockApolloIdentityLink, mockOpen } from 'test/__utils__/module-mocks';
import { terminalUITestImpl } from 'test/__utils__/services/terminal-ui-test';
import * as constants from 'src/constants';
import { setupCacheDir } from 'src/effects/setup-cache-dir';
import { getTerminalCapabilities, TerminalUI } from 'src/services/terminal-ui';
import { writeStoredAgentIdentity } from 'src/services/agents';
import { ComposioUserContext } from 'src/services/user-context';
import { InternalServerError } from '@composio/client/effect';
import { ComposioSessionRepository } from 'src/services/composio-clients';
import { makeSessionInfo } from 'test/__utils__/models/account';
import type { MockAccountRequest } from 'test/__utils__/services/test-layer';
import { routeRequests, type StubRoute } from 'test/__utils__/services/stub-composio-client';

await mockOpen();

const analyticsMocks = {
  linkCalls: [] as Array<{ apolloUserId: string; loggedInAtLinkTime: boolean }>,
};

// Records each identity link and whether the credential had already been
// stored via ctx.login at call time — the link-after-persistence ordering.
await mockApolloIdentityLink(apolloUserId =>
  Effect.map(ComposioUserContext, ctx => {
    analyticsMocks.linkCalls.push({ apolloUserId, loggedInAtLinkTime: ctx.isLoggedIn() });
  })
);

const mockFetchResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const requestUrl = (requestInput: RequestInfo | URL): string => new Request(requestInput).url;

const WHOAMI = '/api/whoami';

/** Answers agents API requests through `routes`, and every other request with `{}`. */
const stubFetch = (routes: ReadonlyArray<StubRoute>) =>
  spyOnFetch().mockImplementation(async (requestInput, init) => {
    const request = new Request(requestInput, init);
    const url = new URL(request.url);

    return routeRequests(routes, () => mockFetchResponse({}))({
      method: request.method,
      path: `${url.pathname}${url.search}`,
      body: undefined,
    });
  });

const storedAgentIdentity = {
  status: 'READY',
  slug: 'test-agent',
  email: 'test-agent@agent.composio.ai',
  composio_agent_key: 'cak_test_agent',
  composio: {
    member_id: 'mem_agent',
    org_id: 'org_agent',
    project_id: 'proj_agent',
    user_api_key: 'uak_agent',
  },
};

const terminalUIWithTtyState = (state: {
  readonly stdin: boolean;
  readonly stdout: boolean;
  readonly stderr: boolean;
}) =>
  TerminalUI.of({
    ...terminalUITestImpl,
    capabilities: Effect.succeed(
      getTerminalCapabilities({
        stdin: { isTTY: state.stdin },
        stdout: { isTTY: state.stdout },
        stderr: { isTTY: state.stderr },
      })
    ),
  });

const headlessStdinUI = terminalUIWithTtyState({
  stdin: false,
  stdout: false,
  stderr: false,
});

/**
 * Runs an effect whose context is already provided on the test clock, with a pump fiber that
 * keeps advancing the clock while it runs: every pump iteration lets the effect reach its next
 * scheduled sleep, then moves the clock past it. Answers what the effect answered once done.
 */
const runWithAdvancingClock = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const run = yield* Effect.forkChild(effect);
    const pump = yield* Effect.forkChild(
      Effect.forever(Effect.andThen(Effect.yieldNow, () => TestClock.adjust('10 seconds')))
    );
    const result = yield* Fiber.join(run);

    yield* Fiber.interrupt(pump);
    return result;
  });

// ── Tests ────────────────────────────────────────────────────────────────────

describe('CLI: composio login', () => {
  afterEach(() => {
    analyticsMocks.linkCalls.length = 0;
  });

  describe('login --help', () => {
    layer(TestLive())(it => {
      it.effect('[Then] shows browser, session, direct-login flags and no legacy --api-key', () =>
        Effect.gen(function* () {
          yield* cli(['login', '--help']);
          const lines = yield* MockConsole.getLines();
          const output = lines.join('\n');

          expect(output).toContain('--no-browser');
          expect(output).toContain('--no-wait');
          expect(output).toContain('--poll');
          expect(output).toContain('--key');
          expect(output).toContain('--user-api-key');
          expect(output).toContain('--org');
          expect(output).toContain('--yes');
          expect(output).toContain('-y');
          expect(output).toContain('--timeout');
          expect(output.replace(/\s+/gu, ' ')).toContain(
            'Skip installing the Composio skill for Claude Code or Codex'
          );
          expect(output).not.toMatch(/(^|\s)--api-key(?:\s|$)/);
        })
      );
    });
  });

  describe('skill install target', () => {
    const codexLogin = {
      accountData: { sessionInfo: makeSessionInfo() },
      baseConfigProvider: ConfigProvider.fromEnv({
        env: { CLAUDECODE: '', CODEX_THREAD_ID: 'codex-login-test', CODEX_SANDBOX: '' },
      }),
    };

    layer(
      TestLive({
        ...codexLogin,
        terminalUI: terminalUIWithTtyState({ stdin: true, stdout: false, stderr: true }),
      })
    )(it => {
      it.effect('attempts the Codex skill install after an interactive Codex login', () =>
        Effect.gen(function* () {
          const requests = spyOnFetch().mockResolvedValue(
            mockFetchResponse({ message: 'Not found' }, 404)
          );

          yield* cli(['login', '--user-api-key', 'uak_codex_login']);

          const output = (yield* MockConsole.getLines({ stripAnsi: true })).join('\n');

          expect(requests).toHaveBeenCalled();
          expect(output).toContain('Could not install Codex skill (non-fatal)');
          expect(output).not.toContain('Could not install Claude Code skill');
        })
      );

      it.effect('skips the skill install in a Codex session when explicitly disabled', () =>
        Effect.gen(function* () {
          const requests = spyOnFetch().mockResolvedValue(
            mockFetchResponse({ message: 'Not found' }, 404)
          );

          yield* cli(['login', '--user-api-key', 'uak_codex_login', '--no-skill-install']);

          expect(requests).not.toHaveBeenCalled();
        })
      );
    });

    layer(TestLive({ ...codexLogin, terminalUI: headlessStdinUI }))(it => {
      it.effect('completes a headless Codex login without fetching a skill', () =>
        Effect.gen(function* () {
          const requests = spyOnFetch().mockResolvedValue(
            mockFetchResponse({ message: 'Not found' }, 404)
          );

          yield* cli(['login', '--user-api-key', 'uak_codex_login']);

          const ctx = yield* ComposioUserContext;

          expect(ctx.isLoggedIn()).toBe(true);
          expect(requests).not.toHaveBeenCalled();
        })
      );
    });
  });

  // Business-level validation (only knowable after parsing) raises `CommandInputError`,
  // not a `CliError.InvalidValue`; see `src/commands/errors.ts`.
  layer(TestLive())(it => {
    it.effect('[Given] conflicting login options [Then] fails with a CLI validation error', () =>
      Effect.gen(function* () {
        const error = yield* cli([
          'login',
          '--key',
          'cli_session_key',
          '--user-api-key',
          'uak_direct_key',
        ]).pipe(Effect.flip);

        expect(error).toMatchObject({
          message: 'Use either `--key` or `--user-api-key`, not both.',
        });
      })
    );
  });

  layer(TestLive({ terminalUI: headlessStdinUI }))(it => {
    it.effect('[When] stdin is non-interactive [Then] login prints agent instructions', () =>
      Effect.gen(function* () {
        yield* cli(['login']);

        const output = (yield* MockConsole.getLines({ stripAnsi: true })).join('\n');

        expect(output).toContain('Open this URL in your browser to log in:');
        expect(output).toContain(
          'https://dashboard.composio.dev/?cliKey=te00st11-d0c4-4efa-8117-c638886063e0'
        );
        expect(output).toContain('Then run this command to complete login:');
        expect(output).toContain('composio login --poll');
        expect(output).toContain(
          'hint: For agents: Show the URL and the confirmation code above to the user, so they can check that the browser page shows the same code, then run `composio login --poll --timeout 120`.'
        );
        // The hint bounds the poll itself: one ten-minute call is longer than any agent turn.
        expect(output).toContain('the pending login lives 10 minutes');
        expect(output).toContain('it prints the URL again');
        expect(output).not.toContain('Expires at:');
        expect(output).toContain('Do not ask the user whether to poll');
        expect(output).toContain('hint: For unattended agents:');
        expect(output).toContain('COMPOSIO_USER_API_KEY');
        expect(output).not.toContain('composio login --agent');
        expect(output).toContain('Confirmation code: 001122');

        const fs = yield* FileSystem.FileSystem;
        const cacheDir = yield* setupCacheDir;
        const pendingLoginRaw = yield* fs.readFileString(
          path.join(cacheDir, 'pending-login-session.json'),
          'utf8'
        );
        const pendingLogin = JSON.parse(pendingLoginRaw) as Record<string, unknown>;

        expect(pendingLogin.key).toBe('te00st11-d0c4-4efa-8117-c638886063e0');
        expect(pendingLogin.verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
        expect(output).not.toContain(String(pendingLogin.verifier));
        expect(
          (yield* fs.stat(path.join(cacheDir, 'pending-login-session.json'))).mode & 0o777
        ).toBe(0o600);

        expect(output).not.toContain('-- composio login --');
        expect(output).not.toContain('Please login using the following URL');
        expect(output).not.toContain('Login URL');
        expect(output).not.toContain('Login instructions');
        expect(output).not.toContain('Installed composio-cli skill');
      })
    );
  });

  layer(TestLive({ terminalUI: headlessStdinUI }))(it => {
    it.effect.each([502, 503, 504])(
      'login --agent reports an HTTP %s gateway outage and exits 1',
      status =>
        Effect.gen(function* () {
          const stderr = { stream: 'stderr', stripAnsi: true } as const;
          const previousLines = (yield* MockConsole.getLines(stderr)).length;

          stubFetch([
            {
              method: 'POST',
              path: '/api/signup',
              respond: () => new Response('<h1>Service unavailable</h1>', { status }),
            },
          ]);

          const { exitCode } = yield* cliExit(['login', '--agent']);

          expect(exitCode).toBe(1);
          expect((yield* MockConsole.getLines(stderr)).slice(previousLines)).toEqual([
            'Agent signup is unavailable right now.',
            'Ask a human to run `composio login` for regular CLI access.',
          ]);
        })
    );
  });

  layer(TestLive({ terminalUI: headlessStdinUI }))(it => {
    it.effect('login --agent reports a stored identity refresh outage without signing up', () =>
      Effect.gen(function* () {
        yield* writeStoredAgentIdentity(storedAgentIdentity);
        const fetchSpy = stubFetch([
          {
            method: 'GET',
            path: WHOAMI,
            respond: () => mockFetchResponse({}, 503),
          },
        ]);
        const { exitCode } = yield* cliExit(['login', '--agent']);

        expect(exitCode).toBe(1);
        expect(yield* MockConsole.getLines({ stream: 'stderr', stripAnsi: true })).toEqual([
          'The agent identity service is unavailable right now (HTTP 503 for /api/whoami).',
          'Ask a human to run `composio login` for regular CLI access.',
        ]);
        expect(
          fetchSpy.mock.calls.map(([input]) => new URL(requestUrl(input)).pathname)
        ).not.toContain('/api/signup');
      })
    );
  });

  layer(TestLive({ terminalUI: headlessStdinUI }))(it => {
    it.effect(
      '[Given] a stored READY agent identity [When] login runs headlessly [Then] completes agent login unattended',
      () =>
        Effect.gen(function* () {
          yield* writeStoredAgentIdentity(storedAgentIdentity);
          stubFetch([
            { method: 'GET', path: WHOAMI, respond: () => mockFetchResponse(storedAgentIdentity) },
          ]);

          yield* cli(['login']);

          const ctx = yield* ComposioUserContext;

          expect(Option.getOrUndefined(ctx.data.apiKey)).toBe('uak_agent');
          expect(Option.getOrUndefined(ctx.data.orgId)).toBe('org_agent');

          const output = (yield* MockConsole.getLines({ stripAnsi: true })).join('\n');

          expect(output).toContain('"account_type":"agent"');
          expect(output).toContain('"logged_in":true');
          expect(output).not.toContain('Open this URL in your browser to log in:');

          const fs = yield* FileSystem.FileSystem;
          const cacheDir = yield* setupCacheDir;
          const pendingExists = yield* fs.exists(path.join(cacheDir, 'pending-login-session.json'));

          expect(pendingExists).toBe(false);
        })
    );
  });

  layer(TestLive({ terminalUI: headlessStdinUI }))(it => {
    it.effect(
      '[Given] a stored READY agent identity the API rejects [When] login runs headlessly [Then] does not reuse the revoked identity',
      () =>
        Effect.gen(function* () {
          yield* writeStoredAgentIdentity(storedAgentIdentity);
          stubFetch([
            {
              method: 'GET',
              path: WHOAMI,
              respond: () => mockFetchResponse({ message: 'Invalid agent key' }, 401),
            },
          ]);

          yield* cli(['login']);

          const ctx = yield* ComposioUserContext;

          expect(Option.getOrUndefined(ctx.data.apiKey)).toBeUndefined();

          const output = (yield* MockConsole.getLines({ stripAnsi: true })).join('\n');

          expect(output).not.toContain('"logged_in":true');
          expect(output).toContain('Open this URL in your browser to log in:');
        })
    );
  });

  layer(TestLive({ terminalUI: headlessStdinUI }))(it => {
    it.effect(
      '[Given] a stored READY agent identity and an unreachable agents API [When] login runs headlessly [Then] still reuses the on-disk identity',
      () =>
        Effect.gen(function* () {
          yield* writeStoredAgentIdentity(storedAgentIdentity);
          stubFetch([
            {
              method: 'GET',
              path: WHOAMI,
              respond: () => {
                throw new Error('network unreachable');
              },
            },
          ]);

          yield* cli(['login']);

          const ctx = yield* ComposioUserContext;

          expect(Option.getOrUndefined(ctx.data.apiKey)).toBe('uak_agent');
          expect(Option.getOrUndefined(ctx.data.orgId)).toBe('org_agent');
        })
    );
  });

  layer(TestLive({ terminalUI: headlessStdinUI }))(it => {
    it.effect(
      '[Given] a stored PENDING agent identity [When] login runs headlessly [Then] prints instructions without logging in',
      () =>
        Effect.gen(function* () {
          yield* writeStoredAgentIdentity({ ...storedAgentIdentity, status: 'PENDING' });
          stubFetch([
            {
              method: 'GET',
              path: WHOAMI,
              respond: () => mockFetchResponse({ ...storedAgentIdentity, status: 'PENDING' }),
            },
          ]);

          yield* cli(['login']);

          const ctx = yield* ComposioUserContext;

          expect(Option.getOrUndefined(ctx.data.apiKey)).toBeUndefined();

          const output = (yield* MockConsole.getLines({ stripAnsi: true })).join('\n');

          expect(output).toContain('Open this URL in your browser to log in:');
        })
    );
  });

  layer(TestLive({ terminalUI: headlessStdinUI }))(it => {
    it.effect(
      '[Given] no stored agent identity [When] login runs headlessly [Then] never auto-signs-up an agent',
      () =>
        Effect.gen(function* () {
          const requestedUrls: string[] = [];

          spyOnFetch().mockImplementation(async requestInput => {
            requestedUrls.push(requestUrl(requestInput));
            return mockFetchResponse({});
          });

          yield* cli(['login']);

          expect(requestedUrls.filter(url => url.includes('/api/signup'))).toEqual([]);

          const ctx = yield* ComposioUserContext;

          expect(Option.getOrUndefined(ctx.data.apiKey)).toBeUndefined();

          const output = (yield* MockConsole.getLines({ stripAnsi: true })).join('\n');

          expect(output).toContain('Open this URL in your browser to log in:');
        })
    );
  });

  describe('login with stdout piped', () => {
    const pipedStdoutUI = TerminalUI.of({
      ...terminalUIWithTtyState({ stdin: true, stdout: false, stderr: true }),
      useMakeSpinner: (message, _use) =>
        Console.log(`[spinner] ${message}`).pipe(
          Effect.andThen(Effect.die(new Error('test: interactive poll loop entered')))
        ),
    });

    layer(TestLive({ terminalUI: pipedStdoutUI }))(it => {
      it.effect(
        '[Given] a stored agent [When] stdout is piped but stdin and stderr are TTYs [Then] login stays interactive',
        () =>
          Effect.gen(function* () {
            yield* writeStoredAgentIdentity(storedAgentIdentity);
            const requestedUrls: string[] = [];

            spyOnFetch().mockImplementation(async requestInput => {
              requestedUrls.push(requestUrl(requestInput));
              return mockFetchResponse(storedAgentIdentity);
            });

            const exit = yield* Effect.exit(cli(['login']));
            const output = (yield* MockConsole.getLines({ stripAnsi: true })).join('\n');

            expect(output).toContain('[spinner] Waiting for login...');
            expect(output).toContain('Redirecting you to the login page');
            expect(output).not.toContain('Open this URL in your browser to log in:');
            expect(output).not.toContain('hint: For agents:');
            expect(output).not.toContain('Then run this command to complete login:');
            expect(requestedUrls).not.toContainEqual(expect.stringContaining('/api/whoami'));
            expect(Exit.isFailure(exit)).toBe(true);
          })
      );
    });
  });

  layer(TestLive())(it => {
    it.effect.each([
      { name: 'names no whole number', timeout: 'soon' },
      { name: 'names zero', timeout: '0' },
      { name: 'outlives the pending login', timeout: `${AUTHORIZATION_TIMEOUT_SECONDS + 1}` },
    ])('[Given] --poll --timeout that $name [Then] fails as a usage error', ({ timeout }) =>
      Effect.gen(function* () {
        const error = yield* cli(['login', '--poll', '--timeout', timeout]).pipe(Effect.flip);

        expect(error).toMatchObject({
          _tag: 'commands/CommandInputError',
          command: 'login',
          message: invalidTimeoutMessage(AUTHORIZATION_TIMEOUT_SECONDS),
          option: '--timeout',
        });
      })
    );

    it.effect('[Given] --timeout without --poll [Then] fails as a usage error', () =>
      Effect.gen(function* () {
        const error = yield* cli(['login', '--timeout', '60']).pipe(Effect.flip);

        expect(error).toMatchObject({
          _tag: 'commands/CommandInputError',
          command: 'login',
          message: TIMEOUT_WITHOUT_POLL_MESSAGE,
          option: '--timeout',
        });
      })
    );
  });

  layer(TestLive())(it => {
    it.effect(
      '[Given] a cached login nobody completes [When] the --timeout runs out [Then] exits 1 with the URL and the command to run again, storing nothing',
      () =>
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const cacheDir = yield* setupCacheDir;
          const now = yield* DateTime.now;
          // The clock pump keeps advancing while the command does real I/O, so a near expiry
          // could pass before the wait starts and turn this timeout into an expired login.
          const expiresAt = DateTime.add(now, { days: 365 });
          const sessionId = 'pending-poll-session';
          const pendingPath = path.join(cacheDir, 'pending-login-session.json');
          const pendingLogin = `${JSON.stringify(
            {
              key: sessionId,
              loginUrl: `https://dashboard.composio.dev/?cliKey=${sessionId}`,
              expiresAt: DateTime.formatIso(expiresAt),
              cachedAt: new Date().toISOString(),
              verifier: 'dGVzdC12ZXJpZmllci1mb3ItdGhlLWxvZ2luLXRlc3Q',
            },
            null,
            2
          )}\n`;

          yield* fs.writeFileString(pendingPath, pendingLogin);

          yield* cliExit(['login', '--poll', '--timeout', '30', '--no-skill-install']).pipe(
            Effect.provideService(
              ComposioSessionRepository,
              ComposioSessionRepository.of({
                createSession: () => Effect.die(new Error('unexpected session creation')),
                getSession: () =>
                  Effect.succeed({
                    id: sessionId,
                    code: '001122',
                    expiresAt,
                    status: 'pending' as const,
                    api_key: null,
                  }),
                getRealtimeCredentials: () =>
                  Effect.die(new Error('unexpected realtime credentials')),
                authRealtimeChannel: () => Effect.die(new Error('unexpected realtime auth')),
              })
            ),
            runWithAdvancingClock,
            Effect.flatMap(({ exitCode }) =>
              Effect.gen(function* () {
                expect(exitCode).toBe(1);

                const errors = (yield* MockConsole.getLines({
                  stream: 'stderr',
                  stripAnsi: true,
                })).join('\n');

                expect(errors).toContain(
                  "Login still pending: session status is 'pending', waiting for 'linked'."
                );
                expect(errors).toContain(`https://dashboard.composio.dev/?cliKey=${sessionId}`);
                expect(errors).toContain('composio login --poll --timeout 30');

                const ctx = yield* ComposioUserContext;

                expect(Option.getOrUndefined(ctx.data.apiKey)).toBeUndefined();
                expect(yield* fs.readFileString(pendingPath, 'utf8')).toBe(pendingLogin);
              })
            )
          );
        })
    );
  });

  layer(TestLive())(it => {
    it.effect(
      '[Given] an unreadable pending login cache [Then] poll reports the read failure, not a decode failure',
      () =>
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const cacheDir = yield* setupCacheDir;

          // A directory at the cache path passes the exists check but fails the read.
          yield* fs.makeDirectory(path.join(cacheDir, 'pending-login-session.json'), {
            recursive: true,
          });

          const error = yield* cli(['login', '--poll']).pipe(Effect.flip);

          expect(error).toMatchObject({
            _tag: 'commands/PendingLoginError',
            reason: 'io',
            message: 'Failed to read pending login cache',
          });
        })
    );
  });

  const stopBeforeSessionPollUI = TerminalUI.of({
    ...headlessStdinUI,
    useMakeSpinner: () => Effect.die(new Error('test: stop before session poll')),
  });

  layer(TestLive({ terminalUI: stopBeforeSessionPollUI }))(it => {
    it.effect('repairs permissions on an existing pending login session before reading it', () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const cacheDir = yield* setupCacheDir;
        const pendingPath = path.join(cacheDir, 'pending-login-session.json');
        const cachedAt = new Date().toISOString();
        const pendingLogin = `${JSON.stringify(
          {
            key: 'legacy-session-id',
            loginUrl: 'https://dashboard.composio.dev/?cliKey=legacy-session-id',
            expiresAt: cachedAt,
            cachedAt,
            verifier: 'dGVzdC12ZXJpZmllci1mb3ItdGhlLWxvZ2luLXRlc3Q',
          },
          null,
          2
        )}\n`;

        yield* fs.writeFileString(pendingPath, pendingLogin);
        yield* fs.chmod(pendingPath, 0o644);
        expect((yield* fs.stat(pendingPath)).mode & 0o777).toBe(0o644);

        const exit = yield* Effect.exit(cli(['login', '--poll']));

        expect(Exit.isFailure(exit)).toBe(true);
        expect(yield* fs.readFileString(pendingPath, 'utf8')).toBe(pendingLogin);
        expect((yield* fs.stat(pendingPath)).mode & 0o777).toBe(0o600);
      })
    );
  });

  const directLoginRequests: MockAccountRequest[] = [];

  layer(
    TestLive({
      accountData: {
        organizations: [
          { id: 'org_default', name: 'Example Org' },
          { id: 'org_selected', name: 'Selected Org' },
        ],
        sessionInfo: scope =>
          scope.orgId === undefined
            ? makeSessionInfo({
                orgId: 'org_default',
                orgMemberId: 'member_default',
              })
            : makeSessionInfo({
                orgId: scope.orgId,
                orgName: 'Selected Org',
                orgMemberId: 'member_selected',
              }),
        onRequest: request => directLoginRequests.push(request),
      },
    })
  )(it => {
    it.effect('[When] logging in with --user-api-key --org [Then] stores the chosen org', () =>
      Effect.gen(function* () {
        yield* cli([
          'login',
          '--user-api-key',
          'uak_direct_key',
          '--org',
          'org_selected',
          '--no-skill-install',
        ]);

        const fs = yield* FileSystem.FileSystem;
        const cacheDir = yield* setupCacheDir;
        const userConfigPath = path.join(cacheDir, constants.USER_CONFIG_FILE_NAME);
        const rawUserConfig = yield* fs.readFileString(userConfigPath, 'utf8');
        const userConfig = JSON.parse(rawUserConfig) as Record<string, unknown>;

        // Default `security: "auto"` keeps the API key in plaintext
        // `user_data.json` for backwards compatibility — same as
        // every prior CLI release. Users opt into keyring storage
        // by setting `security: "keychain-subprocess"` (or
        // `"keychain"` for the experimental FFI path) in
        // `~/.composio/config.json`.
        expect(userConfig.api_key).toBe('uak_direct_key');
        expect(userConfig.org_id).toBe('org_selected');
        expect(
          directLoginRequests
            .filter(request => request.operation === 'org.list')
            .map(request => request.scope.userApiKey)
        ).toEqual(['uak_direct_key']);
        expect((yield* fs.stat(userConfigPath)).mode & 0o777).toBe(0o600);

        // ComposioUserContext also exposes the resolved key in-memory
        // for subsequent API calls in this process.
        const ctx = yield* ComposioUserContext;

        expect(Option.getOrUndefined(ctx.data.apiKey)).toBe('uak_direct_key');

        const output = (yield* MockConsole.getLines({ stripAnsi: true })).join('\n');

        expect(output).toContain('Logged in as cli@example.com in "Selected Org"');

        // The analytics identity is linked exactly once, and only after the
        // credential was stored via ctx.login, using the selected org's
        // membership rather than the API key's home-org membership.
        expect(analyticsMocks.linkCalls).toEqual([
          { apolloUserId: 'member_selected', loggedInAtLinkTime: true },
        ]);
      })
    );
  });

  layer(
    TestLive({
      accountData: {
        organizations: [
          { id: 'org_selected', name: 'Selected Org' },
          { id: 'org_home', name: 'Home Org' },
        ],
        sessionInfo: scope => {
          if (scope.projectId !== undefined) {
            throw new InternalServerError({
              message: 'Selected-org enrichment failed',
              method: 'GET',
              url: 'https://mock.invalid/api/v3.1/auth/session/info',
              status: 500,
              requestId: undefined,
              details: undefined,
              body: { message: 'Selected-org enrichment failed' },
            });
          }

          return scope.orgId === undefined
            ? makeSessionInfo({
                orgId: 'org_home',
                orgName: 'Home Org',
                orgMemberId: 'member_home',
                email: 'poll@example.com',
                name: 'Poll User',
              })
            : makeSessionInfo({
                orgId: scope.orgId,
                orgName: 'Selected Org',
                orgMemberId: 'member_selected',
                email: 'poll@example.com',
                name: 'Poll User',
              });
        },
      },
    })
  )(it => {
    it.effect(
      '[Given] selected-org enrichment fails [When] completing --poll [Then] links the selected org membership',
      () =>
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const cacheDir = yield* setupCacheDir;
          const now = yield* DateTime.now;
          const expiresAt = DateTime.add(now, { minutes: 10 });
          const sessionId = 'poll-session-id';
          const sessionRepository = ComposioSessionRepository.of({
            createSession: () =>
              Effect.succeed({
                id: sessionId,
                code: '001122',
                expiresAt,
                status: 'pending',
                code_challenge_method: 'S256',
              }),
            getSession: () =>
              Effect.succeed({
                id: sessionId,
                code: '001122',
                expiresAt,
                status: 'linked',
                api_key: 'uak_poll_key',
                account: {
                  id: 'account_id',
                  name: 'Poll User',
                  email: 'poll@example.com',
                },
              }),
            getRealtimeCredentials: () =>
              Effect.succeed({
                project_id: 'proj_test',
                pusher_key: 'pusher_test_key',
                pusher_cluster: 'mt1',
              }),
            authRealtimeChannel: () =>
              Effect.succeed({
                auth: 'mock:auth',
                channel_data: undefined,
              }),
          });

          yield* fs.writeFileString(
            path.join(cacheDir, 'pending-login-session.json'),
            `${JSON.stringify(
              {
                key: sessionId,
                loginUrl: `https://dashboard.composio.dev/?cliKey=${sessionId}`,
                expiresAt: DateTime.formatIso(expiresAt),
                cachedAt: new Date().toISOString(),
                verifier: 'dGVzdC12ZXJpZmllci1mb3ItdGhlLWxvZ2luLXRlc3Q',
              },
              null,
              2
            )}\n`
          );

          yield* cli(['login', '--poll', '--no-skill-install']).pipe(
            Effect.provideService(ComposioSessionRepository, sessionRepository)
          );

          const ctx = yield* ComposioUserContext;

          expect(Option.getOrUndefined(ctx.data.orgId)).toBe('org_selected');
          expect(analyticsMocks.linkCalls).toEqual([
            { apolloUserId: 'member_selected', loggedInAtLinkTime: true },
          ]);
        })
    );
  });
});
