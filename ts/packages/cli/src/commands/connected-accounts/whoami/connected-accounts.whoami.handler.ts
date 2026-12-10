import { Effect, Option } from 'effect';
import { commandInputError } from 'src/commands/errors';
import { resolveDeveloperResourceProject } from 'src/commands/surface';
import { handleClientApiError } from 'src/effects/handle-http-error';
import { ComposioToolkitsRepository } from 'src/services/composio-clients';
import { CLIENT_API_ERROR_TAGS } from 'src/services/composio-errors';
import { TerminalUI } from 'src/services/terminal-ui';
import {
  BROWSE_CONNECTED_ACCOUNTS_HINT,
  MISSING_ID_MESSAGE,
  fetchingConnectedAccountMessage,
  missingIdHint,
} from '../format';
import {
  connectedAccountWhoamiTitle,
  formatConnectedAccountWhoami,
  formatConnectedAccountWhoamiJson,
  inactiveStatusMessage,
} from './connected-accounts.whoami.format';

/** The arguments of `composio dev connected-accounts whoami`. */
export type ConnectedAccountsWhoamiParams = {
  readonly id: Option.Option<string>;
};

const invalidInput = commandInputError('dev connected-accounts whoami');

const showConnectedAccountProfile = (id: string) =>
  Effect.gen(function* () {
    const ui = yield* TerminalUI;
    const repo = yield* ComposioToolkitsRepository;
    const project = yield* resolveDeveloperResourceProject;
    const account = yield* ui
      .withSpinner(fetchingConnectedAccountMessage(id), repo.getConnectedAccount(project, id))
      .pipe(
        Effect.catchTag(
          CLIENT_API_ERROR_TAGS,
          handleClientApiError(ui, {
            fallbackMessage: `Failed to fetch connected account "${id}".`,
            hint: BROWSE_CONNECTED_ACCOUNTS_HINT,
          })
        )
      );

    if (account.status !== 'ACTIVE') {
      yield* ui.log.warn(inactiveStatusMessage(account.status));
    }

    yield* ui.note(formatConnectedAccountWhoami(account), connectedAccountWhoamiTitle(account));
    yield* ui.output(formatConnectedAccountWhoamiJson(account));
  });

/**
 * Shows who a connected account of the developer project is connected as (toolkit, user,
 * status), warning when the connection is not ACTIVE. A missing `<id>` fails with a
 * `CommandInputError` before any request, and a developer project that cannot be found with
 * `ProjectResolutionError`; an API failure is reported with a hint and exits 1.
 */
export const runConnectedAccountsWhoami = ({ id }: ConnectedAccountsWhoamiParams) =>
  Effect.gen(function* () {
    if (Option.isNone(id)) {
      return yield* invalidInput(`${MISSING_ID_MESSAGE}\n${missingIdHint('whoami')}`, '<id>');
    }

    yield* showConnectedAccountProfile(id.value);
  });
