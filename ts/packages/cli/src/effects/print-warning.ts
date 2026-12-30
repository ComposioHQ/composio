import { Effect } from 'effect';
import type { TerminalUI } from 'src/services/terminal-ui';

/**
 * Prints a warning that reaches stderr even when it is redirected, so an agent reading a pipe
 * sees it too: decorated on a terminal, a plain `Warning:` line otherwise.
 */
export const printWarning = (ui: TerminalUI, message: string) =>
  Effect.gen(function* () {
    if ((yield* ui.capabilities).canDecorate) {
      yield* ui.log.warn(message);
    } else {
      yield* ui.error(`Warning: ${message}`);
    }
  });
