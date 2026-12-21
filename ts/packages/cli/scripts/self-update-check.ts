#!/usr/bin/env bun

/**
 * Check that a candidate CLI build updates itself in the background.
 *
 * Usage: `bun scripts/self-update-check.ts [--to <tag>]`
 *
 * Builds the CLI for the host as the `--to` release (default `$RELEASE_TAG`), trusting a
 * throwaway stable key instead of the pinned ones, and installs it into a scratch directory with
 * background updates on. A local stand-in for GitHub serves the next patch version as a stable
 * release signed with that key, with no soak, and a signed stable index that lists it. One command
 * of the installed build must start the background updater, which installs that release and
 * records a success. Needs `openssl` and `zip`.
 *
 * The release workflow runs this before it signs a stable release.
 */

import {
  Config,
  ConfigProvider,
  Console,
  Effect,
  FileSystem,
  Option,
  Path,
  Schedule,
} from 'effect';
import { Command, Flag } from 'effect/cli';
import semver from 'semver';
import { run } from '../../../../scripts/lib/command';
import { sha256Hex } from '../../../../scripts/lib/files';
import { runCommand } from '../../../../scripts/lib/runtime';
import { optionalString } from '../src/config/env';
import { CLI_RELEASE_METADATA_URL } from '../src/effects/resolve-cli-release';
import { UPDATE_POLICY_FILENAME } from '../src/services/auto-update';
import { readOutcome } from '../src/services/auto-update-outcome';
import { INSTALL_LOCK_NAME } from '../src/services/install-lock';
import {
  MANIFEST_ASSET,
  SIGNATURE_SUFFIX,
  STABLE_INDEX_HEADER,
} from '../src/services/release-signature';
import {
  collectExpectedRunCompanionAssetRelativePaths,
  resolveBinaryAssetName,
  RUN_COMPANION_RELEASE_TAG_FILENAME,
} from '../src/services/run-companion-modules';
import { STABLE_INDEX_URL } from '../src/services/signed-release';
import { CLI_RELEASE_TAG_PREFIX } from '../src/utils/cli-release-version';
import { buildCompanionModules, compileExecutable } from './_shared';
import { writeArchiveTree } from './package-binaries';
import { renderManifest } from './release-manifest';
import { exec, fail, serveCandidate } from './upgrade-from-release';

const UPDATE_WAIT_SECONDS = 180;

/**
 * Replaces the pinned release keys of the scratch builds below (`src/services/release-signature.ts`).
 * Passed only from this script's code, so no environment variable can reach a shipping build's keys.
 */
const CHECK_RELEASE_KEYS_DEFINE = '__COMPOSIO_CLI_CHECK_RELEASE_KEYS__';

const rfc3339 = (date: Date) => date.toISOString().replace(/\.\d{3}Z$/u, 'Z');

const createStableKey = (directory: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const privateKey = path.join(directory, 'stable-key.pem');
    const publicKey = path.join(directory, 'stable-key.pub.pem');

    yield* run('openssl', [
      ...['genpkey', '-algorithm', 'RSA', '-pkeyopt', 'rsa_keygen_bits:2048'],
      ...['-out', privateKey],
    ]);
    yield* run('openssl', ['pkey', '-in', privateKey, '-pubout', '-out', publicKey]);

    return {
      sign: (file: string) =>
        run('openssl', [
          'dgst',
          '-sha256',
          '-sign',
          privateKey,
          '-out',
          `${file}${SIGNATURE_SUFFIX}`,
          file,
        ]),
      pinned: `# role stable\n${(yield* fs.readFileString(publicKey)).trim()}\n`,
    };
  });

