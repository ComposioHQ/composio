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
 * This is the check for changes to what release archives contain: released
 * clients validate an upgrade archive before they replace themselves.
 */

import { Config, Console, Effect, FileSystem, Option, Path, Schema, Stream } from 'effect';
import { CliError, Command, Flag } from 'effect/cli';
import { Digest } from 'effect/crypto';
import { HttpClient } from 'effect/http';
import { ChildProcess } from 'effect/process';
import { optionalString } from '../src/config/env';
import type { GitHubRelease } from '../src/effects/resolve-cli-release';
import { DEFAULT_SKILL_MANIFEST_URL } from '../src/services/skill-manifest';
import { CLI_RELEASE_TAG_PREFIX } from '../src/utils/cli-release-version';
import { fetchReleaseByTag, findLatestStableCliRelease } from './_github-releases';
import { archiveExecutableName } from './_release-artifacts';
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

const fail = (message: string) => Effect.fail(new UpgradeCheckError({ message }));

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
const exec = (
  command: string,
  args: ReadonlyArray<string>,
  env?: Readonly<Record<string, string | undefined>>
) =>
  Effect.scoped(
    Effect.gen(function* () {
      const child = yield* ChildProcess.make(
        command,
        args,
        env === undefined ? {} : { env, extendEnv: false }
      );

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

/** Serves the candidate as GitHub and returns the environment that sends a binary there. */
const serveCandidate = (tag: string, archives: ReadonlyMap<string, Uint8Array>, workDir: string) =>
  Effect.gen(function* () {
    const { certPath, cert, key } = yield* createCertificate(workDir);
    const github = yield* Effect.acquireRelease(
      Effect.promise(() => startGitHub({ tag, assets: archives, cert, key })),
      ({ close }) => Effect.promise(close)
    );

    return {
      downloads: github.downloads,
      requests: github.requests,
      env: { HTTPS_PROXY: github.proxyUrl, NODE_EXTRA_CA_CERTS: certPath },
    };
  });

/** Downloads `release`'s `artifact` archive, verifies it against its `checksums.txt`, and unpacks it into `installDir`. */
const installRelease = (
  release: GitHubRelease,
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
    const checksums = new TextDecoder().decode(yield* download(yield* assetUrl('checksums.txt')));

    if (checksumFor(checksums, `${artifact}.zip`) !== (yield* sha256(zipBytes))) {
      return yield* fail(`${release.tag_name} ${artifact}.zip does not match its checksums.txt`);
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
    const fromRelease = yield* Option.match(options.from, {
      onNone: () =>
        findLatestStableCliRelease.pipe(
          Effect.flatMap(
            Option.match({
              onNone: () => fail('no stable CLI release found'),
              onSome: Effect.succeed,
            })
          )
        ),
      onSome: fetchReleaseByTag,
    });

    yield* Console.error(`Installing ${fromRelease.tag_name} (${artifact})...`);
    yield* installRelease(fromRelease, artifact, workDir, installDir);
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
  }).pipe(Effect.scoped);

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
      Flag.withDescription('The release tag to upgrade from. Default: the latest stable release.'),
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
