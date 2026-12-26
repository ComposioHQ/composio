import * as BunServices from '@effect/platform-bun/BunServices';
import { describe, expect, it, layer } from '@voila.dev/effect-bun-test';
import { Effect, FileSystem, Layer, Option } from 'effect';
import type { GitHubRelease } from 'src/effects/resolve-cli-release';
import { ReleaseKeys } from 'src/services/release-signature';
import {
  ReleaseVerificationError,
  SignedReleaseVerifiers,
  SigningFloor,
  STABLE_INDEX_URL,
} from 'src/services/signed-release';
import {
  encode,
  makeTestKey,
  manifestText,
  type ManifestFields,
  stableIndexText,
  type TestSigningKey,
} from 'test/__utils__/release-signing';
import { chooseFromRelease } from '../../scripts/upgrade-from-release';

const ASSET = 'composio-linux-x64.zip';
const ARCHIVE = { sha256: 'a'.repeat(64), size: 10 };
const MANIFEST_FILES = ['cli-release-manifest.txt', 'cli-release-manifest.txt.sig'];

const [betaKey, stableKey] = await Promise.all([makeTestKey('beta'), makeTestKey('stable')]);
const Services = Layer.mergeAll(
  BunServices.layer,
  SignedReleaseVerifiers.Default.pipe(
    Layer.provide(Layer.succeed(ReleaseKeys, [betaKey.pinned, stableKey.pinned]))
  )
);

const assetUrl = (version: string, name: string) => `https://releases.test/${version}/${name}`;

/** A published release; `signed` lists a manifest and its signature among its assets. */
const release = (version: string, { signed = false } = {}): GitHubRelease => ({
  tag_name: `@composio/cli@${version}`,
  assets: [ASSET, ...(signed ? MANIFEST_FILES : [])].map(name => ({
    name,
    browser_download_url: assetUrl(version, name),
  })),
});

type Files = ReadonlyArray<readonly [url: string, body: Uint8Array]>;

/** The release's manifest signed by `key`; `served` replaces the text that was signed. */
const signedManifest = async (
  key: TestSigningKey,
  version: string,
  {
    files = [[ASSET, ARCHIVE.sha256, ARCHIVE.size]],
    served,
  }: { readonly files?: ManifestFields['files']; readonly served?: string } = {}
): Promise<Files> => {
  const text = manifestText({ version, channel: 'stable', files });

  return [
    [assetUrl(version, MANIFEST_FILES[0]), encode(served ?? text)],
    [assetUrl(version, MANIFEST_FILES[1]), await key.sign(text)],
  ];
};

const signedIndex = async (
  key: TestSigningKey,
  releases: ReadonlyArray<string>
): Promise<Files> => {
  const text = stableIndexText(1, releases);

  return [
    [STABLE_INDEX_URL, encode(text)],
    [`${STABLE_INDEX_URL}.sig`, await key.sign(text)],
  ];
};

/** Chooses the release to upgrade from, with `files` as the only signed files published. */
const choose = (params: {
  readonly files: Files;
  readonly releases: ReadonlyArray<GitHubRelease>;
  readonly githubLatest: GitHubRelease;
}) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const published = new Map(params.files);
    const verifier = yield* (yield* SignedReleaseVerifiers).forInstall({
      fetch: url => Effect.succeed(Option.fromNullishOr(published.get(url))),
      installDir: yield* fs.makeTempDirectoryScoped(),
    });

    return yield* chooseFromRelease({
      verifier,
      lookup: {
        byTag: tag =>
          Effect.fromNullishOr(params.releases.find(candidate => candidate.tag_name === tag)),
        latestStable: Effect.succeed(Option.some(params.githubLatest)),
      },
      from: Option.none(),
      assetName: ASSET,
    });
  }).pipe(Effect.scoped);

