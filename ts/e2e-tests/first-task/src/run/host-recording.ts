/**
 * Record and replay of a host variant: a real coding agent in a clean home with the published
 * Composio setup, run as `./host-variant` runs it live.
 *
 * - **Record** puts a recorder in front of everything the variant reaches but its installs: one
 *   AIMock recorder for the host's model and one for the judge, which hold the real provider
 *   keys while the host holds AIMock's placeholder, and one cassette recorder for the Composio
 *   backend and one for the dashboard, as for a `cli-direct` variant. The CLI in the variant holds
 *   the real user key; a cassette keeps no header and scrubs the key from bodies. The
 *   recording is promoted the way every recording is: replayed first, and promoted only when
 *   the replay uses every recorded exchange once and reaches the live verdict.
 * - **Replay** installs the same pinned host and CLI (the network is reached for installs
 *   only), points the host at an AIMock replayer and the CLI at a replayer per cassette, and
 *   gives the CLI a placeholder user key. A stale, unused or unmatched turn fails the row.
 *
 * A host builds its requests from paths, dates and IDs that differ between two runs of one
 * variant, so both AIMocks are given the host normalization (`../llm/normalize`): turns are keyed
 * with those taken out, the bundle stores the answers, the trace and the verdict with the
 * variant's paths as placeholders, and a replay serves each answer with its own paths put back.
 * The runner tells the normalization the variant's paths as it creates them.
 *
 * A host bundle has the SDK layout (`../fixtures/bundle`) plus `dashboard.cassette.json` as a
 * CLI bundle has it. Its manifest names the host and CLI versions it was recorded with, and
 * each of its AIMock files names the normalization its turns were keyed with.
 */
import { Clock, Effect, FileSystem, Path, Result } from 'effect';
import type { HttpClient } from 'effect/http';
import type { ChildProcessSpawner } from 'effect/process';
import { localProxyKey } from '../process';
import { firstTaskConfig, providerOf, type Provider } from '../config';
import type { Row } from '../domain';
import { JudgeEndpoints, PLACEHOLDER_PROJECT_KEY, RECORDING_FILE } from '../endpoints';
import { type Recording } from '../fixtures/bundle';
import { checkBundle, failedCheckIds } from '../fixtures/manifest';
import { replayIssues, verdictDifferences } from '../fixtures/replay';
import { aimockChannelReport, backendChannelReport, CASSETTE_FILES } from '../fixtures/reports';
import { packageRoot } from '../hosts/home';
import { defaultHostRunOptions, runHostVariant } from '../hosts/runner';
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
import { isCapturedWire, wireCaptureBundleFile } from '../llm/wire-capture';
import { NO_COST } from '../model/pricing';
import { blockedRow, staleRow } from '../rows';
import { Endpoints, type EndpointsShape, type HostRun } from '../services';
import { readAimockFixture, readAimockWireCapture } from './aimock-recording-files';
import {
  cliRecordingVerdict,
  finishCliCassettes,
  readCliCassette,
  recordCliCassettes,
  replayCliCassettes,
  unansweredCliRequests,
  type CliRecorders,
  type CliRecorderReports,
} from './cli-cassettes';
import { PLACEHOLDER_USER_KEY } from './cli-direct-recording';
import { rowContextOf } from './context';
import { runHostRow, type HostVariantInput } from './host-variant';
import { settleRecordingWith } from './record';
import {
  hostPlatformBlock,
  loadReplayBundle,
  promptRevisionDigestOf,
  REPRODUCED_ARTIFACT,
  stageFixtureFiles,
  wireCaptureArtifact,
} from './replay';
import { JUDGE_COST_ARTIFACT } from './sdk-variant';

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
/** What driving a host reaches: the network (the installs), files and processes. */
export type HostDriveServices =
  | HttpClient.HttpClient
  | FileSystem.FileSystem
  | Path.Path
  | ChildProcessSpawner.ChildProcessSpawner;

type ModelSummaries = Readonly<Record<'llm' | 'judge', RecordingSummary | null>>;

/** A fresh host normalization: this machine's paths, and none of a variant's yet. */
const newNormalizer = (): HostNormalizer =>
  hostNormalizer({ packageRoot, home: process.env['HOME'] ?? null });

