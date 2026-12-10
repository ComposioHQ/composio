// eslint-disable-next-line no-restricted-imports -- FileSystem.symlink cannot create a Windows junction, the only directory link that works without Developer Mode or administrator rights.
import { symlink } from 'node:fs/promises';
import { Data, DateTime, Effect, FileSystem, Option, Path } from 'effect';
import { HttpClient } from 'effect/http';
import { readInstallId } from 'src/analytics/dispatch';
import { NodeOs } from 'src/services/node-os';
import {
  fetchSkillManifest,
  MANAGED_SKILL_NAME,
  MAX_SKILL_ZIP_BYTES,
  readInstalledSkillMetadata,
  resolveSkillBundleSource,
  resolveSkillManifestUrl,
  resolveSkillVariantOverride,
  selectSkillVariant,
  SKILL_METADATA_FILENAME,
  SKILL_ZIP_DOWNLOAD_TIMEOUT,
  type InstalledSkillMetadata,
  type SelectedSkillVariant,
} from 'src/services/skill-manifest';
import { TerminalUI } from 'src/services/terminal-ui';
import { APP_CONFIG, GITHUB_CONFIG, type GitHubConfig } from 'src/config';
import { APP_VERSION, type CliReleaseChannel } from 'src/constants';
import { resolveRunningCliReleaseTag } from 'src/services/run-companion-modules';
import {
  fetchLatestCliRelease,
  fetchCliReleaseByTag,
  fetchLatestStableTagFromMetadata,
  isOfficialReleaseSource,
  releaseAssetDownloadUrl,
  type GitHubRelease,
  type GitHubRepoConfig,
} from 'src/effects/resolve-cli-release';
import { parseChecksumsText, readSha256, sha256Hex } from 'src/utils/checksums';
import { extractZipSafely } from 'src/utils/extract-zip-safely';

const SKILL_NAME = 'composio-cli';
const SKILL_ASSET_NAME = 'composio-skill.zip';
const CHECKSUMS_ASSET_NAME = 'checksums.txt';
export const SKILL_RELEASE_TAG_FILENAME = '.composio-release-tag';
export type SkillReleaseChannel = CliReleaseChannel;
export type SkillInstallTarget = 'claude' | 'codex' | 'openclaw';

const SKILL_NAME_PATTERN = /^[A-Za-z0-9._-]+$/;

const SKILL_TARGET_LABELS: Record<SkillInstallTarget, string> = {
  claude: 'Claude Code',
  codex: 'Codex',
  openclaw: 'OpenClaw',
};

const SKILL_TARGET_DIRECTORIES: Record<SkillInstallTarget, ReadonlyArray<string>> = {
  claude: ['.claude', 'skills'],
  codex: ['.codex', 'skills'],
  openclaw: ['.openclaw', 'skills'],
};

export class SkillInstallError extends Data.TaggedError('effects/SkillInstallError')<{
  readonly cause?: unknown;
  readonly message: string;
  readonly phase: 'release' | 'download' | 'extract';
  readonly status?: number;
}> {}

const hasSkillAsset = (release: GitHubRelease) =>
  release.assets.some(asset => asset.name === SKILL_ASSET_NAME);

const verifySkillChecksum = ({
  data,
  expectedHash,
  tag,
}: {
  data: Uint8Array;
  expectedHash: string;
  tag: string;
}) =>
  Effect.gen(function* () {
    const actualHash = yield* Effect.tryPromise({
      try: () => sha256Hex(data),
      catch: cause =>
        new SkillInstallError({
          cause,
          message: 'Failed to compute the skill checksum',
          phase: 'download',
        }),
    });
    if (actualHash !== expectedHash) {
      return yield* new SkillInstallError({
        message: `Checksum mismatch for ${SKILL_ASSET_NAME} in release ${tag}\n  Expected: ${expectedHash}\n  Actual:   ${actualHash}`,
        phase: 'download',
      });
    }
  });

/** The body of a 2xx response to a GET of `url`, or None when the request or status failed. */
const downloadIfAvailable = (httpClient: HttpClient.HttpClient, url: string) =>
  httpClient.get(url).pipe(
    Effect.flatMap(response =>
      response.status >= 200 && response.status < 300
        ? Effect.map(response.arrayBuffer, body => Option.some(new Uint8Array(body)))
        : Effect.succeed(Option.none<Uint8Array>())
    ),
    Effect.catch(() => Effect.succeed(Option.none<Uint8Array>()))
  );

