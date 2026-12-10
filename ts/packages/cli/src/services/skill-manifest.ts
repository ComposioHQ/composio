import * as FileSystem from 'effect/FileSystem';
import * as Path from 'effect/Path';
import { HttpClient } from 'effect/http';
import { Duration, Effect, Option, Schema } from 'effect';
import { APP_CONFIG } from 'src/config';
import { sha256Hex } from 'src/utils/checksums';
import { NodeOs } from './node-os';

export const DEFAULT_SKILL_MANIFEST_URL =
  'https://raw.githubusercontent.com/ComposioHQ/plugins/skills-manifest/manifest.json';

export const SKILL_METADATA_FILENAME = '.composio-skill-meta.json';
export const MANAGED_SKILL_NAME = 'composio';

const MANIFEST_FETCH_TIMEOUT = Duration.seconds(5);
export const SKILL_ZIP_DOWNLOAD_TIMEOUT = Duration.seconds(15);
const MAX_MANIFEST_BYTES = 256 * 1024;
export const MAX_SKILL_ZIP_BYTES = 10 * 1024 * 1024;
const MAX_METADATA_FILE_SIZE = 16 * 1024;

const OFFICIAL_RELEASE_BUNDLE_PATH =
  /^\/ComposioHQ\/plugins\/releases\/download\/skills-[a-f0-9]{7}\/[A-Za-z0-9._-]+\.zip$/u;

const SkillManifestVariantSchema = Schema.Struct({
  version: Schema.String,
  weight: Schema.Int,
  url: Schema.String,
  sha256: Schema.String,
});

const SkillManifestSchema = Schema.fromJsonString(
  Schema.Struct({
    schemaVersion: Schema.Literal(1),
    generatedAt: Schema.String,
    commit: Schema.String,
    defaultVariant: Schema.String,
    variants: Schema.Record(Schema.String, SkillManifestVariantSchema),
  })
);

export type SkillManifest = Schema.Schema.Type<typeof SkillManifestSchema>;
export type SkillManifestVariant = Schema.Schema.Type<typeof SkillManifestVariantSchema>;

const InstalledSkillMetadataSchema = Schema.fromJsonString(
  Schema.Struct({
    version: Schema.String,
    variant: Schema.String,
    sha256: Schema.String,
    installedAt: Schema.String,
  })
);

export type InstalledSkillMetadata = Schema.Schema.Type<typeof InstalledSkillMetadataSchema>;

export interface SelectedSkillVariant {
  readonly variant: string;
  readonly version: string;
  readonly url: string;
  readonly sha256: string;
}

const decodeManifest = Schema.decodeUnknownOption(SkillManifestSchema);
const decodeInstalledMetadata = Schema.decodeUnknownOption(InstalledSkillMetadataSchema);

/**
 * Resolves the official bundle and its release manifest, or a same-origin bundle for an
 * explicit `COMPOSIO_SKILL_MANIFEST_URL` override.
 */
export const resolveSkillBundleSource = (
  bundleUrl: string,
  manifestUrl: string,
  isExplicitManifestOverride: boolean
): { readonly url: string; readonly publishedManifestUrl?: string } | undefined => {
  const parsedBundle = URL.parse(bundleUrl);
  if (!parsedBundle || parsedBundle.username || parsedBundle.password) return undefined;
  if (!isExplicitManifestOverride) {
    if (
      parsedBundle.origin !== 'https://github.com' ||
      !OFFICIAL_RELEASE_BUNDLE_PATH.test(parsedBundle.pathname) ||
      parsedBundle.search ||
      parsedBundle.hash
    ) {
      return undefined;
    }
    return {
      url: parsedBundle.href,
      publishedManifestUrl: new URL('manifest.json', parsedBundle).href,
    };
  }
  const parsedManifest = URL.parse(manifestUrl);
  if (
    (parsedBundle.protocol !== 'https:' && parsedBundle.protocol !== 'http:') ||
    parsedBundle.origin !== parsedManifest?.origin
  ) {
    return undefined;
  }
  return { url: parsedBundle.href };
};

/**
 * Deterministically selects a skill variant from `manifest`:
 * 1. Explicit `overrideVariant` when it names a variant in `manifest.variants`.
 * 2. Previously installed `stickyVariant` when it still has `weight > 0` in `manifest.variants`.
 * 3. Weighted SHA-256 bucketing of `bucketKey` over variants sorted by name.
 * 4. `manifest.defaultVariant` fallback.
 */
