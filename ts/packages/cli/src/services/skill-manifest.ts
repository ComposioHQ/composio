import * as FileSystem from 'effect/FileSystem';
import * as Path from 'effect/Path';
import { HttpClient } from 'effect/http';
import { Duration, Effect, Option, Schema, SchemaGetter } from 'effect';
import semver from 'semver';
import { APP_CONFIG } from 'src/config';
import { sha256Hex } from 'src/utils/checksums';
import { NodeOs } from './node-os';

export const DEFAULT_SKILL_MANIFEST_URL =
  'https://raw.githubusercontent.com/ComposioHQ/plugins/skills-manifest/manifest.json';

export const SKILL_METADATA_FILENAME = '.composio-skill-meta.json';
export const MANAGED_SKILL_NAME = 'composio-cli';

const MANIFEST_FETCH_TIMEOUT = Duration.seconds(5);
export const SKILL_ZIP_DOWNLOAD_TIMEOUT = Duration.seconds(15);
const MAX_MANIFEST_BYTES = 256 * 1024;
export const MAX_SKILL_ZIP_BYTES = 10 * 1024 * 1024;
const MAX_METADATA_FILE_SIZE = 16 * 1024;

const OFFICIAL_RELEASE_BUNDLE_PATH =
  /^\/ComposioHQ\/plugins\/releases\/download\/skills-[a-f0-9]{7}\/[A-Za-z0-9._-]+\.zip$/u;

const SkillVersionSchema = Schema.NonEmptyString.check(
  Schema.makeFilter(version => semver.valid(version) !== null)
);

const Sha256Schema = Schema.String.pipe(
  Schema.check(Schema.isPattern(/^[a-f0-9]{64}$/iu)),
  Schema.decodeTo(Schema.String, {
    decode: SchemaGetter.transform(value => value.toLowerCase()),
    encode: SchemaGetter.passthrough(),
  })
);

const SkillManifestVariantSchema = Schema.Struct({
  version: SkillVersionSchema,
  weight: Schema.Int,
  url: Schema.URLFromString,
  sha256: Sha256Schema,
});

const SkillManifestSchema = Schema.fromJsonString(
  Schema.Struct({
    schemaVersion: Schema.Literal(1),
    generatedAt: Schema.String,
    commit: Schema.String,
    defaultVariant: Schema.NonEmptyString,
    variants: Schema.Record(Schema.NonEmptyString, SkillManifestVariantSchema),
  })
);

type SkillVariant = Schema.Schema.Type<typeof SkillManifestVariantSchema> & {
  readonly variant: string;
};

type SkillManifest = {
  readonly defaultVariant: SkillVariant;
  readonly variants: ReadonlyMap<string, SkillVariant>;
};

const decodeManifest = Schema.decodeUnknownOption(SkillManifestSchema);

export const decodeSkillManifest = (text: string): Option.Option<SkillManifest> =>
  Option.flatMap(decodeManifest(text), manifest => {
    const variants = new Map(
      Object.entries(manifest.variants).map(([variant, value]) => [variant, { ...value, variant }])
    );

    return Option.map(
      Option.fromUndefinedOr(variants.get(manifest.defaultVariant)),
      defaultVariant => ({
        defaultVariant,
        variants,
      })
    );
  });

const InstalledSkillMetadataSchema = Schema.fromJsonString(
  Schema.Struct({
    version: SkillVersionSchema,
    variant: Schema.NonEmptyString,
    sha256: Sha256Schema,
    installedAt: Schema.String,
  })
);

export type InstalledSkillMetadata = Schema.Schema.Type<typeof InstalledSkillMetadataSchema>;

const decodeInstalledMetadata = Schema.decodeUnknownOption(InstalledSkillMetadataSchema);

export type SkillManifestSource = {
  readonly kind: 'official' | 'override';
  readonly url: URL;
};

type SkillBundleSource =
  { readonly kind: 'official'; readonly publishedManifestUrl: URL } | { readonly kind: 'override' };

export type SelectedSkillVariant = SkillVariant & { readonly source: SkillBundleSource };

export const resolveSkillBundleSource = (
  bundle: URL,
  manifest: SkillManifestSource
): Option.Option<SkillBundleSource> => {
  if (bundle.username || bundle.password) return Option.none();

  if (manifest.kind === 'override') {
    return (bundle.protocol === 'https:' || bundle.protocol === 'http:') &&
      bundle.origin === manifest.url.origin
      ? Option.some({ kind: 'override' })
      : Option.none();
  }

  if (
    bundle.origin !== 'https://github.com' ||
    !OFFICIAL_RELEASE_BUNDLE_PATH.test(bundle.pathname) ||
    bundle.search ||
    bundle.hash
  ) {
    return Option.none();
  }

  return Option.some({ kind: 'official', publishedManifestUrl: new URL('manifest.json', bundle) });
};

