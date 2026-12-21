#!/usr/bin/env bun

/**
 * Check that a published CLI release can upgrade itself to a candidate archive.
 *
 * Usage: `bun scripts/upgrade-from-release.ts --archive dist/binaries/<artifact>.zip [--tar-xz <archive>] [--from <tag>] [--to <tag>]`
 *
 * Installs the `--from` release (default: the latest stable one) for the
 * archive's platform into a scratch directory, serves the candidate archive
 * from a local stand-in for GitHub, runs the released binary's `composio
 * upgrade` through a proxy that leads there, and checks that the upgraded
 * install reports the candidate's version and runs a script. `--to` names the
 * candidate's release tag (default `$RELEASE_TAG`), which must be the tag baked
 * into the archive. Needs `openssl` for the stand-in's certificate.
 *
 * The installed release is a binary this script executes, so it is checked
 * against the signed release metadata first (see `chooseFromRelease`). A
 * release published before signing can't be checked that way: run this only
 * where nothing the release binary could change is uploaded or signed later.
 *
 * This is the check for changes to what release archives contain: released
 * clients validate an upgrade archive before they replace themselves.
 */

import { Config, Console, Effect, FileSystem, Layer, Option, Path, Schema, Stream } from 'effect';
import { CliError, Command, Flag } from 'effect/cli';
import { Digest } from 'effect/crypto';
import { HttpClient } from 'effect/http';
import { ChildProcess } from 'effect/process';
import { optionalString } from '../src/config/env';
import type { GitHubRelease } from '../src/effects/resolve-cli-release';
import {
  channelForVersion,
  ReleaseKeys,
  type ManifestFile,
} from '../src/services/release-signature';
import {
  ensureLatestAtOrAboveFloor,
  ensureUnsignedAllowed,
  fetchSignedFileWith,
  fetchVerifiedManifest,
  manifestLocation,
  signedArchive,
  SignedReleaseVerifiers,
  stableReleasesFromIndex,
  verifySignedArchive,
  type SignedReleaseVerifier,
} from '../src/services/signed-release';
import { DEFAULT_SKILL_MANIFEST_URL } from '../src/services/skill-manifest';
import { CLI_RELEASE_TAG_PREFIX } from '../src/utils/cli-release-version';
import { fetchReleaseByTag, findLatestStableCliRelease } from './_github-releases';
import { archiveExecutableName } from './_release-artifacts';
import { annotate } from '../../../../scripts/lib/actions';
import { runCommand } from '../../../../scripts/lib/runtime';
import { GITHUB_HOSTS, startGitHub } from '../../../../.github/scripts/cli-release/github-stand-in';

class UpgradeCheckError extends Schema.TaggedError<UpgradeCheckError>()(
  'scripts/UpgradeCheckError',
  { message: Schema.String }
) {
  override get [CliError.userMessage]() {
    return this.message;
  }
}

export const fail = (message: string) => Effect.fail(new UpgradeCheckError({ message }));

/** The hash `checksums.txt` (`<sha256>  <file>` lines) lists for `fileName`. */
const checksumFor = (checksums: string, fileName: string): string | undefined =>
  checksums
    .split('\n')
    .map(line => line.trim().split(/\s+/))
    .find(([, name]) => name === fileName)?.[0];

const sha256 = (bytes: Uint8Array) =>
  Effect.gen(function* () {
    const digest = yield* Digest.Digest;

    return yield* digest.digestHex(Digest.sha256, bytes);
  });

/** Runs a command to completion and collects what it printed. */
export const exec = (
  command: string,
  args: ReadonlyArray<string>,
  env?: Readonly<Record<string, string | undefined>>,
  cwd?: string
) =>
  Effect.scoped(
    Effect.gen(function* () {
      const child = yield* ChildProcess.make(command, args, {
        ...(env === undefined ? {} : { env, extendEnv: false }),
        ...(cwd === undefined ? {} : { cwd }),
      });

      return yield* Effect.all(
        {
          stdout: Stream.mkString(Stream.decodeText(child.stdout)),
          stderr: Stream.mkString(Stream.decodeText(child.stderr)),
          exitCode: child.exitCode,
        },
        { concurrency: 'unbounded' }
      );
    })
  );

/** Like `exec`, failing unless the command exits 0. */
const execOk = (command: string, args: ReadonlyArray<string>) =>
  Effect.flatMap(exec(command, args), result =>
    result.exitCode === 0
      ? Effect.succeed(result)
      : fail(`${command} exited ${result.exitCode}: ${result.stderr.trim()}`)
  );