/**
 * Downloads the skill and checksums.txt straight from the official release's download path,
 * which GitHub serves outside the REST API and its anonymous rate limit, and verifies the
 * skill against the manifest. None when either file or the manifest entry is unavailable
 * there, so the caller falls back to the release API.
 */
const downloadOfficialSkill = ({
  githubConfig,
  httpClient,
  tag,
}: {
  githubConfig: GitHubRepoConfig;
  httpClient: HttpClient.HttpClient;
  tag: string;
}) =>
  Effect.gen(function* () {
    const [skill, checksums] = yield* Effect.all(
      [SKILL_ASSET_NAME, CHECKSUMS_ASSET_NAME].map(assetName =>
        downloadIfAvailable(httpClient, releaseAssetDownloadUrl({ assetName, githubConfig, tag }))
      ),
      { concurrency: 'unbounded' }
    );
    const expectedHash = Option.flatMap(checksums, manifest =>
      Option.fromNullishOr(
        readSha256(parseChecksumsText(new TextDecoder().decode(manifest)).get(SKILL_ASSET_NAME))
      )
    );
    return yield* Option.match(Option.all([skill, expectedHash]), {
      onNone: () =>
        Effect.logDebug(
          `Release download path has no verifiable ${SKILL_ASSET_NAME} for ${tag}; using the release API`
        ).pipe(Effect.as(Option.none<Uint8Array>())),
      onSome: ([data, hash]) =>
        verifySkillChecksum({ data, expectedHash: hash, tag }).pipe(Effect.as(Option.some(data))),
    });
  });

/**
 * Finds the skill through the release API, for mirrors and custom sources, and for official
 * releases whose download path lacked it. Verifies the GitHub asset digest when present.
 */
const downloadSkillFromReleaseApi = ({
  githubConfig,
  httpClient,
  tag,
}: {
  githubConfig: GitHubRepoConfig;
  httpClient: HttpClient.HttpClient;
  tag: string;
}) =>
  Effect.gen(function* () {
    const release = yield* fetchCliReleaseByTag({ githubConfig, httpClient, tag }).pipe(
      Effect.mapError(
        error =>
          new SkillInstallError({
            cause: error,
            message: error.message,
            phase: 'release',
            status: error.status,
          })
      )
    );

    const skillAsset = release.assets.find(a => a.name === SKILL_ASSET_NAME);
    if (!skillAsset) {
      return yield* Effect.fail(
        new SkillInstallError({
          message: `Skill asset ${SKILL_ASSET_NAME} not found in release ${tag}`,
          phase: 'release',
        })
      );
    }

    const downloadResponse = yield* httpClient.get(skillAsset.browser_download_url).pipe(
      Effect.mapError(
        cause =>
          new SkillInstallError({
            cause,
            message: 'Failed to download skill',
            phase: 'download',
          })
      )
    );

    if (downloadResponse.status < 200 || downloadResponse.status >= 300) {
      return yield* Effect.fail(
        new SkillInstallError({
          message: `Failed to download skill (HTTP ${downloadResponse.status})`,
          phase: 'download',
          status: downloadResponse.status,
        })
      );
    }

    const zipData = yield* downloadResponse.arrayBuffer.pipe(
      Effect.map(body => new Uint8Array(body)),
      Effect.mapError(
        cause =>
          new SkillInstallError({
            cause,
            message: 'Failed to read skill zip data',
            phase: 'download',
          })
      )
    );

    const expectedHash = readSha256(/^sha256:(.*)$/u.exec(skillAsset.digest ?? '')?.[1]);
    if (expectedHash) {
      yield* verifySkillChecksum({ data: zipData, expectedHash, tag });
    }
    return zipData;
  });

export const resolveInstalledSkillName = (skillName?: string): string => {
  const normalized = skillName?.trim();
  if (!normalized) {
    return SKILL_NAME;
  }
  if (normalized === '.' || normalized === '..' || !SKILL_NAME_PATTERN.test(normalized)) {
    throw new Error(
      'Invalid skill name. Use letters, numbers, dots, underscores, or hyphens only.'
    );
  }
  return normalized;
};

export const resolveTargetSkillPath = ({
  home,
  path,
  skillName,
  target,
}: {
  home: string;
  path: Path.Path;
  skillName: string;
  target: SkillInstallTarget;
}): string => path.join(home, ...SKILL_TARGET_DIRECTORIES[target], skillName);

