import type { ComposioClientShape } from '@composio/client/effect';
import { Effect, type Option } from 'effect';
import { resolveToolRouterSessionContext } from 'src/effects/create-tool-router-session';
import { resolveConnectedAccountForToolkit } from 'src/services/connected-account-selection';
import { gateToolExecution } from 'src/services/tool-permissions';

/**
 * The Tool Router session context of a raw API call through `toolkit`, once the user's
 * permissions allow the call. Every proxied call goes through here before it is sent:
 * `composio proxy`, and `proxy()` in a `composio run` script (`composio internal proxy-gate`).
 * The caller must use the connected account in the context, the one the permissions were
 * checked against.
 */
export const resolveGatedProxyContext = (params: {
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

    return context;
  });
