/**
 * The replay bundle: one directory per recorded variant.
 *
 *   <fixtures>/<rowId>/manifest.json           what it was recorded from, and file digests
 *   <fixtures>/<rowId>/llm/*.json              AIMock fixture files for the subject's model
 *   <fixtures>/<rowId>/llm.wire.json           the provider's own response bodies, on a wire
 *                                              AIMock's fixtures do not keep whole (also
 *                                              judge.wire.json); absent on every other wire
 *   <fixtures>/<rowId>/backend.cassette.json   the Composio backend exchanges
 *   <fixtures>/<rowId>/dashboard.cassette.json the Composio dashboard exchanges of a CLI
 *                                              recording (`composio execute` goes through
 *                                              the dashboard); absent from every other bundle
 *   <fixtures>/<rowId>/judge/*.json            AIMock fixture files for the judge
 *   <fixtures>/<rowId>/trace.json              the sanitized live trace
 *   <fixtures>/<rowId>/verdict.json            the last LIVE verdict
 *   <fixtures>/index.json                      the list of accepted bundles
 *
 * A graded live recording becomes a bundle whether the model passed or failed the case: the
 * manifest and `verdict.json` keep the live verdict, and a replay has to arrive at the same
 * one. A recording that cannot be accepted (the run was not graded, the recorders were
 * incomplete, or a replay of it differs) is kept as evidence under
 * `results/<batch>/failed-evidence/<rowId>/`, with `evidence.json` in place of the manifest,
 * and `readBundle` refuses to read it.
 */
import type { Result } from 'effect';
import { Data, Effect, Schema, Semaphore } from 'effect';
import * as FileSystem from 'effect/FileSystem';
import * as Path from 'effect/Path';
import { firstTaskConfig } from '../config';
import { Trace, type Funnel, type TurnVerdict } from '../domain';
import { surfaceKey } from '../plan';
import { assertClean, scrubJson, type ScanOptions, type UncleanError } from '../scan/index';
import { WireCapture, wireCaptureBundleFile } from '../llm/wire-capture';
import { sha256 } from './digest';
import { failedCheckIds, LiveVerdict, Manifest, type FileDigest } from './manifest';
import type { ReplayExpectation } from './replay';
// The index half of the format reads this module's types; the binding is used inside effects.
import { indexedManifestOf, indexPromotedBundle, type IndexState } from './bundle-index';

/** An AIMock fixture file. Only the list of fixtures is interpreted here. */
export interface AimockFixtureFile {
  readonly fixtures: ReadonlyArray<unknown>;
  readonly [key: string]: unknown;
}

/** The backend cassette. Every interaction carries the ID the backend replayer reports. */
export interface BackendCassette {
  readonly interactions: ReadonlyArray<{ readonly id: string; readonly [key: string]: unknown }>;
  readonly [key: string]: unknown;
}

export const BACKEND_CASSETTE_FILE = 'backend.cassette.json';
export const DASHBOARD_CASSETTE_FILE = 'dashboard.cassette.json';

/** The wire capture of each model channel that has one. */
export type WireCaptures = Readonly<Partial<Record<'llm' | 'judge', WireCapture>>>;

const AIMOCK_CHANNELS = ['llm', 'judge'] as const;

/** Orders strings by UTF-16 code units, as `<` does, independent of locale. */
const compareCodeUnits = (a: string, b: string): number => {
  if (a < b) return -1;

  return a > b ? 1 : 0;
};

const AimockFixtureFileView = Schema.Struct({ fixtures: Schema.Array(Schema.Unknown) });
const BackendCassetteView = Schema.Struct({
  interactions: Schema.Array(Schema.Struct({ id: Schema.String })),
});

