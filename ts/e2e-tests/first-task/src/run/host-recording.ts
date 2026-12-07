/**
 * Record and replay of a host cell: a real coding agent in a clean home with the published
 * Composio setup, run as `./host-cell` runs it live.
 *
 * - **Record** puts a recorder in front of everything the cell reaches but its installs: one
 *   AIMock recorder for the host's model and one for the judge, which hold the real provider
 *   keys while the host holds AIMock's placeholder, and one cassette recorder for the Composio
 *   backend and one for the dashboard, as for a `cli-direct` cell. The CLI in the cell holds
 *   the real user key; a cassette keeps no header and scrubs the key from bodies. The
 *   recording is promoted the way every recording is: replayed first, and promoted only when
 *   the replay uses every recorded exchange once and reaches the live verdict.
 * - **Replay** installs the same pinned host and CLI (the network is reached for installs
 *   only), points the host at an AIMock replayer and the CLI at a replayer per cassette, and
 *   gives the CLI a placeholder user key. A stale, unused or unmatched turn fails the row.
 *
 * A host builds its requests from paths, dates and IDs that differ between two runs of one
 * cell, so both AIMocks are given the host normalization (`../llm/normalize`): turns are keyed
 * with those taken out, the bundle stores the answers, the trace and the verdict with the
 * cell's paths as placeholders, and a replay serves each answer with its own paths put back.
 * The runner tells the normalization the cell's paths as it creates them.
 *
 * A host bundle has the SDK layout (`../fixtures/bundle`) plus `dashboard.cassette.json` as a
 * CLI bundle has it. Its manifest names the host and CLI versions it was recorded with, and
 * each of its AIMock files names the normalization its turns were keyed with.
 */
import { Clock, Effect, FileSystem, Path, Result, Schema } from 'effect';
import { HttpClient } from 'effect/http';
import type { ChildProcessSpawner } from 'effect/process';
import { localProxyKey } from '../process';
import {
  Cassette,
  collapseRepeatedReads,
  recordBackend,
  replayBackend,
  startBackendRecorder,
  type BackendRecorder,
  type BackendRecorderError,
  type RecorderReport,
  type RecordOptions as CassetteRecordOptions,
} from '../backend/recorder';
import { firstTaskConfig, providerOf, type Provider } from '../config';
import type { Row } from '../domain';
import {
  cassetteSanitizer,
  JudgeEndpoints,
  PLACEHOLDER_PROJECT_KEY,
  RECORDING_FILE,
} from '../endpoints';
import {
  indexStateOf,
  INDEX_FILE,
  readBundle,
  type AimockFixtureFile,
  type Recording,
  type WireCaptures,
} from '../fixtures/bundle';
import { checkBundle, failedCheckIds } from '../fixtures/manifest';
import { replayIssues, verdictDifferences } from '../fixtures/replay';
import {
  aimockChannelReport,
  backendChannelReport,
  CASSETTE_FILES,
  cassetteFromBundle,
  cassetteToBundle,
  type CassetteChannel,
} from '../fixtures/reports';
import { packageRoot } from '../hosts/home';
import { defaultHostRunOptions, runHostCell } from '../hosts/runner';
import {
  startRecording,
  startReplay,
  type AimockError,
  type AimockHandle,
  type RecordingSummary,
} from '../llm/aimock';
import {
  hostNormalizer,
  mapStrings,
  type HostNormalizer,
  type ToolResultTally,
} from '../llm/normalize';
import { isCapturedWire, WireCapture, wireCaptureBundleFile } from '../llm/wire-capture';
import { NO_COST } from '../model/pricing';
import { blockedRow, staleRow } from '../rows';
import { Endpoints, type EndpointsShape, type HostRun } from '../services';
import { PLACEHOLDER_USER_KEY } from './cli-direct-recording';
import { rowContextOf } from './context';
import { runHostRow, type HostCellInput } from './host-cell';
import { settleRecordingWith } from './record';
import {
  indexStateProblem,
  hostPlatformBlock,
  noRecordingBlock,
  promptRevisionDigestOf,
  REPRODUCED_ARTIFACT,
  stageFixtureFiles,
  wireCaptureArtifact,
} from './replay';
import { JUDGE_COST_ARTIFACT } from './sdk-cell';

/**
 * The row artifact that says what a host turn key does not cover: a replay serves the recorded
 * answer whatever the tool returned, and this is what the tool did return (`llm/normalize.ts`).
 */
