import * as FileSystem from 'effect/FileSystem';
import * as Path from 'effect/Path';
import { Context, Data, Effect, Layer, Match, Option, Schema, Stream } from 'effect';
import type { HttpClient } from 'effect/http';
import semver from 'semver';
import { CLI_SIGNING_FLOOR } from 'src/constants';
import { ExpectedFailure } from 'src/effects/expected-failure';
import {
  CLI_RELEASE_METADATA_BASE_URL,
  isSuccessStatus,
  releaseAssetDownloadUrl,
  type GitHubRelease,
} from 'src/effects/resolve-cli-release';
import { atomicWriteFileString } from 'src/utils/atomic-write';
import { sha256Hex } from 'src/utils/checksums';
import {
  KEY_LIST_FILE,
  manifestFile,
  MANIFEST_ASSET,
  MAX_SIGNATURE_BYTES,
  MAX_SIGNED_TEXT_BYTES,
  ReleaseKeys,
  SIGNATURE_SUFFIX,
  STABLE_INDEX_FILE,
  verifyKeyList,
  verifyManifest,
  verifyStableIndex,
  type ManifestExpectation,
  type ManifestFile,
  type PinnedKey,
  type ReleaseManifestV1,
  type ReleaseSignatureInvalid,
  type StableIndex,
} from './release-signature';

/**
 * Fetching and checking the signed release metadata before `composio upgrade` or companion
 * repair writes anything: the stable index that answers "latest", each release's manifest, and
 * the key list that names rotated keys.
 */

/** The signing floor in effect. Tests provide their own; release builds use the constant. */
export const SigningFloor = Context.Reference<string | undefined>('services/SigningFloor', {
  defaultValue: () => CLI_SIGNING_FLOOR,
});

export const STABLE_INDEX_URL = `${CLI_RELEASE_METADATA_BASE_URL}${STABLE_INDEX_FILE}`;
export const KEY_LIST_URL = `${CLI_RELEASE_METADATA_BASE_URL}${KEY_LIST_FILE}`;

const REPORT_URL = 'https://github.com/ComposioHQ/composio/issues';
const NOTHING_INSTALLED = 'Nothing was installed.';
const RETRY_OR_REPORT = `Retry later, or report this at ${REPORT_URL}.`;

/** A release the CLI refuses to trust, reported before anything was written. */
export class ReleaseVerificationError extends Data.TaggedError(
  'services/ReleaseVerificationError'
)<{
  readonly message: string;
  readonly cause?: unknown;
}> {
  get [ExpectedFailure]() {
    return true;
  }
}

export class SignedFileFetchError extends Data.TaggedError('services/SignedFileFetchError')<{
  readonly url: string;
  readonly message: string;
  readonly cause?: unknown;
}> {}

/**
 * A GET of `url` that reads at most `maxBytes`. None when the server answers 404, so a file
 * that was never published is told apart from one that could not be read.
 */
export type FetchSignedFile = (
  url: string,
  maxBytes: number
) => Effect.Effect<Option.Option<Uint8Array>, SignedFileFetchError>;

/** The bytes of `stream`, failing with `tooLarge` as soon as more than `maxBytes` arrive. */
export const readAtMost = <E>(
  stream: Stream.Stream<Uint8Array, E>,
  maxBytes: number,
  tooLarge: () => E
): Effect.Effect<Uint8Array, E> =>
  Effect.gen(function* () {
    const parts: Array<Uint8Array> = [];

    let received = 0;

    yield* Stream.runForEach(stream, chunk => {
      received += chunk.byteLength;

      if (received > maxBytes) return Effect.fail(tooLarge());

      parts.push(chunk);
      return Effect.void;
    });

    return concatChunks(parts, received);
  });

/** The chunks joined into one array of `total` bytes. */
export const concatChunks = (parts: ReadonlyArray<Uint8Array>, total: number): Uint8Array => {
  const bytes = new Uint8Array(total);

  let offset = 0;

  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.byteLength;
  }

  return bytes;
};

/**
 * The body of a response to a signed-file GET: None on 404, at most `maxBytes` otherwise.
 * `discard` releases a body that is not read.
 */
