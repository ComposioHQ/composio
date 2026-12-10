/**
 * What a bundle and the index are held to when something goes wrong around them: a manifest
 * that names a fixture file outside its channel, a replacement that is cut off half-way, and
 * promotions that finish in another order than they started.
 */
import * as BunFileSystem from '@effect/platform-bun/BunFileSystem';
import * as BunPath from '@effect/platform-bun/BunPath';
import { describe, expect, test } from 'bun:test';
import { Deferred, Effect, Fiber, Layer, PlatformError } from 'effect';
import * as FileSystem from 'effect/FileSystem';
import * as Path from 'effect/Path';
import { createHash } from 'node:crypto';
import {
  checkIndex,
  INDEX_FILE,
  MANIFEST_FILE,
  promoteRecording,
  readBundle,
  readIndex,
  writeBundle,
  type Recording,
} from '../src/fixtures/bundle';
import { stageFixtureFiles } from '../src/run/replay';
import type { ScanOptions } from '../src/scan/index';

const platform = Layer.mergeAll(BunFileSystem.layer, BunPath.layer);
const BARE: ScanOptions = { credentials: [], home: null };
const ROW_ID = 'hn-research__staging__sdk-typescript__haiku-5.5__t1';

const recording = (rowId: string, answer = 'Story 8863'): Recording => ({
  meta: {
    rowId,
    case: { id: 'hn-research', sourceHash: 'sha256:case-1' },
    model: { label: 'haiku-5.5', advertisedId: 'claude-haiku-5-5', observedId: 'claude-haiku-5-5' },
    surface: { kind: 'sdk', entryPoint: 'typescript' },
    versions: { sdk: '0.33.0', cli: null, host: null, plugin: null },
    toolSchemaDigest: 'sha256:tools-1',
    promptRevisionDigest: 'sha256:rubric-1',
    recordedAt: '2026-12-01T09:00:00.000Z',
    provenance: { batchId: 'batch-live-1', repoSha: 'fd90a9f0f' },
  },
  llm: {
    'turns.json': {
      fixtures: [{ match: { turnIndex: 0 }, response: { content: answer } }],
    },
  },
  backend: {
    interactions: [
      {
        id: 'b0',
        request: { method: 'POST', path: '/api/v3/tool_router/session' },
        response: { status: 201 },
      },
    ],
  },
  judge: {},
  trace: {
    events: [
      { type: 'user', turn: 1, text: 'Find the story' },
      { type: 'final', turn: 1, text: answer, ended: 'answered' },
    ],
  },
  verdict: {
    turns: [
      {
        turn: 1,
        passed: true,
        checks: [{ id: 'grounded-answer', passed: true, evidence: 'cites story 8863' }],
        firstFailedOperation: null,
      },
    ],
    funnel: {
      setup: true,
      discovery: true,
      correctTool: true,
      execution: true,
      groundedAnswer: true,
    },
    firstAttempt: true,
    recovered: false,
  },
});

const inTempDir = <A, E>(
  use: (dir: string) => Effect.Effect<A, E, FileSystem.FileSystem | Path.Path>,
  fileSystem: Layer.Layer<FileSystem.FileSystem> = BunFileSystem.layer
): Promise<A> =>
  Effect.runPromise(
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const here = yield* path.fromFileUrl(new URL('.', import.meta.url));
      const parent = path.join(here, '..', '.cache', 'test-tmp');

      yield* fs.makeDirectory(parent, { recursive: true });
      const dir = yield* fs.makeTempDirectoryScoped({ directory: parent, prefix: 'integrity-' });

      return yield* use(dir).pipe(Effect.provide(Layer.mergeAll(fileSystem, BunPath.layer)));
    }).pipe(Effect.scoped, Effect.provide(platform))
  );

/** The real file system, except where `override` answers for a write of a string. */
const fileSystemWith = (
  override: (
    file: string,
    write: Effect.Effect<void, PlatformError.PlatformError>
  ) => Effect.Effect<void, PlatformError.PlatformError>
): Layer.Layer<FileSystem.FileSystem> =>
  Layer.effect(
    FileSystem.FileSystem,
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;

      const writeFileString: FileSystem.FileSystem['writeFileString'] = (file, data, options) =>
        override(file, fs.writeFileString(file, data, options));

      return { ...fs, writeFileString };
    })
  ).pipe(Layer.provide(BunFileSystem.layer));

const diskFull = (file: string) =>
  Effect.fail(
    PlatformError.systemError({
      _tag: 'Unknown',
      module: 'FileSystem',
      method: 'writeFileString',
      pathOrDescriptor: file,
      description: 'no space left on device',
    })
  );