/** What a recorder hands over for one variant. */
export interface Recording {
  readonly meta: Omit<Manifest, 'format' | 'lastLiveVerdict' | 'turns' | 'files' | 'provenance'> & {
    readonly provenance: { readonly batchId: string; readonly repoSha: string };
  };
  /** File name (`turns.json`) to AIMock fixture file. */
  readonly llm: Readonly<Record<string, AimockFixtureFile>>;
  readonly backend: BackendCassette;
  /** The dashboard cassette of a CLI recording. Absent from every other recording. */
  readonly dashboard?: BackendCassette;
  readonly judge: Readonly<Record<string, AimockFixtureFile>>;
  /** What the recorders captured of the provider's bodies. Absent when they captured none. */
  readonly wireCapture?: WireCaptures;
  readonly trace: Trace;
  readonly verdict: {
    readonly turns: ReadonlyArray<TurnVerdict>;
    readonly funnel: Funnel;
    readonly firstAttempt: boolean;
    readonly recovered: boolean;
  };
}

/** A bundle as read back from disk, with every file checked against the manifest. */
export interface Bundle {
  readonly dir: string;
  readonly manifest: Manifest;
  readonly llm: Readonly<Record<string, AimockFixtureFile>>;
  readonly backend: BackendCassette;
  /** The dashboard cassette the manifest lists; null for a bundle recorded without one. */
  readonly dashboard: BackendCassette | null;
  readonly judge: Readonly<Record<string, AimockFixtureFile>>;
  /** The wire captures the manifest lists. Empty for a bundle recorded without one. */
  readonly wireCapture: WireCaptures;
  readonly trace: Trace;
  readonly verdict: LiveVerdict;
  /** The turn IDs the files hold, to compare with `manifest.turns`. */
  readonly present: ReplayExpectation['present'];
}

export class BundleError extends Data.TaggedError('first-task/BundleError')<{
  readonly kind:
    | 'not-found'
    | 'malformed'
    | 'corrupt'
    | 'not-graded'
    | 'failed-evidence'
    | 'invalid-name'
    | 'io';
  readonly rowId: string;
  /** The file at fault, relative to the bundle directory. */
  readonly path: string | null;
  readonly message: string;
  readonly cause?: unknown;
}> {}

export const MANIFEST_FILE = 'manifest.json';
export const EVIDENCE_FILE = 'evidence.json';
export const FAILED_EVIDENCE_DIR = 'failed-evidence';

/** A row ID is a directory name here: lower case, and nothing a path or a shell reads twice. */
export const ROW_ID = /^[a-z0-9][a-z0-9_.-]*$/;
const FIXTURE_FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]*\.json$/;

/**
 * Whether a name is one a channel's fixture file may have: a plain `.json` name with no
 * directory part, so joining it to a directory stays inside that directory.
 */
export const isFixtureFileName = (name: string): boolean => FIXTURE_FILE_NAME.test(name);

/**
 * Held while a bundle directory is swapped in and while the index is rebuilt from the
 * directories on disk, so a rebuild sees every bundle either as it was or as it will be, and
 * two rebuilds of one process cannot finish in another order than they scanned in.
 */
export const changingFixtures = Semaphore.makeUnsafe(1);

/** The ID of fixture `index` of an AIMock file: what a replayer reports as served. */
export const aimockTurnId = (channel: 'llm' | 'judge', file: string, index: number): string =>
  channel + '/' + file + '#' + index;

const aimockTurnIds = (
  channel: 'llm' | 'judge',
  files: Readonly<Record<string, { readonly fixtures: ReadonlyArray<unknown> }>>
): ReadonlyArray<string> =>
  Object.keys(files)
    .sort()
    .flatMap(file =>
      (files[file]?.fixtures ?? []).map((_, index) => aimockTurnId(channel, file, index))
    );

export const toJsonText = (value: unknown): string => JSON.stringify(value, null, 2) + '\n';

/**
 * Recorded exchanges, traces and verdicts are written on one line: they are generated, read only
 * by the harness, and pretty-printing them is what made a bundle cost thousands of diff lines.
 * The manifest and the index stay indented, since those are what a reviewer reads.
 */