export const readSignedFileResponse = (
  url: string,
  maxBytes: number,
  status: number,
  body: Stream.Stream<Uint8Array, unknown>,
  discard?: () => void
): Effect.Effect<Option.Option<Uint8Array>, SignedFileFetchError> =>
  Effect.gen(function* () {
    if (!isSuccessStatus(status)) {
      discard?.();

      if (status === 404) return Option.none();

      return yield* new SignedFileFetchError({ url, message: `HTTP ${status}` });
    }

    const bytes = yield* readAtMost(
      body.pipe(
        Stream.mapError(
          cause => new SignedFileFetchError({ url, message: 'the download failed', cause })
        )
      ),
      maxBytes,
      () => new SignedFileFetchError({ url, message: `larger than ${maxBytes} bytes` })
    );

    return Option.some(bytes);
  });

export const fetchSignedFileWith =
  (httpClient: HttpClient.HttpClient): FetchSignedFile =>
  (url, maxBytes) =>
    httpClient.get(url).pipe(
      Effect.mapError(
        cause => new SignedFileFetchError({ url, message: 'the request failed', cause })
      ),
      Effect.flatMap(response =>
        readSignedFileResponse(url, maxBytes, response.status, response.stream)
      )
    );

interface SignedPair {
  readonly body: Uint8Array;
  readonly signature: Uint8Array;
}

/** A signed file and its detached signature. A file published without its signature fails. */
const fetchSignedPair = (
  fetch: FetchSignedFile,
  url: string,
  signatureUrl: string
): Effect.Effect<Option.Option<SignedPair>, SignedFileFetchError> =>
  Effect.gen(function* () {
    const body = yield* fetch(url, MAX_SIGNED_TEXT_BYTES);

    if (Option.isNone(body)) return Option.none();

    const signature = yield* fetch(signatureUrl, MAX_SIGNATURE_BYTES);

    if (Option.isNone(signature)) {
      return yield* new SignedFileFetchError({
        url: signatureUrl,
        message: 'it was published without its signature',
      });
    }

    return Option.some({ body: body.value, signature: signature.value });
  });

const fetchFailed = (what: string) => (error: SignedFileFetchError) =>
  new ReleaseVerificationError({
    message: `Couldn't download ${what}: ${error.message}. ${NOTHING_INSTALLED} ${RETRY_OR_REPORT}`,
    cause: error,
  });

export const UPDATE_STATE_FILENAME = 'update-state.json';

/** The highest sequences this install has accepted, so a replayed older copy is refused. */
export interface UpdateState {
  readonly indexSequence: number;
  readonly keyListSequence: number;
}

/** A stored sequence: a non-negative safe integer, or 0 when it is missing or malformed. */
const StoredSequence = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).pipe(
  Schema.catchDecoding(() => Effect.succeedSome(0)),
  Schema.withDecodingDefaultType(Effect.succeed(0))
);

/** `update-state.json`, keeping fields other writers added. */
const UpdateStateFile = Schema.fromJsonString(
  Schema.StructWithRest(
    Schema.Struct({ indexSequence: StoredSequence, keyListSequence: StoredSequence }),
    [Schema.Record(Schema.String, Schema.Unknown)]
  )
);
type UpdateStateFile = typeof UpdateStateFile.Type;

const decodeUpdateStateFile = Schema.decodeUnknownEffect(UpdateStateFile);
const NOTHING_SEEN: UpdateStateFile = { indexSequence: 0, keyListSequence: 0 };

const readUpdateStateFile = (
  installDir: string
): Effect.Effect<UpdateStateFile, never, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;

    return yield* fs.readFileString(path.join(installDir, UPDATE_STATE_FILENAME)).pipe(
      Effect.flatMap(decodeUpdateStateFile),
      Effect.orElseSucceed(() => NOTHING_SEEN)
    );
  });

/** Missing or unreadable state counts as nothing seen. */
export const readUpdateState = (
  installDir: string
): Effect.Effect<UpdateState, never, FileSystem.FileSystem | Path.Path> =>
  Effect.map(readUpdateStateFile(installDir), ({ indexSequence, keyListSequence }) => ({
    indexSequence,
    keyListSequence,
  }));

/**
 * Stores each sequence higher than the stored one, keeping fields other writers added. A
 * failed write is only logged: the swap that follows reports an install it can't write.
 */
export const raiseUpdateState = (
  installDir: string,
  seen: Partial<UpdateState>
): Effect.Effect<void, never, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const record = yield* readUpdateStateFile(installDir);
    const raised = (['indexSequence', 'keyListSequence'] as const).filter(
      key => (seen[key] ?? 0) > record[key]
    );

    if (raised.length === 0) return;

    const next = { ...record, ...Object.fromEntries(raised.map(key => [key, seen[key]])) };
    const target = path.join(installDir, UPDATE_STATE_FILENAME);

    yield* atomicWriteFileString({
      fs,
      target,
      contents: `${JSON.stringify(next, null, 2)}\n`,
    }).pipe(Effect.catch(error => Effect.logDebug(`Could not update ${target}: ${String(error)}`)));
  });

