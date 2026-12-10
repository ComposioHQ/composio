/**
 * `index.json`: the list of accepted bundles, rebuilt from what is on disk and checked
 * against it. Part of the replay-bundle format whose types, write and read side live in
 * `bundle.ts`; `bundle.ts` re-exports this module's names, so callers keep one import path.
 */
import { Effect, Schema } from 'effect';
import * as FileSystem from 'effect/FileSystem';
import * as Path from 'effect/Path';
import { firstTaskConfig } from '../config';
import { surfaceKey } from '../plan';
import { sha256 } from './digest';
import { Manifest } from './manifest';
import {
  BundleError,
  changingFixtures,
  MANIFEST_FILE,
  ROW_ID,
  toJsonText,
  type Services,
} from './bundle';

export const INDEX_FILE = 'index.json';

export const FixtureIndex = Schema.Struct({
  format: Schema.Number,
  bundles: Schema.Array(
    Schema.Struct({
      rowId: Schema.String,
      caseId: Schema.String,
      caseSourceHash: Schema.String,
      surface: Schema.String,
      model: Schema.NullOr(Schema.String),
      recordedAt: Schema.String,
      /** Digest of `manifest.json`, which in turn holds the digest of every other file. */
      manifestSha256: Schema.String,
      files: Schema.Number,
    })
  ),
});
export type FixtureIndex = typeof FixtureIndex.Type;

/** Orders strings by UTF-16 code units, as `<` does, independent of locale. */
const compareCodeUnits = (a: string, b: string): number => {
  if (a < b) return -1;

  return a > b ? 1 : 0;
};

const indexError = (path: string, message: string, cause?: unknown): BundleError =>
  new BundleError({ kind: 'io', rowId: '', path, message, cause });

const entryOf = (manifest: Manifest, text: string): FixtureIndex['bundles'][number] => ({
  rowId: manifest.rowId,
  caseId: manifest.case.id,
  caseSourceHash: manifest.case.sourceHash,
  surface: surfaceKey(manifest.surface),
  model: manifest.model?.label ?? null,
  recordedAt: manifest.recordedAt,
  manifestSha256: sha256(text),
  files: manifest.files.length,
});

/** The index entries of the bundles that are on disk now, ordered by row ID. */
const scanBundles = (root: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;

    if (!(yield* fs.exists(root))) return [];

    const names = (yield* fs.readDirectory(root)).sort();
    const entries = yield* Effect.forEach(names, name =>
      Effect.gen(function* () {
        const manifestPath = path.join(root, name, MANIFEST_FILE);

        if (!ROW_ID.test(name)) return [];

        if ((yield* fs.stat(path.join(root, name))).type !== 'Directory') return [];

        if (!(yield* fs.exists(manifestPath))) return [];

        const text = yield* fs.readFileString(manifestPath);
        const manifest = yield* Schema.decodeUnknownEffect(Schema.fromJsonString(Manifest))(
          text
        ).pipe(
          Effect.mapError(
            cause =>
              new BundleError({
                kind: 'malformed',
                rowId: name,
                path: MANIFEST_FILE,
                message: name + '/' + MANIFEST_FILE + ' is malformed: ' + cause.message,
                cause,
              })
          )
        );

        return [entryOf(manifest, text)];
      })
    );

    return entries.flat();
  }).pipe(
    Effect.catchTag('PlatformError', cause =>
      Effect.fail(indexError(root, 'cannot list bundles: ' + cause.message, cause))
    )
  );

/** Reads `index.json`. A fixtures directory without one has an empty index. */
export const readIndex = (root: string): Effect.Effect<FixtureIndex, BundleError, Services> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const file = path.join(root, INDEX_FILE);
    const read = Effect.gen(function* () {
      if (!(yield* fs.exists(file))) return null;

      return yield* fs.readFileString(file);
    }).pipe(
      Effect.mapError(cause => indexError(INDEX_FILE, 'cannot read: ' + cause.message, cause))
    );
    const text = yield* read;

    if (text === null) return { format: firstTaskConfig.recording.format, bundles: [] };

    return yield* Schema.decodeUnknownEffect(Schema.fromJsonString(FixtureIndex))(text).pipe(
      Effect.mapError(cause =>
        indexError(INDEX_FILE, INDEX_FILE + ' is malformed: ' + cause.message, cause)
      )
    );
  });

/**
 * Replaces `index.json` in one step: the new index is written beside it and renamed over it,
 * so a reader finds the earlier index or the new one, never part of either.
 */
const writeIndex = (root: string, index: FixtureIndex) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const file = path.join(root, INDEX_FILE);
    // Named after the process, so two processes never write the same staged file.
    const staged = file + '.' + process.pid + '.writing';

    yield* fs.makeDirectory(root, { recursive: true });
    yield* fs.writeFileString(staged, toJsonText(index)).pipe(
      Effect.andThen(fs.rename(staged, file)),
      Effect.onError(() => Effect.ignore(fs.remove(staged, { force: true })))
    );
  }).pipe(
    Effect.mapError(cause => indexError(INDEX_FILE, 'cannot write: ' + cause.message, cause))
  );

