/**
 * Where the bundle format meets what the recorders write and what the replayers report.
 *
 * The backend recorder writes a cassette of `exchanges`; a bundle stores them as
 * `interactions`, each with a stable ID, so a replay can say which ones it served. A CLI
 * recording has a second cassette, of the dashboard, whose IDs name that channel. AIMock
 * reports turns by the IDs its recorder gave them; a bundle names a turn by file and
 * position. Both replayers list turns in file order, which is the order a bundle lists them
 * in, so the two namings are joined by position. A turn a replayer holds beyond the ones the
 * bundle names keeps the replayer's own ID, which no manifest lists.
 */
import { Effect, Schema } from 'effect';
import type { Cassette } from '../backend/recorder';
import { Exchange, type RecorderReport } from '../backend/recorder';
import type { ReplayReport as AimockReplayReport } from '../llm/aimock';
import {
  BACKEND_CASSETTE_FILE,
  BundleError,
  DASHBOARD_CASSETTE_FILE,
  type BackendCassette,
} from './bundle';
import type { ChannelReport } from './replay';

/** The channel a cassette replays: the backend, or the dashboard a CLI recording also has. */
export type CassetteChannel = 'backend' | 'dashboard';

/** The bundle file of each cassette channel. */
export const CASSETTE_FILES: Readonly<Record<CassetteChannel, string>> = {
  backend: BACKEND_CASSETTE_FILE,
  dashboard: DASHBOARD_CASSETTE_FILE,
};

/** The ID of exchange `index` of a cassette of `channel`. */
export const cassetteTurnId = (channel: CassetteChannel, index: number): string =>
  channel + '#' + String(index).padStart(3, '0');

/** The ID of exchange `index` of the backend cassette. */
export const backendTurnId = (index: number): string => cassetteTurnId('backend', index);

/** A recorded cassette in the form a bundle stores. */
export const cassetteToBundle = (
  cassette: Cassette,
  channel: CassetteChannel = 'backend'
): BackendCassette => ({
  format: cassette.format,
  origin: cassette.origin,
  recordedAt: cassette.recordedAt,
  meta: cassette.meta,
  interactions: cassette.exchanges.map((exchange, index) => ({
    id: cassetteTurnId(channel, index),
    ...exchange,
  })),
});

const StoredCassette = Schema.Struct({
  format: Schema.Number,
  origin: Schema.String,
  recordedAt: Schema.String,
  meta: Schema.Record(Schema.String, Schema.String),
  interactions: Schema.Array(Schema.Struct({ id: Schema.String, ...Exchange.fields })),
});

/** The cassette the backend replayer serves, read back out of a bundle. */
export const cassetteFromBundle = (
  rowId: string,
  stored: BackendCassette,
  channel: CassetteChannel = 'backend'
): Effect.Effect<Cassette, BundleError> =>
  Schema.decodeUnknownEffect(StoredCassette)(stored).pipe(
    Effect.map((stored): Cassette => ({
      format: stored.format,
      origin: stored.origin,
      recordedAt: stored.recordedAt,
      meta: stored.meta,
      exchanges: stored.interactions.map(({ id: _id, ...exchange }) => exchange),
    })),
    Effect.mapError(
      cause =>
        new BundleError({
          kind: 'malformed',
          rowId,
          path: CASSETTE_FILES[channel],
          message: 'the cassette is not one the backend replayer can serve: ' + cause.message,
          cause,
        })
    )
  );

/**
 * AIMock's replay report in bundle terms. `present` is the bundle's own list of the turns
 * its files hold for the channel, in file order.
 */
export const aimockChannelReport = (
  present: ReadonlyArray<string>,
  report: AimockReplayReport
): ChannelReport => {
  const named = (id: string): string => present[report.present.indexOf(id)] ?? id;

  return {
    served: report.served.map(named),
    unmatched: report.unmatched,
    loaded: report.present.map(named),
  };
};

/** The backend replayer's report in bundle terms: every interaction it did not list as unused was served. */
export const backendChannelReport = (
  present: ReadonlyArray<string>,
  report: RecorderReport
): ChannelReport => {
  const unused = new Set(report.unused.map(exchange => exchange.index));

  return {
    loaded: present,
    served: present.filter((_, index) => !unused.has(index)),
    unmatched: report.unmatched.map(
      request =>
        request.method +
        ' ' +
        request.path +
        (request.query === '' ? '' : '?' + request.query) +
        ': ' +
        request.detail
    ),
  };
};