const download = (url: string) =>
  Effect.gen(function* () {
    const client = HttpClient.filterStatusOk(yield* HttpClient.HttpClient);
    const response = yield* client.get(url);

    return new Uint8Array(yield* response.arrayBuffer);
  }).pipe(Effect.mapError(cause => new UpgradeCheckError({ message: `${url}: ${cause.message}` })));

/** A throwaway key and certificate for a local server that answers as GitHub's hosts. */
const createCertificate = (directory: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const keyPath = path.join(directory, 'github-key.pem');
    const certPath = path.join(directory, 'github-cert.pem');
    const names = GITHUB_HOSTS.map(host => `DNS:${host}`).join(',');

    yield* execOk('openssl', [
      ...['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2'],
      ...['-keyout', keyPath, '-out', certPath],
      ...['-subj', '/CN=composio-release-check', '-addext', `subjectAltName=${names}`],
    ]);
    return {
      certPath,
      cert: yield* fs.readFileString(certPath),
      key: yield* fs.readFileString(keyPath),
    };
  });

/**
 * Serves the candidate as GitHub, with `files` at their paths, and returns the environment that
 * sends a binary there.
 */
export const serveCandidate = (
  tag: string,
  archives: ReadonlyMap<string, Uint8Array>,
  workDir: string,
  files?: ReadonlyMap<string, Uint8Array>
) =>
  Effect.gen(function* () {
    const { certPath, cert, key } = yield* createCertificate(workDir);
    const github = yield* Effect.acquireRelease(
      Effect.promise(() => startGitHub({ tag, assets: archives, files, cert, key })),
      ({ close }) => Effect.promise(close)
    );

    return {
      downloads: github.downloads,
      requests: github.requests,
      env: { HTTPS_PROXY: github.proxyUrl, NODE_EXTRA_CA_CERTS: certPath },
    };
  });

/** How the script reads GitHub releases. Tests provide their own. */
export interface ReleaseLookup<E, R> {
  readonly byTag: (tag: string) => Effect.Effect<GitHubRelease, E, R>;
  /** The newest published non-prerelease CLI release GitHub lists. */
  readonly latestStable: Effect.Effect<Option.Option<GitHubRelease>, E, R>;
}

export interface FromRelease {
  readonly release: GitHubRelease;
  /** The archive's signed size and SHA-256; None for a release published before signing. */
  readonly signed: Option.Option<ManifestFile>;
}

/**
 * The latest stable release: the newest the signed stable index lists, or, while no index is
 * published, the newest GitHub lists. Anyone with write access can publish a GitHub release, so
 * GitHub's answer is never used once an index exists.
 */
const latestStableRelease = <E, R>(verifier: SignedReleaseVerifier, lookup: ReleaseLookup<E, R>) =>
  Effect.gen(function* () {
    const indexed = yield* stableReleasesFromIndex(verifier);

    if (Option.isSome(indexed)) {
      return yield* lookup.byTag(`${CLI_RELEASE_TAG_PREFIX}${indexed.value[0]}`);
    }

    const latest = yield* lookup.latestStable;

    if (Option.isNone(latest)) return yield* fail('no stable CLI release found');

    // Below the floor a release needs no manifest, so an older "latest" from GitHub is refused,
    // as `composio upgrade` refuses it.
    yield* ensureLatestAtOrAboveFloor(latest.value.tag_name.slice(CLI_RELEASE_TAG_PREFIX.length));

    return latest.value;
  });

/**
 * The release to upgrade from, and the signed size and hash of its `assetName` archive. A
 * release that publishes a manifest must verify against the pinned keys, and a manifest that
 * fails is never skipped. One without a manifest predates signing: it is accepted only below the
 * signing floor, as `composio upgrade` does, and with a warning, since its archive is then
 * checked only against the checksums.txt the same release publishes.
 */
