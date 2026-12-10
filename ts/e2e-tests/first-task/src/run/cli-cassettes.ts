import { Effect, FileSystem, Path, Schema } from 'effect';
import { HttpClient } from 'effect/http';
import {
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
import type { Row } from '../domain';
import { cassetteSanitizer } from '../endpoints';
import type { BackendCassette, Recording } from '../fixtures/bundle';
import {
  CASSETTE_FILES,
  cassetteFromBundle,
  cassetteToBundle,
  type CassetteChannel,
} from '../fixtures/reports';

export type CliRecorders = Readonly<Record<CassetteChannel, BackendRecorder>>;
export type CliRecorderReports = Readonly<Record<CassetteChannel, RecorderReport>>;

export const recordCliCassettes = (params: {
  readonly directory: string;
  readonly rowId: string;
  readonly caseId: string;
  readonly batchId: string;
  readonly secrets: ReadonlyArray<string>;
  readonly upstream?: HttpClient.HttpClient;
}) =>
  Effect.gen(function* () {
    const path = yield* Path.Path;
    const { composioBaseUrl, composioWebUrl } = firstTaskConfig.environment;

    const start = (channel: CassetteChannel, baseUrl: string) => {
      const options: RecordOptions = {
        mode: 'record',
        origin: new URL(baseUrl).origin,
        cassettePath: path.join(params.directory, CASSETTE_FILES[channel]),
        secrets: params.secrets,
        sanitize: cassetteSanitizer,
        meta: {
          rowId: params.rowId,
          case: params.caseId,
          batchId: params.batchId,
          cli: firstTaskConfig.cli.releaseTag,
        },
      };

      return params.upstream === undefined
        ? startBackendRecorder(options)
        : recordBackend(options).pipe(
            Effect.provideService(HttpClient.HttpClient, params.upstream)
          );
    };

    return yield* Effect.all({
      backend: start('backend', composioBaseUrl),
      dashboard: start('dashboard', composioWebUrl),
    });
  });

export const finishCliCassettes = (recorders: CliRecorders) =>
  Effect.all({ backend: recorders.backend.finish(), dashboard: recorders.dashboard.finish() });

const CassetteFile = Schema.fromJsonString(Cassette);

export const readCliCassette = (directory: string, channel: CassetteChannel) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const text = yield* fs.readFileString(path.join(directory, CASSETTE_FILES[channel]));
    const cassette = yield* Schema.decodeUnknownEffect(CassetteFile)(text);

    return cassetteToBundle(collapseRepeatedReads(cassette), channel);
  }).pipe(Effect.mapError(error => error.message));

export const replayCliCassettes = (
  rowId: string,
  backend: BackendCassette,
  dashboard: BackendCassette
) =>
  Effect.gen(function* () {
    const backendCassette = yield* cassetteFromBundle(rowId, backend, 'backend');
    const dashboardCassette = yield* cassetteFromBundle(rowId, dashboard, 'dashboard');

    const serve = (cassette: Cassette) =>
      replayBackend({
        mode: 'replay',
        cassette,
        sanitize: cassetteSanitizer,
        repeatableReads: true,
      });

    return { backend: yield* serve(backendCassette), dashboard: yield* serve(dashboardCassette) };
  });

export const unansweredCliRequests = (reports: CliRecorderReports): ReadonlyArray<string> =>
  (['backend', 'dashboard'] as const).flatMap(channel => {
    const count = reports[channel].unmatched.length;

    return count === 0 ? [] : [`${count} ${channel} request(s) got no upstream answer`];
  });

export const cliRecordingVerdict = (row: Row): Recording['verdict'] => ({
  turns: row.turns,
  funnel: row.funnel,
  firstAttempt: row.firstAttempt,
  recovered: row.recovered,
});
