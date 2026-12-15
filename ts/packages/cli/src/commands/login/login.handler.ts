import { Array as Arr, Data, DateTime, Effect, Match, Option, pipe } from 'effect';
import { commandInputError } from 'src/commands/errors';
import { APP_VERSION } from 'src/constants';
import { AUTHORIZATION_TIMEOUT_SECONDS } from 'src/effects/authorization-poll';
import {
  browserLogin,
  emitLoginComplete,
  loginEmail,
  LoginSessionError,
  mapSessionEnding,
  playgroundTestUserId,
  POLL_COMMAND,
  reportLoginAccount,
  settlingPendingLogin,
  storeCredentials,
  waitForLinkedSession,
} from 'src/effects/browser-login';
import type { RetrievedSession } from 'src/models/session';
import { completeAgentLogin } from 'src/effects/complete-agent-login';
import { handleAgentAuthError } from 'src/effects/handle-agent-auth-error';
import { inferSkillReleaseChannel, installSkillSafe } from 'src/effects/install-skill';
import { linkAnalyticsIdentityForOrg } from 'src/effects/link-analytics-identity';
import { detectPluginHost, rawHostEnvironment } from 'src/services/agent-host-env';
import {
  ensureAgentSignupAllowed,
  getOrSignupReadyAgent,
  getStoredReadyAgent,
  isAgentIdentityForApiKey,
  type AgentIdentity,
} from 'src/services/agents';
import {
  getSessionInfoByUserApiKey,
  listOrganizations,
  type OrganizationSummary,
} from 'src/services/composio-account';
import { ComposioSessionRepository } from 'src/services/composio-clients';
import { primeConsumerConnectedToolkitsCacheInBackground } from 'src/services/consumer-short-term-cache';
import {
  PendingLoginError,
  PendingLoginSession,
  type PendingLogin,
} from 'src/services/pending-login-session';
import {
  isUnauthorized,
  loginTargetPrefix,
  recoverRejectedUserApiKey,
} from 'src/effects/rejected-user-api-key';
import { reportFailure } from 'src/effects/report-failure';
import { printWarning } from 'src/effects/print-warning';
import { TerminalUI } from 'src/services/terminal-ui';
import { ComposioUserContext } from 'src/services/user-context';
import { InvalidOrganizationError, LoginSessionRequestError } from './login.errors';
import {
  AGENT_WITH_OTHER_FLAGS_MESSAGE,
  ALREADY_LOGGED_IN_MESSAGE,
  ALREADY_LOGGED_IN_OUTRO,
  INVALID_ORGANIZATION_MESSAGE,
  invalidTimeoutMessage,
  KEY_AND_USER_API_KEY_MESSAGE,
  KEY_NOT_PENDING_MESSAGE,
  ORG_WITHOUT_USER_API_KEY_MESSAGE,
  OUTDATED_PENDING_LOGIN_MESSAGE,
  POLL_WITH_OTHER_FLAGS_MESSAGE,
  REAUTHENTICATING_MESSAGE,
  REJECTED_KEY_MESSAGE,
  RELOGIN_MESSAGE,
  UNVERIFIED_LOGIN_MESSAGE,
  orgOverriddenByEnvMessage,
  SESSION_NOT_LINKED_HINT,
  SESSION_NOT_LINKED_MESSAGE,
  TIMEOUT_WITHOUT_POLL_MESSAGE,
  USER_API_KEY_WITH_SESSION_FLAGS_MESSAGE,
  formatPollLoginComplete,
  formatPollLoginJson,
  organizationNotFoundMessage,
  type PollLoginSummary,
} from './login.format';

/** The flags of `composio login`. */
export type LoginParams = {
  readonly noBrowser: boolean;
  readonly poll: boolean;
  readonly timeout: Option.Option<string>;
  readonly noWait: boolean;
  readonly key: Option.Option<string>;
  readonly userApiKey: Option.Option<string>;
  readonly org: Option.Option<string>;
  readonly yes: boolean;
  readonly noSkillInstall: boolean;
  readonly agent: boolean;
};