export const toRecordedJsonText = (value: unknown): string => JSON.stringify(value) + '\n';

export const passed = (verdict: Recording['verdict']): boolean =>
  verdict.turns.length > 0 && verdict.turns.every(turn => turn.passed);

/** `<package>/<recording.fixturesDir>`. */
export const fixturesRoot = (packageRoot: string): Effect.Effect<string, never, Path.Path> =>
  Effect.gen(function* () {
    const path = yield* Path.Path;

    return path.join(packageRoot, firstTaskConfig.recording.fixturesDir);
  });

export interface PreparedFile {
  readonly path: string;
  readonly text: string;
}

export const VERDICT_FILE = 'verdict.json';

/** The verdict as the manifest keeps it: per turn, whether it passed and on which checks it failed. */
export const briefOf = (verdict: LiveVerdict): Manifest['lastLiveVerdict'] => ({
  status: verdict.passed ? 'passed' : 'failed',
  turns: verdict.turns.map(turn => ({
    turn: turn.turn,
    passed: turn.passed,
    failedChecks: failedCheckIds(turn),
  })),
  firstAttempt: verdict.firstAttempt,
  recovered: verdict.recovered,
});

/** Scrubs a recording and lays it out as files, the manifest last. Nothing is written. */
const prepare = (recording: Recording, manifestFile: string, options: ScanOptions | undefined) =>
  Effect.gen(function* () {
    const rowId = recording.meta.rowId;

    const fail = (
      kind: BundleError['kind'],
      path: string | null,
      message: string,
      cause?: unknown
    ) => new BundleError({ kind, rowId, path, message, cause });

    if (!ROW_ID.test(rowId)) {
      return yield* fail('invalid-name', null, 'row ID is not usable as a directory name');
    }

    for (const [channel, files] of [
      ['llm', recording.llm],
      ['judge', recording.judge],
    ] as const) {
      for (const name of Object.keys(files)) {
        if (!isFixtureFileName(name)) {
          return yield* fail(
            'invalid-name',
            channel + '/' + name,
            'fixture file name is not a plain .json name'
          );
        }
      }
    }

    const clean = scrubJson(
      {
        meta: recording.meta,
        llm: recording.llm,
        backend: recording.backend,
        dashboard: recording.dashboard ?? null,
        judge: recording.judge,
        wireCapture: recording.wireCapture ?? {},
        trace: recording.trace,
        verdict: recording.verdict,
      },
      options
    );

    if (clean.meta.rowId !== rowId) {
      return yield* fail('invalid-name', null, 'row ID contains a value the scanner replaces');
    }

    const trace = yield* Schema.decodeUnknownEffect(Trace)(clean.trace).pipe(
      Effect.mapError(cause =>
        fail('malformed', 'trace.json', 'trace is not a Trace: ' + cause.message, cause)
      )
    );

    for (const [file, cassette] of [
      [BACKEND_CASSETTE_FILE, clean.backend],
      [DASHBOARD_CASSETTE_FILE, clean.dashboard],
    ] as const) {
      if (cassette === null) continue;

      yield* Schema.decodeUnknownEffect(BackendCassetteView)(cassette).pipe(
        Effect.mapError(cause =>
          fail('malformed', file, 'cassette needs interactions with an id: ' + cause.message, cause)
        )
      );
    }

    const verdict: LiveVerdict = {
      source: 'live',
      batchId: clean.meta.provenance.batchId,
      recordedAt: clean.meta.recordedAt,
      passed: passed(clean.verdict),
      turns: clean.verdict.turns,
      funnel: clean.verdict.funnel,
      firstAttempt: clean.verdict.firstAttempt,
      recovered: clean.verdict.recovered,
    };
    const body: Array<PreparedFile> = [
      ...Object.keys(clean.llm).map(name => ({
        path: 'llm/' + name,
        text: toRecordedJsonText(clean.llm[name]),
      })),
      ...Object.keys(clean.judge).map(name => ({
        path: 'judge/' + name,
        text: toRecordedJsonText(clean.judge[name]),
      })),
      ...AIMOCK_CHANNELS.flatMap(channel => {
        const capture = clean.wireCapture[channel];

        return capture === undefined
          ? []
          : [{ path: wireCaptureBundleFile(channel), text: toRecordedJsonText(capture) }];
      }),
      { path: BACKEND_CASSETTE_FILE, text: toRecordedJsonText(clean.backend) },
      ...(clean.dashboard === null
        ? []
        : [{ path: DASHBOARD_CASSETTE_FILE, text: toRecordedJsonText(clean.dashboard) }]),
      { path: 'trace.json', text: toRecordedJsonText(trace) },
      { path: VERDICT_FILE, text: toRecordedJsonText(verdict) },
    ].sort((a, b) => compareCodeUnits(a.path, b.path));
    const manifest: Manifest = {
      format: firstTaskConfig.recording.format,
      rowId,
      case: clean.meta.case,
      model: clean.meta.model,
      surface: clean.meta.surface,
      ...(clean.meta.userId !== undefined && { userId: clean.meta.userId }),
      ...(clean.meta.reference !== undefined && { reference: clean.meta.reference }),
      versions: clean.meta.versions,
      toolSchemaDigest: clean.meta.toolSchemaDigest,
      promptRevisionDigest: clean.meta.promptRevisionDigest,
      ...(clean.meta.hostPlatform !== undefined && { hostPlatform: clean.meta.hostPlatform }),
      recordedAt: clean.meta.recordedAt,
      provenance: {
        batchId: clean.meta.provenance.batchId,
        repoSha: clean.meta.provenance.repoSha,
        recordedBy: 'trusted-live',
      },
      lastLiveVerdict: briefOf(verdict),
      turns: {
        llm: aimockTurnIds('llm', clean.llm),
        backend: clean.backend.interactions.map(interaction => interaction.id),
        judge: aimockTurnIds('judge', clean.judge),
        ...(clean.dashboard !== null && {
          dashboard: clean.dashboard.interactions.map(interaction => interaction.id),
        }),
      },
      files: body.map(file => ({
        path: file.path,
        sha256: sha256(file.text),
        bytes: new TextEncoder().encode(file.text).length,
      })),
    };
    const encoded = yield* Schema.encodeEffect(Manifest)(manifest).pipe(
      Effect.mapError(cause =>
        fail('malformed', manifestFile, 'manifest is invalid: ' + cause.message, cause)
      )
    );
    const manifestText = toJsonText(encoded);
    const files = [...body, { path: manifestFile, text: manifestText }];

    yield* Effect.forEach(
      files,
      file => assertClean(file.text, { ...options, source: file.path }),
      {
        discard: true,
      }
    );
    return { manifest, manifestText, files };
  });