/** Update just the verified entry. The caller holds the bundle replacement lock. */
export const indexPromotedBundle = (root: string, manifest: Manifest, text: string) =>
  Effect.gen(function* () {
    const current = yield* readIndex(root);
    const accepted = entryOf(manifest, text);
    const bundles = [
      ...current.bundles.filter(entry => entry.rowId !== accepted.rowId),
      accepted,
    ].sort((a, b) => compareCodeUnits(a.rowId, b.rowId));

    yield* writeIndex(root, { format: firstTaskConfig.recording.format, bundles });
  });

/**
 * Rewrites `index.json` from the bundles on disk. The result depends on nothing else. Within
 * one process a rebuild scans and writes before the next one scans, so the rebuild that
 * follows the last bundle written lists every bundle.
 */
export const rebuildIndex = (root: string): Effect.Effect<FixtureIndex, BundleError, Services> =>
  Effect.gen(function* () {
    const index: FixtureIndex = {
      format: firstTaskConfig.recording.format,
      bundles: yield* scanBundles(root),
    };

    yield* writeIndex(root, index);
    return index;
  }).pipe(changingFixtures.withPermits(1));

export interface IndexCheck {
  /** Indexed and not on disk: restore these from the committed bundle set. */
  readonly missing: ReadonlyArray<string>;
  /** On disk and not indexed: a bundle was added without `rebuildIndex`. */
  readonly unindexed: ReadonlyArray<string>;
  /** On disk with a manifest other than the indexed one. */
  readonly changed: ReadonlyArray<string>;
}

/**
 * Compares `index.json` with the bundles on disk. After a cache eviction or a partial
 * checkout, `missing` names exactly the bundles to restore from the committed set.
 */
export const checkIndex = (root: string): Effect.Effect<IndexCheck, BundleError, Services> =>
  Effect.gen(function* () {
    const index = yield* readIndex(root);
    const onDisk = new Map((yield* scanBundles(root)).map(entry => [entry.rowId, entry]));
    const indexed = new Map(index.bundles.map(entry => [entry.rowId, entry]));

    return {
      missing: [...indexed.keys()].filter(rowId => !onDisk.has(rowId)),
      unindexed: [...onDisk.keys()].filter(rowId => !indexed.has(rowId)),
      changed: [...indexed.values()].flatMap(entry => {
        const present = onDisk.get(entry.rowId);

        return present !== undefined && present.manifestSha256 !== entry.manifestSha256
          ? [entry.rowId]
          : [];
      }),
    };
  });

/**
 * `ok`: indexed, on disk, and the manifest is the indexed one. `absent`: neither indexed nor
 * on disk, so the row was never recorded. `missing`: indexed and not on disk. `unindexed`:
 * on disk and not indexed. `changed`: the manifest is not the one the index holds.
 */
export type IndexState = 'ok' | 'absent' | 'missing' | 'unindexed' | 'changed';

type IndexedManifest =
  { readonly state: 'ok'; readonly text: string } | { readonly state: Exclude<IndexState, 'ok'> };

/** Returns the manifest bytes only after verifying their digest against the index. */
export const indexedManifestOf = (
  root: string,
  rowId: string
): Effect.Effect<IndexedManifest, BundleError, Services> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;

    if (!ROW_ID.test(rowId)) {
      return yield* new BundleError({
        kind: 'invalid-name',
        rowId,
        path: null,
        message: 'not a row ID',
      });
    }

    const indexed = (yield* readIndex(root)).bundles.find(entry => entry.rowId === rowId);
    const manifestPath = path.join(root, rowId, MANIFEST_FILE);
    const text = yield* Effect.gen(function* () {
      if (!(yield* fs.exists(manifestPath))) return null;

      return yield* fs.readFileString(manifestPath);
    }).pipe(
      Effect.mapError(
        cause =>
          new BundleError({
            kind: 'io',
            rowId,
            path: MANIFEST_FILE,
            message: 'cannot read: ' + cause.message,
            cause,
          })
      )
    );

    if (text === null) return { state: indexed === undefined ? 'absent' : 'missing' };

    if (indexed === undefined) return { state: 'unindexed' };

    return indexed.manifestSha256 === sha256(text) ? { state: 'ok', text } : { state: 'changed' };
  });

/** Where one row stands between `index.json` and the bundles on disk. */
export const indexStateOf = (root: string, rowId: string) =>
  indexedManifestOf(root, rowId).pipe(Effect.map(manifest => manifest.state));

/**
 * Brings the index entries of the given rows up to date with their manifests on disk. Only
 * rows the index already lists are touched: a bundle that was never promoted stays out, and
 * every other entry keeps the manifest digest it had.
 */
export const reindexBundles = (
  root: string,
  rowIds: ReadonlyArray<string>
): Effect.Effect<FixtureIndex, BundleError, Services> =>
  Effect.gen(function* () {
    const current = yield* readIndex(root);
    const onDisk = new Map((yield* scanBundles(root)).map(entry => [entry.rowId, entry]));
    const index: FixtureIndex = {
      format: current.format,
      bundles: current.bundles.map(entry =>
        rowIds.includes(entry.rowId) ? (onDisk.get(entry.rowId) ?? entry) : entry
      ),
    };

    yield* writeIndex(root, index);
    return index;
  }).pipe(changingFixtures.withPermits(1));
