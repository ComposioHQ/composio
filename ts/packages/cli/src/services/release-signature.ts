import { Context, Data, Effect, Layer } from 'effect';
import type { CliReleaseChannel } from 'src/constants';
import { RELEASE_KEYS_PEM } from 'src/release-keys';

/**
 * Set only when `scripts/self-update-check.ts` builds a copy of the CLI that trusts a throwaway key,
 * so the check can sign a release for it. Every other build trusts the pinned keys.
 */
declare const __COMPOSIO_CLI_CHECK_RELEASE_KEYS__: string | undefined;

/**
 * Signed release metadata for the CLI: the per-release manifest, the stable index and the
 * key list. Each is LF-ended text whose first line names its kind, signed with RSA PKCS#1
 * v1.5 over SHA-256. The signature is checked before any line is parsed.
 */

export const MANIFEST_ASSET = 'cli-release-manifest.txt';
export const SIGNATURE_SUFFIX = '.sig';
export const STABLE_INDEX_FILE = 'stable-index.txt';
export const KEY_LIST_FILE = 'release-keys.txt';
export const CLI_PRODUCT = 'composio-cli';

export const MANIFEST_HEADER = 'composio-cli release manifest v1';
export const STABLE_INDEX_HEADER = 'composio-cli stable index v1';
export const KEY_LIST_HEADER = 'composio-cli release keys v1';

/** Largest manifest, index or key list a client reads; larger bodies are refused. */
export const MAX_SIGNED_TEXT_BYTES = 64 * 1024;
/** Largest detached signature a client reads. RSA-3072 signatures are 384 bytes. */
export const MAX_SIGNATURE_BYTES = 1024;

export type KeyRole = 'beta' | 'stable' | 'recovery';
export type ReleaseChannel = CliReleaseChannel;

export interface PinnedKey {
  readonly role: KeyRole;
  /** DER-encoded SubjectPublicKeyInfo. */
  readonly spki: Uint8Array;
}

export type SignatureFailure =
  'signature' | 'product' | 'version' | 'channel' | 'format' | 'missing-file' | 'sequence';

export class ReleaseSignatureInvalid extends Data.TaggedError('services/ReleaseSignatureInvalid')<{
  readonly reason: SignatureFailure;
  readonly message: string;
}> {}

const invalid = (reason: SignatureFailure, message: string) =>
  new ReleaseSignatureInvalid({ reason, message });

/** Which roles may sign each kind of document. The recovery key may sign anything. */
export const ROLES_FOR = {
  beta: ['beta', 'recovery'],
  stable: ['stable', 'recovery'],
  index: ['stable', 'recovery'],
  keyList: ['recovery'],
} as const satisfies Record<string, ReadonlyArray<KeyRole>>;

/** The channel an exact version must be signed for: a prerelease is a beta, a plain version is stable. */
export const channelForVersion = (version: string): ReleaseChannel =>
  version.includes('-') ? 'beta' : 'stable';

const KEY_ROLES: ReadonlyArray<KeyRole> = ['beta', 'stable', 'recovery'];
const isKeyRole = (value: string): value is KeyRole => KEY_ROLES.some(role => role === value);

const BASE64_PATTERN = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/u;

const decodeBase64 = (value: string): Uint8Array | undefined =>
  value.length > 0 && BASE64_PATTERN.test(value)
    ? Uint8Array.from(atob(value), char => char.charCodeAt(0))
    : undefined;

/**
 * Reads `release-keys.pem`: each PEM public key is preceded by a `# role <role>` line.
 * A key with no role line, or an unknown role, is an error, so a malformed key file can't
 * silently pin nothing.
 */