export const UNKEYED_TOOL_RESULTS_ARTIFACT = 'hostUnkeyedToolResults';

export const unkeyedToolResultsNote = (tally: ToolResultTally): string =>
  `${tally.count} distinct tool result(s), ${tally.digest}: a host turn key drops tool output (llm/normalize.ts), so a replay serves the recorded answer whatever the tool returned`;

/** The row artifact that says what a replayed host row ran against. */
export const HOST_REPLAY_DEPENDENCIES_ARTIFACT = 'hostReplayDependencies';

const HOST_REPLAY_DEPENDENCIES =
  'model and judge: AIMock fixtures; backend and dashboard: recorded cassettes; host and CLI: the pinned releases, installed';

const PROVIDERS: ReadonlyArray<Provider> = ['anthropic', 'openai', 'gemini', 'openrouter'];
const CHANNELS: ReadonlyArray<CassetteChannel> = ['backend', 'dashboard'];

/** What driving a host reaches: the network (the installs), files and processes. */
export type HostDriveServices =
  | HttpClient.HttpClient
  | FileSystem.FileSystem
  | Path.Path
  | ChildProcessSpawner.ChildProcessSpawner;

/** The origin each cassette is recorded from. */
const originOf = (channel: CassetteChannel): string =>
  new URL(
    channel === 'backend'
      ? firstTaskConfig.environment.composioBaseUrl
      : firstTaskConfig.environment.composioWebUrl
  ).origin;

const CassetteFile = Schema.fromJsonString(Cassette);
const FixtureFile = Schema.fromJsonString(
  Schema.StructWithRest(Schema.Struct({ fixtures: Schema.Array(Schema.Unknown) }), [
    Schema.Record(Schema.String, Schema.Unknown),
  ])
);
const WireCaptureFile = Schema.fromJsonString(WireCapture);

type Recorders = Readonly<Record<CassetteChannel, BackendRecorder>>;
type Reports = Readonly<Record<CassetteChannel, RecorderReport>>;
type ModelSummaries = Readonly<Record<'llm' | 'judge', RecordingSummary | null>>;

const finishAll = (recorders: Recorders): Effect.Effect<Reports, BackendRecorderError> =>
  Effect.all({ backend: recorders.backend.finish(), dashboard: recorders.dashboard.finish() });

/** A fresh host normalization: this machine's paths, and none of a cell's yet. */
const newNormalizer = (): HostNormalizer =>
  hostNormalizer({ packageRoot, home: process.env['HOME'] ?? null });

/**
 * What the host and the judge are pointed at: a model stand-in in place of the providers, the
 * cassette stand-ins in place of staging. In record mode a provider has the placeholder
 * credential only where `real` has a key for it, so a missing key blocks the cell as live.
 */
const standIns = (params: {
  readonly mode: 'record' | 'replay';
  readonly real: EndpointsShape | null;
  readonly models: AimockHandle;
  readonly recorders: Recorders;
  readonly userKey: EndpointsShape['composioUserKey'];
}): EndpointsShape => ({
  mode: params.mode,
  composioBaseUrl: params.recorders.backend.baseUrl,
  composioWebUrl: params.recorders.dashboard.baseUrl,
  providerBaseUrl: params.models.providerBaseUrl,
  providerCredential: provider =>
    params.real === null
      ? params.models.providerCredential(provider)
      : Effect.flatMap(params.real.providerCredential(provider), () =>
          params.models.providerCredential(provider)
        ),
  composioProjectKey: Effect.succeed(PLACEHOLDER_PROJECT_KEY),
  composioUserKey: params.userKey,
});

/**
 * The cell's driver, telling `normalizer` the cell's paths and keeping the run in `ran`: a
 * recording needs the trace, which the row only points at.
 */
const drivenWith = (
  input: HostCellInput,
  normalizer: HostNormalizer,
  ran: { current: HostRun | null }
): typeof runHostCell => {
  const drive = input.drive ?? runHostCell;
  return (cell, options) =>
    drive(cell, { ...(options ?? defaultHostRunOptions), paths: normalizer }).pipe(
      Effect.tap(run =>
        Effect.sync(() => {
          ran.current = run;
        })
      )
    );
};

/** The verdict fields of a graded row, as a recording keeps them. */
const verdictOf = (row: Row): Recording['verdict'] => ({
  turns: row.turns,
  funnel: row.funnel,
  firstAttempt: row.firstAttempt,
  recovered: row.recovered,
});

