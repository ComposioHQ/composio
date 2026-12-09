/**
 * One CLI invocation, from argv to a finished command: the command's lifecycle telemetry,
 * `effect/cli`'s parser and the selected command, the hooks the selected command runs, and the one
 * place a failure is put on screen. `runCli` (`src/cli-main.ts`) runs it for the binary over
 * `InvocationLive`; tests run it through `cli()` over `TestLive`.
 *
 * Every failure leaves `runInvocation` on screen exactly once: printed by `Command.runWith` (help
 * and parse errors, `CliError.ShowHelp`), by the command itself (`[Runtime.errorReported] = false`),
 * or here (an expected failure's message, a 401 and how to recover, or the defect report). It
 * leaves with its own cause, so a caller can still match its typed error; `forRunner` turns it
 * into what the runner needs to print nothing more and exit with the right code.
 */
import { Cause, Context, Effect, Exit, Layer, Option, Ref, Runtime } from 'effect';
import { CliError } from 'effect/cli';
import { captureErrors, prettyPrintFromCapturedErrors } from 'effect-errors/index';
import {
  configureCliAnalyticsReleaseVersion,
  createCliCommandTelemetryContext,
} from 'src/analytics/events';
import type { CliCommandTelemetryContext } from 'src/analytics/types';
import { runWithConfig } from 'src/commands';
import { SelectedCommandState } from 'src/commands/registration';
import * as constants from 'src/constants';
import { isExpectedFailure } from 'src/effects/expected-failure';
import { isUnauthorized, unauthorizedHint } from 'src/effects/rejected-user-api-key';
import { ReportedFailure } from 'src/effects/report-failure';
import { isSafeToRetry, retryHint } from 'src/effects/retry-advice';
import { toolkitFromToolSlug } from 'src/effects/toolkit-from-tool-slug';
import { getVersion } from 'src/effects/version';
import {
  type CommandIdentity,
  CommandInvocation,
  type CommandInvocationShape,
  INVOCATION_HOOKS,
  type InvocationHookName,
  ROOT_IDENTITY,
  runsHook,
} from 'src/invocation/command-identity';
import { BackendMismatchWarning } from 'src/services/backend-mismatch-warning';
import { CommandLifecycleTelemetry } from 'src/services/command-lifecycle-telemetry';
import { ComposioToolkitsRepository } from 'src/services/composio-clients';
import { mapOnlyComposioOverrideError } from 'src/services/composio-error-overrides';
import type { InvocationHookShape } from 'src/services/invocation-hook';
import { PluginHint } from 'src/services/plugin-hint';
import { cliInvocationContext } from 'src/services/runtime-cli-context';
import type { ShutdownSignal } from 'src/services/shutdown-signal';
import { TerminalUI } from 'src/services/terminal-ui';
import { ToolkitSlugCatalog } from 'src/services/toolkit-slug-catalog';
import { BackgroundUpdateCheck, UpdateNotice } from 'src/services/update-check';
import { escapeTerminalLines, escapeTerminalText } from 'src/ui/escape-terminal-text';
import { extractMessage } from 'src/utils/api-error-extraction';
import type { InvocationLive } from './live';

/** The services an invocation runs with: `InvocationLive` in the binary, `TestLive` in tests. */
export type InvocationServices = Layer.Success<typeof InvocationLive> | ShutdownSignal;

// `runWithConfig`'s root command tree (built from every `.cmd.ts` subcommand in
// `src/commands`) is deep and wide enough that TypeScript's inference collapses its
// requirement (`R`) type to `any` rather than the precise union of service tags. That
// `any` is otherwise infectious through the rest of this pipeline, so it is pinned here to the
// services an invocation is given — this changes nothing at runtime, it only restores the
// precise static type that inference failed to produce on its own.
const runWithArgs = (argv: ReadonlyArray<string>) =>
  Effect.flatMap(runWithConfig, run => run(argv)) as Effect.Effect<
    void,
    unknown,
    InvocationServices
  >;