export const chooseFromRelease = <E, R>(params: {
  readonly verifier: SignedReleaseVerifier;
  readonly lookup: ReleaseLookup<E, R>;
  readonly from: Option.Option<string>;
  readonly assetName: string;
}) =>
  Effect.gen(function* () {
    const { verifier, lookup, from, assetName } = params;
    const release = yield* Option.match(from, {
      onNone: () => latestStableRelease(verifier, lookup),
      onSome: lookup.byTag,
    });
    const version = release.tag_name.slice(CLI_RELEASE_TAG_PREFIX.length);
    const manifest = yield* fetchVerifiedManifest(verifier, manifestLocation(release, false), {
      version,
      // The latest stable release must carry a stable or recovery signature, whatever its tag says.
      channel: Option.isNone(from) ? 'stable' : channelForVersion(version),
    });

    if (Option.isSome(manifest)) {
      const signed = yield* signedArchive(manifest.value, assetName);

      yield* Console.error(`${release.tag_name} has a signed manifest that lists ${assetName}.`);
      return { release, signed: Option.some(signed) } satisfies FromRelease;
    }

    yield* ensureUnsignedAllowed(version);
    yield* annotate(
      'warning',
      `${release.tag_name} has no signed release manifest, so ${assetName} is checked only against the checksums.txt it publishes. Run this check only in a job that holds no write token and uploads nothing.`
    );
    return { release, signed: Option.none() } satisfies FromRelease;
  });

/** Downloads the `artifact` archive of `from`, verifies it, and unpacks it into `installDir`. */
const installRelease = (
  { release, signed }: FromRelease,
  artifact: string,
  workDir: string,
  installDir: string
) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;

    const assetUrl = (name: string) =>
      Option.fromNullishOr(release.assets.find(asset => asset.name === name)).pipe(
        Option.match({
          onNone: () => fail(`${release.tag_name} has no ${name}`),
          onSome: asset => Effect.succeed(asset.browser_download_url),
        })
      );

    const zipBytes = yield* download(yield* assetUrl(`${artifact}.zip`));

    if (Option.isSome(signed)) {
      yield* verifySignedArchive(zipBytes, `${artifact}.zip`, signed.value);
    } else {
      const checksums = new TextDecoder().decode(yield* download(yield* assetUrl('checksums.txt')));

      if (checksumFor(checksums, `${artifact}.zip`) !== (yield* sha256(zipBytes))) {
        return yield* fail(`${release.tag_name} ${artifact}.zip does not match its checksums.txt`);
      }
    }

    const zipPath = path.join(workDir, `from-${artifact}.zip`);
    const unpacked = path.join(workDir, 'from');

    yield* fs.writeFile(zipPath, zipBytes);
    // `unzip` keeps the executable bit, which the archive's binary needs.
    yield* execOk('unzip', ['-q', zipPath, '-d', unpacked]);
    yield* fs.copy(path.join(unpacked, artifact), installDir);
  });