/**
 * Puts `files` in place of whatever `dir` holds. The new directory is written in full beside
 * `dir` and then swapped in by two renames, so a write that fails or is cut off leaves the
 * earlier directory as it was. Between the renames the earlier directory sits beside `dir`
 * as `.<name>.previous`; a process that stops there loses nothing, and the next write to
 * `dir` puts it back before doing anything else. Neither sibling has a name a row ID can
 * have, so no reader takes one for a bundle.
 */
const writeFiles = (
  dir: string,
  rowId: string,
  files: ReadonlyArray<PreparedFile>,
  index?: Effect.Effect<void, BundleError, Services>
) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const parent = path.dirname(dir);
    const previous = path.join(parent, '.' + path.basename(dir) + '.previous');
    const restore = Effect.gen(function* () {
      if (!(yield* fs.exists(previous))) return;

      if (yield* fs.exists(dir)) {
        // Both directories after an interrupted promotion: the index decides whether
        // the new directory made it through the commit point.
        if (index !== undefined && (yield* indexedManifestOf(parent, rowId)).state !== 'ok') {
          yield* fs.remove(dir, { recursive: true });
        } else {
          yield* fs.remove(previous, { recursive: true });
          return;
        }
      }

      yield* fs.rename(previous, dir);
    });

    yield* changingFixtures.withPermits(1)(Effect.uninterruptible(restore));
    yield* fs.makeDirectory(parent, { recursive: true });
    const staged = yield* fs.makeTempDirectoryScoped({
      directory: parent,
      prefix: '.' + path.basename(dir) + '.staged-',
    });

    yield* Effect.forEach(
      files,
      file => {
        const target = path.join(staged, ...file.path.split('/'));

        return fs
          .makeDirectory(path.dirname(target), { recursive: true })
          .pipe(Effect.andThen(fs.writeFileString(target, file.text)));
      },
      { discard: true }
    );

    const swap = Effect.gen(function* () {
      const replaces = yield* fs.exists(dir);

      if (replaces) yield* fs.rename(dir, previous);

      yield* fs
        .rename(staged, dir)
        .pipe(
          Effect.onError(() => (replaces ? Effect.ignore(fs.rename(previous, dir)) : Effect.void))
        );

      if (index !== undefined) {
        yield* index.pipe(
          Effect.onError(() =>
            fs
              .remove(dir, { recursive: true })
              .pipe(
                Effect.andThen(replaces ? fs.rename(previous, dir) : Effect.void),
                Effect.ignore
              )
          )
        );
      }

      if (replaces) yield* Effect.ignore(fs.remove(previous, { recursive: true, force: true }));
    });

    // Index replacement is the commit point. A failed index write restores the previous bundle.
    yield* changingFixtures.withPermits(1)(Effect.uninterruptible(swap));
  }).pipe(
    Effect.scoped,
    Effect.mapError(
      cause =>
        new BundleError({
          kind: 'io',
          rowId,
          path: null,
          message: 'cannot write: ' + cause.message,
          cause,
        })
    )
  );

