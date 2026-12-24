import { Effect, FileSystem, Option, Schema } from 'effect';
import { Digest } from 'effect/crypto';

/** Reads a file as text; fails when it does not exist (see `readOptionalFile`). */
export const readFile = (path: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;

    return yield* fs.readFileString(path);
  });

export const readOptionalFile = (path: string) =>
  readFile(path).pipe(
    Effect.map(Option.some),
    Effect.catchReason('PlatformError', 'NotFound', () => Effect.succeedNone)
  );

export const writeFile = (path: string, contents: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;

    yield* fs.writeFileString(path, contents);
  });

export const appendFile = (path: string, text: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;

    yield* fs.writeFileString(path, text, { flag: 'a' });
  });

export const parseJson = <S extends Schema.Top>(schema: S, contents: string) =>
  Schema.decodeUnknownEffect(Schema.fromJsonString(schema))(contents);

export const readJson = <S extends Schema.Top>(schema: S, path: string) =>
  readFile(path).pipe(Effect.flatMap(contents => parseJson(schema, contents)));

export const sameJson = (left: unknown, right: unknown) =>
  JSON.stringify(left) === JSON.stringify(right);

export const formatJson = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

export const writeJson = (path: string, value: unknown) => writeFile(path, formatJson(value));

export const sha256Hex = (bytes: Uint8Array | string) =>
  Effect.gen(function* () {
    const digest = yield* Digest.Digest;

    return yield* digest.digestHex(
      Digest.sha256,
      typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes
    );
  });