const selfUpdateCheck = (options: { readonly to: string }) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const version = options.to.slice(CLI_RELEASE_TAG_PREFIX.length);
    const nextVersion = semver.inc(version, 'patch');

    if (!options.to.startsWith(CLI_RELEASE_TAG_PREFIX) || nextVersion === null) {
      return yield* fail(`Not a CLI release tag: ${options.to}`);
    }

    const nextTag = `${CLI_RELEASE_TAG_PREFIX}${nextVersion}`;
    const zipName = resolveBinaryAssetName({});

    if (zipName === undefined) return yield* fail('No CLI release is built for this platform.');

    const artifact = zipName.slice(0, -'.zip'.length);
    const workDir = yield* fs.makeTempDirectoryScoped({ prefix: 'composio-self-update-' });
    const buildDir = path.join(workDir, 'build');
    const nextBuildDir = path.join(workDir, 'next-build');
    const installDir = path.join(workDir, 'install');
    const releaseDir = path.join(workDir, 'release');
    const homeDir = path.join(workDir, 'home');
    const key = yield* createStableKey(workDir);

    // The updater checks the version the new executable reports, so each release is its own build.
    const build = (releaseTag: string, outdir: string) =>
      Effect.gen(function* () {
        yield* Console.error(`Building ${releaseTag} with a test signing key...`);
        yield* fs.makeDirectory(outdir, { recursive: true });
        yield* compileExecutable(path.join(outdir, 'composio'), undefined, undefined, {
          [CHECK_RELEASE_KEYS_DEFINE]: key.pinned,
        });
        yield* buildCompanionModules(outdir);
      }).pipe(
        Effect.provide(
          ConfigProvider.layerAdd(ConfigProvider.fromUnknown({ RELEASE_TAG: releaseTag }), {
            asPrimary: true,
          })
        )
      );

    yield* build(options.to, buildDir);
    yield* build(nextTag, nextBuildDir);

    const liveCompanionRelativePaths =
      yield* collectExpectedRunCompanionAssetRelativePaths(buildDir);

    const tree = (nestedDir: string, releaseTag: string, from: string) =>
      writeArchiveTree({
        nestedDir,
        binaryPath: path.join(from, 'composio'),
        executableName: 'composio',
        companionsDir: from,
        liveCompanionRelativePaths,
        releaseTag,
      });

    yield* tree(installDir, options.to, buildDir);
    yield* fs.writeFileString(path.join(installDir, UPDATE_POLICY_FILENAME), 'auto\n');

    yield* tree(path.join(releaseDir, artifact), nextTag, nextBuildDir);
    yield* run('zip', ['-qr', zipName, artifact], { cwd: releaseDir });
    const zip = yield* fs.readFile(path.join(releaseDir, zipName));
    const manifestPath = path.join(releaseDir, MANIFEST_ASSET);
    const indexPath = path.join(releaseDir, 'stable-index.txt');
    const now = new Date();

    yield* fs.writeFileString(
      manifestPath,
      renderManifest({
        version: nextVersion,
        channel: 'stable',
        releasedAt: rfc3339(new Date(now.getTime() - 60 * 60 * 1000)),
        soakHours: 0,
        files: [{ name: zipName, sha256: yield* sha256Hex(zip), size: zip.byteLength }],
      })
    );
    yield* fs.writeFileString(
      indexPath,
      [STABLE_INDEX_HEADER, 'sequence 1', `signed_at ${rfc3339(now)}`]
        .concat([nextVersion, version].map(release => `release ${release}`))
        .join('\n') + '\n'
    );
    yield* key.sign(manifestPath);
    yield* key.sign(indexPath);

    const indexPathname = new URL(STABLE_INDEX_URL).pathname;
    const github = yield* serveCandidate(
      nextTag,
      new Map([
        [zipName, zip],
        [MANIFEST_ASSET, yield* fs.readFile(manifestPath)],
        [
          `${MANIFEST_ASSET}${SIGNATURE_SUFFIX}`,
          yield* fs.readFile(`${manifestPath}${SIGNATURE_SUFFIX}`),
        ],
      ]),
      workDir,
      new Map([
        [new URL(CLI_RELEASE_METADATA_URL).pathname, new TextEncoder().encode(`${nextTag}\n`)],
        [indexPathname, yield* fs.readFile(indexPath)],
        [
          `${indexPathname}${SIGNATURE_SUFFIX}`,
          yield* fs.readFile(`${indexPath}${SIGNATURE_SUFFIX}`),
        ],
      ])
    );

    yield* fs.makeDirectory(homeDir, { recursive: true });
    // Only what a user's shell would have: no CI variable, which keeps the updater off.
    const passThrough = yield* Config.all({
      PATH: optionalString('PATH'),
      TMPDIR: optionalString('TMPDIR'),
    });
    const env = {
      ...passThrough,
      HOME: homeDir,
      USERPROFILE: homeDir,
      COMPOSIO_DISABLE_TELEMETRY: 'true',
      ...github.env,
    };
    const binary = path.join(installDir, 'composio');

    yield* Console.error(`Running ${options.to}, which should update itself to ${nextTag}...`);
    const first = yield* exec(binary, ['version'], env, homeDir);

    if (first.exitCode !== 0) {
      return yield* fail(`composio version exited ${first.exitCode}: ${first.stderr.trim()}`);
    }

    const outcome = yield* readOutcome(installDir).pipe(
      Effect.flatMap(
        Option.match({
          onNone: () => fail('the background updater recorded nothing'),
          onSome: Effect.succeed,
        })
      ),
      Effect.retry({ schedule: Schedule.spaced('1 second'), times: UPDATE_WAIT_SECONDS })
    );

    if (outcome.result !== 'success' || outcome.to !== nextVersion) {
      return yield* fail(
        `the background updater recorded ${outcome.result} for ${outcome.to}: ${outcome.reason ?? ''}`
      );
    }

    const installedTag = (yield* fs.readFileString(
      path.join(installDir, RUN_COMPANION_RELEASE_TAG_FILENAME)
    )).trim();

    if (installedTag !== nextTag) {
      return yield* fail(`the install holds ${installedTag} after the update, expected ${nextTag}`);
    }

    // The updater sweeps leftovers after recording the outcome, then releases the lock.
    yield* fs.exists(path.join(installDir, INSTALL_LOCK_NAME)).pipe(
      Effect.flatMap(locked => (locked ? fail('the install is still locked') : Effect.void)),
      Effect.retry({ schedule: Schedule.spaced('1 second'), times: 60 })
    );
    const leftovers = (yield* fs.readDirectory(installDir)).filter(entry =>
      entry.startsWith('.composio-')
    );

    if (leftovers.length > 0) {
      return yield* fail(`the update left ${leftovers.join(', ')} in the install`);
    }

    yield* Console.error(`${options.to} updated itself to ${nextTag} in the background.`);
  }).pipe(Effect.scoped);

const command = Command.make(
  'self-update-check',
  {
    to: Flag.String('to').pipe(
      Flag.withDescription('The release tag to build the candidate as.'),
      Flag.withFallbackConfig(Config.String('RELEASE_TAG'))
    ),
  },
  selfUpdateCheck
).pipe(
  Command.withDescription('Check that a candidate CLI build updates itself in the background.')
);

if (import.meta.main) runCommand(command);