export type Services = FileSystem.FileSystem | Path.Path;

/**
 * Writes an accepted bundle to `<root>/<rowId>/`, replacing any earlier one. The recording
 * is scrubbed, then every file is checked with the scanner before the first byte is
 * written. The live verdict is stored as it was, passed or failed; a recording with no
 * graded turn has no verdict for a replay to reproduce and is refused.
 */
const prepareGradedBundle = (recording: Recording, options: ScanOptions | undefined) =>
  recording.verdict.turns.length === 0
    ? Effect.fail(
        new BundleError({
          kind: 'not-graded',
          rowId: recording.meta.rowId,
          path: null,
          message:
            'only a graded live recording becomes a bundle; keep this one as failed evidence',
        })
      )
    : prepare(recording, MANIFEST_FILE, options);

export const writeBundle = (
  root: string,
  recording: Recording,
  options?: ScanOptions
): Effect.Effect<{ dir: string; manifest: Manifest }, BundleError | UncleanError, Services> =>
  Effect.gen(function* () {
    const path = yield* Path.Path;
    const prepared = yield* prepareGradedBundle(recording, options);
    const dir = path.join(root, recording.meta.rowId);

    yield* writeFiles(dir, recording.meta.rowId, prepared.files);
    return { dir, manifest: prepared.manifest };
  });

/** `<resultsRoot>/<batchId>/failed-evidence/<rowId>`. */
export const failedEvidenceDir = (
  resultsRoot: string,
  batchId: string,
  rowId: string
): Effect.Effect<string, never, Path.Path> =>
  Effect.gen(function* () {
    const path = yield* Path.Path;

    return path.join(resultsRoot, batchId, FAILED_EVIDENCE_DIR, rowId);
  });

/**
 * Keeps a live recording that was not accepted as a bundle, for a person to read. It is
 * scrubbed and scanned like a bundle, lives outside the fixtures directory, and carries
 * `evidence.json` instead of a manifest, so replay cannot pick it up.
 */
