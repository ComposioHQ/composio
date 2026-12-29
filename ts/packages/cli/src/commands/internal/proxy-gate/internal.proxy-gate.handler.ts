import { Effect, type Option } from 'effect';
import { actingUser } from 'src/commands/surface';
import { resolveGatedProxyContext } from 'src/effects/resolve-gated-proxy-context';
import { ComposioClientSingleton } from 'src/services/composio-clients';
import { TerminalUI } from 'src/services/terminal-ui';
import { ReportedProxyGateError } from './internal.proxy-gate.errors';

/**
 * Prints the connected account the call must use, or why it is refused, as one JSON object on
 * stdout (`ProxyGateResult` in `src/services/run-helpers-runtime.ts`).
 */
export const runProxyGate = (params: {
  readonly toolkit: string;
  readonly account: Option.Option<string>;
}) =>
  Effect.gen(function* () {
    const ui = yield* TerminalUI;
    const toolkit = params.toolkit.toLowerCase();

    yield* Effect.gen(function* () {
      const clientSingleton = yield* ComposioClientSingleton;
      const { userId: consumerUserId, project } = yield* actingUser();
      const client = yield* clientSingleton.getFor({
        orgId: project.orgId,
        projectId: project.projectId,
      });
      const { connectedAccounts } = yield* resolveGatedProxyContext({
        client,
        toolkit,
        account: params.account,
        orgId: project.orgId,
        projectId: project.projectId,
        consumerUserId,
      });

      yield* ui.output(
        JSON.stringify({
          successful: true,
          connected_account_id: connectedAccounts?.[toolkit] ?? null,
        }),
        { force: true }
      );
    }).pipe(
      Effect.catch(cause =>
        ui
          .output(JSON.stringify({ successful: false, error: cause.message }), { force: true })
          .pipe(
            Effect.andThen(
              Effect.fail(new ReportedProxyGateError({ message: cause.message, toolkit, cause }))
            )
          )
      )
    );
  });
