import { isAPIError } from '@composio/client/effect';
import { Effect, Option } from 'effect';
import type { ClientApiError } from 'src/services/composio-errors';
import type { TerminalUI } from 'src/services/terminal-ui';
import { escapeTerminalText } from 'src/ui/escape-terminal-text';
import { reportFailure, type ReportedFailure } from 'src/effects/report-failure';
import {
  describeDecodeError,
  isClientDecodeError,
  isClientNotFoundError,
} from 'src/utils/api-error-extraction';
import { isUnauthorized, unauthorizedHint } from 'src/effects/rejected-user-api-key';
import { isSafeToRetry, retryHint } from 'src/effects/retry-advice';

export interface Suggestion {
  readonly label: string;
  readonly command: string;
}

const noSuggestions: ReadonlyArray<Suggestion> = [];

export interface HandleClientApiErrorOptions {
  readonly fallbackMessage: string;
  readonly hint: string;
  readonly searchForSuggestions?: () => Effect.Effect<ReadonlyArray<Suggestion>, unknown, never>;
}

interface ErrorReport {
  readonly message?: string;
  readonly suggestedFix?: string;
  // Set when the failure has its own remedy, which replaces the caller's hint.
  readonly hint?: string;
  // Set when running the same command again is safe and may pass.
  readonly retryable?: boolean;
}

const reportOf = (e: ClientApiError): Effect.Effect<ErrorReport> => {
  if (isClientDecodeError(e)) return Effect.succeed(describeDecodeError(e));

  // A temporary failure's remedy is to run the command again, whatever the caller's hint says.
  if (isSafeToRetry(e)) {
    const message = isAPIError(e) ? e.details?.message : undefined;

    return Effect.succeed({ message, hint: retryHint('safe'), retryable: true });
  }

  if (isAPIError(e)) {
    const statusReport = { message: e.details?.message, suggestedFix: e.details?.suggested_fix };

    return isUnauthorized(e)
      ? Effect.map(
          unauthorizedHint(e),
          Option.match({
            onNone: () => statusReport,
            onSome: hint => ({ message: e.details?.message, hint }),
          })
        )
      : Effect.succeed(statusReport);
  }

  return Effect.succeed({});
};

/**
 * Create a handler for a client API error that logs the structured error
 * details (or a fallback message) and a contextual hint, then fails.
 *
 * The final rendering is `reportFailure`'s (`src/effects/report-failure.ts`):
 * the message and hint reach stderr as plain lines when it is not a TTY, and
 * the handler fails with a `ReportedFailure`, so the process exits 1 and
 * callers such as scripts and agents can detect the failure. A failure that is
 * safe to run again as it is (see `src/effects/retry-advice.ts`) says so in
 * place of the hint and exits 75. The handler never
 * succeeds, so the recovered effect keeps the request's own success type and
 * the caller reads the result straight through.
 *
 * Used by info/delete/create commands that share the same error-handling shape.
 *
 * On a not-found error, `searchForSuggestions` lets the handler find
 * similar items and display "Did you mean?" suggestions instead of the generic hint.
 * Suggestion search failures are silently swallowed.
 *
 * A response that failed client decoding is reported by operation and request
 * id with an upgrade hint, in place of the fallback message and the hint.
 *
 * Recover from every client API error (a non-success status, a connection
 * failure, a timeout, or a response that failed decoding) with
 * `Effect.catchTag(CLIENT_API_ERROR_TAGS, ...)`; every other failure passes
 * through. A single tag narrows the recovery to that status.
 *
 * @example
 * ```ts
 * .pipe(
 *   Effect.catchTag(CLIENT_API_ERROR_TAGS,
 *     handleClientApiError(ui, {
 *       fallbackMessage: `Failed to fetch auth config "${id}".`,
 *       hint: 'Browse available auth configs:\n> composio dev auth-configs list',
 *     })
 *   )
 * )
 * ```
 */
export const handleClientApiError =
  (ui: TerminalUI, opts: HandleClientApiErrorOptions) =>
  (e: ClientApiError): Effect.Effect<never, ReportedFailure> =>
    Effect.gen(function* () {
      const report = yield* reportOf(e);
      const message = escapeTerminalText(report.message ?? opts.fallbackMessage);
      const hint = report.hint ?? opts.hint;

      // The API's own suggested fix comes first, then the caller's hint — or the
      // "Did you mean?" suggestions that replace it.
      const withHint = (suffix: string) =>
        report.suggestedFix === undefined
          ? suffix
          : `${escapeTerminalText(report.suggestedFix)}\n\n${suffix}`;

      if (opts.searchForSuggestions && report.hint === undefined && isClientNotFoundError(e)) {
        const suggestions = yield* opts
          .searchForSuggestions()
          .pipe(Effect.catch(() => Effect.succeed(noSuggestions)));
        const [first] = suggestions;

        if (first) {
          const lines = suggestions.map(s => `  ${escapeTerminalText(s.label)}`).join('\n');

          return yield* reportFailure(
            ui,
            message,
            withHint(`Did you mean?\n${lines}\n\n${escapeTerminalText(first.command)}`)
          );
        }
      }

      return yield* reportFailure(ui, message, withHint(hint), { retryable: report.retryable });
    });