const resolveTargetLabel = (target: SkillInstallTarget): string => SKILL_TARGET_LABELS[target];

export const inferSkillReleaseChannel = (tagOrVersion: string): SkillReleaseChannel =>
  tagOrVersion.includes('-beta.') ? 'beta' : 'stable';

export const resolveSkillReleaseTag = ({
  channel,
  githubConfig,
  httpClient,
  installedReleaseTag,
  releaseTag,
}: {
  channel?: SkillReleaseChannel;
  githubConfig: GitHubConfig;
  httpClient: HttpClient.HttpClient;
  installedReleaseTag?: string;
  releaseTag?: string;
}) =>
  Effect.gen(function* () {
    if (releaseTag) {
      return releaseTag;
    }

    const configTag = githubConfig.tag;
    if (configTag) {
      return configTag;
    }

    if (installedReleaseTag) {
      return installedReleaseTag;
    }

    const resolvedChannel = channel ?? inferSkillReleaseChannel(APP_VERSION);
    if (resolvedChannel === 'stable' && isOfficialReleaseSource(githubConfig)) {
      const advertisedTag = yield* fetchLatestStableTagFromMetadata(httpClient);
      if (Option.isSome(advertisedTag)) {
        const url = releaseAssetDownloadUrl({
          assetName: SKILL_ASSET_NAME,
          githubConfig,
          tag: advertisedTag.value,
        });
        const available = yield* httpClient.head(url).pipe(
          Effect.match({
            onFailure: () => false,
            onSuccess: response => response.status >= 200 && response.status < 300,
          })
        );
        if (available) return advertisedTag.value;
      }
    }

    const latest = yield* fetchLatestCliRelease({
      assetDescription: SKILL_ASSET_NAME,
      channel: resolvedChannel,
      githubConfig,
      hasRequiredAsset: hasSkillAsset,
      httpClient,
    });
    return latest.tag_name;
  });

const isSymlinkTo = (
  fs: FileSystem.FileSystem,
  path: Path.Path,
  linkPath: string,
  expectedTarget: string
) =>
  fs.readLink(linkPath).pipe(
    Effect.map(target => path.resolve(path.dirname(linkPath), target) === expectedTarget),
    Effect.orElseSucceed(() => false)
  );

/**
 * Removes an old CLI-managed `composio-cli` symlink for `target` after installing the
 * manifest-delivered `composio` skill so agents never load two competing Composio skills.
 * User-owned directories or links pointing elsewhere are never touched.
 */
const removeLegacyManagedSkillForTarget = ({
  fs,
  home,
  path,
  target,
}: {
  readonly fs: FileSystem.FileSystem;
  readonly home: string;
  readonly path: Path.Path;
  readonly target: SkillInstallTarget;
}) =>
  Effect.gen(function* () {
    const legacyCanonical = path.join(home, '.agents', 'skills', SKILL_NAME);
    const isManaged = yield* fs
      .exists(path.join(legacyCanonical, SKILL_RELEASE_TAG_FILENAME))
      .pipe(Effect.orElseSucceed(() => false));
    if (!isManaged) return;

    const targetLink = resolveTargetSkillPath({ home, path, skillName: SKILL_NAME, target });
    if (yield* isSymlinkTo(fs, path, targetLink, legacyCanonical)) {
      yield* fs.remove(targetLink, { recursive: true, force: true });
    }

    const otherTargets = (['claude', 'codex', 'openclaw'] as const).filter(t => t !== target);
    const remaining = yield* Effect.all(
      otherTargets.map(other =>
        isSymlinkTo(
          fs,
          path,
          resolveTargetSkillPath({ home, path, skillName: SKILL_NAME, target: other }),
          legacyCanonical
        )
      )
    );
    if (!remaining.some(Boolean)) {
      yield* fs.remove(legacyCanonical, { recursive: true, force: true });
    }
  }).pipe(Effect.catchCause(() => Effect.void));