/** A recorder that relayed nothing has nothing to write; that is not a failure here. */
const summaryOf = (
  channel: string,
  finish: Effect.Effect<RecordingSummary, AimockError>
): Effect.Effect<RecordingSummary | null, string> =>
  finish.pipe(
    Effect.map((summary): RecordingSummary | null => summary),
    Effect.catchIf(
      error => error.message === 'no successful model response was recorded',
      () => Effect.succeed(null)
    ),
    Effect.mapError(error => `${channel} recorder: ${error.message}`)
  );

/** Why the recorders' output cannot be accepted, or null. */
const unacceptable = (models: ModelSummaries, reports: Reports): string | null => {
  const upstream = [...(models.llm?.upstreamErrors ?? []), ...(models.judge?.upstreamErrors ?? [])];
  const failed = [
    ...(upstream.length === 0
      ? []
      : [`${upstream.length} upstream model failure(s) were recorded; record again`]),
    ...CHANNELS.flatMap(channel =>
      reports[channel].unmatched.length === 0
        ? []
        : [`${reports[channel].unmatched.length} ${channel} request(s) got no upstream answer`]
    ),
  ];
  return failed.length === 0 ? null : failed.join('; ');
};

export interface HostRecordInput extends HostCellInput {
  /** What the cassette recorders forward through. The real `fetch`, unless a test stands in for staging. */
  readonly upstream?: HttpClient.HttpClient;
  /** Origins the model recorders forward to in place of the providers', for rehearsals and tests. */
  readonly modelUpstreams?: Readonly<Partial<Record<Provider, string>>>;
}

/**
 * Records one host row: the cell as live runs it, with every model, backend and dashboard
 * request going through a recorder, then promoted or kept as failed evidence. Never fails:
 * the outcome is on the row.
 */
