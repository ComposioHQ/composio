import { Effect, Option } from 'effect';
import { ComposioClientSingleton } from 'src/services/composio-clients';
import type { TerminalUI } from 'src/services/terminal-ui';
import { ComposioUserContext } from 'src/services/user-context';
import { escapeTerminalLines } from 'src/ui/escape-terminal-text';
import { walletRecoveryWith, type WalletRefusalContext } from './wallet-workspace';
import { walletRecoveryAction, type WalletRecovery, type WalletRefusal } from './wallet-refusal';

/**
 * The recovery for a wallet refusal, verified with the logged-in user's key against the configured
 * backend and linking the configured dashboard. Called only after the refusal; never fails.
 */
export const resolveWalletRecovery = (refusal: WalletRefusal, context: WalletRefusalContext) =>
  Effect.gen(function* () {
    const { apiKey, webURL } = (yield* ComposioUserContext).data;
    const clientSingleton = yield* ComposioClientSingleton;
    const client = yield* Option.match(apiKey, {
      onNone: () => Effect.succeedNone,
      onSome: userApiKey => clientSingleton.getFor({ userApiKey }).pipe(Effect.option),
    });
    return yield* walletRecoveryWith({ client, refusal, context, webURL });
  });

/** Prints what to do and `Open: <url>` on a line of its own, under the failure's own message. */
export const printWalletRecovery = (ui: TerminalUI, recovery: WalletRecovery) =>
  ui.log.step(escapeTerminalLines(walletRecoveryAction(recovery)));