export const writeFailedEvidence = (
  resultsRoot: string,
  recording: Recording,
  options?: ScanOptions
): Effect.Effect<{ dir: string }, BundleError | UncleanError, Services> =>
  Effect.gen(function* () {
    const prepared = yield* prepare(recording, EVIDENCE_FILE, options);
    const dir = yield* failedEvidenceDir(
      resultsRoot,
      recording.meta.provenance.batchId,
      recording.meta.rowId
    );

    yield* writeFiles(dir, recording.meta.rowId, prepared.files);
    return { dir };
  });

/**
 * Reads one recording directory against the manifest it carries under `manifestFile`. Fails
 * with `corrupt` when a file is absent, differs from the digest the manifest holds, or is in
 * the directory without being listed in the manifest.
 */
const readRecording = (
  dir: string,
  rowId: string,
  manifestFile: string,
  verifiedManifest?: string
): Effect.Effect<Bundle, BundleError, Services> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;

    const fail = (
      kind: BundleError['kind'],
      file: string | null,
      message: string,
      cause?: unknown
    ) => new BundleError({ kind, rowId, path: file, message, cause });

    const io = <A>(effect: Effect.Effect<A, { readonly message: string }>, file: string | null) =>
      Effect.mapError(effect, cause => fail('io', file, 'cannot read: ' + cause.message, cause));

    if (!ROW_ID.test(rowId)) return yield* fail('invalid-name', null, 'not a row ID');

    if (
      verifiedManifest === undefined &&
      !(yield* io(fs.exists(path.join(dir, manifestFile)), manifestFile))
    ) {
      return yield* fail('not-found', manifestFile, 'no recording for ' + rowId);
    }

    const decode = <S extends Schema.Top & { readonly DecodingServices: never }>(
      file: string,
      schema: S,
      text: string
    ) =>
      Schema.decodeUnknownEffect(Schema.fromJsonString(schema))(text).pipe(
        Effect.mapError(cause =>
          fail('malformed', file, file + ' is malformed: ' + cause.message, cause)
        )
      );

    const parse = (file: string, text: string) => decode(file, Schema.Unknown, text);

    const readJson = <S extends Schema.Top & { readonly DecodingServices: never }>(
      file: string,
      schema: S
    ) =>
      Effect.gen(function* () {
        const text = yield* io(fs.readFileString(path.join(dir, ...file.split('/'))), file);

        return { text, value: yield* decode(file, schema, text) };
      });

    const manifest =
      verifiedManifest === undefined
        ? (yield* readJson(manifestFile, Manifest)).value
        : yield* decode(manifestFile, Manifest, verifiedManifest);

    if (manifest.rowId !== rowId) {
      return yield* fail('corrupt', manifestFile, 'manifest belongs to ' + manifest.rowId);
    }

    const digests = new Map(manifest.files.map(file => [file.path, file]));
    const entries = yield* io(fs.readDirectory(dir, { recursive: true }), null);
    const unlisted = yield* Effect.filter(
      entries.map(entry => entry.split(path.sep).join('/')).sort(),
      entry =>
        entry === manifestFile || digests.has(entry)
          ? Effect.succeed(false)
          : io(fs.stat(path.join(dir, ...entry.split('/'))), entry).pipe(
              Effect.map(info => info.type !== 'Directory')
            )
    );

    if (unlisted[0] !== undefined) {
      return yield* fail(
        'corrupt',
        unlisted[0],
        unlisted.join(', ') + ' is in the bundle directory and not listed in the manifest'
      );
    }

    /** Reads a file the manifest lists, and fails unless its content is what was recorded. */
    const readListed = <S extends Schema.Top & { readonly DecodingServices: never }>(
      file: string,
      schema: S
    ) =>
      Effect.gen(function* () {
        const digest = digests.get(file);

        if (digest === undefined) {
          return yield* fail('corrupt', file, file + ' is not listed in the manifest');
        }

        if (!(yield* io(fs.exists(path.join(dir, ...file.split('/'))), file))) {
          return yield* fail('corrupt', file, file + ' is listed in the manifest and absent');
        }

        const read = yield* readJson(file, schema);

        if (sha256(read.text) !== digest.sha256) {
          return yield* fail('corrupt', file, file + ' differs from the digest in the manifest');
        }

        return read;
      });

    const readAimock = (channel: 'llm' | 'judge') =>
      Effect.gen(function* () {
        const names = manifest.files
          .map(file => file.path)
          .filter(file => file.startsWith(channel + '/'))
          .sort();
        // The manifest is read from disk: a name it lists is held to what the writer accepts
        // before it is joined to a path here or in a replay's staging directory.
        const invalid = names.find(file => !isFixtureFileName(file.slice(channel.length + 1)));

        if (invalid !== undefined) {
          return yield* fail(
            'invalid-name',
            invalid,
            'fixture file name is not a plain .json name'
          );
        }

        const entries = yield* Effect.forEach(names, file =>
          Effect.gen(function* () {
            const read = yield* readListed(file, AimockFixtureFileView);
            // The view proved the shape; the raw value keeps the fields the view does not name.
            // SAFETY: read.text decoded as AimockFixtureFileView above, so `fixtures` is an array;
            // AimockFixtureFile types every other field as unknown.
            const raw = (yield* parse(file, read.text)) as AimockFixtureFile;

            return [file.slice(channel.length + 1), raw] as const;
          })
        );

        return Object.fromEntries(entries);
      });

    const llm = yield* readAimock('llm');
    const judge = yield* readAimock('judge');
    // A capture the manifest lists is read like every listed file: absent or edited, it fails.
    const captures = yield* Effect.forEach(AIMOCK_CHANNELS, channel => {
      const file = wireCaptureBundleFile(channel);

      return digests.has(file)
        ? Effect.map(readListed(file, WireCapture), read => [[channel, read.value] as const])
        : Effect.succeed([]);
    });
    const wireCapture: WireCaptures = Object.fromEntries(captures.flat());
    const cassette = yield* readListed(BACKEND_CASSETTE_FILE, BackendCassetteView);
    // SAFETY: cassette.text decoded as BackendCassetteView, so every interaction has a string
    // `id`; BackendCassette types every other field as unknown.
    const backend = (yield* parse(BACKEND_CASSETTE_FILE, cassette.text)) as BackendCassette;
    // Only a CLI recording lists a dashboard cassette; listed, it is read like every listed file.
    // SAFETY: the text parsed here decoded as BackendCassetteView in readListed, so every
    // interaction has a string `id`; BackendCassette types every other field as unknown.
    const dashboard = digests.has(DASHBOARD_CASSETTE_FILE)
      ? ((yield* parse(
          DASHBOARD_CASSETTE_FILE,
          (yield* readListed(DASHBOARD_CASSETTE_FILE, BackendCassetteView)).text
        )) as BackendCassette)
      : null;
    const trace = (yield* readListed('trace.json', Trace)).value;
    const verdict = (yield* readListed(VERDICT_FILE, LiveVerdict)).value;
    const brief = manifest.lastLiveVerdict;

    if (
      (brief.status === 'passed') !== verdict.passed ||
      brief.turns.length !== verdict.turns.length ||
      brief.turns.some((turn, index) => turn.passed !== verdict.turns[index]?.passed)
    ) {
      return yield* fail(
        'corrupt',
        manifestFile,
        'the last live verdict in the manifest disagrees with verdict.json'
      );
    }

    return {
      dir,
      manifest,
      llm,
      backend,
      dashboard,
      judge,
      wireCapture,
      trace,
      verdict,
      present: {
        llm: aimockTurnIds('llm', llm),
        backend: backend.interactions.map(interaction => interaction.id),
        judge: aimockTurnIds('judge', judge),
        ...(dashboard !== null && {
          dashboard: dashboard.interactions.map(interaction => interaction.id),
        }),
      },
    };
  });