const upgradeFromRelease = (options: {
  readonly archive: string;
  readonly tarXz: Option.Option<string>;
  readonly from: Option.Option<string>;
  readonly to: string;
}) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const archivePath = path.resolve(options.archive);
    const artifact = path.basename(archivePath, '.zip');
    const toVersion = options.to.slice(CLI_RELEASE_TAG_PREFIX.length);
    const zipName = `${artifact}.zip`;
    const tarName = `${artifact}.tar.xz`;
    const archives = new Map([[zipName, yield* fs.readFile(archivePath)]]);
    const tarXz = Option.getOrUndefined(options.tarXz);

    if (tarXz) {
      archives.set(tarName, yield* fs.readFile(path.resolve(tarXz)));
    }

    const workDir = yield* fs.makeTempDirectoryScoped({ prefix: 'composio-upgrade-' });
    const github = yield* serveCandidate(options.to, archives, workDir);
    const { downloads, requests } = github;
    const installDir = path.join(workDir, 'install');
    const homeDir = path.join(workDir, 'home');

    yield* fs.makeDirectory(homeDir, { recursive: true });
    // The released binary gets only what it needs: no tokens from this process.
    const passThrough = yield* Config.all({
      PATH: optionalString('PATH'),
      TMPDIR: optionalString('TMPDIR'),
    });
    const env = {
      ...passThrough,
      HOME: homeDir,
      USERPROFILE: homeDir,
      COMPOSIO_CACHE_DIR: path.join(homeDir, '.composio'),
      COMPOSIO_DISABLE_TELEMETRY: 'true',
      ...github.env,
    };
    const verifier = yield* (yield* SignedReleaseVerifiers).forInstall({
      fetch: fetchSignedFileWith(yield* HttpClient.HttpClient),
      installDir: workDir,
    });
    const from = yield* chooseFromRelease({
      verifier,
      lookup: { byTag: fetchReleaseByTag, latestStable: findLatestStableCliRelease },
      from: options.from,
      assetName: zipName,
    });
    const fromRelease = from.release;

    yield* Console.error(`Installing ${fromRelease.tag_name} (${artifact})...`);
    yield* installRelease(from, artifact, workDir, installDir);
    const binary = path.join(installDir, archiveExecutableName(artifact));

    yield* Console.error(`Upgrading ${fromRelease.tag_name} to ${options.to}...`);
    const upgrade = yield* exec(binary, ['upgrade', toVersion], env);
    const upgradeOutput = (upgrade.stdout + upgrade.stderr).trim();

    if (upgradeOutput !== '') yield* Console.error(upgradeOutput);

    if (upgrade.exitCode !== 0) return yield* fail(`composio upgrade exited ${upgrade.exitCode}`);

    // The candidate is a release build, so none of these may reach it.
    const manifestOverride = new URL('https://github.com/skill-manifest-override.json');
    const candidateEnv = {
      ...env,
      COMPOSIO_SKILL_MANIFEST_URL: manifestOverride.href,
      COMPOSIO_GITHUB_API_BASE_URL: 'http://127.0.0.1:1',
      DEBUG_OVERRIDE_UPGRADE_TARGET: path.join(workDir, 'missing'),
      DEBUG_OVERRIDE_VERSION: '0.0.0',
    };

    // Reinstall with the candidate itself to prove it selects and extracts the
    // right asset. The prior release may only understand ZIP.
    downloads.clear();
    const reinstall = yield* exec(binary, ['upgrade', toVersion], candidateEnv);
    const expectedArchive = tarXz ? tarName : zipName;
    const usedZipInstead = tarXz !== undefined && downloads.has(zipName);

    if (reinstall.exitCode !== 0 || !downloads.has(expectedArchive) || usedZipInstead) {
      return yield* fail(
        `Expected the candidate to upgrade from ${expectedArchive}: ${reinstall.stderr}`
      );
    }

    yield* Console.error(`Candidate upgraded from ${expectedArchive}.`);

    requests.clear();
    const untrusted = yield* exec(binary, ['upgrade', toVersion], {
      ...candidateEnv,
      NODE_EXTRA_CA_CERTS: undefined,
      NODE_TLS_REJECT_UNAUTHORIZED: '0',
    });

    if (untrusted.exitCode === 0 || requests.size > 0) {
      return yield* fail('the candidate reached GitHub without checking the certificate');
    }

    const version = (yield* exec(binary, ['--version'], candidateEnv)).stdout.trim();

    if (version !== toVersion) {
      return yield* fail(`upgraded binary reports ${version}, expected ${toVersion}`);
    }

    const run = yield* exec(binary, ['run', '40 + 2'], candidateEnv);

    if (run.exitCode !== 0 || !run.stdout.includes('42')) {
      return yield* fail(
        `composio run failed after the upgrade (exit ${run.exitCode}): ${run.stderr}`
      );
    }

    // The stand-in has no skill to install, so only the manifest's address matters here.
    yield* exec(binary, ['setup', 'skill', 'claude'], candidateEnv);

    if (
      !requests.has(new URL(DEFAULT_SKILL_MANIFEST_URL).pathname) ||
      requests.has(manifestOverride.pathname)
    ) {
      return yield* fail('the candidate did not read the official skill manifest');
    }

    yield* Console.error(
      `${fromRelease.tag_name} upgraded to ${options.to}; --version and run pass.`
    );
  }).pipe(
    Effect.scoped,
    Effect.provide(SignedReleaseVerifiers.Default.pipe(Layer.provide(ReleaseKeys.Default)))
  );

const command = Command.make(
  'upgrade-from-release',
  {
    archive: Flag.File('archive', { mustExist: true }).pipe(
      Flag.withDescription('The candidate release archive, a .zip from dist/binaries.')
    ),
    tarXz: Flag.File('tar-xz', { mustExist: true }).pipe(
      Flag.withDescription('Also verify the candidate upgrades from this tar.xz archive.'),
      Flag.optional
    ),
    from: Flag.String('from').pipe(
      Flag.withDescription(
        'The release tag to upgrade from. Default: the newest release in the signed stable index, or the latest stable release on GitHub while no index is published.'
      ),
      Flag.optional
    ),
    to: Flag.String('to').pipe(
      Flag.withDescription("The candidate's release tag, the one baked into the archive."),
      Flag.withFallbackConfig(Config.String('RELEASE_TAG'))
    ),
  },
  upgradeFromRelease
).pipe(
  Command.withDescription(
    'Check that a published CLI release can upgrade itself to a candidate archive.'
  )
);

if (import.meta.main) runCommand(command);
