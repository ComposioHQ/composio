/**
 * One `cli-direct` variant: an operation of the CLI control run straight through the installed
 * `composio`, with no host and no model, in a clean home set up the published way. Its row
 * carries the same case ID as the host rows of that operation, so a host that fails can be read
 * beside what the CLI does when driven correctly.
 */
import type { FileSystem, Path } from 'effect';
import { Clock, Effect, Result } from 'effect';
import type { HttpClient } from 'effect/http';
import type { ChildProcessSpawner } from 'effect/process';
import { cliOperationOfCase } from '../cases/cli-operations';
import type { FirstTaskCase } from '../cases/types';
import { firstTaskConfig, type HostCondition, type HostConfig } from '../config';
import type { Row, Trace } from '../domain';
import { publishedSetupFailureOf } from '../hosts/blocked';
import {
  type CliDirectReport,
  type CliOperationId,
  type OperationResult,
  runCliDirect,
} from '../hosts/cli-direct';
import type { ComposioTarget, HostLayout } from '../hosts/environment';
import { createLayout, installCli, selectOrg } from '../hosts/home';
import { SHELL } from '../hosts/trace';
import type { PlannedVariant } from '../plan';
import { blockedRow, notRunRow, type RowContext } from '../rows';
import { Endpoints, type HostError } from '../services';
import { blockFromHostError } from './classify';
import { rowContextOf, type BatchContext } from './context';
import { setupFailedRow } from './host-outcome';
import { writeTraceFile } from './trace-file';

/** Operations whose success is a tool that ran and returned data. */
const EXECUTIONS: ReadonlyArray<CliOperationId> = [
  'execute-by-slug',
  'json-into-pipe',
  'run-inline',
  'run-file',
  'unknown-tool',
  'bad-argument',
];

const DISCOVERIES: ReadonlyArray<CliOperationId> = [
  'intent-search',
  'list-tools',
  'inspect-tool',
  'schema-lookup',
  'dev-toolkit-lookup',
];

/** The commands of an operation as the trace of a row: one shell call per attempt. */
export const traceOfCliOperation = (result: OperationResult): Trace => ({
  events: result.attempts.map((attempt, index) => ({
    type: 'tool' as const,
    turn: 1,
    callId: `${result.id}-${index + 1}`,
    name: SHELL,
    arguments: { command: attempt.command },
    outcome: attempt.exitCode === null ? ('error' as const) : ('executed' as const),
    ...(attempt.exitCode === null ? {} : { exitCode: attempt.exitCode }),
    result: attempt.evidence,
    resultBytes: attempt.outputBytes,
    ms: attempt.ms,
  })),
});

/**
 * The row of one control operation. `succeeded-after-recovery` passes: for the two operations
 * that start with a deliberate mistake it is the only way to pass. An operation the installed
 * CLI does not document fails, because the published help is what a user would follow.
 */
export const rowOfCliOperation = (params: {
  readonly variant: PlannedVariant;
  readonly rowContext: RowContext;
  readonly result: OperationResult;
  readonly artifacts: Readonly<Record<string, string>>;
  readonly traceRef: string | null;
}): Row => {
  const { variant, result } = params;
  const passed =
    result.outcome === 'succeeded-first-attempt' || result.outcome === 'succeeded-after-recovery';
  const operation = `operation:${result.id}`;
  const commandMs = result.attempts.reduce((sum, attempt) => sum + attempt.ms, 0);
  const last = result.attempts.at(-1);

  return {
    ...notRunRow(variant, params.rowContext),
    status: passed ? 'passed' : 'failed',
    ...(result.detail === '' ? {} : { statusDetail: result.detail }),
    turns: [
      {
        turn: 1,
        passed,
        checks: [
          {
            id: operation,
            passed,
            evidence:
              result.attempts.length === 0
                ? result.detail
                : result.attempts
                    .map(attempt => `${attempt.command} (exit ${attempt.exitCode ?? 'none'})`)
                    .join(' -> ')
                    .slice(0, 600),
          },
        ],
        firstFailedOperation: passed ? null : operation,
      },
    ],
    firstAttempt: result.outcome === 'succeeded-first-attempt',
    recovered: result.outcome === 'succeeded-after-recovery',
    funnel: {
      setup: true,
      discovery: DISCOVERIES.includes(result.id) && result.attempts.length > 0 ? passed : null,
      correctTool: null,
      execution: EXECUTIONS.includes(result.id) && result.attempts.length > 0 ? passed : null,
      groundedAnswer: null,
    },
    artifacts: {
      ...params.artifacts,
      cliOperation: result.id,
      cliOperationGroup: result.group,
      cliOperationOutcome: result.outcome,
      cliOperations: JSON.stringify({ [result.id]: result.outcome }),
    },
    dependencies: { model: 'none', backend: 'real', judge: 'none' },
    // The commands were timed one by one, so these are measured sums, not wall-clock bounds.
    timing: {
      wallMs: commandMs,
      firstCorrectAnswerMs: passed ? commandMs : null,
      timingBasis: 'event-durations',
    },
    usage: {
      modelCalls: 0,
      toolCalls: result.attempts.length,
      inputTokens: 0,
      outputTokens: 0,
      toolOutputBytes: result.attempts.reduce((sum, attempt) => sum + attempt.outputBytes, 0),
    },
    cliExitStatus: last?.exitCode ?? null,
    traceRef: params.traceRef,
  };
};

