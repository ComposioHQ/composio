/**
 * Record and replay of a `cli-direct` cell: the published CLI, no model, graded on exit codes
 * and printed output.
 *
 * The operations the control runs reach two Composio origins, and only those: the backend
 * (`COMPOSIO_BASE_URL`) for everything but tool execution, and the dashboard
 * (`COMPOSIO_WEB_URL`), which `composio execute` and the `execute()` of `composio run`
 * go through. Telemetry is off (`COMPOSIO_CLI_TELEMETRY_DISABLED`), so nothing is sent to
 * PostHog or to the backend's failure log.
 *
 * - **Record** starts one recorder per origin, points the CLI (and its installer) at their
 *   loopback origins, runs the cell as live does, and writes `backend.cassette.json` and
 *   `dashboard.cassette.json`. The CLI holds the real user key: it sends it in request
 *   headers, which no cassette keeps, and both recorders also scrub it from bodies. The
 *   recording is promoted the way an SDK recording is: replayed first, and promoted only when
 *   the replay uses every exchange once and reaches the live verdict.
 * - **Replay** installs the same pinned release (the binary still comes from GitHub), points
 *   it at one replayer per cassette, and gives it a placeholder user key, since a replayer
 *   ignores headers. A stale, unused or unmatched exchange fails the row.
 *
 * Per-run values. The org and project IDs the CLI sends come out of recorded responses, so
 * they match on replay. The rest of what differs between runs stays out of request bodies:
 * temporary paths and the working directory, the recorders' loopback ports, and the CLI's
 * own session IDs, which feed only the telemetry that is off. A request body that carries the
 * user key matches too: the recorder scrubs the real key, and the placeholder is key-shaped
 * so the replayer scrubs it to the same text. Matching is not loosened beyond that.
 *
 * Not recorded: the release and the installer (GitHub and composio.dev, reached in both
 * modes), and the CLI's background release check, which asks GitHub's API for the latest
 * release and only writes `~/.composio/update-check.json`, which no graded output reads.
 */
import { Clock, Effect, FileSystem, Path, Result, Schema } from 'effect';
import { HttpClient } from 'effect/http';
import {
  BackendRecorderError,
  Cassette,
  collapseRepeatedReads,
  recordBackend,
  replayBackend,
  startBackendRecorder,
  type BackendRecorder,
  type RecorderReport,
  type RecordOptions,
} from '../backend/recorder';
import { firstTaskConfig } from '../config';
import type { Row, Trace } from '../domain';
import { cassetteSanitizer } from '../endpoints';
import {
  BundleError,
  indexStateOf,
  readBundle,
  INDEX_FILE,
  type Recording,
} from '../fixtures/bundle';
import { checkBundle, failedCheckIds } from '../fixtures/manifest';
import { replayIssues, verdictDifferences } from '../fixtures/replay';
import {
  backendChannelReport,
  CASSETTE_FILES,
  cassetteFromBundle,
  cassetteToBundle,
  type CassetteChannel,
} from '../fixtures/reports';
import type { ComposioTarget } from '../hosts/environment';
import { blockedRow, staleRow } from '../rows';
import type { Endpoints } from '../services';
import {
  cliOperationOfCell,
  cliUserKeyOf,
  runCliDirectOperation,
  type CliDirectCellInput,
  type CliDriveServices,
} from './cli-direct-cell';
import { rowContextOf } from './context';
import { settleRecordingWith } from './record';
import {
  indexStateProblem,
  noRecordingBlock,
  promptRevisionDigestOf,
  REPRODUCED_ARTIFACT,
} from './replay';

/**
 * The user key a replayed CLI logs in with. Key-shaped on purpose: the replayer scrubs it out
 * of a request body exactly as the recorder scrubbed the real key.
 */
export const PLACEHOLDER_USER_KEY = 'uak_first-task-replay-placeholder';

/** The row artifact that says what a replayed control row ran against. */
export const CLI_REPLAY_DEPENDENCIES_ARTIFACT = 'cliReplayDependencies';

const CLI_REPLAY_DEPENDENCIES =
  'backend and dashboard: recorded cassettes; CLI: the pinned release, installed from GitHub; model and judge: none';

const CHANNELS: ReadonlyArray<CassetteChannel> = ['backend', 'dashboard'];

/** The origin each cassette is recorded from. */
const originOf = (channel: CassetteChannel): string =>
  new URL(
    channel === 'backend'
      ? firstTaskConfig.environment.composioBaseUrl
      : firstTaskConfig.environment.composioWebUrl
  ).origin;

const CassetteFile = Schema.fromJsonString(Cassette);