/** The five ways `login` can complete; the flags pick one. */
type LoginFlow = Data.TaggedEnum<{
  Poll: Record<never, never>;
  Agent: Record<never, never>;
  SessionKey: { readonly key: string };
  Direct: { readonly userApiKey: string };
  Browser: Record<never, never>;
}>;
const LoginFlow = Data.taggedEnum<LoginFlow>();

const invalidOptionValue = commandInputError('login');

// --- shared steps -----------------------------------------------------------------------------

/**
 * Seconds `composio login --poll` may wait: a whole number from 1 to a pending login's lifetime,
 * which is also the default. A longer wait would outlive the login it waits for.
 */
const parsePollTimeout = (timeout: Option.Option<string>) =>
  Effect.gen(function* () {
    if (Option.isNone(timeout)) {
      return AUTHORIZATION_TIMEOUT_SECONDS;
    }

    const trimmed = timeout.value.trim();
    const seconds = /^\d+$/.test(trimmed) ? Number(trimmed) : Number.NaN;

    if (seconds >= 1 && seconds <= AUTHORIZATION_TIMEOUT_SECONDS) {
      return seconds;
    }

    return yield* Effect.fail(
      invalidOptionValue(invalidTimeoutMessage(AUTHORIZATION_TIMEOUT_SECONDS), '--timeout')
    );
  });

/** Installs the Composio skill after an interactive login, unless skipped. */
const offerSkillInstall = (skip: boolean) =>
  Effect.gen(function* () {
    if (skip) return;

    const ui = yield* TerminalUI;
    const { canPrompt } = yield* ui.capabilities;

    if (!canPrompt) return;

    const target = detectPluginHost(yield* rawHostEnvironment) ?? 'claude';

    yield* installSkillSafe({
      channel: inferSkillReleaseChannel(APP_VERSION),
      target,
    });
  });

/** The session, or a failure after telling the user to finish the browser step first. */
const requireLinkedNow = (session: RetrievedSession) =>
  Effect.gen(function* () {
    const ui = yield* TerminalUI;

    if (session.status === 'linked') {
      return session;
    }

    yield* ui.log.error(SESSION_NOT_LINKED_MESSAGE);
    yield* ui.log.info(SESSION_NOT_LINKED_HINT);
    return yield* new LoginSessionError({
      message: 'Session not yet linked',
      status: session.status,
    });
  });

type ProvableLogin = {
  readonly key: string;
  readonly verifier: string;
  readonly expiresAt: DateTime.Utc;
  /** The URL that finishes this login. */
  readonly loginUrl: string;
};

const provableLogin = (pending: PendingLogin) =>
  Effect.gen(function* () {
    if (pending.verifier === undefined) {
      return yield* new PendingLoginError({
        message: OUTDATED_PENDING_LOGIN_MESSAGE,
        reason: 'outdated',
      });
    }

    const expiresAt = yield* Option.match(DateTime.make(pending.expiresAt), {
      onNone: () =>
        Effect.fail(
          new PendingLoginError({ message: 'Pending login cache is invalid', reason: 'invalid' })
        ),
      onSome: Effect.succeed,
    });

    return {
      key: pending.key,
      verifier: pending.verifier,
      expiresAt,
      loginUrl: pending.loginUrl,
    } satisfies ProvableLogin;
  });

/**
 * Completes the cached CLI session: checks it once (`noWait`) or waits until it is linked,
 * then stores its user API key. The cache is cleared once the key arrives or the API ends the
 * login, unless it holds another login by then. With `defaultToFirstOrg`, the first of the
 * account's organizations becomes the current org. Reports the login only when `announce`.
 */