export interface SignedReleaseVerifier {
  readonly keys: ReadonlyArray<PinnedKey>;
  readonly fetch: FetchSignedFile;
  /** The directory holding the executable, where `update-state.json` lives. */
  readonly installDir: string;
  /** The CI keys the recovery-signed key list names, fetched at most once. */
  readonly listedKeys: Effect.Effect<
    Option.Option<ReadonlyArray<PinnedKey>>,
    never,
    FileSystem.FileSystem | Path.Path
  >;
}

const loadListedKeys = ({
  keys,
  fetch,
  installDir,
}: Pick<SignedReleaseVerifier, 'keys' | 'fetch' | 'installDir'>) =>
  Effect.gen(function* () {
    const pair = yield* fetchSignedPair(fetch, KEY_LIST_URL, `${KEY_LIST_URL}${SIGNATURE_SUFFIX}`);

    if (Option.isNone(pair)) {
      yield* Effect.logDebug('No release key list is published');
      return Option.none<ReadonlyArray<PinnedKey>>();
    }

    const { keyListSequence } = yield* readUpdateState(installDir);
    const list = yield* verifyKeyList(pair.value.body, pair.value.signature, keys, keyListSequence);

    if (list.sequence > keyListSequence) {
      yield* raiseUpdateState(installDir, { keyListSequence: list.sequence });
    }

    return Option.some(list.keys);
  }).pipe(
    Effect.catch(error =>
      Effect.as(
        Effect.logDebug(`Ignoring the release key list: ${error.message}`),
        Option.none<ReadonlyArray<PinnedKey>>()
      )
    )
  );

const makeSignedReleaseVerifier = (
  params: Pick<SignedReleaseVerifier, 'keys' | 'fetch' | 'installDir'>
): Effect.Effect<SignedReleaseVerifier> =>
  Effect.map(Effect.cached(loadListedKeys(params)), listedKeys => ({ ...params, listedKeys }));

export interface SignedReleaseVerifiersShape {
  /** A verifier over the pinned release keys for the install in `installDir`. */
  readonly forInstall: (
    params: Pick<SignedReleaseVerifier, 'fetch' | 'installDir'>
  ) => Effect.Effect<SignedReleaseVerifier>;
}

/** Opens a `SignedReleaseVerifier` for an install, over the keys `ReleaseKeys` provides. */
export class SignedReleaseVerifiers extends Context.Service<
  SignedReleaseVerifiers,
  SignedReleaseVerifiersShape
>()('services/SignedReleaseVerifiers') {
  static readonly Default: Layer.Layer<SignedReleaseVerifiers, never, ReleaseKeys> = Layer.effect(
    SignedReleaseVerifiers,
    Effect.gen(function* () {
      const keys = yield* ReleaseKeys;

      return SignedReleaseVerifiers.of({
        forInstall: params => makeSignedReleaseVerifier({ ...params, keys }),
      });
    })
  );
}

/**
 * Runs `verify` with the pinned keys, and once more with the keys the key list adds when only
 * the signature failed: a client that missed a key rotation still learns the new keys.
 */
const verifyWithListedKeys = <A>(
  verifier: SignedReleaseVerifier,
  verify: (keys: ReadonlyArray<PinnedKey>) => Effect.Effect<A, ReleaseSignatureInvalid>
): Effect.Effect<A, ReleaseSignatureInvalid, FileSystem.FileSystem | Path.Path> =>
  verify(verifier.keys).pipe(
    Effect.catchIf(
      error => error.reason === 'signature',
      original =>
        Effect.flatMap(verifier.listedKeys, listed =>
          Option.match(listed, {
            onNone: () => Effect.fail(original),
            onSome: verify,
          })
        )
    )
  );

const INDEX_SUBJECT = 'the list of stable Composio CLI releases';

const indexRefused = (error: ReleaseSignatureInvalid) =>
  new ReleaseVerificationError({
    cause: error,
    message: Match.value(error.reason).pipe(
      Match.when(
        'signature',
        () =>
          `The signature on ${INDEX_SUBJECT} doesn't match the trusted release keys. ${NOTHING_INSTALLED} ${RETRY_OR_REPORT}`
      ),
      Match.when(
        'sequence',
        () =>
          `The list of stable Composio CLI releases is older than one this install already accepted, so it may be a replayed copy. ${NOTHING_INSTALLED} ${RETRY_OR_REPORT}`
      ),
      Match.orElse(
        () =>
          `The list of stable Composio CLI releases is malformed: ${error.message} ${NOTHING_INSTALLED} Report this at ${REPORT_URL}.`
      )
    ),
  });