type Recorders = Readonly<Record<CassetteChannel, BackendRecorder>>;
type Reports = Readonly<Record<CassetteChannel, RecorderReport>>;

const finishAll = (recorders: Recorders): Effect.Effect<Reports, BackendRecorderError> =>
  Effect.all({ backend: recorders.backend.finish(), dashboard: recorders.dashboard.finish() });

/** The CLI pointed at the recorders or replayers: the loopback origins in place of staging's. */
const targetOf = (recorders: Recorders, userKey: string): ComposioTarget => ({
  baseUrl: recorders.backend.baseUrl,
  webUrl: recorders.dashboard.baseUrl,
  userKey: { name: firstTaskConfig.environment.userKeyEnv, value: userKey },
});

export interface CliDirectRecordInput extends CliDirectCellInput {
  /** What the recorders forward through. The real `fetch`, unless a test stands in for staging. */
  readonly upstream?: HttpClient.HttpClient;
}

/** The verdict fields of a graded control row, as a recording keeps them. */
const verdictOf = (row: Row): Recording['verdict'] => ({
  turns: row.turns,
  funnel: row.funnel,
  firstAttempt: row.firstAttempt,
  recovered: row.recovered,
});

/** Why the recorders' output cannot be accepted, or null. */
const unacceptable = (reports: Reports): string | null => {
  const failed = CHANNELS.flatMap(channel =>
    reports[channel].unmatched.length === 0
      ? []
      : [`${reports[channel].unmatched.length} ${channel} request(s) got no upstream answer`]
  );
  return failed.length === 0 ? null : failed.join('; ');
};

/**
 * Records one control row: the cell as live runs it, with the CLI pointed at a recorder per
 * origin, then promoted or kept as failed evidence. Never fails: the outcome is on the row.
 */
export const recordCliDirectRow = (
  input: CliDirectRecordInput
): Effect.Effect<Row, never, Endpoints | CliDriveServices> =>
  Effect.gen(function* () {
    const { cell, kase, context } = input;
    const rowContext = rowContextOf(context, input.caseSourceHash);
    const operation = cliOperationOfCell(cell, rowContext);
    if (Result.isFailure(operation)) return operation.failure;
    const userKey = yield* cliUserKeyOf(cell, rowContext, operation.success);
    if (Result.isFailure(userKey)) return userKey.failure;

    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    // The cassettes are written here before they become a bundle; they live only as long as
    // this cell.
    const directory = yield* fs.makeTempDirectoryScoped({ prefix: 'first-task-cli-recording-' });
    const meta = {
      rowId: cell.rowId,
      case: cell.case.id,
      batchId: context.batchId,
      cli: firstTaskConfig.cli.releaseTag,
    };
    const start = (channel: CassetteChannel) => {
      const options: RecordOptions = {
        mode: 'record',
        origin: originOf(channel),
        cassettePath: path.join(directory, CASSETTE_FILES[channel]),
        secrets: [userKey.success],
        sanitize: cassetteSanitizer,
        meta,
      };
      return input.upstream === undefined
        ? startBackendRecorder(options)
        : recordBackend(options).pipe(Effect.provideService(HttpClient.HttpClient, input.upstream));
    };
    const started = yield* Effect.result(
      Effect.all({ backend: start('backend'), dashboard: start('dashboard') })
    );
    if (Result.isFailure(started)) {
      return blockedRow(cell, rowContext, {
        reason: 'environment-unreachable',
        detail: 'the recorders could not be started',
        evidence: `start: ${started.failure.message}`,
      });
    }
    const recorders = started.success;
    const ran = yield* runCliDirectOperation(
      input,
      operation.success,
      targetOf(recorders, userKey.success),
      { writeTrace: true }
    );
    const live: Row = {
      ...ran.row,
      dependencies: { model: 'none', backend: 'real', judge: 'none' },
    };
    const recorded = (recording: string, location: string | null = null): Row => ({
      ...live,
      artifacts: {
        ...live.artifacts,
        recording,
        ...(location === null ? {} : { recordingLocation: location }),
      },
    });
    const finished = yield* Effect.result(finishAll(recorders));
    if (Result.isFailure(finished)) {
      return recorded(`not assembled: ${finished.failure.message}`);
    }
    if (ran.trace === null) {
      // Nothing was graded: the cell was blocked or did not run, as the row says.
      return recorded(`not recorded: the live run was ${live.status}`);
    }
    const recordedAt = new Date(yield* Clock.currentTimeMillis).toISOString();
    const recording = yield* Effect.result(
      cliRecordingOf(input, ran.trace, verdictOf(live), directory, recordedAt)
    );
    if (Result.isFailure(recording)) return recorded(`not assembled: ${recording.failure}`);
    const settled = yield* settleRecordingWith({
      context,
      recording: recording.success,
      status: live.status,
      refused: unacceptable(finished.success),
      replay: replayContext =>
        replayCliDirectRow({
          ...input,
          context: replayContext,
          writeTrace: false,
          now: new Date(recordedAt),
        }),
    });
    return recorded(settled.recording, settled.location);
  }).pipe(
    Effect.scoped,
    Effect.catch(error =>
      Effect.succeed(
        blockedRow(input.cell, rowContextOf(input.context, input.caseSourceHash), {
          reason: 'environment-unreachable',
          detail: 'no scratch directory to record into',
          evidence: error.message,
        })
      )
    )
  );