const loginWithKey = (
  params: ProvableLogin & {
    readonly noWait: boolean;
    readonly announce: boolean;
    readonly defaultToFirstOrg?: boolean;
    /** The command that resumes the wait on the same login when it runs out. */
    readonly resumeCommand: string;
    /** How long to wait for the session to link; a pending login's lifetime when omitted. */
    readonly timeoutSeconds?: number;
  }
) =>
  Effect.gen(function* () {
    const client = yield* ComposioSessionRepository;
    const ctx = yield* ComposioUserContext;
    const getSession = client
      .getSession({ id: params.key, verifier: params.verifier })
      .pipe(
        mapSessionEnding(
          cause =>
            new LoginSessionRequestError({ message: 'Failed to load the login session.', cause })
        )
      );
    const linkedSession = yield* (
      params.noWait
        ? Effect.flatMap(getSession, requireLinkedNow)
        : waitForLinkedSession(getSession, {
            loginUrl: params.loginUrl,
            resumeCommand: params.resumeCommand,
            expiresAt: params.expiresAt,
            timeoutSeconds: params.timeoutSeconds,
          })
    ).pipe(settlingPendingLogin(params.key));
    const uakApiKey = linkedSession.api_key;

    // The API issues the key once: save it before any request that could fail.
    yield* ctx.login(uakApiKey);
    const sessionInfo = yield* getSessionInfoByUserApiKey({ userApiKey: uakApiKey });
    const organizations: ReadonlyArray<OrganizationSummary> = params.defaultToFirstOrg
      ? yield* listOrganizations({ apiKey: uakApiKey }).pipe(
          Effect.map(response => response.data),
          Effect.catch(error =>
            Effect.logDebug('Failed to list organizations after login:', error).pipe(Effect.as([]))
          )
        )
      : [];
    const defaultOrg = Arr.head(organizations);
    const orgId = Option.match(defaultOrg, {
      onNone: () => sessionInfo.project.org.id,
      onSome: org => org.id,
    });
    const orgName = Option.match(defaultOrg, {
      onNone: () => sessionInfo.project.org.name,
      onSome: org => org.name,
    });

    yield* storeCredentials({
      uakApiKey,
      initialOrgId: orgId,
      initialProjectId: sessionInfo.project.nano_id,
      fallbackEmail: linkedSession.account.email,
      announce: false,
      linkAnalytics: true,
    });

    const email = loginEmail(sessionInfo, linkedSession);

    if (params.announce) {
      yield* emitLoginComplete({ email, orgId, orgName });
    }

    return { email, orgId, orgName, organizations };
  });

/** The organization `--org` names, by ID or name, among those the key can see. */
const findOrganization = (apiKey: string, requestedOrg: string) =>
  Effect.gen(function* () {
    const ui = yield* TerminalUI;
    const organizations = yield* listOrganizations({ apiKey });
    const match = Arr.findFirst(
      organizations.data,
      org => org.id === requestedOrg || org.name === requestedOrg
    );

    return yield* Option.match(match, {
      onSome: Effect.succeed,
      onNone: () =>
        ui.log.error(organizationNotFoundMessage(requestedOrg)).pipe(
          Effect.andThen(
            Effect.fail(
              new InvalidOrganizationError({
                message: INVALID_ORGANIZATION_MESSAGE,
                requestedOrg,
              })
            )
          )
        ),
    });
  });

/**
 * A stored READY agent identity a headless login may reuse: only when nobody can answer a
 * prompt, no explicit browser flow was asked for, and the identity is the active login if
 * there is one.
 */
const reusableStoredAgent = (
  requestedExplicitLoginFlow: boolean,
  activeApiKey: Option.Option<string>
) =>
  Effect.gen(function* () {
    const ui = yield* TerminalUI;
    const { canPrompt } = yield* ui.capabilities;

    if (canPrompt || requestedExplicitLoginFlow) {
      return Option.none<AgentIdentity>();
    }

    const stored = yield* getStoredReadyAgent;

    return Option.filter(
      stored,
      identity =>
        Option.isNone(activeApiKey) ||
        Option.exists(activeApiKey, apiKey => isAgentIdentityForApiKey(identity, apiKey))
    );
  });