/**
 * The signed stable index, verified, refusing an index older than one this install accepted and
 * storing a newer one's sequence. None when no index is published.
 */
export const fetchStableIndex = (
  verifier: SignedReleaseVerifier
): Effect.Effect<
  Option.Option<StableIndex>,
  ReleaseVerificationError,
  FileSystem.FileSystem | Path.Path
> =>
  Effect.gen(function* () {
    const { indexSequence } = yield* readUpdateState(verifier.installDir);
    const pair = yield* fetchSignedPair(
      verifier.fetch,
      STABLE_INDEX_URL,
      `${STABLE_INDEX_URL}${SIGNATURE_SUFFIX}`
    ).pipe(Effect.mapError(fetchFailed(INDEX_SUBJECT)));

    if (Option.isNone(pair)) {
      if (indexSequence > 0) {
        return yield* new ReleaseVerificationError({
          message: `This install already accepted a signed list of stable Composio CLI releases, but none is published now. ${NOTHING_INSTALLED} ${RETRY_OR_REPORT}`,
        });
      }

      yield* Effect.logDebug('No signed stable index is published');
      return Option.none();
    }

    const index = yield* verifyWithListedKeys(verifier, keys =>
      verifyStableIndex(pair.value.body, pair.value.signature, keys, indexSequence)
    ).pipe(Effect.mapError(indexRefused));

    if (index.sequence > indexSequence) {
      yield* raiseUpdateState(verifier.installDir, { indexSequence: index.sequence });
    }

    return Option.some(index);
  });

/**
 * The stable versions the signed stable index lists, newest first, refusing an index older than
 * one this install accepted. None when no index is published and this install never accepted
 * one; once it has, a missing index fails, so it can't be removed to reach an older release.
 */
export const stableReleasesFromIndex = (
  verifier: SignedReleaseVerifier
): Effect.Effect<
  Option.Option<readonly [string, ...Array<string>]>,
  ReleaseVerificationError,
  FileSystem.FileSystem | Path.Path
> =>
  Effect.gen(function* () {
    const found = yield* fetchStableIndex(verifier);

    if (Option.isNone(found)) return Option.none();

    const index = found.value;
    const [latest, ...older] = index.releases;

    if (latest === undefined) {
      return yield* new ReleaseVerificationError({
        message: `The list of stable Composio CLI releases names no release. ${NOTHING_INSTALLED} Report this at ${REPORT_URL}.`,
      });
    }

    yield* Effect.logDebug(`The signed stable index (sequence ${index.sequence}) names ${latest}`);
    return Option.some([latest, ...older] as const);
  });

export interface ManifestLocation {
  readonly manifestUrl: string;
  readonly signatureUrl: string;
}

/** Where the official download path serves `tag`'s signed manifest. */
export const officialManifestLocation = (tag: string): ManifestLocation => ({
  manifestUrl: releaseAssetDownloadUrl({ assetName: MANIFEST_ASSET, tag }),
  signatureUrl: releaseAssetDownloadUrl({ assetName: `${MANIFEST_ASSET}${SIGNATURE_SUFFIX}`, tag }),
});

/**
 * Where a release's signed manifest would be: its listed asset, or with `buildDownloadUrl` the
 * official download URL, since a release read from the download path lists only what its
 * checksums.txt names.
 */
export const manifestLocation = (
  release: GitHubRelease,
  buildDownloadUrl: boolean
): Option.Option<ManifestLocation> => {
  const signatureAsset = `${MANIFEST_ASSET}${SIGNATURE_SUFFIX}`;

  const listedUrl = (name: string) =>
    release.assets.find(asset => asset.name === name)?.browser_download_url;

  const listed = listedUrl(MANIFEST_ASSET);

  if (listed !== undefined) {
    return Option.some({
      manifestUrl: listed,
      signatureUrl: listedUrl(signatureAsset) ?? `${listed}${SIGNATURE_SUFFIX}`,
    });
  }

  return buildDownloadUrl ? Option.some(officialManifestLocation(release.tag_name)) : Option.none();
};

