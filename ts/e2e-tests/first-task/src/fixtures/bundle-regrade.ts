/**
 * Regrading an accepted bundle offline: the new verdict, and the manifest that vouches for
 * it. Part of the replay-bundle format whose types, write and read side live in `bundle.ts`;
 * `bundle.ts` re-exports this module's names, so callers keep one import path.
 */
import { Effect, Schema } from 'effect';
import * as FileSystem from 'effect/FileSystem';
import * as Path from 'effect/Path';
import { assertClean, scrubJson, type ScanOptions, type UncleanError } from '../scan/index';
import { sha256 } from './digest';
import type { LiveVerdict } from './manifest';
import { Manifest } from './manifest';
import {
  BundleError,
  briefOf,
  MANIFEST_FILE,
  passed,
  toJsonText,
  toRecordedJsonText,
  VERDICT_FILE,
  type Bundle,
  type PreparedFile,
  type Recording,
  type Services,
} from './bundle';

/** What an offline regrade puts in place of a bundle's verdict. */
export interface BundleRegrade {
  /** The source hash of the case as it is graded now. */
  readonly caseSourceHash: string;
  /** The verdict the current graders give the bundle's live run. */
  readonly verdict: Recording['verdict'];
  readonly regradedAt: string;
}

/** A regraded bundle, scrubbed and scanned, not yet on disk. */
export interface PreparedRegrade {
  readonly dir: string;
  readonly rowId: string;
  readonly manifest: Manifest;
  /** `verdict.json`, then the manifest that vouches for it. */
  readonly files: ReadonlyArray<PreparedFile>;
}

/**
 * Lays out a bundle whose live run was graded again offline. `verdict.json` takes the new
 * verdict; the manifest takes the case source hash it was graded under, the verdict in
 * brief, `regradedAt` and the digest of the new `verdict.json`. The recorded model turns,
 * the cassette, the judge exchanges and the trace keep their bytes and their digests.
 * Nothing is written: `writeRegrade` does that, and `reindexBundles` then makes the index
 * vouch for the new manifest.
 */
export const prepareRegrade = (
  bundle: Bundle,
  regrade: BundleRegrade,
  options?: ScanOptions
): Effect.Effect<PreparedRegrade, BundleError | UncleanError> =>
  Effect.gen(function* () {
    const rowId = bundle.manifest.rowId;

    if (regrade.verdict.turns.length === 0) {
      return yield* new BundleError({
        kind: 'not-graded',
        rowId,
        path: VERDICT_FILE,
        message: 'a regrade with no graded turn has no verdict for a replay to reproduce',
      });
    }

    const clean = scrubJson(regrade, options);
    const verdict: LiveVerdict = {
      ...bundle.verdict,
      passed: passed(clean.verdict),
      turns: clean.verdict.turns,
      funnel: clean.verdict.funnel,
      firstAttempt: clean.verdict.firstAttempt,
      recovered: clean.verdict.recovered,
    };
    const verdictText = toRecordedJsonText(verdict);
    const {
      lastLiveVerdict: _before,
      regradedAt: _earlier,
      turns,
      files,
      ...recordedFrom
    } = bundle.manifest;
    const manifest: Manifest = {
      ...recordedFrom,
      case: { id: recordedFrom.case.id, sourceHash: clean.caseSourceHash },
      lastLiveVerdict: briefOf(verdict),
      regradedAt: clean.regradedAt,
      turns,
      files: files.map(file =>
        file.path === VERDICT_FILE
          ? {
              path: file.path,
              sha256: sha256(verdictText),
              bytes: new TextEncoder().encode(verdictText).length,
            }
          : file
      ),
    };
    const encoded = yield* Schema.encodeEffect(Manifest)(manifest).pipe(
      Effect.mapError(
        cause =>
          new BundleError({
            kind: 'malformed',
            rowId,
            path: MANIFEST_FILE,
            message: 'manifest is invalid: ' + cause.message,
            cause,
          })
      )
    );
    const prepared = [
      { path: VERDICT_FILE, text: verdictText },
      { path: MANIFEST_FILE, text: toJsonText(encoded) },
    ];

    yield* Effect.forEach(
      prepared,
      file => assertClean(file.text, { ...options, source: file.path }),
      { discard: true }
    );
    return { dir: bundle.dir, rowId, manifest, files: prepared };
  });

/** Writes a prepared regrade over the bundle it was prepared from. */
export const writeRegrade = (
  prepared: PreparedRegrade
): Effect.Effect<void, BundleError, Services> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;

    yield* Effect.forEach(
      prepared.files,
      file => fs.writeFileString(path.join(prepared.dir, file.path), file.text),
      { discard: true }
    ).pipe(
      Effect.mapError(
        cause =>
          new BundleError({
            kind: 'io',
            rowId: prepared.rowId,
            path: null,
            message: 'cannot write: ' + cause.message,
            cause,
          })
      )
    );
  });