// --- flows ------------------------------------------------------------------------------------

/**
 * `login --poll`: completes the browser login a headless `login` cached, waiting at most
 * `--timeout` seconds. A wait that runs out leaves the cached login in place and fails with the
 * status it saw, the URL, and the same command to run again.
 */
export const handlePollLogin = (params: Pick<LoginParams, 'noSkillInstall' | 'timeout'>) =>
  Effect.gen(function* () {
    const ui = yield* TerminalUI;
    const timeoutSeconds = yield* parsePollTimeout(params.timeout);
    const pendingLoginSession = yield* PendingLoginSession;
    const login = yield* Effect.flatMap(pendingLoginSession.read, provableLogin);
    const result = yield* loginWithKey({
      ...login,
      noWait: false,
      announce: false,
      defaultToFirstOrg: true,
      resumeCommand: `${POLL_COMMAND} --timeout ${timeoutSeconds}`,
      timeoutSeconds,
    });
    const summary: PollLoginSummary = {
      email: result.email,
      defaultOrgId: result.orgId,
      defaultOrgName: result.orgName,
      organizations: result.organizations,
    };
    const { canDecorate } = yield* ui.capabilities;

    if (canDecorate) {
      yield* ui.note(formatPollLoginComplete(summary), 'Login complete');
    }

    yield* reportLoginAccount(result);
    yield* ui.output(formatPollLoginJson(summary), { force: true });
    yield* offerSkillInstall(params.noSkillInstall);
  });

/** `login --agent`: logs in with the stored agent identity, signing one up when there is none. */
const handleAgentLogin = (params: Pick<LoginParams, 'noSkillInstall'>) =>
  handleAgentAuthError(
    Effect.gen(function* () {
      yield* ensureAgentSignupAllowed;
      const identity = yield* getOrSignupReadyAgent();

      yield* completeAgentLogin(identity);
      yield* offerSkillInstall(params.noSkillInstall);
    })
  );

/**
 * `login --key`: completes the CLI session a `login --no-wait` printed, only when it is the one
 * this machine cached, since only that one comes with its verifier. Any other key fails before
 * a request is sent.
 */
export const handleSessionKeyLogin = (
  params: Pick<LoginParams, 'noWait' | 'noSkillInstall'> & { readonly key: string }
) =>
  Effect.gen(function* () {
    const pendingLoginSession = yield* PendingLoginSession;
    const keyNotPending = invalidOptionValue(KEY_NOT_PENDING_MESSAGE, '--key');
    const pending = yield* pendingLoginSession.read.pipe(
      // An expired cache is already deleted, so `--poll` cannot complete it either; its own
      // error tells the user to start a new login.
      Effect.catchIf(
        error => error instanceof PendingLoginError && error.reason === 'missing',
        () => Effect.fail(keyNotPending)
      )
    );

    if (pending.key !== params.key) {
      return yield* keyNotPending;
    }

    const login = yield* provableLogin(pending);

    yield* loginWithKey({
      ...login,
      noWait: params.noWait,
      announce: true,
      resumeCommand: `composio login --key ${params.key}`,
    });
    yield* offerSkillInstall(params.noSkillInstall);
  });

