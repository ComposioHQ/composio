import type { ComposioClientShape } from '@composio/client/effect';
import type { SessionProxyExecuteParams } from '@composio/client/resources/tool-router/session';
import { Effect, type Option } from 'effect';
import {
  createToolRouterSessionFromContext,
  resolveToolRouterSessionContext,
} from 'src/effects/create-tool-router-session';
import { resolveConnectedAccountForToolkit } from 'src/services/connected-account-selection';
import { gateToolExecution } from 'src/services/tool-permissions';
import { toolInputRequiredError } from 'src/utils/tool-input-required';
import { ProxyRequestError } from './proxy.errors';

/**
 * A Tool Router session for raw API calls through `toolkit`, once the user's permissions allow
 * them. Every proxied call runs in one: `composio proxy`, and `proxy()` in a `composio run`
 * script (`composio internal proxy`).
 */
export const openProxySession = (params: {
  readonly client: ComposioClientShape;
  readonly toolkit: string;
  readonly account: Option.Option<string>;
  readonly orgId: string;
  readonly projectId: string;
  readonly consumerUserId: string;
}) =>
  Effect.gen(function* () {
    const { client, toolkit, account, orgId, projectId, consumerUserId } = params;
    // Always resolve through here, even with no --account: this is what
    // makes the "multiple accounts, none aliased default" case fail
    // loudly instead of the session context silently picking one
    // via resolveDefaultConnectedAccountsByToolkit.
    const selectedConnectedAccountId = yield* resolveConnectedAccountForToolkit({
      client,
      toolkitSlug: toolkit,
      userId: consumerUserId,
      selector: account,
    });
    const context = yield* resolveToolRouterSessionContext(client, consumerUserId, {
      toolkits: [toolkit],
      connectedAccounts: selectedConnectedAccountId
        ? { [toolkit]: selectedConnectedAccountId }
        : undefined,
      cacheScope: { orgId, projectId, consumerUserId },
    });

    // Same consumer permission gate as `composio execute`, checked against
    // the account the session will use (explicit `--account` or default).
    yield* gateToolExecution({
      toolSlug: toolkit,
      connectedAccountId: context.connectedAccounts?.[toolkit],
      connectedAccountWordId: context.connectedAccountWordIds?.[toolkit],
      snapshot: context.permissionSnapshot,
    });

    return yield* createToolRouterSessionFromContext(client, consumerUserId, context);
  });

/** Sends one call in a session from `openProxySession`; fails when Composio did not make it. */
export const sendProxyRequest = (
  client: ComposioClientShape,
  sessionId: string,
  request: Pick<
    SessionProxyExecuteParams,
    'toolkit_slug' | 'endpoint' | 'method' | 'body' | 'parameters'
  >
) => {
  const subject = `${request.method} proxy call via "${request.toolkit_slug}"`;

  const failed = (cause: unknown) =>
    new ProxyRequestError({
      message: `Failed to proxy ${request.method} ${request.endpoint} via "${request.toolkit_slug}".`,
      cause,
    });

  // A proxied call is not `idempotent`, so it is sent once: a retry
  // after the upstream API already acted duplicates the side
  // effect. The response is not validated either, for the same
  // reason.
  return client.toolRouter.session.proxyExecute(sessionId, request).pipe(
    Effect.mapError(failed),
    Effect.flatMap(response => {
      if (response.result_type === 'input_required') {
        return Effect.fail(failed(toolInputRequiredError(subject, response)));
      }

      // A session hook blocked the request: there is no HTTP
      // response to print, only the hook's message.
      if (response.result_type === 'blocked') {
        return Effect.fail(
          new ProxyRequestError({
            message: `${subject} was blocked by session hook "${response.reason.hook_id}": ${response.message}`,
            cause: response.reason,
          })
        );
      }

      return Effect.succeed(response);
    })
  );
};