/**
 * Selects an explicit override, an active sticky variant, a weighted bucket, or the
 * decoded default. Sorting by name keeps assignment independent of manifest key order.
 */
export const selectSkillVariant = ({
  manifest,
  bucketKey,
  overrideVariant = Option.none<string>(),
  stickyVariant = Option.none<string>(),
}: {
  readonly manifest: SkillManifest;
  readonly bucketKey: string;
  readonly overrideVariant?: Option.Option<string>;
  readonly stickyVariant?: Option.Option<string>;
}) =>
  Effect.gen(function* () {
    const findVariant = (name: string) => Option.fromUndefinedOr(manifest.variants.get(name));

    const preferred = Option.orElse(Option.flatMap(overrideVariant, findVariant), () =>
      Option.flatMap(stickyVariant, findVariant).pipe(Option.filter(variant => variant.weight > 0))
    );

    if (Option.isSome(preferred)) return preferred.value;

    const entries = [...manifest.variants.values()]
      .filter(entry => entry.weight > 0)
      .sort((a, b) => (a.variant < b.variant ? -1 : a.variant > b.variant ? 1 : 0));
    const totalWeight = entries.reduce((sum, entry) => sum + entry.weight, 0);

    if (totalWeight === 0) return manifest.defaultVariant;

    return yield* Effect.tryPromise({
      try: () => sha256Hex(new TextEncoder().encode(bucketKey)),
      catch: cause => cause,
    }).pipe(
      Effect.map(digest => {
        const bucket = Number.parseInt(digest.slice(0, 8), 16) % totalWeight;

        let cursor = 0;

        for (const entry of entries) {
          cursor += entry.weight;

          if (bucket < cursor) return entry;
        }

        return manifest.defaultVariant;
      }),
      Effect.orElseSucceed(() => manifest.defaultVariant)
    );
  });

export const resolveSkillManifestSource = Effect.map(
  Effect.orDie(APP_CONFIG.SKILL_MANIFEST_URL),
  override => {
    if (override === undefined) {
      return Option.some<SkillManifestSource>({
        kind: 'official',
        url: new URL(DEFAULT_SKILL_MANIFEST_URL),
      });
    }

    return Option.map(Schema.decodeUnknownOption(Schema.URLFromString)(override), url => ({
      kind: 'override' as const,
      url,
    }));
  }
);

export const resolveSkillVariantOverride = Effect.map(
  Effect.orDie(APP_CONFIG.SKILL_VARIANT),
  Option.fromUndefinedOr
);

/**
 * Fetches and decodes the decoupled skill manifest with a single timeout covering both
 * headers and body and a 256 KiB size cap. Returns `None` on any error.
 */
export const fetchSkillManifest = (httpClient: HttpClient.HttpClient, url: URL) =>
  httpClient.get(url).pipe(
    Effect.flatMap(response =>
      response.status >= 200 && response.status < 300
        ? response.text.pipe(
            Effect.map(text =>
              new TextEncoder().encode(text).byteLength <= MAX_MANIFEST_BYTES
                ? decodeSkillManifest(text)
                : Option.none<SkillManifest>()
            )
          )
        : Effect.succeed(Option.none<SkillManifest>())
    ),
    Effect.timeoutOption(MANIFEST_FETCH_TIMEOUT),
    Effect.map(Option.flatten),
    Effect.orElseSucceed(() => Option.none<SkillManifest>())
  );

/**
 * Reads `<skillDir>/.composio-skill-meta.json` when it is a small regular file.
 * Returns `None` if absent, symlinked, unreadable, or invalid.
 */
export const readInstalledSkillMetadataAt = (skillDir: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const metaPath = path.join(skillDir, SKILL_METADATA_FILENAME);
    const info = yield* fs.lstat(metaPath);

    if (info.type !== 'File' || Number(info.size) > MAX_METADATA_FILE_SIZE) {
      return Option.none<InstalledSkillMetadata>();
    }

    const raw = yield* fs.readFileString(metaPath);

    return decodeInstalledMetadata(raw);
  }).pipe(Effect.orElseSucceed(() => Option.none<InstalledSkillMetadata>()));

/**
 * Reads `~/.agents/skills/composio-cli/.composio-skill-meta.json` when it is a small regular file.
 * Returns `None` if absent, symlinked, unreadable, or invalid.
 */
export const readInstalledSkillMetadata = Effect.gen(function* () {
  const path = yield* Path.Path;
  const { homedir } = yield* NodeOs;

  return yield* readInstalledSkillMetadataAt(
    path.join(homedir, '.agents', 'skills', MANAGED_SKILL_NAME)
  );
});