/** `login --user-api-key [--org]`: stores a user API key without a browser. */
export const handleDirectLogin = (
  params: Pick<LoginParams, 'org' | 'noSkillInstall'> & { readonly userApiKey: string }
) =>
  Effect.gen(function* () {
    const ctx = yield* ComposioUserContext;
    const ui = yield* TerminalUI;
    const { userApiKey } = params;

    const rejected = () =>
      reportFailure(ui, 'Invalid API key. Pass a valid user API key with --user-api-key.');

    const sessionInfo = yield* getSessionInfoByUserApiKey({ userApiKey }).pipe(
      Effect.catchIf(isUnauthorized, rejected)
    );
    const homeOrg = sessionInfo.project.org;
    const selectedOrg = yield* Option.match(
      Option.filter(params.org, requestedOrg => requestedOrg.length > 0),
      {
        onNone: () => Effect.succeed({ id: homeOrg.id, name: homeOrg.name ?? homeOrg.id }),
        onSome: requestedOrg =>
          findOrganization(userApiKey, requestedOrg).pipe(Effect.catchIf(isUnauthorized, rejected)),
      }
    );

    yield* ctx.login(
      userApiKey,
      selectedOrg.id,
      playgroundTestUserId(Option.some(sessionInfo), ctx.data.testUserId)
    );
    yield* linkAnalyticsIdentityForOrg({
      apiKey: userApiKey,
      orgId: selectedOrg.id,
      knownIdentity: { orgId: homeOrg.id, orgMemberId: sessionInfo.org_member.id },
    });
    yield* primeConsumerConnectedToolkitsCacheInBackground({ orgId: selectedOrg.id });
    yield* emitLoginComplete({
      email: sessionInfo.org_member.email || undefined,
      orgId: selectedOrg.id,
      orgName: selectedOrg.name,
    });
    yield* offerSkillInstall(params.noSkillInstall);
  });

/**
 * `login` with no direct-login flag: the browser login, unless the user is already logged in
 * with an org. A headless run reuses a stored READY agent identity instead, but never signs
 * one up for a human in a pipe; `--no-browser` and `--no-wait` opt out of that reuse, since
 * both promise output (the printed URL, the session JSON) that it would replace.
 */
export const handleBrowserLogin = (
  params: Pick<LoginParams, 'noBrowser' | 'noWait' | 'yes' | 'noSkillInstall'>
) =>
  Effect.gen(function* () {
    const ui = yield* TerminalUI;
    const ctx = yield* ComposioUserContext;
    const { apiKey, orgId } = ctx.data;

    if (Option.isSome(apiKey)) {
      // The invocation already warned that this backend did not issue the saved key.
      if (Option.isSome(ctx.backendMismatch)) return;

      // Check only the key. An org or project override can fail independently.
      const status = yield* getSessionInfoByUserApiKey({ userApiKey: apiKey.value }).pipe(
        Effect.timeout('5 seconds'),
        Effect.match({
          onSuccess: () => 'valid',
          onFailure: error => (isUnauthorized(error) ? 'rejected' : 'unknown'),
        })
      );

      if (status === 'unknown') return yield* printWarning(ui, UNVERIFIED_LOGIN_MESSAGE);

      if (status === 'valid' && Option.isSome(orgId)) {
        yield* ui.log.warn(ALREADY_LOGGED_IN_MESSAGE);
        yield* ui.outro(ALREADY_LOGGED_IN_OUTRO);
        return;
      }

      if (status === 'rejected') {
        const recovery = yield* recoverRejectedUserApiKey;

        if (!recovery.loggedOut)
          return yield* reportFailure(ui, REJECTED_KEY_MESSAGE, recovery.hint);

        yield* printWarning(ui, RELOGIN_MESSAGE);
      } else {
        yield* ui.log.step(REAUTHENTICATING_MESSAGE);
      }
    }

    const storedAgent = yield* reusableStoredAgent(params.noBrowser || params.noWait, apiKey);
    // A new process cannot infer the issuer from a login we just cleared.
    const pollPrefix =
      Option.isSome(apiKey) && !ctx.isLoggedIn()
        ? loginTargetPrefix(ctx.data.baseURL, ctx.data.webURL)
        : '';

    yield* Option.match(storedAgent, {
      onSome: identity => handleAgentAuthError(completeAgentLogin(identity)),
      onNone: () =>
        browserLogin({
          scope: 'user',
          pollCommand: `${pollPrefix}${POLL_COMMAND}`,
          noBrowser: params.noBrowser,
          noWait: params.noWait,
          skipOrgProjectPicker: params.yes,
        }).pipe(Effect.andThen(offerSkillInstall(params.noSkillInstall || params.noWait))),
    });
  });

// --- dispatch ---------------------------------------------------------------------------------