const downloadBoundedZip = (httpClient: HttpClient.HttpClient, url: string) =>
  httpClient.get(url).pipe(
    Effect.flatMap(response =>
      response.status >= 200 && response.status < 300
        ? response.arrayBuffer.pipe(
            Effect.map(body =>
              body.byteLength <= MAX_SKILL_ZIP_BYTES
                ? Option.some(new Uint8Array(body))
                : Option.none<Uint8Array>()
            )
          )
        : Effect.succeed(Option.none<Uint8Array>())
    ),
    Effect.timeoutOption(SKILL_ZIP_DOWNLOAD_TIMEOUT),
    Effect.map(Option.flatten),
    Effect.orElseSucceed(() => Option.none<Uint8Array>())
  );

type ResolvedManifestSkill = SelectedSkillVariant & { readonly publishedManifestUrl?: string };

const resolveManifestSkill = ({
  bucketKey,
  httpClient,
  isExplicitManifestOverride,
  manifestUrl,
  overrideVariant,
  stickyVariant,
}: {
  readonly bucketKey: string;
  readonly httpClient: HttpClient.HttpClient;
  readonly isExplicitManifestOverride: boolean;
  readonly manifestUrl: string;
  readonly overrideVariant?: string;
  readonly stickyVariant?: string;
}) =>
  Effect.gen(function* () {
    const manifest = yield* fetchSkillManifest(httpClient, manifestUrl);
    if (Option.isNone(manifest)) return Option.none<ResolvedManifestSkill>();

    const selected = yield* selectSkillVariant({
      manifest: manifest.value,
      bucketKey,
      overrideVariant,
      stickyVariant,
    });
    if (Option.isNone(selected)) return selected;

    const { url, sha256 } = selected.value;
    const digest = readSha256(sha256);
    const source = resolveSkillBundleSource(url, manifestUrl, isExplicitManifestOverride);
    if (!digest || !source) {
      return Option.none<ResolvedManifestSkill>();
    }
    return Option.some({ ...selected.value, ...source, sha256: digest });
  });

type ManifestSkillBundle = {
  readonly zipData: Uint8Array;
  readonly selected: SelectedSkillVariant;
};

const downloadManifestSkill = (
  httpClient: HttpClient.HttpClient,
  selected: ResolvedManifestSkill
) =>
  Effect.gen(function* () {
    if (selected.publishedManifestUrl !== undefined) {
      // The live manifest chooses a variant. The release it points to must vouch for the bundle.
      const published = yield* fetchSkillManifest(httpClient, selected.publishedManifestUrl);
      const matches = Option.exists(published, manifest => {
        if (!Object.hasOwn(manifest.variants, selected.variant)) return false;
        const variant = manifest.variants[selected.variant]!;
        return (
          variant.version === selected.version &&
          variant.url === selected.url &&
          readSha256(variant.sha256) === selected.sha256
        );
      });
      if (!matches) return Option.none<ManifestSkillBundle>();
    }

    const zipData = yield* downloadBoundedZip(httpClient, selected.url);
    if (Option.isNone(zipData)) return Option.none<ManifestSkillBundle>();

    const verified = yield* verifySkillChecksum({
      data: zipData.value,
      expectedHash: selected.sha256,
      tag: selected.version,
    }).pipe(
      Effect.as(true),
      Effect.orElseSucceed(() => false)
    );
    if (!verified) return Option.none<ManifestSkillBundle>();
    return Option.some({ zipData: zipData.value, selected });
  });

/**
 * Ensures installing a manifest-managed skill at `agentSkillDir` / `targetSkillPath`
 * never overwrites a user-owned skill directory or foreign symlink.
 */
const assertManagedOrAbsent = ({
  agentSkillDir,
  fs,
  path,
  targetSkillPath,
}: {
  readonly agentSkillDir: string;
  readonly fs: FileSystem.FileSystem;
  readonly path: Path.Path;
  readonly targetSkillPath: string;
}) =>
  Effect.gen(function* () {
    const canonical = yield* Effect.option(fs.lstat(agentSkillDir));
    if (Option.isSome(canonical)) {
      const [hasMeta, hasReleaseTag] = yield* Effect.all([
        fs
          .exists(path.join(agentSkillDir, SKILL_METADATA_FILENAME))
          .pipe(Effect.orElseSucceed(() => false)),
        fs
          .exists(path.join(agentSkillDir, SKILL_RELEASE_TAG_FILENAME))
          .pipe(Effect.orElseSucceed(() => false)),
      ]);
      if (canonical.value.type !== 'Directory' || (!hasMeta && !hasReleaseTag)) {
        return yield* Effect.fail(
          new SkillInstallError({
            message: `Refusing to overwrite unmanaged skill at ${agentSkillDir}`,
            phase: 'extract',
          })
        );
      }
    }

    const targetExists = yield* fs.lstat(targetSkillPath).pipe(
      Effect.as(true),
      Effect.orElseSucceed(() => false)
    );
    if (targetExists && !(yield* isSymlinkTo(fs, path, targetSkillPath, agentSkillDir))) {
      return yield* Effect.fail(
        new SkillInstallError({
          message: `Refusing to overwrite unmanaged skill at ${targetSkillPath}`,
          phase: 'extract',
        })
      );
    }
  });