describe('fixture file names on read', () => {
  test('a manifest that lists a channel file outside the bundle fails the read', async () => {
    const error = await inTempDir(dir =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const written = yield* writeBundle(dir, recording(ROW_ID), BARE);
        // A fixture file beside the bundle, with a digest the edited manifest vouches for.
        const text = JSON.stringify({ fixtures: [{ match: {}, response: { content: 'other' } }] });

        yield* fs.writeFileString(path.join(dir, 'outside.json'), text);
        const file = path.join(written.dir, MANIFEST_FILE);
        const manifest = JSON.parse(yield* fs.readFileString(file));

        manifest.files.push({
          path: 'llm/../../outside.json',
          sha256: createHash('sha256').update(text).digest('hex'),
          bytes: new TextEncoder().encode(text).length,
        });
        yield* fs.writeFileString(file, JSON.stringify(manifest, null, 2) + '\n');
        return yield* Effect.flip(readBundle(dir, ROW_ID));
      })
    );

    expect(error).toMatchObject({ kind: 'invalid-name', path: 'llm/../../outside.json' });
  });

  test('a channel file in a subdirectory is not a fixture file name either', async () => {
    const error = await inTempDir(dir =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const written = yield* writeBundle(dir, recording(ROW_ID), BARE);
        const text = JSON.stringify({ fixtures: [] });

        yield* fs.makeDirectory(path.join(written.dir, 'judge', 'nested'), { recursive: true });
        yield* fs.writeFileString(path.join(written.dir, 'judge', 'nested', 'turns.json'), text);
        const file = path.join(written.dir, MANIFEST_FILE);
        const manifest = JSON.parse(yield* fs.readFileString(file));

        manifest.files.push({
          path: 'judge/nested/turns.json',
          sha256: createHash('sha256').update(text).digest('hex'),
          bytes: new TextEncoder().encode(text).length,
        });
        yield* fs.writeFileString(file, JSON.stringify(manifest, null, 2) + '\n');
        return yield* Effect.flip(readBundle(dir, ROW_ID));
      })
    );

    expect(error).toMatchObject({ kind: 'invalid-name', path: 'judge/nested/turns.json' });
  });

  test('staging refuses a name that would leave the staging directory', async () => {
    const result = await inTempDir(dir =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        // The staging directory is a sibling of this one under the system temporary directory.
        const probe = yield* fs.makeTempDirectoryScoped({ prefix: 'first-task-replay-llm-' });
        const escaped = path.join(
          path.dirname(probe),
          'first-task-escaped-' + path.basename(dir) + '.json'
        );
        const error = yield* Effect.flip(
          stageFixtureFiles('llm', { ['../' + path.basename(escaped)]: { fixtures: [] } })
        );
        const wrote = yield* fs.exists(escaped);

        yield* fs.remove(escaped, { force: true });
        const staged = yield* stageFixtureFiles('judge', { 'turns.json': { fixtures: [] } });

        return { error, wrote, kept: yield* fs.readDirectory(staged) };
      }).pipe(Effect.scoped)
    );

    expect(result.wrote).toBe(false);
    expect(result.error).toMatchObject({ kind: 'invalid-name' });
    expect(result.kept).toEqual(['turns.json']);
  });
});