/** Reads the two cassettes the recorders wrote and assembles the recording of the cell. */
const cliRecordingOf = (
  input: CliDirectCellInput,
  trace: Trace,
  verdict: Recording['verdict'],
  directory: string,
  recordedAt: string
): Effect.Effect<Recording, string, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const { cell, kase, context } = input;
    const read = (channel: CassetteChannel) =>
      fs.readFileString(path.join(directory, CASSETTE_FILES[channel])).pipe(
        Effect.flatMap(Schema.decodeUnknownEffect(CassetteFile)),
        // The CLI reads the same catalog pages a number of times that depends on its cache
        // timers: one copy of each answer is kept, and replay serves it to every repeat.
        Effect.map(cassette => cassetteToBundle(collapseRepeatedReads(cassette), channel)),
        Effect.mapError(error => error.message)
      );
    return {
      meta: {
        rowId: cell.rowId,
        case: { id: cell.case.id, sourceHash: input.caseSourceHash },
        model: null,
        surface: cell.surface,
        versions: { sdk: null, cli: firstTaskConfig.cli.releaseTag, host: null, plugin: null },
        toolSchemaDigest: null,
        promptRevisionDigest: promptRevisionDigestOf(kase),
        recordedAt,
        provenance: { batchId: context.batchId, repoSha: context.repoSha },
      },
      llm: {},
      judge: {},
      backend: yield* read('backend'),
      dashboard: yield* read('dashboard'),
      trace,
      verdict,
    };
  });

export interface CliDirectReplayInput extends CliDirectCellInput {
  /** False when a fresh recording is replayed only to decide whether it may be promoted. */
  readonly writeTrace: boolean;
  /** The moment bundles are aged against. */
  readonly now: Date;
}

/**
 * Replays one control row from its bundle: the pinned CLI against a replayer per cassette,
 * graded as live is, then held to the bundle's live verdict and to its exchanges, each of
 * which must be served exactly once.
 */
