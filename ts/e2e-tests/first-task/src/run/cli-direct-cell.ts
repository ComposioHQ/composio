/**
 * One `cli-direct` cell: an operation of the CLI control run straight through the installed
 * `composio`, with no host and no model, in a clean home set up the published way. Its row
 * carries the same case ID as the host rows of that operation, so a host that fails can be read
 * beside what the CLI does when driven correctly.
 */
import { Clock, Effect, FileSystem, Path, Result } from 'effect';
import type { HttpClient } from 'effect/http';
import type { ChildProcessSpawner } from 'effect/process';
import { cliOperationOfCase } from '../cases/cli-operations';
import type { FirstTaskCase } from '../cases/types';
import { firstTaskConfig } from '../config';
import type { Row, Trace } from '../domain';
import { publishedSetupFailureOf } from '../hosts/blocked';
import {
  type CliDirectReport,
  type CliOperationId,
  type OperationResult,
  runCliDirect,
} from '../hosts/cli-direct';
import { createLayout, installCli, selectOrg } from '../hosts/home';
import { SHELL } from '../hosts/trace';
import type { PlannedCell } from '../plan';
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
  readonly cell: PlannedCell;
  readonly rowContext: RowContext;
  readonly result: OperationResult;
  readonly artifacts: Readonly<Record<string, string>>;
  readonly traceRef: string | null;
}): Row => {
  const { cell, result } = params;
  const passed =
    result.outcome === 'succeeded-first-attempt' || result.outcome === 'succeeded-after-recovery';
  const operation = `operation:${result.id}`;
  const commandMs = result.attempts.reduce((sum, attempt) => sum + attempt.ms, 0);
  const last = result.attempts.at(-1);
  return {
    ...notRunRow(cell, params.rowContext),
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

type CliDirectServices =
  | Endpoints
  | HttpClient.HttpClient
  | FileSystem.FileSystem
  | Path.Path
  | ChildProcessSpawner.ChildProcessSpawner;

/** Installs the published CLI into a clean home, logged in, and runs one operation through it. */
const driveCliDirect = (
  operation: CliOperationId,
  userKey: string
): Effect.Effect<CliDirectDrive, HostError, CliDirectServices> =>
  Effect.gen(function* () {
    const endpoints = yield* Endpoints;
    // The control needs a home laid out for some host; the first configured one is used, without
    // its plugin, because no host runs here.
    const host = firstTaskConfig.hosts[0];
    if (host === undefined) return yield* Effect.die(new Error('the config has no host'));
    const condition = host.conditions.includes('no-plugin') ? 'no-plugin' : 'default';
    const composio = {
      baseUrl: endpoints.composioBaseUrl,
      webUrl: endpoints.composioWebUrl,
      userKey: { name: firstTaskConfig.environment.userKeyEnv, value: userKey },
    };
    const layout = yield* createLayout(host.id, `cli-direct-${operation}`);
    const cli = yield* installCli({ layout, host, condition, composio });
    yield* selectOrg({ layout, host, composio });
    const report = yield* runCliDirect({ layout, host: host.id, composio, only: [operation] });
    return {
      report,
      artifacts: {
        cliReleaseTag: cli.releaseTag,
        cliVersion: cli.version,
        cliInstallCommand: cli.command,
        cliBinaryMatchesRelease: String(cli.binaryMatchesRelease),
        homeLayoutOf: host.id,
      },
    };
  }).pipe(Effect.scoped);

export interface CliDirectCellInput {
  readonly cell: PlannedCell;
  readonly kase: FirstTaskCase;
  readonly context: BatchContext;
  readonly caseSourceHash: string;
  /** What installs the CLI and runs the operation. The real one, unless a test stands in. */
  readonly drive?: (
    operation: CliOperationId,
    userKey: string
  ) => Effect.Effect<CliDirectDrive, HostError, CliDirectServices>;
}

export const runCliDirectRow = (
  input: CliDirectCellInput
): Effect.Effect<Row, never, CliDirectServices> =>
  Effect.gen(function* () {
    const { cell, kase, context } = input;
    const rowContext = rowContextOf(context, input.caseSourceHash);
    const operation = cliOperationOfCase(cell.case.id);
    if (cell.surface.kind !== 'cli-direct' || operation === undefined) {
      return {
        ...notRunRow(cell, rowContext),
        statusDetail: `case ${cell.case.id} has no CLI control operation`,
      };
    }
    const { userKeyEnv, projectKeyEnv } = firstTaskConfig.environment;
    const userKey = yield* Effect.result((yield* Endpoints).composioUserKey);
    if (Result.isFailure(userKey)) {
      return blockedRow(cell, rowContext, {
        reason: 'missing-credential',
        detail: `${userKeyEnv} is not set. The Composio CLI logs in with a user API key only; the project key in ${projectKeyEnv} cannot stand in for it, so the control cannot run ${operation}.`,
        evidence: `${userKeyEnv}: absent from the environment of this batch`,
      });
    }
    const started = yield* Clock.currentTimeMillis;
    const ran = yield* Effect.result((input.drive ?? driveCliDirect)(operation, userKey.success));
    if (Result.isFailure(ran)) {
      const setup = publishedSetupFailureOf(ran.failure);
      return setup === null
        ? blockedRow(cell, rowContext, blockFromHostError(ran.failure))
        : setupFailedRow({
            cell,
            rowContext,
            block: setup,
            message: ran.failure.message,
            wallMs: (yield* Clock.currentTimeMillis) - started,
          });
    }
    const result = ran.success.report.operations.find(each => each.id === operation);
    if (result === undefined) {
      return {
        ...notRunRow(cell, rowContext),
        statusDetail: `the control has no operation ${operation}`,
      };
    }
    const traceRef = yield* writeTraceFile({
      cell,
      kase,
      context,
      caseSourceHash: input.caseSourceHash,
      trace: traceOfCliOperation(result),
      verdict: null,
      artifacts: ran.success.artifacts,
    });
    return rowOfCliOperation({
      cell,
      rowContext,
      result,
      artifacts: {
        ...ran.success.artifacts,
        ...(Result.isFailure(traceRef) ? { traceNote: traceRef.failure } : {}),
      },
      traceRef: Result.isSuccess(traceRef) ? traceRef.success : null,
    });
  });
