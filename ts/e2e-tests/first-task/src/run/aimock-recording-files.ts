import { Effect, FileSystem, Path, Schema } from 'effect';
import { RECORDING_FILE } from '../endpoints';
import type { AimockFixtureFile, WireCaptures } from '../fixtures/bundle';
import type { RecordingSummary } from '../llm/aimock';
import { WireCapture } from '../llm/wire-capture';

type Channel = 'llm' | 'judge';

const FixtureFile = Schema.fromJsonString(
  Schema.StructWithRest(Schema.Struct({ fixtures: Schema.Array(Schema.Unknown) }), [
    Schema.Record(Schema.String, Schema.Unknown),
  ])
);
const WireCaptureFile = Schema.fromJsonString(WireCapture);

export const readAimockFixture = (
  directory: string,
  channel: Channel,
  summary: RecordingSummary | null
): Effect.Effect<Record<string, AimockFixtureFile>, string, FileSystem.FileSystem | Path.Path> =>
  summary === null
    ? Effect.succeed({})
    : Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const text = yield* fs.readFileString(path.join(directory, channel, RECORDING_FILE));
        const file = yield* Schema.decodeUnknownEffect(FixtureFile)(text);

        return { [RECORDING_FILE]: file };
      }).pipe(Effect.mapError(error => error.message));

export const readAimockWireCapture = (
  channel: Channel,
  summary: RecordingSummary | null
): Effect.Effect<WireCaptures, string, FileSystem.FileSystem> => {
  const capture = summary?.wireCapture ?? null;

  return capture === null
    ? Effect.succeed({})
    : Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const text = yield* fs.readFileString(capture.file);
        const wire = yield* Schema.decodeUnknownEffect(WireCaptureFile)(text);

        return { [channel]: wire };
      }).pipe(Effect.mapError(error => error.message));
};