describe('chooseFromRelease', () => {
  layer(Services)(it => {
    it.effect('takes the newest release in the signed stable index, not GitHub latest', () =>
      Effect.gen(function* () {
        const files = [
          ...(yield* Effect.promise(() => signedIndex(stableKey, ['0.7.0', '0.6.9']))),
          ...(yield* Effect.promise(() => signedManifest(stableKey, '0.7.0'))),
        ];
        const chosen = yield* choose({
          files,
          releases: [release('0.7.0', { signed: true }), release('0.8.0')],
          githubLatest: release('0.8.0'),
        });

        expect(chosen.release.tag_name).toBe('@composio/cli@0.7.0');
        expect(chosen.signed).toEqual(Option.some(ARCHIVE));
      })
    );

    it.effect('refuses a stable release whose manifest the beta key signed', () =>
      Effect.gen(function* () {
        const files = [
          ...(yield* Effect.promise(() => signedIndex(stableKey, ['0.7.0']))),
          ...(yield* Effect.promise(() => signedManifest(betaKey, '0.7.0'))),
        ];
        const error = yield* Effect.flip(
          choose({
            files,
            releases: [release('0.7.0', { signed: true })],
            githubLatest: release('0.7.0', { signed: true }),
          })
        );

        expect(error).toBeInstanceOf(ReleaseVerificationError);
        expect(error.message).toContain("doesn't match the trusted release keys");
      })
    );

    it.effect('refuses a signed manifest that does not list the archive', () =>
      Effect.gen(function* () {
        const files = yield* Effect.promise(() =>
          signedManifest(stableKey, '0.7.0', {
            files: [['composio-darwin-x64.zip', ARCHIVE.sha256, ARCHIVE.size]],
          })
        );
        const error = yield* Effect.flip(
          choose({ files, releases: [], githubLatest: release('0.7.0', { signed: true }) })
        );

        expect(error).toBeInstanceOf(ReleaseVerificationError);
        expect(error.message).toContain("doesn't list composio-linux-x64.zip");
      })
    );

    it.effect('refuses a manifest that does not match its signature', () =>
      Effect.gen(function* () {
        const files = yield* Effect.promise(() =>
          signedManifest(stableKey, '0.7.0', {
            served: manifestText({
              version: '0.7.0',
              channel: 'stable',
              files: [[ASSET, 'b'.repeat(64), ARCHIVE.size]],
            }),
          })
        );
        const error = yield* Effect.flip(
          choose({ files, releases: [], githubLatest: release('0.7.0', { signed: true }) })
        );

        expect(error).toBeInstanceOf(ReleaseVerificationError);
        expect(error.message).toContain("doesn't match the trusted release keys");
      })
    );

    it.effect('does not fall back to GitHub when the stable index fails verification', () =>
      Effect.gen(function* () {
        const files = yield* Effect.promise(() => signedIndex(betaKey, ['0.6.9']));
        const error = yield* Effect.flip(
          choose({ files, releases: [release('0.6.9')], githubLatest: release('0.6.9') })
        );

        expect(error).toBeInstanceOf(ReleaseVerificationError);
        expect(error.message).toContain(
          'The signature on the list of stable Composio CLI releases'
        );
      })
    );

    it.effect('accepts a release published before signing while no index is published', () =>
      Effect.gen(function* () {
        const chosen = yield* choose({ files: [], releases: [], githubLatest: release('0.6.9') });

        expect(chosen.release.tag_name).toBe('@composio/cli@0.6.9');
        expect(chosen.signed).toEqual(Option.none());
      })
    );

    it.effect('refuses an unsigned release at or above the signing floor', () =>
      Effect.gen(function* () {
        const error = yield* Effect.flip(
          choose({ files: [], releases: [], githubLatest: release('0.7.0') })
        );

        expect(error).toBeInstanceOf(ReleaseVerificationError);
        expect(error.message).toContain('has no signed manifest');
      }).pipe(Effect.provideService(SigningFloor, '0.7.0'))
    );

    it.effect("refuses GitHub's latest when it is older than the signing floor", () =>
      Effect.gen(function* () {
        const error = yield* Effect.flip(
          choose({ files: [], releases: [], githubLatest: release('0.6.8') })
        );

        expect(error).toBeInstanceOf(ReleaseVerificationError);
        expect(error.message).toContain('older than 0.7.0');
      }).pipe(Effect.provideService(SigningFloor, '0.7.0'))
    );
  });
});