/** Prepare the directory and its ownership marker before touching the active skill. */
const replaceManifestSkill = ({
  fs,
  path,
  extractedDir,
  agentSkillDir,
  targetSkillPath,
  metadata,
}: {
  readonly fs: FileSystem.FileSystem;
  readonly path: Path.Path;
  readonly extractedDir: string;
  readonly agentSkillDir: string;
  readonly targetSkillPath: string;
  readonly metadata: InstalledSkillMetadata;
}) =>
  Effect.gen(function* () {
    const directory = path.dirname(agentSkillDir);
    yield* fs.makeDirectory(directory, { recursive: true });
    const staged = yield* fs.makeTempDirectoryScoped({
      directory,
      prefix: '.composio-skill-staging-',
    });
    yield* fs.copy(extractedDir, staged, { overwrite: true });
    yield* fs.writeFileString(
      path.join(staged, SKILL_METADATA_FILENAME),
      `${JSON.stringify(metadata, null, 2)}\n`
    );

    yield* assertManagedOrAbsent({ agentSkillDir, fs, path, targetSkillPath });
    const backup = (yield* fs.exists(agentSkillDir))
      ? path.join(directory, `.composio-skill-backup-${crypto.randomUUID()}`)
      : undefined;
    if (backup !== undefined) yield* fs.rename(agentSkillDir, backup);

    yield* fs.rename(staged, agentSkillDir).pipe(
      Effect.tapError(installError =>
        backup === undefined
          ? Effect.void
          : fs.rename(backup, agentSkillDir).pipe(
              Effect.mapError(
                restoreError =>
                  new SkillInstallError({
                    cause: { installError, restoreError },
                    message: `Could not restore the previous skill. Its backup is at ${backup}.`,
                    phase: 'extract',
                  })
              )
            )
      )
    );
    if (backup !== undefined)
      yield* fs.remove(backup, { recursive: true, force: true }).pipe(Effect.ignore);
  }).pipe(Effect.scoped);

interface SkillInstallOptions {
  readonly releaseTag?: string;
  readonly channel?: SkillReleaseChannel;
  readonly target?: SkillInstallTarget;
  readonly skillName?: string;
  readonly silent?: boolean;
  readonly manifestOnly?: boolean;
}

/**
 * Install the Composio skill into the user's global agent skills directory.
 *
 * - Prefers the decoupled skill manifest (`ComposioHQ/plugins` `skills-manifest` branch)
 *   when no explicit CLI release tag is pinned, falling back to the matching CLI GitHub
 *   release's `composio-skill.zip` if the manifest is unavailable.
 * - Extracts to `~/.agents/skills/<skill-name>/` and links into the selected agent's skills dir.
 *
 * Returns whether the install changed the skill.
 */