/**
 * What the host and the judge are pointed at: a model stand-in in place of the providers, the
 * cassette stand-ins in place of staging. In record mode a provider has the placeholder
 * credential only where `real` has a key for it, so a missing key blocks the variant as live.
 */
const standIns = (params: {
  readonly mode: 'record' | 'replay';
  readonly real: EndpointsShape | null;
  readonly models: AimockHandle;
  readonly recorders: CliRecorders;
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

/** Where `drivenWith` keeps the run it drove, for the caller to read afterwards. */
interface RunSlot {
  current: HostRun | null;
}

/**
 * The variant's driver, telling `normalizer` the variant's paths and keeping the run in `ran`: a
 * recording needs the trace, which the row only points at.
 */
const drivenWith = (
  input: HostVariantInput,
  normalizer: HostNormalizer,
  ran: RunSlot
): typeof runHostVariant => {
  const drive = input.drive ?? runHostVariant;

  return (variant, options) =>
    drive(variant, { ...(options ?? defaultHostRunOptions), paths: normalizer }).pipe(
      Effect.tap(run =>
        Effect.sync(() => {
          ran.current = run;
        })
      )
    );
};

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
const unacceptable = (models: ModelSummaries, reports: CliRecorderReports): string | null => {
  const upstream = [...(models.llm?.upstreamErrors ?? []), ...(models.judge?.upstreamErrors ?? [])];
  const failed = [
    ...(upstream.length === 0
      ? []
      : [`${upstream.length} upstream model failure(s) were recorded; record again`]),
    ...unansweredCliRequests(reports),
  ];

  return failed.length === 0 ? null : failed.join('; ');
};

export interface HostRecordInput extends HostVariantInput {
  /** What the cassette recorders forward through. The real `fetch`, unless a test stands in for staging. */
  readonly upstream?: HttpClient.HttpClient;
  /** Origins the model recorders forward to in place of the providers', for rehearsals and tests. */
  readonly modelUpstreams?: Readonly<Partial<Record<Provider, string>>>;
}

/**
 * Records one host row: the variant as live runs it, with every model, backend and dashboard
 * request going through a recorder, then promoted or kept as failed evidence. Never fails:
 * the outcome is on the row.
 */
export const recordHostRow = (
  input: HostRecordInput
): Effect.Effect<Row, never, Endpoints | JudgeEndpoints | HostDriveServices> =>
  Effect.gen(function* () {
    const { variant, context } = input;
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
    // this variant, and they hold the variant's paths until the bundle is assembled.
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
        ...(input.modelUpstreams !== undefined && { upstreams: input.modelUpstreams }),
      });

    const started = yield* Effect.result(
      Effect.all({
        llm: recordModels('llm'),
        judge: recordModels('judge'),
        recorders: recordCliCassettes({
          directory,
          rowId: variant.rowId,
          caseId: variant.case.id,
          batchId: context.batchId,
          secrets: Result.isSuccess(userKey) ? [userKey.success] : [],
          upstream: input.upstream,
        }),
      })
    );

    if (Result.isFailure(started)) {
      return blockedRow(variant, rowContext, {
        reason: 'environment-unreachable',
        detail: 'the recorders could not be started',
        evidence: `start: ${started.failure.message}`,
      });
    }

    const { llm, judge, recorders } = started.success;
    const ran: RunSlot = { current: null };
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
        ...(location !== null && { recordingLocation: location }),
      },
    });

    const finished = yield* Effect.result(
      Effect.all({
        llm: summaryOf('subject', llm.finish),
        judge: summaryOf('judge', judge.finish),
        cassettes: finishCliCassettes(recorders).pipe(Effect.mapError(error => error.message)),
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
        blockedRow(input.variant, rowContextOf(input.context, input.caseSourceHash), {
          reason: 'environment-unreachable',
          detail: 'no scratch directory to record into',
          evidence: error.message,
        })
      )
    )
  );