export const selectSkillVariant = (params: {
  readonly manifest: SkillManifest;
  readonly bucketKey: string;
  readonly overrideVariant?: string;
  readonly stickyVariant?: string;
}): Effect.Effect<Option.Option<SelectedSkillVariant>> =>
  Effect.gen(function* () {
    const { manifest, bucketKey, overrideVariant, stickyVariant } = params;
    const trimmedOverride = overrideVariant?.trim();
    if (
      trimmedOverride &&
      Object.prototype.hasOwnProperty.call(manifest.variants, trimmedOverride)
    ) {
      const chosen = manifest.variants[trimmedOverride]!;
      return Option.some({
        variant: trimmedOverride,
        version: chosen.version,
        url: chosen.url,
        sha256: chosen.sha256,
      });
    }

    if (
      stickyVariant &&
      Object.prototype.hasOwnProperty.call(manifest.variants, stickyVariant) &&
      manifest.variants[stickyVariant]!.weight > 0
    ) {
      const chosen = manifest.variants[stickyVariant]!;
      return Option.some({
        variant: stickyVariant,
        version: chosen.version,
        url: chosen.url,
        sha256: chosen.sha256,
      });
    }

    const entries = Object.entries(manifest.variants)
      .filter(([, entry]) => entry.weight > 0)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

    const totalWeight = entries.reduce((sum, [, entry]) => sum + entry.weight, 0);
    if (totalWeight > 0) {
      const digest = yield* Effect.tryPromise({
        try: () => sha256Hex(new TextEncoder().encode(bucketKey)),
        catch: () => undefined,
      }).pipe(Effect.orElseSucceed(() => undefined));

      if (digest !== undefined) {
        const bucket = Number.parseInt(digest.slice(0, 8), 16) % totalWeight;
        let cursor = 0;
        for (const [variant, entry] of entries) {
          cursor += entry.weight;
          if (bucket < cursor) {
            return Option.some({
              variant,
              version: entry.version,
              url: entry.url,
              sha256: entry.sha256,
            });
          }
        }
      }
    }

    if (!Object.prototype.hasOwnProperty.call(manifest.variants, manifest.defaultVariant)) {
      return Option.none<SelectedSkillVariant>();
    }
    const fallback = manifest.variants[manifest.defaultVariant]!;
    return Option.some({
      variant: manifest.defaultVariant,
      version: fallback.version,
      url: fallback.url,
      sha256: fallback.sha256,
    });
  });

export const resolveSkillManifestUrl = Effect.map(
  Effect.orDie(APP_CONFIG.SKILL_MANIFEST_URL),
  override => override ?? DEFAULT_SKILL_MANIFEST_URL
);

export const resolveSkillVariantOverride = Effect.orDie(APP_CONFIG.SKILL_VARIANT);

/**
 * Fetches and decodes the decoupled skill manifest with a single timeout covering both
 * headers and body and a 256 KiB size cap. Returns `None` on any error.
 */
export const fetchSkillManifest = (httpClient: HttpClient.HttpClient, url: string) =>
  httpClient.get(url).pipe(
    Effect.flatMap(response =>
      response.status >= 200 && response.status < 300
        ? response.text.pipe(
            Effect.map(text =>
              new TextEncoder().encode(text).byteLength <= MAX_MANIFEST_BYTES
                ? decodeManifest(text)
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
 * Reads `~/.agents/skills/composio/.composio-skill-meta.json` when it is a small regular file.
 * Returns `None` if absent, symlinked, unreadable, or invalid.
 */
export const readInstalledSkillMetadata = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const { homedir } = yield* NodeOs;
  const metaPath = path.join(
    homedir,
    '.agents',
    'skills',
    MANAGED_SKILL_NAME,
    SKILL_METADATA_FILENAME
  );
  const info = yield* fs.lstat(metaPath);
  if (info.type !== 'File' || Number(info.size) > MAX_METADATA_FILE_SIZE) {
    return Option.none<InstalledSkillMetadata>();
  }
  const raw = yield* fs.readFileString(metaPath);
  return decodeInstalledMetadata(raw);
}).pipe(Effect.orElseSucceed(() => Option.none<InstalledSkillMetadata>()));