describe('replacing a bundle', () => {
  test('a write that fails half-way leaves the earlier bundle readable', async () => {
    let armed = false;
    const failing = fileSystemWith((file, write) =>
      armed && file.endsWith('trace.json') ? diskFull(file) : write
    );
    const result = await inTempDir(
      dir =>
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const first = yield* promoteRecording(dir, recording(ROW_ID), BARE);

          armed = true;
          const error = yield* Effect.flip(
            promoteRecording(dir, recording(ROW_ID, 'Story 1'), BARE)
          );

          armed = false;
          const kept = yield* Effect.result(readBundle(dir, ROW_ID));
          const left = (yield* fs.readDirectory(dir)).sort();
          const retried = yield* promoteRecording(dir, recording(ROW_ID, 'Story 1'), BARE);

          return {
            first,
            error,
            kept,
            left,
            index: yield* checkIndex(dir),
            retried: yield* readBundle(dir, ROW_ID),
            retriedManifest: retried.manifest,
            after: (yield* fs.readDirectory(dir)).sort(),
          };
        }),
      failing
    );

    expect(result.error).toMatchObject({ kind: 'io' });
    // The bundle the index vouches for is still the one on disk, whole.
    expect(result.kept._tag).toBe('Success');

    if (result.kept._tag === 'Success') {
      expect(result.kept.success.manifest).toEqual(result.first.manifest);
      expect(JSON.stringify(result.kept.success.llm)).toContain('Story 8863');
    }

    expect(result.left).toEqual([ROW_ID, INDEX_FILE].sort());
    // The same write, repeated once the disk takes it, replaces the bundle.
    expect(JSON.stringify(result.retried.llm)).toContain('Story 1');
    expect(result.retried.manifest).toEqual(result.retriedManifest);
    expect(result.index).toEqual({ missing: [], unindexed: [], changed: [] });
    expect(result.after).toEqual([ROW_ID, INDEX_FILE].sort());
  });

  test('a failed index write rolls back the replacement and keeps the last accepted bundle', async () => {
    let armed = false;
    const failing = fileSystemWith((file, write) =>
      armed && file.includes(INDEX_FILE) ? diskFull(file) : write
    );

    await inTempDir(
      dir =>
        Effect.gen(function* () {
          const first = yield* promoteRecording(dir, recording(ROW_ID), BARE);
          const indexed = yield* readIndex(dir);

          armed = true;
          const error = yield* Effect.flip(
            promoteRecording(dir, recording(ROW_ID, 'Story 1'), BARE)
          );

          expect(error.message).toContain(INDEX_FILE);
          expect((yield* readBundle(dir, ROW_ID)).manifest).toEqual(first.manifest);
          expect(yield* readIndex(dir)).toEqual(indexed);
          expect(yield* checkIndex(dir)).toEqual({ missing: [], unindexed: [], changed: [] });
        }),
      failing
    );
  });

  test('a bundle set aside by a replacement that never finished is put back by the next write', async () => {
    let armed = false;
    const failing = fileSystemWith((file, write) =>
      armed && file.endsWith('trace.json') ? diskFull(file) : write
    );
    const result = await inTempDir(
      dir =>
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const path = yield* Path.Path;
          const first = yield* writeBundle(dir, recording(ROW_ID), BARE);

          // What a process leaves when it stops between setting the earlier bundle aside and
          // moving the new one in.
          yield* fs.rename(first.dir, path.join(dir, '.' + ROW_ID + '.previous'));
          const gone = yield* Effect.flip(readBundle(dir, ROW_ID));

          // The next write fails too, and still leaves the earlier bundle where it belongs.
          armed = true;
          const error = yield* Effect.flip(writeBundle(dir, recording(ROW_ID, 'Story 1'), BARE));

          armed = false;
          return {
            first,
            gone,
            error,
            bundle: yield* readBundle(dir, ROW_ID),
            entries: yield* fs.readDirectory(dir),
          };
        }),
      failing
    );

    expect(result.gone.kind).toBe('not-found');
    expect(result.error).toMatchObject({ kind: 'io' });
    expect(result.bundle.manifest).toEqual(result.first.manifest);
    expect(JSON.stringify(result.bundle.llm)).toContain('Story 8863');
    expect(result.entries).toEqual([ROW_ID]);
  });
});

describe('promotions that overlap', () => {
  test('an index write that started earlier does not drop a bundle promoted meanwhile', async () => {
    const second = ROW_ID.replace('__t1', '__t2');
    const result = await Effect.runPromise(
      Effect.gen(function* () {
        const started = yield* Deferred.make<void>();
        const release = yield* Deferred.make<void>();

        let held = false;
        // The first write of the index stops just before it reaches the disk.
        const slowIndex = fileSystemWith((file, write) => {
          if (held || !file.includes(INDEX_FILE)) return write;

          held = true;
          return Deferred.succeed(started, undefined).pipe(
            Effect.andThen(Deferred.await(release)),
            Effect.andThen(write)
          );
        });

        return yield* Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const path = yield* Path.Path;
          const here = yield* path.fromFileUrl(new URL('.', import.meta.url));
          const parent = path.join(here, '..', '.cache', 'test-tmp');

          yield* fs.makeDirectory(parent, { recursive: true });
          const dir = yield* fs.makeTempDirectoryScoped({ directory: parent, prefix: 'overlap-' });
          const one = yield* Effect.forkChild(promoteRecording(dir, recording(ROW_ID), BARE));

          yield* Deferred.await(started);
          const two = yield* Effect.forkChild(promoteRecording(dir, recording(second), BARE));

          // Long enough for the second promotion to finish when nothing makes it wait.
          yield* Effect.sleep('300 millis');
          yield* Deferred.succeed(release, undefined);
          yield* Fiber.join(one);
          yield* Fiber.join(two);
          return {
            index: yield* readIndex(dir),
            check: yield* checkIndex(dir),
            entries: (yield* fs.readDirectory(dir)).sort(),
          };
        }).pipe(Effect.provide(Layer.mergeAll(slowIndex, BunPath.layer)));
      }).pipe(Effect.scoped)
    );

    expect(result.index.bundles.map(entry => entry.rowId)).toEqual([ROW_ID, second]);
    expect(result.check).toEqual({ missing: [], unindexed: [], changed: [] });
    expect(result.entries).toEqual([ROW_ID, second, INDEX_FILE].sort());
  });
});