const manifestRefused = (version: string) => (error: ReleaseSignatureInvalid) =>
  new ReleaseVerificationError({
    cause: error,
    message:
      error.reason === 'signature'
        ? `The signature on composio ${version} doesn't match the trusted release keys. ${NOTHING_INSTALLED} ${RETRY_OR_REPORT}`
        : `The signed manifest for composio ${version} doesn't match this release: ${error.message} ${NOTHING_INSTALLED} Report this at ${REPORT_URL}.`,
  });

/**
 * The release's manifest, verified and bound to `expected`. None when the release publishes
 * none; any other failure to read it fails, so a manifest is never skipped silently.
 */
export const fetchVerifiedManifest = (
  verifier: SignedReleaseVerifier,
  location: Option.Option<ManifestLocation>,
  expected: ManifestExpectation
): Effect.Effect<
  Option.Option<ReleaseManifestV1>,
  ReleaseVerificationError,
  FileSystem.FileSystem | Path.Path
> =>
  Effect.gen(function* () {
    if (Option.isNone(location)) return Option.none();

    const pair = yield* fetchSignedPair(
      verifier.fetch,
      location.value.manifestUrl,
      location.value.signatureUrl
    ).pipe(Effect.mapError(fetchFailed(`the signed manifest for composio ${expected.version}`)));

    if (Option.isNone(pair)) {
      yield* Effect.logDebug(`composio ${expected.version} publishes no signed manifest`);
      return Option.none();
    }

    const manifest = yield* verifyWithListedKeys(verifier, keys =>
      verifyManifest(pair.value.body, pair.value.signature, keys, expected)
    ).pipe(Effect.mapError(manifestRefused(expected.version)));

    return Option.some(manifest);
  });

/** The manifest's size and hash for `assetName`, refusing a manifest that does not list it. */
export const signedArchive = (
  manifest: ReleaseManifestV1,
  assetName: string
): Effect.Effect<ManifestFile, ReleaseVerificationError> =>
  manifestFile(manifest, assetName).pipe(
    Effect.mapError(
      cause =>
        new ReleaseVerificationError({
          message: `The signed manifest for composio ${manifest.version} doesn't list ${assetName}. ${NOTHING_INSTALLED} Report this at ${REPORT_URL}.`,
          cause,
        })
    )
  );

/** Refuses a release without a manifest when it is at or above the signing floor. */
export const ensureUnsignedAllowed = (
  version: string
): Effect.Effect<void, ReleaseVerificationError> =>
  Effect.gen(function* () {
    const floor = yield* SigningFloor;

    if (floor === undefined) return;

    const mustBeSigned = semver.valid(version) === null || semver.gte(version, floor);

    if (!mustBeSigned) return;

    return yield* new ReleaseVerificationError({
      message: `composio ${version} has no signed manifest, and every release from ${floor} on must have one. ${NOTHING_INSTALLED} ${RETRY_OR_REPORT}`,
    });
  });

/** Refuses a "latest" answer older than the signing floor, which only a stale source gives. */
export const ensureLatestAtOrAboveFloor = (
  version: string
): Effect.Effect<void, ReleaseVerificationError> =>
  Effect.gen(function* () {
    const floor = yield* SigningFloor;

    if (floor === undefined) return;

    if (semver.valid(version) !== null && semver.gte(version, floor)) return;

    return yield* new ReleaseVerificationError({
      message: `The latest stable Composio CLI release was reported as ${version}, older than ${floor}, the first signed release. ${NOTHING_INSTALLED} ${RETRY_OR_REPORT}`,
    });
  });

export const archiveLargerThanSigned = (assetName: string, file: ManifestFile) =>
  new ReleaseVerificationError({
    message: `The download of ${assetName} is larger than its signed size of ${file.size} bytes. ${NOTHING_INSTALLED} ${RETRY_OR_REPORT}`,
  });

export const verifySignedArchive = (
  data: Uint8Array,
  assetName: string,
  file: ManifestFile
): Effect.Effect<void, ReleaseVerificationError> =>
  Effect.gen(function* () {
    if (data.byteLength !== file.size) {
      return yield* new ReleaseVerificationError({
        message: `The download of ${assetName} is ${data.byteLength} bytes, not its signed size of ${file.size}. ${NOTHING_INSTALLED} ${RETRY_OR_REPORT}`,
      });
    }

    const actual = yield* Effect.promise(() => sha256Hex(data));

    if (actual !== file.sha256) {
      return yield* new ReleaseVerificationError({
        message: `The download of ${assetName} doesn't match its signed SHA-256. ${NOTHING_INSTALLED} ${RETRY_OR_REPORT}`,
      });
    }

    yield* Effect.logDebug(`${assetName} matches its signed size and SHA-256`);
  });