/**
 * Runs the command `effect/cli` selects for `argv` under its lifecycle telemetry. The command's
 * identity is known only once the parser selected it: the selected registration calls
 * `CommandInvocation.begin` (`src/commands/registration.ts`), and so do `--help`, `--version`,
 * and a parse failure, for the command path `effect/cli` gives them. `begin` runs the selected
 * command's invocation hooks, then reports the invoked event; the outcome is reported for the
 * same command. A failure before any `begin` (a group-level check) is reported against the
 * deepest registration whose dispatch started.
 */
const runWithTelemetry = (argv: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const ui = yield* TerminalUI;
    const terminal = yield* ui.capabilities;
    const version = yield* getVersion;
    configureCliAnalyticsReleaseVersion(version);
    const invocationContext = yield* cliInvocationContext;
    const telemetry = yield* CommandLifecycleTelemetry;
    const startedAt = Date.now();

    const contextFor = (identity: CommandIdentity, input: Option.Option<unknown>) =>
      Effect.gen(function* () {
        const context = createCliCommandTelemetryContext({
          argv,
          cliVersion: version,
          terminal,
          invocation: invocationContext,
          identity,
          input,
          startedAt,
        });
        if (context.family !== 'execute' || context.argument === undefined) {
          return context;
        }
        const services = yield* Effect.context<never>();
        const toolkitLookup = Option.all([
          Context.getOption(services, ComposioToolkitsRepository),
          Context.getOption(services, ToolkitSlugCatalog),
        ] as const);
        if (Option.isNone(toolkitLookup)) return context;
        const [repository, catalog] = toolkitLookup.value;
        const toolkitSlug = yield* toolkitFromToolSlug(context.argument).pipe(
          Effect.provideService(ComposioToolkitsRepository, repository),
          Effect.provideService(ToolkitSlugCatalog, catalog)
        );
        return { ...context, toolkitSlug };
      });

    const runHooks = yield* invocationHooks;
    const started = yield* Ref.make(
      Option.none<{ context: Option.Option<CliCommandTelemetryContext> }>()
    );
    const entered = yield* Ref.make(ROOT_IDENTITY);
    const start = (identity: CommandIdentity, input: Option.Option<unknown>) =>
      Effect.gen(function* () {
        const context = identity.meta.lifecycleTelemetry
          ? Option.some(yield* contextFor(identity, input))
          : Option.none<CliCommandTelemetryContext>();
        const record = { context };
        yield* Ref.set(started, Option.some(record));
        yield* Option.match(context, { onNone: () => Effect.void, onSome: telemetry.invoked });
        return record;
      });
    const report = (track: (context: CliCommandTelemetryContext) => Effect.Effect<void>) =>
      Effect.flatMap(outcomeContext, ({ context }) =>
        Option.match(context, { onNone: () => Effect.void, onSome: track })
      );
    const invocation: CommandInvocationShape = {
      // Only the first command to begin counts: the bare group whose help ended in `ShowHelp`.
      // A selected command (one with parsed input) runs its hooks first, so the backend mismatch
      // warning precedes the toolkit lookup an `execute` invoked event makes; help (`--help`, a
      // bare group), version, and parse failures run none.
      begin: (identity, input) =>
        Effect.flatMap(Ref.get(started), current =>
          Option.match(current, {
            onSome: () => Effect.void,
            onNone: () =>
              Option.match(input, {
                onNone: () => Effect.void,
                onSome: parsed => runHooks(identity, parsed),
              }).pipe(Effect.andThen(start(identity, input))),
          })
        ),
      enter: identity => Ref.set(entered, identity),
      runId: Effect.map(
        Ref.get(started),
        Option.flatMap(({ context }) =>
          Option.flatMap(context, value => Option.fromNullishOr(value.runId))
        )
      ),
    };
    // The command the outcome is reported for: the one that began, else the deepest registration
    // entered, begun now so its invoked event still precedes the outcome.
    const outcomeContext = Effect.flatMap(Ref.get(started), current =>
      Option.match(current, {
        onSome: Effect.succeed,
        onNone: () => Effect.flatMap(Ref.get(entered), identity => start(identity, Option.none())),
      })
    );

    return yield* runWithArgs(argv).pipe(
      Effect.provideService(CommandInvocation, invocation),
      Effect.scoped,
      Effect.mapError(error =>
        CliError.isCliError(error) ? error : mapOnlyComposioOverrideError({ error })
      ),
      Effect.tap(() => report(telemetry.succeeded)),
      Effect.tapCause(cause => report(context => telemetry.failed(context, cause)))
    );
  });