/** Reads what the recorders wrote into `directory` and assembles the recording of the variant. */
const hostRecordingOf = (params: {
  readonly input: HostVariantInput;
  readonly live: Row;
  readonly run: HostRun;
  readonly normalizer: HostNormalizer;
  readonly directory: string;
  readonly recordedAt: string;
  readonly models: ModelSummaries;
}): Effect.Effect<Recording, string, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const { input, live, normalizer, directory } = params;
    const { variant, kase, context } = input;
    const surface = variant.surface;
    const host =
      surface.kind === 'host'
        ? firstTaskConfig.hosts.find(candidate => candidate.id === surface.host)
        : undefined;

    if (host === undefined || variant.model === null) {
      return yield* Effect.fail(`${variant.rowId} is not a host variant with a model`);
    }

    return {
      meta: {
        rowId: variant.rowId,
        case: { id: variant.case.id, sourceHash: input.caseSourceHash },
        model: {
          label: variant.model.label,
          advertisedId: variant.model.catalogId,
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
      llm: yield* readAimockFixture(directory, 'llm', params.models.llm),
      judge: yield* readAimockFixture(directory, 'judge', params.models.judge),
      wireCapture: {
        ...(yield* readAimockWireCapture('llm', params.models.llm)),
        ...(yield* readAimockWireCapture('judge', params.models.judge)),
      },
      backend: yield* readCliCassette(directory, 'backend'),
      dashboard: yield* readCliCassette(directory, 'dashboard'),
      // What the host ran and printed names the variant's paths; the bundle holds placeholders.
      trace: mapStrings(params.run.trace, normalizer.portable),
      verdict: mapStrings(cliRecordingVerdict(live), normalizer.portable),
    };
  });

export interface HostReplayInput extends HostVariantInput {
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
    const { variant, context } = input;
    const rowContext = rowContextOf(context, input.caseSourceHash);
    const surface = variant.surface;
    const model = variant.model;
    const host =
      surface.kind === 'host'
        ? firstTaskConfig.hosts.find(candidate => candidate.id === surface.host)
        : undefined;

    if (host === undefined || model === null) {
      return yield* Effect.die(new Error(`${variant.rowId} is not a host variant with a model`));
    }

    const loaded = yield* Effect.result(
      loadReplayBundle(context.fixturesRoot, variant, rowContext)
    );

    if (Result.isFailure(loaded)) return loaded.failure;

    const bundle = loaded.success;
    const { manifest } = bundle;
    const platformBlock = hostPlatformBlock(variant, process.platform, manifest.hostPlatform);

    if (platformBlock !== null) return blockedRow(variant, rowContext, platformBlock);

    const wire = providerOf(model).wire;

    if (
      isCapturedWire(wire) &&
      bundle.present.llm.length > 0 &&
      bundle.wireCapture.llm === undefined
    ) {
      return staleRow(variant, rowContext, [
        `the bundle has no ${wireCaptureBundleFile('llm')}: a recording on the ${wire} wire replays only with the provider's own response bodies; record the row again`,
      ]);
    }

    const dashboard = bundle.dashboard;

    if (dashboard === null) {
      return staleRow(variant, rowContext, [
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
        variant,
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
      const recorders = yield* replayCliCassettes(variant.rowId, bundle.backend, dashboard);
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
        cassettes: yield* finishCliCassettes(recorders),
      };
    }).pipe(Effect.scoped, Effect.result);

    if (Result.isFailure(replayed)) {
      return {
        ...staleRow(variant, rowContext, []),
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
    // recorded turn being unused is what "the variant never ran" looks like, and calling it a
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
        ...(statusDetail !== undefined && { statusDetail }),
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
      mismatch !== null || diverged !== null ? 'failed' : row.status;
    const statusDetail =
      mismatch === null ? (diverged ?? reproducedFailure ?? row.statusDetail) : mismatch;

    return {
      ...row,
      status,
      blocked: null,
      ...(statusDetail !== undefined && { statusDetail }),
      // A replay spends nothing: what the recorded answers report was spent when recording.
      cost: NO_COST,
      dependencies,
      artifacts: {
        ...ranArtifacts,
        ...recordingFacts,
        [REPRODUCED_ARTIFACT]: String(equalsLive),
        replayIssues: String(issues.length),
        [UNKEYED_TOOL_RESULTS_ARTIFACT]: unkeyedToolResultsNote(normalizer.unkeyedToolResults()),
        ...(toolDrift.length !== 0 && { hostToolDrift: toolDrift.join(', ') }),
        ...wireCaptureArtifact(models),
      },
    };
  });
