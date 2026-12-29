import { Effect, Option } from 'effect';
import { ComposioClientSingleton, ComposioToolkitsRepository } from 'src/services/composio-clients';
import { TerminalUI } from 'src/services/terminal-ui';
import { escapeTerminalText } from 'src/ui/escape-terminal-text';
import { idempotent } from 'src/services/composio-request';
import { failedWith } from 'src/effects/request-error';
import { resolveToolRouterSession } from 'src/effects/create-tool-router-session';
import { extractTerminalMessage, isClientNotFoundError } from 'src/utils/api-error-extraction';
import { reportFailure } from 'src/effects/report-failure';
import { commandInputError } from 'src/commands/errors';
import { resolveSurfaceProjectAndUserOption } from 'src/commands/surface';
import {
  BROWSE_TOOLKITS_HINT,
  formatToolkitInfo,
  formatToolkitInfoJson,
  toolkitNotFoundHint,
} from '../format';
import { ToolkitsInfoRequestError } from './toolkits.info.errors';

export type ToolkitsInfoParams = {
  readonly slug: Option.Option<string>;
  readonly allDetails: boolean;
};

const invalidInput = commandInputError('dev toolkits info');

/**
 * Shows a toolkit with its connection status in the developer project
 * (`resolveSurfaceProjectAndUserOption`: `--project-name`'s, the directory's, or for `--user-id`
 * or the global test user the backend's default one) for the surface's user: the `dev` group's
 * `--user-id`, then the project test user id, then the global one. Without a developer project the toolkit is shown without
 * connection status. A missing `<slug>` fails with a `CommandInputError` before any request; a
 * failed lookup or an unknown toolkit is reported on stderr and exits 1.
 */
export const runToolkitsInfo = ({ slug, allDetails }: ToolkitsInfoParams) =>
  Effect.gen(function* () {
    const ui = yield* TerminalUI;
    const clientSingleton = yield* ComposioClientSingleton;

    if (Option.isNone(slug)) {
      return yield* invalidInput(
        'Missing required argument: <slug>\nTry specifying a toolkit slug, e.g.:\n> composio dev toolkits info "gmail"',
        '<slug>'
      );
    }

    const slugValue = slug.value;
    // Resolved outside the session lookup, whose failures only drop the connection status.
    const { project, user: acting } = yield* resolveSurfaceProjectAndUserOption;
    const repo = yield* ComposioToolkitsRepository;

    if (Option.isNone(project)) {
      yield* ui.log.info(
        'No developer project to read connection status from; showing toolkit details without it. Run `composio dev init`, or pass --user-id or --project-name.'
      );
    } else if (Option.isNone(acting)) {
      yield* ui.log.info(
        'No test user id found; showing toolkit details without connection status.'
      );
    }

    const result = yield* ui
      .withSpinner(
        `Fetching toolkit "${slugValue}"...`,
        Effect.gen(function* () {
          const detailedToolkitOpt = yield* repo.getToolkitDetailed(slugValue).pipe(
            Effect.asSome,
            Effect.catchIf(
              error => Option.isSome(acting) || isClientNotFoundError(error),
              () => Effect.succeed(Option.none())
            )
          );

          if (Option.isSome(acting)) {
            const client = yield* clientSingleton.getFor({
              orgId: acting.value.project.orgId,
              projectId: acting.value.project.projectId,
            });
            const { sessionId } = yield* resolveToolRouterSession(client, acting.value.userId);
            const sessionToolkits = yield* (
              client.toolRouter.session
                // Only the first item is read, and only a few of its fields.
                .toolkits(sessionId, { toolkits: [slugValue] }, idempotent)
                .pipe(
                  failedWith(ToolkitsInfoRequestError, `Failed to fetch toolkit "${slugValue}".`)
                )
            );

            return { toolkit: sessionToolkits.items[0], detailedToolkitOpt };
          }

          const toolkit = Option.match(detailedToolkitOpt, {
            onNone: () => undefined,
            onSome: detailed => ({
              slug: detailed.slug,
              name: detailed.name,
              meta: {
                description: detailed.meta.description,
                logo: '',
              },
              is_no_auth: detailed.no_auth,
              enabled: true,
              connected_account: null,
              composio_managed_auth_schemes: [...detailed.composio_managed_auth_schemes],
            }),
          });

          return { toolkit, detailedToolkitOpt };
        })
      )
      .pipe(
        Effect.catch(error =>
          Effect.gen(function* () {
            const message =
              extractTerminalMessage(error) ??
              escapeTerminalText(`Failed to fetch toolkit "${slugValue}".`);

            yield* Effect.logDebug('Toolkit info error:', error);
            return yield* reportFailure(ui, message, BROWSE_TOOLKITS_HINT);
          })
        )
      );
    const toolkit = result.toolkit;
    const detailedToolkit = Option.getOrUndefined(result.detailedToolkitOpt);

    if (!toolkit) {
      const message = `Toolkit "${escapeTerminalText(slugValue)}" not found.`;
      const localHint = !detailedToolkit && toolkitNotFoundHint(slugValue);

      if (localHint) return yield* reportFailure(ui, message, localHint);

      // "Did you mean?" suggestions via legacy search
      const suggestions = yield* repo.searchToolkits({ search: slugValue, limit: 3 }).pipe(
        Effect.map(r =>
          r.items.map(s => ({
            label: `${s.slug} — ${s.meta.description}`,
            command: `> composio dev toolkits info "${s.slug}"`,
          }))
        ),
        Effect.catch(() => Effect.succeed([] as { label: string; command: string }[]))
      );
      const [first] = suggestions;
      const hint = first
        ? `Did you mean?\n${suggestions.map(s => `  ${escapeTerminalText(s.label)}`).join('\n')}\n\n${escapeTerminalText(first.command)}`
        : BROWSE_TOOLKITS_HINT;

      return yield* reportFailure(ui, message, hint);
    }

    yield* ui.log.message(
      `Toolkit: ${escapeTerminalText(toolkit.name)}\n\n${formatToolkitInfo(toolkit, detailedToolkit, allDetails)}`
    );

    // Next step hint
    yield* ui.log.step(
      `To list tools in this toolkit:\n> composio tools list "${escapeTerminalText(toolkit.slug)}"`
    );

    yield* ui.output(formatToolkitInfoJson(toolkit, detailedToolkit, allDetails));
  });