const readBundleFiles = (
  root: string,
  rowId: string,
  verifiedManifest?: string
): Effect.Effect<Bundle, BundleError, Services> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const dir = path.join(root, rowId);
    const isEvidence =
      ROW_ID.test(rowId) &&
      (path.resolve(dir).split(path.sep).includes(FAILED_EVIDENCE_DIR) ||
        (yield* fs.exists(path.join(dir, EVIDENCE_FILE)).pipe(
          Effect.mapError(
            cause =>
              new BundleError({
                kind: 'io',
                rowId,
                path: EVIDENCE_FILE,
                message: 'cannot read: ' + cause.message,
                cause,
              })
          )
        )));

    if (isEvidence) {
      return yield* new BundleError({
        kind: 'failed-evidence',
        rowId,
        path: null,
        message: 'failed live evidence is never replayed',
      });
    }

    return yield* readRecording(dir, rowId, MANIFEST_FILE, verifiedManifest);
  });

/** Reads the bundle of one row and checks every file against its manifest. */
export const readBundle = (root: string, rowId: string) => readBundleFiles(root, rowId);

type IndexedBundle =
  | { readonly state: 'ok'; readonly bundle: Result.Result<Bundle, BundleError> }
  | { readonly state: Exclude<IndexState, 'ok'> };