export const installSkill = (options?: SkillInstallOptions) =>
  Effect.gen(function* () {
    const os = yield* NodeOs;
    const ui = yield* TerminalUI;
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const httpClient = yield* HttpClient.HttpClient;
    const githubConfig = yield* GITHUB_CONFIG;
    const explicitManifestUrl = yield* Effect.orDie(APP_CONFIG.SKILL_MANIFEST_URL);
    const home = os.homedir;
    const target = options?.target ?? 'claude';

    const canUseManifest =
      options?.releaseTag === undefined &&
      githubConfig.tag === undefined &&
      (explicitManifestUrl !== undefined || isOfficialReleaseSource(githubConfig));

    const existingManifestMeta = yield* readInstalledSkillMetadata;
    const selected = canUseManifest
      ? yield* resolveManifestSkill({
          bucketKey: Option.getOrElse(yield* readInstallId, () => home),
          httpClient,
          isExplicitManifestOverride: explicitManifestUrl !== undefined,
          manifestUrl: yield* resolveSkillManifestUrl,
          overrideVariant: yield* resolveSkillVariantOverride,
          stickyVariant: Option.map(existingManifestMeta, meta => meta.variant).pipe(
            Option.getOrUndefined
          ),
        })
      : Option.none<ResolvedManifestSkill>();

    const managedCanonical = path.join(home, '.agents', 'skills', MANAGED_SKILL_NAME);
    const managedTarget = resolveTargetSkillPath({
      home,
      path,
      skillName: MANAGED_SKILL_NAME,
      target,
    });
    const linkedManifestMeta =
      !options?.skillName && (yield* isSymlinkTo(fs, path, managedTarget, managedCanonical))
        ? existingManifestMeta
        : Option.none<InstalledSkillMetadata>();
    if (
      Option.isSome(linkedManifestMeta) &&
      Option.exists(
        selected,
        entry =>
          entry.version === linkedManifestMeta.value.version &&
          entry.variant === linkedManifestMeta.value.variant &&
          entry.sha256 === readSha256(linkedManifestMeta.value.sha256)
      ) &&
      (yield* fs.lstat(managedCanonical).pipe(
        Effect.map(info => info.type === 'Directory'),
        Effect.orElseSucceed(() => false)
      )) &&
      (yield* fs.lstat(path.join(managedCanonical, 'SKILL.md')).pipe(
        Effect.map(info => info.type === 'File'),
        Effect.orElseSucceed(() => false)
      ))
    ) {
      return false;
    }

    const manifestBundle = Option.isSome(selected)
      ? yield* downloadManifestSkill(httpClient, selected.value)
      : Option.none<ManifestSkillBundle>();
    const isManifestInstall = Option.isSome(manifestBundle);

    // Refreshes keep the installed skill when the manifest or bundle is unavailable.
    // Other callers also preserve an active manifest skill instead of adding a competing legacy copy.
    if (!isManifestInstall && (options?.manifestOnly || Option.isSome(linkedManifestMeta))) {
      return false;
    }

    const skillName = options?.skillName
      ? resolveInstalledSkillName(options.skillName)
      : isManifestInstall
        ? MANAGED_SKILL_NAME
        : SKILL_NAME;

    const agentSkillDir = path.join(home, '.agents', 'skills', skillName);
    const targetSkillPath = resolveTargetSkillPath({ home, path, skillName, target });

    let zipData: Uint8Array;
    let legacyTag: string | undefined;

    if (Option.isSome(manifestBundle)) {
      zipData = manifestBundle.value.zipData;
    } else {
      legacyTag = yield* resolveSkillReleaseTag({
        channel: options?.channel,
        githubConfig,
        httpClient,
        installedReleaseTag: yield* resolveRunningCliReleaseTag(process.execPath, APP_VERSION),
        releaseTag: options?.releaseTag,
      });

      const directDownload = isOfficialReleaseSource(githubConfig)
        ? yield* downloadOfficialSkill({ githubConfig, httpClient, tag: legacyTag })
        : Option.none<Uint8Array>();
      zipData = yield* Option.match(directDownload, {
        onSome: Effect.succeed,
        onNone: () => downloadSkillFromReleaseApi({ githubConfig, httpClient, tag: legacyTag! }),
      });
    }

    // Extract to a unique temp dir so concurrent installs never clobber each other.
    const tmpDir = yield* fs.makeTempDirectory({ prefix: 'composio-skill-install-' });

    yield* Effect.gen(function* () {
      const zipPath = path.join(tmpDir, SKILL_ASSET_NAME);
      yield* fs.writeFile(zipPath, zipData);

      yield* Effect.tryPromise({
        try: () => extractZipSafely(zipPath, tmpDir),
        catch: cause =>
          new SkillInstallError({
            cause,
            message: 'Failed to extract skill zip',
            phase: 'extract',
          }),
      });

      const manifestDir = path.join(tmpDir, MANAGED_SKILL_NAME);
      const legacyDir = path.join(tmpDir, SKILL_NAME);
      const extractedDir = (yield* fs.exists(manifestDir))
        ? manifestDir
        : (yield* fs.exists(legacyDir))
          ? legacyDir
          : undefined;
      if (!extractedDir) {
        return yield* Effect.fail(
          new SkillInstallError({
            message: 'Extracted skill directory not found',
            phase: 'extract',
          })
        );
      }

      const installedAt = DateTime.formatIso(yield* DateTime.now);

      yield* Effect.gen(function* () {
        if (Option.isSome(manifestBundle)) {
          yield* replaceManifestSkill({
            fs,
            path,
            extractedDir,
            agentSkillDir,
            targetSkillPath,
            metadata: {
              version: manifestBundle.value.selected.version,
              variant: manifestBundle.value.selected.variant,
              sha256: manifestBundle.value.selected.sha256,
              installedAt,
            },
          });
        } else {
          yield* fs.remove(agentSkillDir, { recursive: true, force: true });
          yield* fs.makeDirectory(path.dirname(agentSkillDir), { recursive: true });
          yield* fs.copy(extractedDir, agentSkillDir, { overwrite: true });
          if (legacyTag !== undefined) {
            yield* fs.writeFileString(
              path.join(agentSkillDir, SKILL_RELEASE_TAG_FILENAME),
              `${legacyTag}\n`
            );
          }
        }

        if (!isManifestInstall || !(yield* isSymlinkTo(fs, path, targetSkillPath, agentSkillDir))) {
          yield* fs.makeDirectory(path.dirname(targetSkillPath), { recursive: true });
          if (!isManifestInstall)
            yield* fs.remove(targetSkillPath, { recursive: true, force: true });
          yield* os.platform === 'win32'
            ? Effect.tryPromise({
                try: () => symlink(agentSkillDir, targetSkillPath, 'junction'),
                catch: cause =>
                  new SkillInstallError({
                    cause,
                    message: `Failed to link the skill into ${targetSkillPath}`,
                    phase: 'extract',
                  }),
              })
            : fs.symlink(
                path.relative(path.dirname(targetSkillPath), agentSkillDir),
                targetSkillPath
              );
        }

        if (isManifestInstall && skillName === MANAGED_SKILL_NAME) {
          yield* removeLegacyManagedSkillForTarget({ fs, home, path, target });
        }
      }).pipe(Effect.uninterruptible);
    }).pipe(
      Effect.ensuring(fs.remove(tmpDir, { recursive: true, force: true }).pipe(Effect.orDie))
    );

    if (!options?.silent) {
      yield* ui.log.success(`Installed ${skillName} skill for ${resolveTargetLabel(target)}`);
    }
    return true;
  });