/**
 * Runs, in order and on stderr, the invocation hooks the selected command's `CommandMeta` keeps,
 * for the input `effect/cli` parsed for it. A group that only shows its help (the bare root
 * included) begins with no input, like `--help`, so it never gets here.
 */
const invocationHooks = Effect.gen(function* () {
  const hooks: Readonly<Record<InvocationHookName, InvocationHookShape>> = {
    backendMismatch: {
      run: invocation =>
        Effect.flatMap(
          Effect.serviceOption(BackendMismatchWarning),
          Option.match({
            onNone: () => Effect.void,
            onSome: warning => warning.run(invocation),
          })
        ),
    },
    updateNotice: yield* UpdateNotice,
    pluginHint: yield* PluginHint,
    backgroundUpdateCheck: yield* BackgroundUpdateCheck,
  };
  return (identity: CommandIdentity, input: unknown): Effect.Effect<void> =>
    Effect.forEach(
      INVOCATION_HOOKS.filter(hook => runsHook(identity.meta, hook, input)),
      hook => hooks[hook].run({ identity }),
      { discard: true }
    );
});

/**
 * Whether `reason` has nothing for this module to print: a failure already on screen, or an
 * interruption, which must reach the runner untouched: 128 + n after a signal, else 130 from
 * `Runtime.defaultTeardown`.
 */
const hasNothingToPrint = (reason: Cause.Reason<unknown>): boolean =>
  Cause.isInterruptReason(reason) ||
  (Cause.isFailReason(reason) && !Runtime.getErrorReported(reason.error));

/** Puts the failure `cause` on screen unless it already is, or is an interruption alone. */
const report = (cause: Cause.Cause<unknown>) =>
  Effect.gen(function* () {
    const ui = yield* TerminalUI;
    const error = Cause.findErrorOption(cause);
    // A usage mistake, a missing setup or login, or a failure a remote service reported clearly
    // (see `ExpectedFailure`) is not a broken invariant: its message alone, no defect report.
    // A 401 behind the failure, from whichever command it escaped, adds the way to log in
    // again when a login can fix it.
    const printUnauthorizedHint = (failure: unknown) =>
      isUnauthorized(failure)
        ? Effect.flatMap(
            unauthorizedHint(failure),
            Option.match({ onNone: () => Effect.void, onSome: ui.error })
          )
        : Effect.void;
    // A failed request that is safe to run again as it is says so after its message; the runner
    // exits 75 for it (see `runnerCause`).
    const printRetryHint = Option.exists(error, isSafeToRetry)
      ? ui.error(retryHint('safe'))
      : Effect.void;
    // Both messages can quote a remote service, so their controls are escaped for display. An
    // expected failure's message can have its own line breaks; a backend message is one line.
    const expected = Option.filter(error, isExpectedFailure);
    if (Option.isSome(expected)) {
      yield* ui.error(escapeTerminalLines(expected.value.message));
      yield* printUnauthorizedHint(expected.value);
      yield* printRetryHint;
      return;
    }
    // Any other 401 gets the backend's message in place of a defect report.
    const rejected = Option.filter(error, isUnauthorized);
    if (Option.isSome(rejected)) {
      yield* ui.error(
        escapeTerminalText(
          extractMessage(rejected.value) ?? 'The Composio API rejected the request.'
        )
      );
      yield* printUnauthorizedHint(rejected.value);
      return;
    }
    // A failure already on screen — `ShowHelp` (`Command.runWith` printed help and any
    // parse/validation errors before failing with it), or a command's own report — must not be
    // printed again, or output doubles. An interruption is no failure to report.
    const unreported = Cause.fromReasons(
      cause.reasons.filter(reason => !hasNothingToPrint(reason))
    );
    if (unreported.reasons.length === 0) {
      return;
    }
    const captured = yield* captureErrors(unreported, { stripCwd: true });
    const message = prettyPrintFromCapturedErrors(captured, {
      hideStackTrace: true,
      stripCwd: true,
      enabled: true,
    }).trim();
    if (message.length > 0) {
      yield* ui.error(message);
      yield* printRetryHint;
    }
  });