export const parsePinnedKeys = (pem: string): ReadonlyArray<PinnedKey> => {
  const keys: PinnedKey[] = [];
  const pattern =
    /^# role ([a-z]+)\n-----BEGIN PUBLIC KEY-----\n([A-Za-z0-9+/=\n]+?)\n-----END PUBLIC KEY-----$/gmu;

  for (const match of pem.matchAll(pattern)) {
    const [, role = '', body = ''] = match;
    const spki = decodeBase64(body.replaceAll('\n', ''));

    if (!isKeyRole(role) || !spki)
      throw new Error(`release-keys.pem has an invalid key for role "${role}"`);

    keys.push({ role, spki });
  }

  if (keys.length !== (pem.match(/-----BEGIN PUBLIC KEY-----/gu) ?? []).length) {
    throw new Error('release-keys.pem has a public key without a "# role" line');
  }

  return keys;
};

/** The keys every release client trusts. Tests provide their own. */
export class ReleaseKeys extends Context.Service<ReleaseKeys, ReadonlyArray<PinnedKey>>()(
  'services/ReleaseKeys'
) {
  static readonly Default: Layer.Layer<ReleaseKeys> = Layer.sync(ReleaseKeys, () =>
    parsePinnedKeys(
      typeof __COMPOSIO_CLI_CHECK_RELEASE_KEYS__ === 'undefined'
        ? RELEASE_KEYS_PEM
        : __COMPOSIO_CLI_CHECK_RELEASE_KEYS__
    )
  );
}

const toArrayBuffer = (bytes: Uint8Array): ArrayBuffer => {
  const buffer = new ArrayBuffer(bytes.byteLength);

  new Uint8Array(buffer).set(bytes);
  return buffer;
};

const RSA = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' } as const;

const verifyWithKey = (key: PinnedKey, data: Uint8Array, signature: Uint8Array) =>
  Effect.tryPromise(async () => {
    const publicKey = await crypto.subtle.importKey('spki', toArrayBuffer(key.spki), RSA, false, [
      'verify',
    ]);

    return crypto.subtle.verify(RSA.name, publicKey, toArrayBuffer(signature), toArrayBuffer(data));
  }).pipe(Effect.orElseSucceed(() => false));

/**
 * The role of the first key in `roles` whose signature over `data` verifies, or fails with
 * reason `signature`.
 */
export const verifySignature = (
  data: Uint8Array,
  signature: Uint8Array,
  keys: ReadonlyArray<PinnedKey>,
  roles: ReadonlyArray<KeyRole>
): Effect.Effect<KeyRole, ReleaseSignatureInvalid> =>
  Effect.gen(function* () {
    if (data.byteLength > MAX_SIGNED_TEXT_BYTES || signature.byteLength > MAX_SIGNATURE_BYTES) {
      return yield* invalid(
        'signature',
        'The signed file or its signature is larger than allowed.'
      );
    }

    for (const key of keys) {
      if (!roles.includes(key.role)) continue;

      if (yield* verifyWithKey(key, data, signature)) return key.role;
    }

    return yield* invalid('signature', 'The signature does not match any trusted release key.');
  });

interface SignedLines {
  readonly singletons: ReadonlyMap<string, string>;
  readonly repeated: ReadonlyArray<readonly [key: string, value: string]>;
}

/**
 * Splits signed text into `key value` lines after checking the header. Keys in `repeatable`
 * may appear many times; any other key may appear once. Unknown keys are kept, so a newer
 * writer can add fields older readers skip.
 */
const readSignedLines = (
  bytes: Uint8Array,
  header: string,
  repeatable: ReadonlyArray<string>
): Effect.Effect<SignedLines, ReleaseSignatureInvalid> =>
  Effect.gen(function* () {
    const text = yield* Effect.try({
      try: () => new TextDecoder('utf-8', { fatal: true }).decode(bytes),
      catch: () => invalid('format', 'The signed file is not UTF-8 text.'),
    });

    if (text.includes('\r'))
      return yield* invalid('format', 'The signed file has CR line endings.');

    if (!text.endsWith('\n'))
      return yield* invalid('format', 'The signed file does not end with a newline.');

    const [first, ...lines] = text.slice(0, -1).split('\n');

    if (first !== header)
      return yield* invalid('format', `Expected "${header}" as the first line.`);

    const singletons = new Map<string, string>();
    const repeated: Array<readonly [string, string]> = [];

    for (const line of lines) {
      const space = line.indexOf(' ');

      if (space <= 0) return yield* invalid('format', `Malformed line: "${line}"`);

      const key = line.slice(0, space);
      const value = line.slice(space + 1);

      if (repeatable.includes(key)) {
        repeated.push([key, value]);
      } else if (singletons.has(key)) {
        return yield* invalid('format', `Duplicate "${key}" line.`);
      } else {
        singletons.set(key, value);
      }
    }

    return { singletons, repeated };
  });

