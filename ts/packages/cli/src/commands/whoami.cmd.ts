import { Command } from 'effect/cli';
import { Effect, Option, pipe } from 'effect';
import { notLoggedIn } from 'src/commands/errors';
import { getSessionInfoByUserApiKey } from 'src/services/composio-account';
import { linkApolloIdentityForAnalytics } from 'src/analytics/dispatch';
import { ComposioUserContext } from 'src/services/user-context';
import { TerminalUI } from 'src/services/terminal-ui';
import { commandHintStep } from 'src/services/command-hints';
import { readStoredAgentIdentity } from 'src/services/agents';
import { getOrgEnhancedControlsStatus } from 'src/services/tool-permissions';
import { handleClientApiError } from 'src/effects/handle-http-error';
import { CLIENT_API_ERROR_TAGS } from 'src/services/composio-errors';

/** Where the current org comes from, as `current_org_source` reports it. */
type OrgSource = 'env' | 'stored';

/**
 * CLI command to display your account information.
 * Never prints or exposes API keys. Without a login it fails with `NotLoggedInError`. When the
 * account cannot be read (a rejected key, no connection, a server error) it reports why and
 * fails, so its exit code tells whether the login works.
 *
 * @example
 * ```bash
 * composio whoami
 * ```
 */
export const whoamiCmd = Command.make('whoami', {}).pipe(
  Command.withDescription('Display your account information.'),
  Command.withHandler(() =>
    Effect.gen(function* () {
      const ui = yield* TerminalUI;
      const ctx = yield* ComposioUserContext;

      yield* ctx.data.apiKey.pipe(
        Option.match({
          onNone: () => Effect.fail(notLoggedIn()),
          onSome: apiKey =>
            Effect.gen(function* () {
              // A session the CLI cannot fully read still proves the key works, so its fields
              // print as unknown. Any other failure (a rejected key, no connection, a 5xx)
              // means this command cannot vouch for the login, so it fails.
              const sessionInfo = yield* getSessionInfoByUserApiKey({
                userApiKey: apiKey,
                // Reflect the org selected via `composio orgs switch`, not the key's home org.
                orgId: Option.getOrUndefined(ctx.data.orgId),
              }).pipe(
                Effect.map(Option.some),
                Effect.catchTag('services/HttpDecodingError', () => Effect.succeedNone),
                Effect.catchTag(
                  CLIENT_API_ERROR_TAGS,
                  handleClientApiError(ui, {
                    fallbackMessage: 'Could not read your account from Composio.',
                    hint: 'Check your network connection, then retry:\n> composio whoami',
                  })
                )
              );

              yield* Option.match(sessionInfo, {
                onNone: () => Effect.void,
                onSome: info => linkApolloIdentityForAnalytics(info.org_member.id, apiKey),
              });
              const email = Option.map(sessionInfo, info => info.org_member.email).pipe(
                Option.getOrUndefined
              );
              const orgName = Option.map(sessionInfo, info => info.project.org.name).pipe(
                Option.getOrUndefined
              );
              const enhancedControls = yield* Option.match(sessionInfo, {
                onNone: () => Effect.succeed(undefined),
                onSome: info =>
                  getOrgEnhancedControlsStatus({
                    orgId: info.project.org.id,
                    projectId: info.project.nano_id,
                  }),
              });
              const storedAgent = yield* readStoredAgentIdentity;
              const isStoredAgentKey = Option.match(storedAgent, {
                onNone: () => false,
                onSome: agent => agent.composio?.user_api_key === apiKey,
              });
              const accountType =
                isStoredAgentKey || email?.endsWith('@agent.composio.ai') ? 'agent' : 'human';
              // Where the org comes from: `COMPOSIO_ORG_ID` wins over the stored org.
              const orgSource = pipe(
                Option.map(ctx.orgOverride, (): OrgSource => 'env'),
                Option.orElse(() => Option.map(ctx.data.orgId, (): OrgSource => 'stored')),
                Option.getOrNull
              );

              yield* ui.note(
                [
                  `Type: ${accountType}`,
                  `Email: ${email ?? 'unknown'}`,
                  `Current Org: ${orgName ?? 'unknown'}${orgSource === 'env' ? ' (from COMPOSIO_ORG_ID)' : ''}`,
                  `Enhanced Controls: ${enhancedControls?.remoteEnabled ? 'on' : 'off'}`,
                ].join('\n'),
                'Global User Context'
              );
              yield* ui.log.step(
                [
                  commandHintStep('To switch orgs', 'root.orgs.switch'),
                  commandHintStep('To set up developer project context', 'dev.init'),
                ].join('\n\n')
              );
              yield* ui.output(
                JSON.stringify({
                  account_type: accountType,
                  email: email ?? null,
                  current_org_name: orgName ?? null,
                  current_org_source: orgSource,
                  enhanced_controls_enabled: enhancedControls?.remoteEnabled ?? null,
                })
              );
            }),
        })
      );
    })
  )
);