/** What one control run produced: the report of the one operation, and what was installed. */
export interface CliDirectDrive {
  readonly report: CliDirectReport;
  readonly artifacts: Readonly<Record<string, string>>;
}

/** What driving the CLI reaches: the network (the release and installer), files and processes. */
export type CliDriveServices =
  | HttpClient.HttpClient
  | FileSystem.FileSystem
  | Path.Path
  | ChildProcessSpawner.ChildProcessSpawner;

type CliDirectServices = Endpoints | CliDriveServices;

/** Installs the CLI into a clean home and runs one operation through it, against `composio`. */
export type CliDrive = (
  operation: CliOperationId,
  composio: ComposioTarget
) => Effect.Effect<CliDirectDrive, HostError, CliDriveServices>;

/**
 * Puts a `composio` on the PATH of `layout` and says what it is, as row artifacts. The
 * published installer, unless a test stands in.
 */
export type CliInstaller = (params: {
  readonly layout: HostLayout;
  readonly host: HostConfig;
  readonly condition: HostCondition;
  readonly composio: ComposioTarget;
}) => Effect.Effect<Readonly<Record<string, string>>, HostError, CliDriveServices>;

/** The published installer, pinned to the configured release. */
export const publishedCli: CliInstaller = params =>
  installCli(params).pipe(
    Effect.map(cli => ({
      cliReleaseTag: cli.releaseTag,
      cliVersion: cli.version,
      cliInstallCommand: cli.command,
      cliBinaryMatchesRelease: String(cli.binaryMatchesRelease),
    }))
  );

/**
 * Installs the CLI into a clean home, logged in, and runs one operation through it. Every
 * command, the installer's included, is pointed at `composio`: staging, or the recorders
 * and replayers that stand in for it.
 */
export const driveCliDirectWith =
  (install: CliInstaller, options: { readonly variant?: string } = {}): CliDrive =>
  (operation, composio) =>
    Effect.gen(function* () {
      // The control needs a home laid out for some host; the first configured one is used,
      // without its plugin, because no host runs here.
      const host = firstTaskConfig.hosts[0];

      if (host === undefined) return yield* Effect.die(new Error('the config has no host'));

      const condition = host.conditions.includes('no-plugin') ? 'no-plugin' : 'no-skills';
      const layout = yield* createLayout(host.id, options.variant ?? `cli-direct-${operation}`);
      const installed = yield* install({ layout, host, condition, composio });

      yield* selectOrg({ layout, host, composio });
      const report = yield* runCliDirect({ layout, host: host.id, composio, only: [operation] });

      return { report, artifacts: { ...installed, homeLayoutOf: host.id } };
    }).pipe(Effect.scoped);

/** The published CLI, installed into a clean home and driven for one operation. */
export const driveCliDirect: CliDrive = driveCliDirectWith(publishedCli);

export interface CliDirectVariantInput {
  readonly variant: PlannedVariant;
  readonly kase: FirstTaskCase;
  readonly context: BatchContext;
  readonly caseSourceHash: string;
  /** What installs the CLI and runs the operation. The real one, unless a test stands in. */
  readonly drive?: CliDrive;
}

/** The operation a variant runs, or the row of a variant that has none. */
export const cliOperationOfVariant = (
  variant: PlannedVariant,
  rowContext: RowContext
): Result.Result<CliOperationId, Row> => {
  const operation = cliOperationOfCase(variant.case.id);

  return variant.surface.kind !== 'cli-direct' || operation === undefined
    ? Result.fail({
        ...notRunRow(variant, rowContext),
        statusDetail: `case ${variant.case.id} has no CLI control operation`,
      })
    : Result.succeed(operation);
};