/**
 * Validates the flag combination and picks the flow. The checks run in a fixed order, so a
 * command line with several mistakes reports the first one.
 */
const selectLoginFlow = (params: LoginParams) => {
  const flags = {
    key: Option.isSome(params.key),
    userApiKey: Option.isSome(params.userApiKey),
    org: Option.isSome(params.org),
    browserOrSession: params.noBrowser || params.noWait,
    poll: params.poll,
    timeout: Option.isSome(params.timeout),
    agent: params.agent,
  };

  type Flags = typeof flags;

  const reject = (message: string, option?: string) =>
    Effect.fail(invalidOptionValue(message, option));

  return Match.value(flags).pipe(
    Match.when({ key: true, userApiKey: true }, () => reject(KEY_AND_USER_API_KEY_MESSAGE)),
    Match.when(
      (f: Flags) => f.poll && (f.browserOrSession || f.key || f.userApiKey || f.agent),
      () => reject(POLL_WITH_OTHER_FLAGS_MESSAGE, '--poll')
    ),
    Match.when(
      (f: Flags) => f.timeout && !f.poll,
      () => reject(TIMEOUT_WITHOUT_POLL_MESSAGE, '--timeout')
    ),
    Match.when(
      (f: Flags) => f.agent && (f.browserOrSession || f.key || f.userApiKey),
      () => reject(AGENT_WITH_OTHER_FLAGS_MESSAGE, '--agent')
    ),
    Match.when({ org: true, userApiKey: false }, () =>
      reject(ORG_WITHOUT_USER_API_KEY_MESSAGE, '--org')
    ),
    Match.when({ userApiKey: true, browserOrSession: true }, () =>
      reject(USER_API_KEY_WITH_SESSION_FLAGS_MESSAGE, '--user-api-key')
    ),
    Match.when({ poll: true }, () => Effect.succeed(LoginFlow.Poll())),
    Match.when({ agent: true }, () => Effect.succeed(LoginFlow.Agent())),
    Match.orElse(() =>
      Effect.succeed(
        pipe(
          Option.map(params.key, key => LoginFlow.SessionKey({ key })),
          Option.orElse(() =>
            Option.map(params.userApiKey, userApiKey => LoginFlow.Direct({ userApiKey }))
          ),
          Option.getOrElse(() => LoginFlow.Browser())
        )
      )
    )
  );
};

/**
 * Warns when `COMPOSIO_ORG_ID` names another org than the stored one: the login stored an org
 * that commands do not act in while the variable is set.
 */
const warnOrgOverriddenByEnv = (ui: TerminalUI) =>
  Effect.gen(function* () {
    const ctx = yield* ComposioUserContext;
    const conflict = Option.flatMap(ctx.orgOverride, ({ orgId, storedOrgId }) =>
      pipe(
        storedOrgId,
        Option.filter(stored => stored !== orgId),
        Option.map(stored => ({ orgId, storedOrgId: stored }))
      )
    );

    yield* Option.match(conflict, {
      onNone: () => Effect.void,
      onSome: params => printWarning(ui, orgOverriddenByEnvMessage(params)),
    });
  });

/** `composio login`: validates the flag combination, then runs the flow it selects. */
export const runLogin = (params: LoginParams) =>
  Effect.gen(function* () {
    const ui = yield* TerminalUI;
    const { canDecorate } = yield* ui.capabilities;

    yield* Effect.when(ui.intro('composio login'), Effect.succeed(canDecorate));

    const flow = yield* selectLoginFlow(params);

    yield* Match.valueTags(flow, {
      Poll: () => handlePollLogin(params),
      Agent: () => handleAgentLogin(params),
      SessionKey: ({ key }) => handleSessionKeyLogin({ ...params, key }),
      Direct: ({ userApiKey }) => handleDirectLogin({ ...params, userApiKey }),
      Browser: () => handleBrowserLogin(params),
    });
    yield* warnOrgOverriddenByEnv(ui);
  });
