// eslint-disable-next-line no-restricted-imports -- FileSystem.symlink cannot create a Windows junction, the only directory link that works without Developer Mode or administrator rights.
import { symlink } from 'node:fs/promises';
import { Data, Effect, FileSystem, Option, Path } from 'effect';
import { HttpClient } from 'effect/http';
import { NodeOs } from 'src/services/node-os';
import { TerminalUI } from 'src/services/terminal-ui';
import { GITHUB_CONFIG, type GitHubConfig } from 'src/config';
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

/** The name the Composio skill is installed under unless a caller picks another one. */
export const DEFAULT_SKILL_NAME = 'composio-cli';
const SKILL_NAME = DEFAULT_SKILL_NAME;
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

/**
 * Install the composio-cli skill into the user's global agent skills directory.
 *
 * - Downloads composio-skill.zip from the matching CLI GitHub release: for the official
 *   source, from the release download path checked against checksums.txt; otherwise, or when
 *   that path lacks it, through the release API
 * - Extracts to ~/.agents/skills/<skill-name>/
 * - Creates a symlink in the selected agent's skills directory
 *
 * Non-fatal: wrapped version catches all errors.
 */
export const installSkill = (options?: {
  readonly releaseTag?: string;
  readonly channel?: SkillReleaseChannel;
  readonly target?: SkillInstallTarget;
  readonly skillName?: string;
  readonly silent?: boolean;
}) =>
  Effect.gen(function* () {
    const os = yield* NodeOs;
    const ui = yield* TerminalUI;
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const httpClient = yield* HttpClient.HttpClient;
    const githubConfig = yield* GITHUB_CONFIG;
    const home = os.homedir;
    const target = options?.target ?? 'claude';
    const skillName = resolveInstalledSkillName(options?.skillName);

    const agentSkillDir = path.join(home, '.agents', 'skills', skillName);
    const targetSkillPath = resolveTargetSkillPath({ home, path, skillName, target });

    const tag = yield* resolveSkillReleaseTag({
      channel: options?.channel,
      githubConfig,
      httpClient,
      installedReleaseTag: yield* resolveRunningCliReleaseTag(process.execPath, APP_VERSION),
      releaseTag: options?.releaseTag,
    });

    const directDownload = isOfficialReleaseSource(githubConfig)
      ? yield* downloadOfficialSkill({ githubConfig, httpClient, tag })
      : Option.none<Uint8Array>();
    const zipData = yield* Option.match(directDownload, {
      onSome: Effect.succeed,
      onNone: () => downloadSkillFromReleaseApi({ githubConfig, httpClient, tag }),
    });

    // Extract to a temp dir, then move into place
    const tmpDir = path.join(os.homedir, '.agents', '.tmp-skill-install');

    yield* Effect.gen(function* () {
      yield* fs.makeDirectory(tmpDir, { recursive: true });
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

      // The zip contains composio-cli/ directory
      const extractedDir = path.join(tmpDir, SKILL_NAME);
      if (!(yield* fs.exists(extractedDir))) {
        return yield* Effect.fail(
          new SkillInstallError({
            message: 'Extracted skill directory not found',
            phase: 'extract',
          })
        );
      }

      yield* Effect.gen(function* () {
        // Replace the canonical skill and agent target without interruption leaving either absent.
        yield* fs.remove(agentSkillDir, { recursive: true, force: true });
        yield* fs.makeDirectory(path.dirname(agentSkillDir), { recursive: true });
        yield* fs.copy(extractedDir, agentSkillDir, { overwrite: true });
        yield* fs.writeFileString(path.join(agentSkillDir, SKILL_RELEASE_TAG_FILENAME), `${tag}\n`);

        yield* fs.makeDirectory(path.dirname(targetSkillPath), { recursive: true });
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
      }).pipe(Effect.uninterruptible);
    }).pipe(
      Effect.ensuring(fs.remove(tmpDir, { recursive: true, force: true }).pipe(Effect.orDie))
    );

    if (!options?.silent) {
      yield* ui.log.success(`Installed ${skillName} skill for ${resolveTargetLabel(target)}`);
    }
  });

/**
 * Wrapped version that catches all errors and logs a warning instead of failing.
 */
export const installSkillSafe = (options?: {
  readonly releaseTag?: string;
  readonly channel?: SkillReleaseChannel;
  readonly target?: SkillInstallTarget;
  readonly skillName?: string;
  readonly silent?: boolean;
}) =>
  installSkill(options).pipe(
    Effect.sandbox,
    Effect.catch(cause =>
      Effect.gen(function* () {
        const ui = yield* TerminalUI;
        yield* Effect.logDebug('Skill install failed:', cause);
        const targetLabel = resolveTargetLabel(options?.target ?? 'claude');
        yield* ui.log.warn(`Could not install ${targetLabel} skill (non-fatal)`);
      })
    )
  );
