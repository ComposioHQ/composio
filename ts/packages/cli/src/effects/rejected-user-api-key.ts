import { Effect, FileSystem, Option, Path } from 'effect';
import { clearApolloIdentityForAnalytics } from 'src/analytics/dispatch';
import { APP_CONFIG } from 'src/config';
import { withoutTrailingSlashes } from 'src/config/backend';
import * as constants from 'src/constants';
import { getCurrentLoggedInAgent } from 'src/services/agents';
import { NodeOs } from 'src/services/node-os';
import { ComposioUserContext } from 'src/services/user-context';
import { findApiError } from 'src/utils/api-error-extraction';

/** Whether `value` (or a failure it wraps) is the backend rejecting the user API key. */
const isRejectedUserApiKey = (value: unknown): boolean =>
  findApiError(value)?.details?.slug === 'UserApiKey_Unauthorized';

/**
 * Whether `value` (or a failure it wraps) is a 401 from the Composio API. Only
 * {@link isRejectedUserApiKey} says the user API key itself was rejected; any other 401 may be
 * about another credential.
 */
export const isUnauthorized = (value: unknown): boolean => findApiError(value)?.status === 401;

/** `value` as one shell word: unchanged when it is plainly safe, else single-quoted. */
const shellWord = (value: string) =>
  /^[\w@%+=:,./-]+$/u.test(value) ? value : `'${value.replaceAll("'", `'\\''`)}'`;

/**
 * The env vars that make `composio login` target the backend at `baseURL` and its Dashboard at
 * `webURL`, as a command prefix. `COMPOSIO_WEB_URL` is named only when `webURL` is not the
 * Dashboard the other variables already select, so the new login session opens where it can
 * be completed.
 */
export const loginTargetPrefix = (baseURL: string, webURL: string) => {
  const base = withoutTrailingSlashes(baseURL);
  const [backendVar, impliedWebURL] =
    base === withoutTrailingSlashes(constants.DEFAULT_BASE_URL)
      ? ['', constants.DEFAULT_WEB_URL]
      : base === withoutTrailingSlashes(constants.STAGING_BASE_URL)
        ? ['COMPOSIO_ENVIRONMENT=staging ', constants.STAGING_WEB_URL]
        : [`COMPOSIO_BASE_URL=${shellWord(base)} `, constants.DEFAULT_WEB_URL];
  const web = withoutTrailingSlashes(webURL);
  const webVar =
    web === withoutTrailingSlashes(impliedWebURL) ? '' : `COMPOSIO_WEB_URL=${shellWord(web)} `;

  return `${backendVar}${webVar}`;
};

const keyFromEnv = APP_CONFIG.USER_API_KEY.pipe(
  Effect.map(key => key !== undefined),
  Effect.orElseSucceed(() => false)
);

const loginServices = Effect.gen(function* () {
  return Option.all({
    fs: yield* Effect.serviceOption(FileSystem.FileSystem),
    path: yield* Effect.serviceOption(Path.Path),
    os: yield* Effect.serviceOption(NodeOs),
  });
});

const recovery = (rejected: boolean) =>
  Effect.gen(function* () {
    const keep = (hint: string) => ({ loggedOut: false, hint });

    if (yield* keyFromEnv) {
      return keep(
        rejected
          ? 'Replace the key in COMPOSIO_USER_API_KEY, then retry.'
          : 'If the key in COMPOSIO_USER_API_KEY is no longer valid, replace it, then retry.'
      );
    }

    const context = yield* Effect.serviceOption(ComposioUserContext);

    if (Option.isNone(context) || Option.isNone(context.value.data.apiKey)) {
      return keep(rejected ? 'Run `composio login`, then retry.' : '');
    }

    const ctx = context.value;
    // The invocation has already printed the issuer and the overriding variable.

    if (Option.isSome(ctx.backendMismatch)) return keep('');

    const prefix = loginTargetPrefix(ctx.data.baseURL, ctx.data.webURL);
    const services = yield* loginServices;
    const agent =
      Option.isSome(services) &&
      (yield* getCurrentLoggedInAgent.pipe(
        Effect.provideService(ComposioUserContext, ctx),
        Effect.provideService(FileSystem.FileSystem, services.value.fs),
        Effect.provideService(Path.Path, services.value.path),
        Effect.provideService(NodeOs, services.value.os),
        Effect.match({ onSuccess: Option.isSome, onFailure: () => false })
      ));
    const command = agent
      ? `${prefix}composio agent login <composio_agent_key>\nUse the composio_agent_key from ~/.composio/agent.json.`
      : `${prefix}composio login`;

    if (!rejected) return keep(`If your login expired, log in again, then retry:\n> ${command}`);

    const hint = `Log in again, then retry:\n> ${command}`;

    if (agent) return keep(hint);

    const loggedOut = yield* ctx.logout('rejected').pipe(Effect.orElseSucceed(() => false));

    if (!loggedOut) {
      return keep(
        'Could not clear the rejected login. Run `composio whoami` to check the current login.'
      );
    }

    if (Option.isSome(services)) {
      yield* clearApolloIdentityForAnalytics.pipe(
        Effect.provideService(FileSystem.FileSystem, services.value.fs),
        Effect.provideService(Path.Path, services.value.path),
        Effect.provideService(NodeOs, services.value.os)
      );
    }

    return {
      loggedOut,
      hint: `Your saved login is no longer valid. You have been logged out.\n${hint}`,
    };
  });

export const recoverRejectedUserApiKey = recovery(true);

export const unauthorizedHint = (value: unknown): Effect.Effect<Option.Option<string>> =>
  recovery(isUnauthorized(value) && isRejectedUserApiKey(value)).pipe(
    Effect.map(({ hint }) => Option.fromNullishOr(hint || undefined))
  );