const required = (lines: SignedLines, key: string) =>
  Effect.fromNullishOr(lines.singletons.get(key)).pipe(
    Effect.mapError(() => invalid('format', `Missing "${key}" line.`))
  );

const VERSION_PATTERN = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/u;
const SHA256_PATTERN = /^[a-f0-9]{64}$/u;
const COUNT_PATTERN = /^(?:0|[1-9]\d{0,15})$/u;

const readCount = (value: string, key: string) =>
  COUNT_PATTERN.test(value)
    ? Effect.succeed(Number(value))
    : Effect.fail(invalid('format', `"${key}" is not a whole number.`));

export interface ManifestFile {
  readonly sha256: string;
  readonly size: number;
}

export interface ReleaseManifestV1 {
  readonly product: string;
  readonly version: string;
  readonly channel: ReleaseChannel;
  readonly releasedAt: Date;
  readonly soakHours: number;
  readonly files: ReadonlyMap<string, ManifestFile>;
}

/** Parses a manifest whose signature was already verified. */
export const parseManifest = (
  bytes: Uint8Array
): Effect.Effect<ReleaseManifestV1, ReleaseSignatureInvalid> =>
  Effect.gen(function* () {
    const lines = yield* readSignedLines(bytes, MANIFEST_HEADER, ['file']);
    const product = yield* required(lines, 'product');
    const version = yield* required(lines, 'version');
    const channel = yield* required(lines, 'channel');
    const releasedAtText = yield* required(lines, 'released_at');
    const soakHours = yield* readCount(yield* required(lines, 'soak_hours'), 'soak_hours');
    const releasedAt = new Date(releasedAtText);

    if (!VERSION_PATTERN.test(version))
      return yield* invalid('format', `Invalid version "${version}".`);

    if (channel !== 'stable' && channel !== 'beta') {
      return yield* invalid('format', `Invalid channel "${channel}".`);
    }

    if (Number.isNaN(releasedAt.getTime())) {
      return yield* invalid('format', `Invalid released_at "${releasedAtText}".`);
    }

    const files = new Map<string, ManifestFile>();

    for (const [, value] of lines.repeated) {
      const [name, sha256, sizeText, ...rest] = value.split(' ');

      if (!name || !sha256 || !sizeText || rest.length > 0 || !SHA256_PATTERN.test(sha256)) {
        return yield* invalid('format', `Malformed file line: "${value}"`);
      }

      if (files.has(name)) return yield* invalid('format', `Duplicate file line for ${name}.`);

      files.set(name, { sha256, size: yield* readCount(sizeText, 'file size') });
    }

    return { product, version, channel, releasedAt, soakHours, files };
  });

export interface ManifestExpectation {
  readonly version: string;
  /** Defaults to the channel the version's form implies. */
  readonly channel?: ReleaseChannel;
}

/**
 * Verifies a downloaded manifest and binds it to the release that was asked for. The channel
 * decides which keys may have signed it, so a beta key can never vouch for a stable release.
 */
export const verifyManifest = (
  manifest: Uint8Array,
  signature: Uint8Array,
  keys: ReadonlyArray<PinnedKey>,
  expected: ManifestExpectation
): Effect.Effect<ReleaseManifestV1, ReleaseSignatureInvalid> =>
  Effect.gen(function* () {
    const channel = expected.channel ?? channelForVersion(expected.version);

    yield* verifySignature(manifest, signature, keys, ROLES_FOR[channel]);

    const parsed = yield* parseManifest(manifest);

    if (parsed.product !== CLI_PRODUCT) {
      return yield* invalid(
        'product',
        `The manifest is for "${parsed.product}", not ${CLI_PRODUCT}.`
      );
    }

    if (parsed.version !== expected.version) {
      return yield* invalid(
        'version',
        `The manifest is for version ${parsed.version}, not ${expected.version}.`
      );
    }

    if (parsed.channel !== channel) {
      return yield* invalid(
        'channel',
        `The manifest is for the ${parsed.channel} channel, not ${channel}.`
      );
    }

    return parsed;
  });

