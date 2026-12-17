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
  resolveSkillManifestSource,
  resolveSkillVariantOverride,
  selectSkillVariant,
  SKILL_METADATA_FILENAME,
  SKILL_ZIP_DOWNLOAD_TIMEOUT,
  type InstalledSkillMetadata,
  type SelectedSkillVariant,
  type SkillManifestSource,
} from 'src/services/skill-manifest';
import { TerminalUI } from 'src/services/terminal-ui';
import { GITHUB_CONFIG, type GitHubConfig } from 'src/config';
import { hostSkillsDirectory } from 'src/services/agent-host-env';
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
import { verifyCertificates } from 'src/effects/verify-certificates';
import { parseChecksumsText, publishedSha256, readSha256, sha256Hex } from 'src/utils/checksums';
import { extractZipSafely } from 'src/utils/extract-zip-safely';

const SKILL_NAME = 'composio-cli';
const MANIFEST_BUNDLE_DIR_NAME = 'composio';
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
  httpClient,
  tag,
}: {
  httpClient: HttpClient.HttpClient;
  tag: string;
}) =>
  Effect.gen(function* () {
    const [skill, checksums] = yield* Effect.all(
      [SKILL_ASSET_NAME, CHECKSUMS_ASSET_NAME].map(assetName =>
        downloadIfAvailable(httpClient, releaseAssetDownloadUrl({ assetName, tag }))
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
 * releases whose download path lacked it. Verifies the skill against its GitHub asset digest.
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

    const expectedHash = publishedSha256(skillAsset, undefined);

    if (!expectedHash) {
      return yield* Effect.fail(
        new SkillInstallError({
          message: `No valid SHA-256 checksum for ${SKILL_ASSET_NAME} in release ${tag}`,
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

    yield* verifySkillChecksum({ data: zipData, expectedHash, tag });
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

export const resolveHostSkillPath = (home: string, target: SkillInstallTarget, skillName: string) =>
  Effect.gen(function* () {
    const path = yield* Path.Path;

    return target === 'openclaw'
      ? resolveTargetSkillPath({ home, path, skillName, target })
      : path.join(yield* hostSkillsDirectory(target, home), skillName);
  });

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

const SKILL_INSTALL_TARGETS = ['claude', 'codex', 'openclaw'] as const;

/** One file per host link: a later run may not see the CLAUDE_CONFIG_DIR or CODEX_HOME it used. */
const skillLinkRecords = (path: Path.Path, home: string, target: SkillInstallTarget) =>
  path.join(home, '.agents', 'skills', '.composio-skill-links', target);

const skillLinkRecord = (path: Path.Path, home: string, target: SkillInstallTarget, link: string) =>
  Effect.promise(() => sha256Hex(new TextEncoder().encode(link))).pipe(
    Effect.map(name => path.join(skillLinkRecords(path, home, target), name))
  );

const recordSkillLink = (
  fs: FileSystem.FileSystem,
  path: Path.Path,
  home: string,
  target: SkillInstallTarget,
  link: string
) =>
  Effect.gen(function* () {
    const record = yield* skillLinkRecord(path, home, target, link);

    yield* fs.makeDirectory(path.dirname(record), { recursive: true });
    yield* fs.writeFileString(record, link);
  }).pipe(Effect.ignore);

const recordedSkillLinks = (
  fs: FileSystem.FileSystem,
  path: Path.Path,
  home: string,
  target: SkillInstallTarget
) =>
  Effect.gen(function* () {
    const directory = skillLinkRecords(path, home, target);
    const names = yield* fs.readDirectory(directory);
    const links = yield* Effect.forEach(names, name =>
      Effect.option(fs.readFileString(path.join(directory, name)))
    );

    return links.flatMap(link => Option.toArray(link));
  }).pipe(Effect.orElseSucceed(() => []));

/** Another host, a default directory, or a recorded custom one may still link the shared skill. */
export const hasOtherSkillLink = ({
  home,
  skillName,
  canonical,
  currentLink,
}: {
  readonly home: string;
  readonly skillName: string;
  readonly canonical: string;
  readonly currentLink: string;
}) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const candidates = yield* Effect.forEach(SKILL_INSTALL_TARGETS, target =>
      Effect.gen(function* () {
        const configured = yield* resolveHostSkillPath(home, target, skillName);
        const fallback = resolveTargetSkillPath({ home, path, skillName, target });

        return [configured, fallback, ...(yield* recordedSkillLinks(fs, path, home, target))];
      })
    );
    const links = [...new Set(candidates.flat())].filter(link => link !== currentLink);
    const found = yield* Effect.findFirst(links, link => isSymlinkTo(fs, path, link, canonical));

    return Option.isSome(found);
  });

const downloadBoundedZip = (httpClient: HttpClient.HttpClient, url: URL) =>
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

const resolveManifestSkill = ({
  bucketKey,
  httpClient,
  source,
  overrideVariant,
  stickyVariant,
}: {
  readonly bucketKey: string;
  readonly httpClient: HttpClient.HttpClient;
  readonly source: SkillManifestSource;
  readonly overrideVariant: Option.Option<string>;
  readonly stickyVariant: Option.Option<string>;
}) =>
  Effect.gen(function* () {
    const manifest = yield* fetchSkillManifest(httpClient, source.url);

    if (Option.isNone(manifest)) return Option.none<SelectedSkillVariant>();

    const selected = yield* selectSkillVariant({
      manifest: manifest.value,
      bucketKey,
      overrideVariant,
      stickyVariant,
    });

    return Option.map(resolveSkillBundleSource(selected.url, source), bundleSource => ({
      ...selected,
      source: bundleSource,
    }));
  });

/**
 * The manifest variant an install would get now, keeping `installed`'s variant while the
 * manifest still weights it. `None` when a release tag is pinned, the manifest source does not
 * apply, or the manifest cannot be read.
 */
export const selectManifestSkill = (
  installed: Option.Option<InstalledSkillMetadata>,
  releaseTag?: string
) =>
  Effect.gen(function* () {
    const { homedir } = yield* NodeOs;
    const githubConfig = yield* GITHUB_CONFIG;
    const manifestSource = yield* resolveSkillManifestSource;

    if (
      releaseTag !== undefined ||
      githubConfig.tag !== undefined ||
      Option.isNone(manifestSource) ||
      (manifestSource.value.kind !== 'override' && !isOfficialReleaseSource(githubConfig))
    ) {
      return Option.none<SelectedSkillVariant>();
    }

    return yield* resolveManifestSkill({
      bucketKey: Option.getOrElse(yield* readInstallId, () => homedir),
      httpClient: yield* HttpClient.HttpClient,
      source: manifestSource.value,
      overrideVariant: yield* resolveSkillVariantOverride,
      stickyVariant: Option.map(installed, meta => meta.variant),
    });
  });

type ManifestSkillBundle = {
  readonly kind: 'manifest';
  readonly zipData: Uint8Array;
  readonly selected: SelectedSkillVariant;
};

const downloadManifestSkill = (httpClient: HttpClient.HttpClient, selected: SelectedSkillVariant) =>
  Effect.gen(function* () {
    if (selected.source.kind === 'official') {
      // The live manifest chooses the variant. The published release confirms the bundle.
      const published = yield* fetchSkillManifest(httpClient, selected.source.publishedManifestUrl);
      const matches = Option.exists(published, manifest => {
        const variant = manifest.variants.get(selected.variant);

        return (
          variant !== undefined &&
          variant.version === selected.version &&
          variant.url.href === selected.url.href &&
          variant.sha256 === selected.sha256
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

    return Option.some<ManifestSkillBundle>({ kind: 'manifest', zipData: zipData.value, selected });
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

    if (!(yield* fs.exists(agentSkillDir))) {
      yield* fs.rename(staged, agentSkillDir);
      return;
    }

    const backup = path.join(directory, `.composio-skill-backup-${crypto.randomUUID()}`);

    yield* fs.rename(agentSkillDir, backup);
    yield* fs.rename(staged, agentSkillDir).pipe(
      Effect.tapError(installError =>
        fs.rename(backup, agentSkillDir).pipe(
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
const installSkillBundle = ({
  releaseTag,
  channel,
  target = 'claude',
  skillName: requestedName,
  silent = false,
  manifestOnly = false,
}: SkillInstallOptions = {}) =>
  Effect.gen(function* () {
    const os = yield* NodeOs;
    const ui = yield* TerminalUI;
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const httpClient = verifyCertificates(yield* HttpClient.HttpClient);
    const githubConfig = yield* GITHUB_CONFIG;
    const home = os.homedir;
    const existingManifestMeta = yield* readInstalledSkillMetadata;
    const selected = yield* selectManifestSkill(existingManifestMeta, releaseTag);
    const managedCanonical = path.join(home, '.agents', 'skills', MANAGED_SKILL_NAME);
    const managedTarget = yield* resolveHostSkillPath(home, target, MANAGED_SKILL_NAME);
    const linkedManifestMeta =
      !requestedName && (yield* isSymlinkTo(fs, path, managedTarget, managedCanonical))
        ? existingManifestMeta
        : Option.none<InstalledSkillMetadata>();
    const sharedManifestReady =
      !requestedName &&
      Option.isSome(existingManifestMeta) &&
      (yield* fs.lstat(managedCanonical).pipe(
        Effect.map(info => info.type === 'Directory'),
        Effect.orElseSucceed(() => false)
      )) &&
      (yield* fs.lstat(path.join(managedCanonical, 'SKILL.md')).pipe(
        Effect.map(info => info.type === 'File'),
        Effect.orElseSucceed(() => false)
      ));

    if (
      Option.isSome(linkedManifestMeta) &&
      sharedManifestReady &&
      Option.exists(
        selected,
        entry =>
          entry.version === linkedManifestMeta.value.version &&
          entry.variant === linkedManifestMeta.value.variant &&
          entry.sha256 === linkedManifestMeta.value.sha256
      )
    ) {
      return false;
    }

    const manifestBundle = Option.isSome(selected)
      ? yield* downloadManifestSkill(httpClient, selected.value)
      : Option.none<ManifestSkillBundle>();

    // Preserve an active managed skill when an update is unavailable.
    if (Option.isNone(manifestBundle) && (manifestOnly || Option.isSome(linkedManifestMeta))) {
      return false;
    }

    // If another host already installed a manifest-managed skill, link this host to it
    // instead of letting the release fallback overwrite the shared manifest directory.
    if (Option.isNone(manifestBundle) && sharedManifestReady) {
      yield* assertManagedOrAbsent({
        agentSkillDir: managedCanonical,
        fs,
        path,
        targetSkillPath: managedTarget,
      });
      yield* fs.makeDirectory(path.dirname(managedTarget), { recursive: true });
      yield* os.platform === 'win32'
        ? Effect.tryPromise({
            try: () => symlink(managedCanonical, managedTarget, 'junction'),
            catch: cause =>
              new SkillInstallError({
                cause,
                message: `Failed to link the skill into ${managedTarget}`,
                phase: 'extract',
              }),
          })
        : fs.symlink(path.relative(path.dirname(managedTarget), managedCanonical), managedTarget);

      if (!silent) {
        yield* ui.log.success(
          `Installed ${MANAGED_SKILL_NAME} skill for ${resolveTargetLabel(target)}`
        );
      }

      return true;
    }

    const bundle = yield* Option.match(manifestBundle, {
      onSome: Effect.succeed,
      onNone: () =>
        Effect.gen(function* () {
          const tag = yield* resolveSkillReleaseTag({
            channel,
            githubConfig,
            httpClient,
            installedReleaseTag: yield* resolveRunningCliReleaseTag(process.execPath, APP_VERSION),
            releaseTag,
          });

          let directDownload = Option.none<Uint8Array>();

          if (isOfficialReleaseSource(githubConfig)) {
            directDownload = yield* downloadOfficialSkill({ httpClient, tag });
          }

          const zipData = yield* Option.match(directDownload, {
            onSome: Effect.succeed,
            onNone: () => downloadSkillFromReleaseApi({ githubConfig, httpClient, tag }),
          });

          return { kind: 'legacy' as const, zipData, tag };
        }),
    });
    const skillName = requestedName
      ? resolveInstalledSkillName(requestedName)
      : bundle.kind === 'manifest'
        ? MANAGED_SKILL_NAME
        : SKILL_NAME;
    const agentSkillDir = path.join(home, '.agents', 'skills', skillName);
    const targetSkillPath = yield* resolveHostSkillPath(home, target, skillName);
    // Extract to a unique temp dir so concurrent installs never clobber each other.
    const tmpDir = yield* fs.makeTempDirectory({ prefix: 'composio-skill-install-' });

    yield* Effect.gen(function* () {
      const zipPath = path.join(tmpDir, SKILL_ASSET_NAME);

      yield* fs.writeFile(zipPath, bundle.zipData);

      yield* Effect.tryPromise({
        try: () => extractZipSafely(zipPath, tmpDir),
        catch: cause =>
          new SkillInstallError({
            cause,
            message: 'Failed to extract skill zip',
            phase: 'extract',
          }),
      });

      const extractedDir = yield* Effect.findFirst(
        [path.join(tmpDir, MANAGED_SKILL_NAME), path.join(tmpDir, MANIFEST_BUNDLE_DIR_NAME)],
        directory => fs.exists(directory)
      );

      if (Option.isNone(extractedDir)) {
        return yield* Effect.fail(
          new SkillInstallError({
            message: 'Extracted skill directory not found',
            phase: 'extract',
          })
        );
      }

      const sourceDirectory = extractedDir.value;

      yield* Effect.gen(function* () {
        if (bundle.kind === 'manifest') {
          yield* replaceManifestSkill({
            fs,
            path,
            extractedDir: sourceDirectory,
            agentSkillDir,
            targetSkillPath,
            metadata: {
              version: bundle.selected.version,
              variant: bundle.selected.variant,
              sha256: bundle.selected.sha256,
              installedAt: DateTime.formatIso(yield* DateTime.now),
            },
          });
        } else {
          yield* fs.remove(agentSkillDir, { recursive: true, force: true });
          yield* fs.makeDirectory(path.dirname(agentSkillDir), { recursive: true });
          yield* fs.copy(sourceDirectory, agentSkillDir, { overwrite: true });
          yield* fs.writeFileString(
            path.join(agentSkillDir, SKILL_RELEASE_TAG_FILENAME),
            `${bundle.tag}\n`
          );
        }

        if (
          bundle.kind === 'legacy' ||
          !(yield* isSymlinkTo(fs, path, targetSkillPath, agentSkillDir))
        ) {
          yield* fs.makeDirectory(path.dirname(targetSkillPath), { recursive: true });

          if (bundle.kind === 'legacy')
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
      }).pipe(Effect.uninterruptible);
    }).pipe(
      Effect.ensuring(fs.remove(tmpDir, { recursive: true, force: true }).pipe(Effect.orDie))
    );

    if (!silent) {
      yield* ui.log.success(`Installed ${skillName} skill for ${resolveTargetLabel(target)}`);
    }

    return true;
  });

/** Records each CLI-managed link the host has, including one an earlier run created. */
const recordLinkedSkills = (target: SkillInstallTarget) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const { homedir } = yield* NodeOs;

    yield* Effect.forEach([MANAGED_SKILL_NAME], skillName =>
      Effect.gen(function* () {
        const link = yield* resolveHostSkillPath(homedir, target, skillName);
        const canonical = path.join(homedir, '.agents', 'skills', skillName);

        if (yield* isSymlinkTo(fs, path, link, canonical)) {
          yield* recordSkillLink(fs, path, homedir, target, link);
        }
      })
    );
  });

/** Installs, then records the host link on every run, so a skipped or failed record is retried. */
export const installSkill = (options: SkillInstallOptions = {}) =>
  installSkillBundle(options).pipe(
    Effect.tap(() => recordLinkedSkills(options.target ?? 'claude'))
  );

/**
 * Wrapped version that catches all errors and logs a warning instead of failing.
 */
export const installSkillSafe = (options: SkillInstallOptions = {}) =>
  installSkill(options).pipe(
    Effect.sandbox,
    Effect.catch(cause =>
      Effect.gen(function* () {
        const ui = yield* TerminalUI;

        yield* Effect.logDebug('Skill install failed:', cause);
        const targetLabel = resolveTargetLabel(options.target ?? 'claude');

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
        const targetPath = yield* resolveHostSkillPath(home, target, skillName);

        if (!(yield* isSymlinkTo(fs, path, targetPath, canonical))) return false;

        const canonicalInfo = yield* fs.lstat(canonical);

        if (canonicalInfo.type !== 'Directory') return false;

        const markerInfo = yield* fs.lstat(path.join(canonical, marker));

        return markerInfo.type === 'File';
      }).pipe(Effect.orElseSucceed(() => false))
    ).pipe(Effect.map(Option.isSome));
  });

/** A host link can only refer to a real CLI-managed skill directory with valid metadata. */
const linkedManagedSkill = (target: SkillInstallTarget) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const { homedir } = yield* NodeOs;
    const canonical = path.join(homedir, '.agents', 'skills', MANAGED_SKILL_NAME);
    const link = yield* resolveHostSkillPath(homedir, target, MANAGED_SKILL_NAME);

    if (!(yield* isSymlinkTo(fs, path, link, canonical))) return Option.none();

    const directory = yield* fs.lstat(canonical);

    if (directory.type !== 'Directory') return Option.none();

    const metadata = yield* readInstalledSkillMetadata;

    return Option.map(metadata, metadata => ({ canonical, link, metadata }));
  }).pipe(Effect.orElseSucceed(() => Option.none()));

export const inspectManagedSkill = (target: SkillInstallTarget) =>
  Effect.gen(function* () {
    const skill = yield* linkedManagedSkill(target);

    if (Option.isNone(skill)) return Option.none<InstalledSkillMetadata>();

    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const doc = yield* fs.lstat(path.join(skill.value.canonical, 'SKILL.md'));

    return doc.type === 'File' ? Option.some(skill.value.metadata) : Option.none();
  }).pipe(Effect.orElseSucceed(() => Option.none<InstalledSkillMetadata>()));

/**
 * Removes this host's links to the CLI's shared skills, even when a shared skill is damaged or
 * gone. A link to a shared directory without the CLI's marker belongs to someone else.
 */
export const unlinkManagedSkill = (target: SkillInstallTarget) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const { homedir } = yield* NodeOs;
    const owned = [
      { skillName: MANAGED_SKILL_NAME, marker: SKILL_METADATA_FILENAME },
      { skillName: SKILL_NAME, marker: SKILL_RELEASE_TAG_FILENAME },
    ];
    const removed = yield* Effect.forEach(owned, ({ skillName, marker }) =>
      Effect.gen(function* () {
        const canonical = path.join(homedir, '.agents', 'skills', skillName);
        const link = yield* resolveHostSkillPath(homedir, target, skillName);

        if (!(yield* isSymlinkTo(fs, path, link, canonical))) return false;

        const present = yield* fs.exists(canonical);

        if (present && !(yield* fs.exists(path.join(canonical, marker)))) return false;

        yield* fs.remove(link, { recursive: true, force: true });
        const record = yield* skillLinkRecord(path, homedir, target, link);

        yield* fs.remove(record, { force: true }).pipe(Effect.ignore);
        return true;
      })
    );

    return removed.includes(true);
  });

/**
 * The host skill directories, other than the current one, whose recorded link still reaches the
 * managed skill. Each belongs to another configuration of the same host.
 */
export const managedSkillLinksElsewhere = (target: SkillInstallTarget) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const { homedir } = yield* NodeOs;
    const canonical = path.join(homedir, '.agents', 'skills', MANAGED_SKILL_NAME);
    const current = yield* resolveHostSkillPath(homedir, target, MANAGED_SKILL_NAME);
    const recorded = yield* recordedSkillLinks(fs, path, homedir, target);

    return yield* Effect.filter(
      recorded.filter(link => link !== current),
      link => isSymlinkTo(fs, path, link, canonical)
    );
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