/** The user key the CLI logs in with, or the blocked row of a variant that has none. */
export const cliUserKeyOf = (
  variant: PlannedVariant,
  rowContext: RowContext,
  operation: CliOperationId
): Effect.Effect<Result.Result<string, Row>, never, Endpoints> =>
  Effect.gen(function* () {
    const { userKeyEnv, projectKeyEnv } = firstTaskConfig.environment;
    const userKey = yield* Effect.result((yield* Endpoints).composioUserKey);

    return Result.isSuccess(userKey)
      ? Result.succeed(userKey.success)
      : Result.fail(
          blockedRow(variant, rowContext, {
            reason: 'missing-credential',
            detail: `${userKeyEnv} is not set. The Composio CLI logs in with a user API key only; the project key in ${projectKeyEnv} cannot stand in for it, so the control cannot run ${operation}.`,
            evidence: `${userKeyEnv}: absent from the environment of this batch`,
          })
        );
  });

/** A graded control run: its row, and the trace it was graded from (null when nothing ran). */
export interface CliDirectRun {
  readonly row: Row;
  readonly trace: Trace | null;
}

/**
 * Drives the operation against `composio` and grades it. The trace file is written when
 * `writeTrace` is set, with `traceArtifacts` beside the installer's.
 */
export const runCliDirectOperation = (
  input: CliDirectVariantInput,
  operation: CliOperationId,
  composio: ComposioTarget,
  options: {
    readonly writeTrace: boolean;
    readonly traceArtifacts?: Readonly<Record<string, string>>;
  }
): Effect.Effect<CliDirectRun, never, CliDriveServices> =>
  Effect.gen(function* () {
    const { variant, kase, context } = input;
    const rowContext = rowContextOf(context, input.caseSourceHash);
    const started = yield* Clock.currentTimeMillis;
    const ran = yield* Effect.result((input.drive ?? driveCliDirect)(operation, composio));

    if (Result.isFailure(ran)) {
      const setup = publishedSetupFailureOf(ran.failure);

      return setup === null
        ? { row: blockedRow(variant, rowContext, blockFromHostError(ran.failure)), trace: null }
        : {
            row: setupFailedRow({
              variant,
              rowContext,
              block: setup,
              message: ran.failure.message,
              wallMs: (yield* Clock.currentTimeMillis) - started,
            }),
            // Published setup failed before the operation: there is no command of it to keep.
            trace: { events: [] },
          };
    }

    const result = ran.success.report.operations.find(each => each.id === operation);

    if (result === undefined) {
      return {
        row: {
          ...notRunRow(variant, rowContext),
          statusDetail: `the control has no operation ${operation}`,
        },
        trace: null,
      };
    }

    const trace = traceOfCliOperation(result);
    const traceRef = options.writeTrace
      ? yield* writeTraceFile({
          variant,
          kase,
          context,
          caseSourceHash: input.caseSourceHash,
          trace,
          verdict: null,
          artifacts: { ...ran.success.artifacts, ...options.traceArtifacts },
        })
      : Result.fail('not kept: a verification replay');
    const row = rowOfCliOperation({
      variant,
      rowContext,
      result,
      artifacts: {
        ...ran.success.artifacts,
        ...(Result.isFailure(traceRef) && options.writeTrace
          ? { traceNote: traceRef.failure }
          : {}),
      },
      traceRef: Result.isSuccess(traceRef) ? traceRef.success : null,
    });

    return { row, trace };
  });

/** A live control row: the CLI pointed at staging itself. */
export const runCliDirectRow = (
  input: CliDirectVariantInput
): Effect.Effect<Row, never, CliDirectServices> =>
  Effect.gen(function* () {
    const rowContext = rowContextOf(input.context, input.caseSourceHash);
    const operation = cliOperationOfVariant(input.variant, rowContext);

    if (Result.isFailure(operation)) return operation.failure;

    const userKey = yield* cliUserKeyOf(input.variant, rowContext, operation.success);

    if (Result.isFailure(userKey)) return userKey.failure;

    const endpoints = yield* Endpoints;
    const ran = yield* runCliDirectOperation(
      input,
      operation.success,
      {
        baseUrl: endpoints.composioBaseUrl,
        webUrl: endpoints.composioWebUrl,
        userKey: { name: firstTaskConfig.environment.userKeyEnv, value: userKey.success },
      },
      { writeTrace: true }
    );

    return ran.row;
  });