export const replayCliDirectRow = (
  input: CliDirectReplayInput
): Effect.Effect<Row, never, CliDriveServices> =>
  Effect.gen(function* () {
    const { cell, kase, context } = input;
    const rowContext = rowContextOf(context, input.caseSourceHash);
    const operation = cliOperationOfCell(cell, rowContext);
    if (Result.isFailure(operation)) return operation.failure;

    const fixtures = firstTaskConfig.recording.fixturesDir;
    const indexed = yield* Effect.result(indexStateOf(context.fixturesRoot, cell.rowId));
    if (Result.isFailure(indexed)) {
      return staleRow(cell, rowContext, [
        `${fixtures}/${INDEX_FILE} cannot be checked: ${indexed.failure.message}`,
      ]);
    }
    if (indexed.success === 'absent') {
      return blockedRow(cell, rowContext, noRecordingBlock(cell.rowId));
    }
    if (indexed.success !== 'ok') {
      return staleRow(cell, rowContext, [indexStateProblem(cell.rowId, indexed.success)]);
    }
    const read = yield* Effect.result(readBundle(context.fixturesRoot, cell.rowId));
    if (Result.isFailure(read)) {
      const error = read.failure;
      return staleRow(cell, rowContext, [
        `the bundle cannot be read (${error.kind}${error.path === null ? '' : ` in ${error.path}`}): ${error.message}`,
      ]);
    }
    const bundle = read.success;
    const { manifest } = bundle;
    if (bundle.dashboard === null) {
      return staleRow(cell, rowContext, [
        `the bundle has no ${CASSETTE_FILES.dashboard}: \`composio execute\` goes through the dashboard, so a CLI recording replays only with its exchanges; record the row again`,
      ]);
    }
    const freshness = checkBundle(manifest, {
      now: input.now,
      caseSourceHash: input.caseSourceHash,
      toolSchemaDigest: null,
      sdkVersion: null,
      modelAdvertisedId: null,
      cliVersion: firstTaskConfig.cli.releaseTag,
      promptRevisionDigest: promptRevisionDigestOf(kase),
    });
    if (freshness.status === 'stale') {
      return staleRow(
        cell,
        rowContext,
        freshness.reasons.map(reason => `${reason.code}: ${reason.detail}`)
      );
    }

    const recordingFacts = {
      recordedAt: manifest.recordedAt,
      recordedInBatch: manifest.provenance.batchId,
      recordedAtRepoSha: manifest.provenance.repoSha,
      recordingFormat: String(manifest.format),
      lastLiveVerdict: manifest.lastLiveVerdict.status,
      [CLI_REPLAY_DEPENDENCIES_ARTIFACT]: CLI_REPLAY_DEPENDENCIES,
    };
    const dependencies: Row['dependencies'] = { model: 'none', backend: 'recorded', judge: 'none' };
    const dashboard = bundle.dashboard;
    const replayed = yield* Effect.gen(function* () {
      const cassettes = {
        backend: yield* cassetteFromBundle(cell.rowId, bundle.backend, 'backend'),
        dashboard: yield* cassetteFromBundle(cell.rowId, dashboard, 'dashboard'),
      };
      const serve = (channel: CassetteChannel) =>
        replayBackend({
          mode: 'replay',
          cassette: cassettes[channel],
          sanitize: cassetteSanitizer,
          repeatableReads: true,
        });
      const replayers = { backend: yield* serve('backend'), dashboard: yield* serve('dashboard') };
      const ran = yield* runCliDirectOperation(
        input,
        operation.success,
        targetOf(replayers, PLACEHOLDER_USER_KEY),
        { writeTrace: input.writeTrace, traceArtifacts: recordingFacts }
      );
      return { ran, reports: yield* finishAll(replayers) };
    }).pipe(Effect.scoped, Effect.result);
    if (Result.isFailure(replayed)) {
      const error: BundleError | BackendRecorderError = replayed.failure;
      return {
        ...staleRow(cell, rowContext, []),
        status: 'failed',
        statusDetail: `the recording could not be replayed: ${error.message}`,
        artifacts: recordingFacts,
        dependencies,
      };
    }
    const { ran, reports } = replayed.success;
    const row = ran.row;
    if (row.status !== 'passed' && row.status !== 'failed') {
      // The CLI could not be installed or did not run: there is no verdict to compare.
      return { ...row, artifacts: { ...row.artifacts, ...recordingFacts }, dependencies };
    }
    const issues = replayIssues(bundle, {
      backend: backendChannelReport(bundle.present.backend, reports.backend),
      dashboard: backendChannelReport(bundle.present.dashboard ?? [], reports.dashboard),
    });
    // The whole headline, not only the per-turn verdicts, exactly as the SDK replay compares
    // it: `regrade`, `outcomeOf` and the SDK path all derive `firstAttempt`, `recovered` and
    // the funnel, so a CLI replay that lost a recovery or stopped at another funnel step is a
    // difference here too.
    const differences = verdictDifferences(bundle.verdict, {
      turns: row.turns,
      firstAttempt: row.firstAttempt,
      recovered: row.recovered,
      funnel: row.funnel,
    });
    const equalsLive = differences.length === 0;
    const mismatch =
      issues.length === 0
        ? null
        : 'the replay did not match its recording: ' +
          issues.map(issue => `${issue.kind} ${issue.channel} turn ${issue.turn}`).join('; ');
    const diverged =
      mismatch === null && !equalsLive
        ? `the replayed verdict differs from the last live verdict (${manifest.lastLiveVerdict.status}, recorded ${manifest.recordedAt}): ${differences.join('; ')}`
        : null;
    const reproducedFailure =
      equalsLive && row.status === 'failed'
        ? `reproduces the last live verdict, which failed on ${manifest.recordedAt}: ${row.turns
            .filter(turn => !turn.passed)
            .map(turn => `turn ${turn.turn} (${failedCheckIds(turn).join(', ')})`)
            .join('; ')}`
        : undefined;
    const status: Row['status'] = mismatch !== null || diverged !== null ? 'failed' : row.status;
    const statusDetail = mismatch ?? diverged ?? reproducedFailure ?? row.statusDetail;
    return {
      ...row,
      status,
      ...(statusDetail === undefined ? {} : { statusDetail }),
      dependencies,
      artifacts: {
        ...row.artifacts,
        ...recordingFacts,
        [REPRODUCED_ARTIFACT]: String(equalsLive),
        replayIssues: String(issues.length),
      },
    };
  });