export const manifestFile = (
  manifest: ReleaseManifestV1,
  assetName: string
): Effect.Effect<ManifestFile, ReleaseSignatureInvalid> =>
  Effect.fromNullishOr(manifest.files.get(assetName)).pipe(
    Effect.mapError(() =>
      invalid(
        'missing-file',
        `The signed manifest for ${manifest.version} does not list ${assetName}.`
      )
    )
  );

export interface StableIndex {
  readonly sequence: number;
  readonly signedAt: Date;
  /** Stable versions, newest first. */
  readonly releases: ReadonlyArray<string>;
}

/**
 * Verifies the stable index. `minimumSequence` is the highest sequence this install has
 * seen; an older index is refused so a replayed list can't bring back a withdrawn release.
 */
export const verifyStableIndex = (
  index: Uint8Array,
  signature: Uint8Array,
  keys: ReadonlyArray<PinnedKey>,
  minimumSequence = 0
): Effect.Effect<StableIndex, ReleaseSignatureInvalid> =>
  Effect.gen(function* () {
    yield* verifySignature(index, signature, keys, ROLES_FOR.index);

    const lines = yield* readSignedLines(index, STABLE_INDEX_HEADER, ['release']);
    const sequence = yield* readCount(yield* required(lines, 'sequence'), 'sequence');
    const signedAtText = yield* required(lines, 'signed_at');
    const signedAt = new Date(signedAtText);
    const releases = lines.repeated.map(([, version]) => version);

    if (Number.isNaN(signedAt.getTime())) {
      return yield* invalid('format', `Invalid signed_at "${signedAtText}".`);
    }

    if (
      releases.some(
        version => !VERSION_PATTERN.test(version) || channelForVersion(version) !== 'stable'
      )
    ) {
      return yield* invalid(
        'format',
        'The stable index lists a version that is not a stable release.'
      );
    }

    if (new Set(releases).size !== releases.length) {
      return yield* invalid('format', 'The stable index lists a version twice.');
    }

    if (sequence < minimumSequence) {
      return yield* invalid(
        'sequence',
        `The stable index is older (sequence ${sequence}) than one already seen (${minimumSequence}).`
      );
    }

    return { sequence, signedAt, releases };
  });

export interface KeyList {
  readonly sequence: number;
  readonly keys: ReadonlyArray<PinnedKey>;
}

/**
 * Verifies a key list, which only the recovery key may sign. It names the CI keys that
 * replaced rotated ones, so a client that missed every release since a rotation still learns
 * them.
 */
export const verifyKeyList = (
  list: Uint8Array,
  signature: Uint8Array,
  keys: ReadonlyArray<PinnedKey>,
  minimumSequence = 0
): Effect.Effect<KeyList, ReleaseSignatureInvalid> =>
  Effect.gen(function* () {
    yield* verifySignature(list, signature, keys, ROLES_FOR.keyList);

    const lines = yield* readSignedLines(list, KEY_LIST_HEADER, ['key']);
    const sequence = yield* readCount(yield* required(lines, 'sequence'), 'sequence');
    const listed: PinnedKey[] = [];

    for (const [, value] of lines.repeated) {
      const [role = '', body = '', ...rest] = value.split(' ');
      const spki = decodeBase64(body);

      if (role === 'recovery' || !isKeyRole(role) || !spki || rest.length > 0) {
        return yield* invalid('format', `Malformed key line: "${value}"`);
      }

      listed.push({ role, spki });
    }

    if (sequence < minimumSequence) {
      return yield* invalid(
        'sequence',
        `The key list is older (sequence ${sequence}) than one already seen (${minimumSequence}).`
      );
    }

    return { sequence, keys: listed };
  });