/** Loads a bundle against the same manifest bytes that matched the index. */
export const readIndexedBundle = (
  root: string,
  rowId: string
): Effect.Effect<IndexedBundle, BundleError, Services> =>
  Effect.gen(function* () {
    const checked = yield* indexedManifestOf(root, rowId);

    if (checked.state !== 'ok') return checked;

    const bundle = yield* Effect.result(readBundleFiles(root, rowId, checked.text));

    return { state: 'ok', bundle };
  });

/**
 * Reads the recording a record-mode batch kept as failed evidence for one row, checked
 * against `evidence.json` as a bundle is against its manifest. It is never a replay source:
 * only `regrade` reads it, for the judge exchanges of a graded run that was not promoted.
 */
export const readFailedEvidence = (
  resultsRoot: string,
  batchId: string,
  rowId: string
): Effect.Effect<Bundle, BundleError, Services> =>
  Effect.flatMap(failedEvidenceDir(resultsRoot, batchId, rowId), dir =>
    readRecording(dir, rowId, EVIDENCE_FILE)
  );

/** Prepare and scan once so the bytes replayed in scratch are the bytes promoted. */
export const prepareBundlePromotion = (recording: Recording, options?: ScanOptions) =>
  Effect.map(
    prepareGradedBundle(recording, options),
    ({ manifest, manifestText, files }) =>
      (root: string) =>
        Effect.gen(function* () {
          const path = yield* Path.Path;
          const dir = path.join(root, manifest.rowId);

          yield* writeFiles(
            dir,
            manifest.rowId,
            files,
            indexPromotedBundle(root, manifest, manifestText)
          );
          return { dir, manifest };
        })
  );

/** Accepts a graded recording, replacing its directory and index entry together. */
export const promoteRecording = (
  root: string,
  recording: Recording,
  options?: ScanOptions
): Effect.Effect<{ dir: string; manifest: Manifest }, BundleError | UncleanError, Services> =>
  Effect.flatMap(prepareBundlePromotion(recording, options), promote => promote(root));

/**
 * The index and regrade halves of the format live beside this module. Their names stay
 * importable from here, so every caller and the workflow's inline `rebuildIndex` keep one
 * path; `bundle.ts` (this file) holds the types, the write side and the read side.
 */
export {
  checkIndex,
  FixtureIndex,
  INDEX_FILE,
  indexStateOf,
  readIndex,
  rebuildIndex,
  reindexBundles,
  type IndexCheck,
  type IndexState,
} from './bundle-index';
export {
  prepareRegrade,
  writeRegrade,
  type BundleRegrade,
  type PreparedRegrade,
} from './bundle-regrade';