export const recordHostRow = (
  input: HostRecordInput
): Effect.Effect<Row, never, Endpoints | JudgeEndpoints | HostDriveServices> =>
  Effect.gen(function* () {
    const { cell, context } = input;
    const rowContext = rowContextOf(context, input.caseSourceHash);
    const endpoints = yield* Endpoints;
    const judgeEndpoints = yield* JudgeEndpoints;
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;

    // The real keys stay in the recorders. A provider with none fails as it does live.
    const keysOf = (shape: EndpointsShape) =>
      Effect.forEach(PROVIDERS, provider =>
        Effect.map(Effect.result(shape.providerCredential(provider)), key =>
          Result.isSuccess(key) ? [[provider, key.success] as const] : []
        )
      ).pipe(Effect.map(found => Object.fromEntries(found.flat())));
    const providerKeys = { ...(yield* keysOf(judgeEndpoints)), ...(yield* keysOf(endpoints)) };
    const userKey = yield* Effect.result(endpoints.composioUserKey);

    // The recordings are written here before they become a bundle; they live only as long as
    // this cell, and they hold the cell's paths until the bundle is assembled.
    const directory = yield* fs.makeTempDirectoryScoped({ prefix: 'first-task-host-recording-' });
    const normalizer = newNormalizer();
    const clientApiKey = localProxyKey('sk-aimock-');
    const recordModels = (channel: 'llm' | 'judge') =>
      startRecording({
        fixturesDir: path.join(directory, channel),
        providerKeys,
        clientApiKey,
        fileName: RECORDING_FILE,
        normalizer,
        ...(input.modelUpstreams === undefined ? {} : { upstreams: input.modelUpstreams }),
      });
    const recordCassette = (channel: CassetteChannel) => {
      const options: CassetteRecordOptions = {
        mode: 'record',
        origin: originOf(channel),
        cassettePath: path.join(directory, CASSETTE_FILES[channel]),
        secrets: Result.isSuccess(userKey) ? [userKey.success] : [],
        sanitize: cassetteSanitizer,
        meta: {
          rowId: cell.rowId,
          case: cell.case.id,
          batchId: context.batchId,
          cli: firstTaskConfig.cli.releaseTag,
        },
      };
      return input.upstream === undefined
        ? startBackendRecorder(options)
        : recordBackend(options).pipe(Effect.provideService(HttpClient.HttpClient, input.upstream));
    };
    const started = yield* Effect.result(
      Effect.all({
        llm: recordModels('llm'),
        judge: recordModels('judge'),
        backend: recordCassette('backend'),
        dashboard: recordCassette('dashboard'),
      })
    );
    if (Result.isFailure(started)) {
      return blockedRow(cell, rowContext, {
        reason: 'environment-unreachable',
        detail: 'the recorders could not be started',
        evidence: `start: ${started.failure.message}`,
      });
    }
    const { llm, judge, ...recorders } = started.success;
    const ran = { current: null as HostRun | null };
    const live = yield* runHostRow({ ...input, drive: drivenWith(input, normalizer, ran) }).pipe(
      Effect.provideService(
        Endpoints,
        standIns({
          mode: 'record',
          real: endpoints,
          models: llm,
          recorders,
          userKey: endpoints.composioUserKey,
        })
      ),
      Effect.provideService(
        JudgeEndpoints,
        standIns({
          mode: 'record',
          real: judgeEndpoints,
          models: judge,
          recorders,
          userKey: endpoints.composioUserKey,
        })
      )
    );
    const recorded = (recording: string, location: string | null = null): Row => ({
      ...live,
      artifacts: {
        ...live.artifacts,
        aimockVersion: context.aimockVersion,
        recording,
        ...(location === null ? {} : { recordingLocation: location }),
      },
    });
    const finished = yield* Effect.result(
      Effect.all({
        llm: summaryOf('subject', llm.finish),
        judge: summaryOf('judge', judge.finish),
        cassettes: finishAll(recorders).pipe(Effect.mapError(error => error.message)),
      })
    );
    if (Result.isFailure(finished)) return recorded(`not assembled: ${finished.failure}`);
    const run = ran.current;
    if (run === null) return recorded(`not recorded: the live run was ${live.status}`);
    const recordedAt = new Date(yield* Clock.currentTimeMillis).toISOString();
    const recording = yield* Effect.result(
      hostRecordingOf({
        input,
        live,
        run,
        normalizer,
        directory,
        recordedAt,
        models: finished.success,
      })
    );
    if (Result.isFailure(recording)) return recorded(`not assembled: ${recording.failure}`);
    const settled = yield* settleRecordingWith({
      context,
      recording: recording.success,
      status: live.status,
      refused: unacceptable(finished.success, finished.success.cassettes),
      replay: replayContext =>
        replayHostRow({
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

/** Reads what the recorders wrote into `directory` and assembles the recording of the cell. */
const hostRecordingOf = (params: {
  readonly input: HostCellInput;
  readonly live: Row;
  readonly run: HostRun;
  readonly normalizer: HostNormalizer;
  readonly directory: string;
  readonly recordedAt: string;
  readonly models: ModelSummaries;
}): Effect.Effect<Recording, string, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const { input, live, normalizer, directory } = params;
    const { cell, kase, context } = input;
    const surface = cell.surface;
    const host =
      surface.kind === 'host'
        ? firstTaskConfig.hosts.find(candidate => candidate.id === surface.host)
        : undefined;
    if (host === undefined || cell.model === null) {
      return yield* Effect.fail(`${cell.rowId} is not a host cell with a model`);
    }
    const aimockFile = (channel: 'llm' | 'judge') =>
      params.models[channel] === null
        ? Effect.succeed<Record<string, AimockFixtureFile>>({})
        : fs.readFileString(path.join(directory, channel, RECORDING_FILE)).pipe(
            Effect.flatMap(Schema.decodeUnknownEffect(FixtureFile)),
            Effect.map((file): Record<string, AimockFixtureFile> => ({ [RECORDING_FILE]: file })),
            Effect.mapError(error => error.message)
          );
    const wireCaptureOf = (channel: 'llm' | 'judge') => {
      const written = params.models[channel]?.wireCapture ?? null;
      return written === null
        ? Effect.succeed<WireCaptures>({})
        : fs.readFileString(written.file).pipe(
            Effect.flatMap(Schema.decodeUnknownEffect(WireCaptureFile)),
            Effect.map((capture): WireCaptures => ({ [channel]: capture })),
            Effect.mapError(error => error.message)
          );
    };
    const cassetteOf = (channel: CassetteChannel) =>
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
        model: {
          label: cell.model.label,
          advertisedId: cell.model.catalogId,
          observedId: live.model?.observedId ?? null,
        },
        surface,
        versions: {
          sdk: null,
          cli: firstTaskConfig.cli.releaseTag,
          host: host.version,
          plugin: null,
        },
        toolSchemaDigest: null,
        promptRevisionDigest: promptRevisionDigestOf(kase),
        hostPlatform: process.platform,
        recordedAt: params.recordedAt,
        provenance: { batchId: context.batchId, repoSha: context.repoSha },
      },
      llm: yield* aimockFile('llm'),
      judge: yield* aimockFile('judge'),
      wireCapture: { ...(yield* wireCaptureOf('llm')), ...(yield* wireCaptureOf('judge')) },
      backend: yield* cassetteOf('backend'),
      dashboard: yield* cassetteOf('dashboard'),
      // What the host ran and printed names the cell's paths; the bundle holds placeholders.
      trace: mapStrings(params.run.trace, normalizer.portable),
      verdict: mapStrings(verdictOf(live), normalizer.portable),
    };
  });

export interface HostReplayInput extends HostCellInput {
  /** False when a fresh recording is replayed only to decide whether it may be promoted. */
  readonly writeTrace: boolean;
  /** The moment bundles are aged against. */
  readonly now: Date;
}

/**
 * Replays one host row from its bundle: the pinned host and CLI against AIMock and a replayer
 * per cassette, graded as live is, then held to the bundle's live verdict and to its
 * exchanges, each of which must be served exactly once. A row with no bundle is blocked
 * before anything is installed.
 */
export const replayHostRow = (
  input: HostReplayInput
): Effect.Effect<Row, never, HostDriveServices> =>
  Effect.gen(function* () {
    const { cell, context } = input;
    const rowContext = rowContextOf(context, input.caseSourceHash);
    const surface = cell.surface;
    const model = cell.model;
    const host =
      surface.kind === 'host'
        ? firstTaskConfig.hosts.find(candidate => candidate.id === surface.host)
        : undefined;
    if (host === undefined || model === null) {
      return yield* Effect.die(new Error(`${cell.rowId} is not a host cell with a model`));
    }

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
    const platformBlock = hostPlatformBlock(cell, process.platform, manifest.hostPlatform);
    if (platformBlock !== null) return blockedRow(cell, rowContext, platformBlock);
    const wire = providerOf(model).wire;
    if (
      isCapturedWire(wire) &&
      bundle.present.llm.length > 0 &&
      bundle.wireCapture.llm === undefined
    ) {
      return staleRow(cell, rowContext, [
        `the bundle has no ${wireCaptureBundleFile('llm')}: a recording on the ${wire} wire replays only with the provider's own response bodies; record the row again`,
      ]);
    }
    const dashboard = bundle.dashboard;
    if (dashboard === null) {
      return staleRow(cell, rowContext, [
        `the bundle has no ${CASSETTE_FILES.dashboard}: a host recording replays only with the exchanges of both Composio origins; record the row again`,
      ]);
    }
    const freshness = checkBundle(manifest, {
      now: input.now,
      caseSourceHash: input.caseSourceHash,
      toolSchemaDigest: null,
      sdkVersion: null,
      modelAdvertisedId: model.catalogId,
      cliVersion: firstTaskConfig.cli.releaseTag,
      hostVersion: host.version,
      promptRevisionDigest: promptRevisionDigestOf(input.kase),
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
      [HOST_REPLAY_DEPENDENCIES_ARTIFACT]: HOST_REPLAY_DEPENDENCIES,
    };
    const dependencies: Row['dependencies'] = {
      model: 'replayed',
      backend: 'recorded',
      judge: bundle.present.judge.length === 0 ? 'none' : 'replayed',
    };
    const normalizer = newNormalizer();
    const replayed = yield* Effect.gen(function* () {
      const replayModels = (channel: 'llm' | 'judge') =>
        Effect.flatMap(
          stageFixtureFiles(channel, bundle[channel], bundle.wireCapture[channel]),
          fixturesDir => startReplay({ fixturesDir, normalizer })
        );
      const llm = yield* replayModels('llm');
      const judge = yield* replayModels('judge');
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
      const recorders = { backend: yield* serve('backend'), dashboard: yield* serve('dashboard') };
      const userKey = Effect.succeed(PLACEHOLDER_USER_KEY);
      const row = yield* runHostRow({
        ...input,
        drive: drivenWith(input, normalizer, { current: null }),
      }).pipe(
        Effect.provideService(
          Endpoints,
          standIns({ mode: 'replay', real: null, models: llm, recorders, userKey })
        ),
        Effect.provideService(
          JudgeEndpoints,
          standIns({ mode: 'replay', real: null, models: judge, recorders, userKey })
        )
      );
      return {
        row,
        models: { llm: yield* llm.report, judge: yield* judge.report },
        cassettes: yield* finishAll(recorders),
      };
    }).pipe(Effect.scoped, Effect.result);
    if (Result.isFailure(replayed)) {
      return {
        ...staleRow(cell, rowContext, []),
        status: 'failed',
        statusDetail: `the recording could not be replayed: ${replayed.failure.message}`,
        artifacts: recordingFacts,
        dependencies,
      };
    }
    const { row, models, cassettes } = replayed.success;
    const issues = replayIssues(bundle, {
      llm: aimockChannelReport(bundle.present.llm, models.llm),
      judge: aimockChannelReport(bundle.present.judge, models.judge),
      backend: backendChannelReport(bundle.present.backend, cassettes.backend),
      dashboard: backendChannelReport(bundle.present.dashboard ?? [], cassettes.dashboard),
    });
    const mismatch =
      issues.length === 0
        ? null
        : 'the replay did not match its recording: ' +
          issues.map(issue => `${issue.kind} ${issue.channel} turn ${issue.turn}`).join('; ');
    const graded = row.status === 'passed' || row.status === 'failed';
    const { [JUDGE_COST_ARTIFACT]: _judgeCost, ...ranArtifacts } = row.artifacts;
    // Nothing a replay recorded ran (the host or the CLI could not be installed, say): there is
    // no verdict to compare, so the row keeps its own status and block, and the recording is
    // not exercised. That is the normal path for an unusable recording, not a mismatch: every
    // recorded turn being unused is what "the cell never ran" looks like, and calling it a
    // failed replay would report an infrastructure outage as the model failing the case. The
    // batch still goes red, because `batchProblems` treats a blocked row that has a committed
    // bundle as a problem.
    if (!graded) {
      const unused = (['llm', 'judge', 'backend', 'dashboard'] as const).flatMap(channel => {
        const count = issues.filter(issue => issue.channel === channel).length;
        return count === 0 ? [] : [`${count} ${channel}`];
      });
      const statusDetail =
        unused.length === 0
          ? row.statusDetail
          : `${row.statusDetail === undefined ? '' : row.statusDetail + '; '}the recording was not exercised: ${unused.join(', ')} recorded turn(s) unused`;
      return {
        ...row,
        ...(statusDetail === undefined ? {} : { statusDetail }),
        cost: NO_COST,
        artifacts: {
          ...ranArtifacts,
          ...recordingFacts,
          [REPRODUCED_ARTIFACT]: 'false',
          replayIssues: String(issues.length),
          [UNKEYED_TOOL_RESULTS_ARTIFACT]: unkeyedToolResultsNote(normalizer.unkeyedToolResults()),
        },
        dependencies,
      };
    }
    // The tools a host offers its model are the host's own, and its prompts describe the
    // platform it runs on (Claude Code's tool text differs between macOS and Linux). The pinned
    // host version is what guards them, so a drift is noted on the row and does not make the
    // bundle stale the way a changed SDK tool schema does.
    const toolDrift = [...models.llm.toolDrift, ...models.judge.toolDrift];
    // A host's tool outcomes are not part of its turn keys (`llm/normalize.ts`): a command that
    // exited 0 live can exit 1 in a replay, so `firstAttempt` and `recovered` — which turn on
    // whether any call was troubled — are not something a host recording pins. The funnel and
    // every per-turn verdict are compared here; the SDK replays, whose whole trace comes out of
    // the recording, compare the headline too (`replay.ts`).
    const differences = verdictDifferences(bundle.verdict, {
      turns: row.turns,
      funnel: row.funnel,
    });
    const equalsLive = differences.length === 0;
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
    // A row that ran to a verdict is never blocked, and keeps the verdict it reached.
    const status: 'passed' | 'failed' =
      mismatch !== null ? 'failed' : diverged !== null ? 'failed' : row.status;
    const statusDetail =
      mismatch === null ? (diverged ?? reproducedFailure ?? row.statusDetail) : mismatch;
    return {
      ...row,
      status,
      blocked: null,
      ...(statusDetail === undefined ? {} : { statusDetail }),
      // A replay spends nothing: what the recorded answers report was spent when recording.
      cost: NO_COST,
      dependencies,
      artifacts: {
        ...ranArtifacts,
        ...recordingFacts,
        [REPRODUCED_ARTIFACT]: String(equalsLive),
        replayIssues: String(issues.length),
        [UNKEYED_TOOL_RESULTS_ARTIFACT]: unkeyedToolResultsNote(normalizer.unkeyedToolResults()),
        ...(toolDrift.length === 0 ? {} : { hostToolDrift: toolDrift.join(', ') }),
        ...wireCaptureArtifact(models),
      },
    };
  });
