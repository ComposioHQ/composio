import { Effect, Option, Schema } from 'effect';
import { handleProxyExecutionError } from 'src/commands/proxy/proxy.handler';
import { openProxySession, sendProxyRequest } from 'src/commands/proxy/proxy.request';
import { actingUser } from 'src/commands/surface';
import { readStdin } from 'src/effects/read-stdin';
import { ComposioClientSingleton } from 'src/services/composio-clients';
import { RunProxyRequest } from 'src/services/run-proxy-protocol';
import { TerminalUI } from 'src/services/terminal-ui';

const decodeRequest = Schema.decodeUnknownEffect(Schema.fromJsonString(RunProxyRequest));

/**
 * Sends the `RunProxyRequest` on stdin as `composio proxy` would, and prints the whole response
 * as a `RunProxyResponse`, or `{ "successful": false, ... }` when the call was not made.
 */
export const runInternalProxy = Effect.gen(function* () {
  const ui = yield* TerminalUI;
  const request = yield* readStdin.pipe(Effect.flatMap(decodeRequest));
  const toolkit = request.toolkit.toLowerCase();
  const { endpoint, method, parameters, body } = request;
  const clientSingleton = yield* ComposioClientSingleton;
  const { userId: consumerUserId, project } = yield* actingUser().pipe(
    Effect.catch(error => handleProxyExecutionError({ ui, error, toolkit, endpoint }))
  );
  const { orgId, projectId } = project;

  yield* Effect.gen(function* () {
    const client = yield* clientSingleton.getFor({ orgId, projectId });
    const { sessionId } = yield* openProxySession({
      client,
      toolkit,
      account: Option.fromUndefinedOr(request.account),
      orgId,
      projectId,
      consumerUserId,
    });

    // JSON leaves out a `body` that is undefined.
    return yield* sendProxyRequest(client, sessionId, {
      toolkit_slug: toolkit,
      endpoint,
      method,
      body,
      parameters: [...parameters],
    });
  }).pipe(
    Effect.matchEffect({
      onFailure: error =>
        handleProxyExecutionError({
          ui,
          error,
          toolkit,
          endpoint,
          billingContext: { orgId, projectMode: 'consumer' },
        }),
      onSuccess: response => ui.output(JSON.stringify({ successful: true, ...response })),
    })
  );
});