/**
 * Puts the failure `cause` on screen once (see {@link report}), then fails with `cause`
 * untouched: a caller can still match its typed error, and an interruption alone stays one, so
 * the runner exits 130 (or 128 + n after a signal) instead of 1.
 */
export const reportInvocationFailure = (cause: Cause.Cause<unknown>) =>
  Effect.andThen(report(cause), Effect.failCause(cause));

/**
 * Runs one invocation of the CLI for the full process `argv` (executable and script included):
 * the command under lifecycle telemetry, with the invocation hooks when it begins.
 *
 * Fails with the command's own cause once it is on screen; an interruption alone is not printed.
 */
export const runInvocation = (
  argv: ReadonlyArray<string>
): Effect.Effect<void, unknown, InvocationServices> =>
  Effect.gen(function* () {
    const stateLayer = yield* SelectedCommandState;
    const stateContext = yield* Ref.make(Context.empty());
    const trackedState = Layer.tap(stateLayer, context => Ref.set(stateContext, context));
    return yield* runWithTelemetry(argv).pipe(
      Effect.provideService(SelectedCommandState, trackedState),
      Effect.catchCause(cause =>
        Effect.flatMap(Ref.get(stateContext), context =>
          reportInvocationFailure(cause).pipe(Effect.provideContext(context))
        )
      )
    );
  }).pipe(
    Effect.withSpan('composio-cli', {
      attributes: {
        name: constants.APP_NAME,
        filename: 'src/bin.ts',
      },
    })
  );

/**
 * The cause the runner receives for a failed invocation. A failure `runInvocation` put on screen
 * becomes a `ReportedFailure`: the runner logs nothing and exits 1, or 75 for a failed request
 * that is safe to run again as it is. A failure that was on screen
 * before (`ShowHelp`, a command's own report, `ChildProcessExited`) keeps its markers and its
 * exit code, and an interruption stays one, so a signal still decides the exit.
 */
export const runnerCause = (cause: Cause.Cause<unknown>): Cause.Cause<unknown> =>
  cause.reasons.every(hasNothingToPrint)
    ? cause
    : Cause.fail(
        new ReportedFailure(
          Option.exists(Cause.findErrorOption(cause), isSafeToRetry)
            ? { message: Cause.pretty(cause), retryable: true }
            : { message: Cause.pretty(cause) }
        )
      );

/** `exit` as the runner receives it; see {@link runnerCause}. */
export const runnerExit = <A>(exit: Exit.Exit<A, unknown>): Exit.Exit<A, unknown> =>
  Exit.isSuccess(exit) ? exit : Exit.failCause(runnerCause(exit.cause));

/** Hands `runInvocation`'s result to the runner; see {@link runnerCause}. */
export const forRunner = <A, R>(self: Effect.Effect<A, unknown, R>): Effect.Effect<A, unknown, R> =>
  Effect.catchCause(self, cause => Effect.failCause(runnerCause(cause)));