/**
 * Wrapped version that catches all errors and logs a warning instead of failing.
 */
export const installSkillSafe = (options?: SkillInstallOptions) =>
  installSkill(options).pipe(
    Effect.sandbox,
    Effect.catch(cause =>
      Effect.gen(function* () {
        const ui = yield* TerminalUI;
        yield* Effect.logDebug('Skill install failed:', cause);
        const targetLabel = resolveTargetLabel(options?.target ?? 'claude');
        yield* ui.log.warn(`Could not install ${targetLabel} skill (non-fatal)`);
      })
    ),
    Effect.asVoid
  );

const hasManagedSkillLink = (target: SkillInstallTarget) =>
  Effect.gen(function* () {
    const { homedir: home } = yield* NodeOs;
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const candidates = [
      { skillName: MANAGED_SKILL_NAME, marker: SKILL_METADATA_FILENAME },
      { skillName: SKILL_NAME, marker: SKILL_RELEASE_TAG_FILENAME },
    ];
    return yield* Effect.findFirst(candidates, ({ skillName, marker }) =>
      Effect.gen(function* () {
        const canonical = path.join(home, '.agents', 'skills', skillName);
        const targetPath = resolveTargetSkillPath({ home, path, skillName, target });
        if (!(yield* isSymlinkTo(fs, path, targetPath, canonical))) return false;
        const canonicalInfo = yield* fs.lstat(canonical);
        if (canonicalInfo.type !== 'Directory') return false;
        const markerInfo = yield* fs.lstat(path.join(canonical, marker));
        return markerInfo.type === 'File';
      }).pipe(Effect.orElseSucceed(() => false))
    ).pipe(Effect.map(Option.isSome));
  });

/** Refresh only linked, CLI-managed installations, one host at a time. */
export const refreshInstalledSkills = Effect.forEach(
  ['claude', 'codex'] as const,
  target =>
    hasManagedSkillLink(target).pipe(
      Effect.flatMap(managed =>
        managed
          ? installSkill({ target, silent: true, manifestOnly: true }).pipe(Effect.ignore)
          : Effect.void
      )
    ),
  { discard: true }
);
