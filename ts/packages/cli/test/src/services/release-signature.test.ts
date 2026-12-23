import { describe, expect, it } from '@voila.dev/effect-bun-test';
import { Effect } from 'effect';
import { RELEASE_KEYS_PEM } from 'src/release-keys';
import {
  channelForVersion,
  manifestFile,
  parsePinnedKeys,
  verifyKeyList,
  verifyManifest,
  verifyStableIndex,
} from 'src/services/release-signature';
import {
  encode,
  keyListText,
  makeTestKey,
  manifestText,
  stableIndexText,
} from 'test/__utils__/release-signing';

const HASH = 'a'.repeat(64);
const ASSET = 'composio-darwin-aarch64.zip';
const [beta, stable, recovery, otherStable] = await Promise.all([
  makeTestKey('beta'),
  makeTestKey('stable'),
  makeTestKey('recovery'),
  makeTestKey('stable'),
]);
const pinned = [beta.pinned, stable.pinned, recovery.pinned];

const stableManifest = manifestText({
  version: '0.7.0',
  channel: 'stable',
  files: [[ASSET, HASH, 100]],
});

const reasonOf = <A, E extends { readonly reason: string }>(effect: Effect.Effect<A, E>) =>
  effect.pipe(
    Effect.flip,
    Effect.map(error => error.reason)
  );

describe('verifyManifest', () => {
  it.effect('accepts a stable manifest signed by the stable key and returns its file entry', () =>
    Effect.gen(function* () {
      const signature = yield* Effect.promise(() => stable.sign(stableManifest));
      const manifest = yield* verifyManifest(encode(stableManifest), signature, pinned, {
        version: '0.7.0',
      });

      expect(yield* manifestFile(manifest, ASSET)).toEqual({ sha256: HASH, size: 100 });
      expect(manifest.soakHours).toBe(48);
    })
  );

  it.effect('accepts a key that is one of several pinned for the role', () =>
    Effect.gen(function* () {
      const signature = yield* Effect.promise(() => otherStable.sign(stableManifest));
      const keys = [...pinned, otherStable.pinned];

      expect(
        (yield* verifyManifest(encode(stableManifest), signature, keys, { version: '0.7.0' }))
          .version
      ).toBe('0.7.0');
    })
  );

  it.effect('refuses a stable manifest signed by the beta key', () =>
    Effect.gen(function* () {
      const signature = yield* Effect.promise(() => beta.sign(stableManifest));

      expect(
        yield* reasonOf(
          verifyManifest(encode(stableManifest), signature, pinned, { version: '0.7.0' })
        )
      ).toBe('signature');
    })
  );

  it.effect('refuses an exact plain version whose beta-key manifest claims the beta channel', () =>
    Effect.gen(function* () {
      const text = manifestText({ version: '0.7.0', channel: 'beta', files: [[ASSET, HASH, 100]] });
      const signature = yield* Effect.promise(() => beta.sign(text));

      expect(
        yield* reasonOf(verifyManifest(encode(text), signature, pinned, { version: '0.7.0' }))
      ).toBe('signature');
    })
  );

  it.effect('refuses a manifest from an unpinned key', () =>
    Effect.gen(function* () {
      const signature = yield* Effect.promise(() => otherStable.sign(stableManifest));

      expect(
        yield* reasonOf(
          verifyManifest(encode(stableManifest), signature, pinned, { version: '0.7.0' })
        )
      ).toBe('signature');
    })
  );

  it.effect('refuses a manifest with one flipped byte', () =>
    Effect.gen(function* () {
      const signature = yield* Effect.promise(() => stable.sign(stableManifest));
      const tampered = encode(stableManifest.replace('100', '101'));

      expect(
        yield* reasonOf(verifyManifest(tampered, signature, pinned, { version: '0.7.0' }))
      ).toBe('signature');
    })
  );

  it.effect('refuses a validly signed manifest for another version', () =>
    Effect.gen(function* () {
      const signature = yield* Effect.promise(() => stable.sign(stableManifest));

      expect(
        yield* reasonOf(
          verifyManifest(encode(stableManifest), signature, pinned, { version: '0.7.1' })
        )
      ).toBe('version');
    })
  );

  it.effect(
    'refuses a beta manifest when a beta was asked for by channel but signed as stable',
    () =>
      Effect.gen(function* () {
        const text = manifestText({ version: '0.7.0-beta.1', channel: 'stable', files: [] });
        const signature = yield* Effect.promise(() => beta.sign(text));

        expect(
          yield* reasonOf(
            verifyManifest(encode(text), signature, pinned, { version: '0.7.0-beta.1' })
          )
        ).toBe('channel');
      })
  );

  it.effect('refuses a manifest for another product', () =>
    Effect.gen(function* () {
      const text = manifestText({
        product: 'other',
        version: '0.7.0',
        channel: 'stable',
        files: [],
      });
      const signature = yield* Effect.promise(() => stable.sign(text));

      expect(
        yield* reasonOf(verifyManifest(encode(text), signature, pinned, { version: '0.7.0' }))
      ).toBe('product');
    })
  );

  it.effect.each([
    ['a duplicate version line', { extraLines: ['version 0.7.0'] }],
    ['two file lines for one archive', { extraLines: [`file ${ASSET} ${HASH} 100`] }],
  ] as const)('refuses %s with reason format', ([, fields]) =>
    Effect.gen(function* () {
      const text = manifestText({
        version: '0.7.0',
        channel: 'stable',
        files: [[ASSET, HASH, 100]],
        ...fields,
      });
      const signature = yield* Effect.promise(() => stable.sign(text));

      expect(
        yield* reasonOf(verifyManifest(encode(text), signature, pinned, { version: '0.7.0' }))
      ).toBe('format');
    })
  );

  it.effect('skips an unknown key line', () =>
    Effect.gen(function* () {
      const text = manifestText({
        version: '0.7.0',
        channel: 'stable',
        files: [],
        extraLines: ['future_field x'],
      });
      const signature = yield* Effect.promise(() => stable.sign(text));

      expect(
        (yield* verifyManifest(encode(text), signature, pinned, { version: '0.7.0' })).version
      ).toBe('0.7.0');
    })
  );

  it.effect('refuses CRLF line endings, which are not the bytes that were signed', () =>
    Effect.gen(function* () {
      const text = stableManifest.replaceAll('\n', '\r\n');
      const signature = yield* Effect.promise(() => stable.sign(text));

      expect(
        yield* reasonOf(verifyManifest(encode(text), signature, pinned, { version: '0.7.0' }))
      ).toBe('format');
    })
  );

  it.effect('reports an archive the manifest does not list as missing-file', () =>
    Effect.gen(function* () {
      const signature = yield* Effect.promise(() => stable.sign(stableManifest));
      const manifest = yield* verifyManifest(encode(stableManifest), signature, pinned, {
        version: '0.7.0',
      });

      expect(yield* reasonOf(manifestFile(manifest, 'composio-linux-x64.zip'))).toBe(
        'missing-file'
      );
    })
  );
});

describe('verifyStableIndex', () => {
  it.effect('accepts an index from the stable key at or above the stored sequence', () =>
    Effect.gen(function* () {
      const text = stableIndexText(5, ['0.7.1', '0.7.0']);
      const signature = yield* Effect.promise(() => stable.sign(text));

      expect((yield* verifyStableIndex(encode(text), signature, pinned, 5)).releases).toEqual([
        '0.7.1',
        '0.7.0',
      ]);
    })
  );

  it.effect('refuses an index signed by the beta key', () =>
    Effect.gen(function* () {
      const text = stableIndexText(5, ['0.7.1']);
      const signature = yield* Effect.promise(() => beta.sign(text));

      expect(yield* reasonOf(verifyStableIndex(encode(text), signature, pinned))).toBe('signature');
    })
  );

  it.effect('refuses a replayed index with a lower sequence', () =>
    Effect.gen(function* () {
      const text = stableIndexText(4, ['0.7.1', '0.7.0']);
      const signature = yield* Effect.promise(() => stable.sign(text));

      expect(yield* reasonOf(verifyStableIndex(encode(text), signature, pinned, 5))).toBe(
        'sequence'
      );
    })
  );

  it.effect('refuses an index that lists a beta', () =>
    Effect.gen(function* () {
      const text = stableIndexText(5, ['0.8.0-beta.1']);
      const signature = yield* Effect.promise(() => stable.sign(text));

      expect(yield* reasonOf(verifyStableIndex(encode(text), signature, pinned))).toBe('format');
    })
  );
});

describe('verifyKeyList', () => {
  it.effect('lets a client that pins only a rotated-out stable key verify a new index', () =>
    Effect.gen(function* () {
      const list = keyListText(1, [beta.pinned, otherStable.pinned]);
      const listSignature = yield* Effect.promise(() => recovery.sign(list));
      const { keys } = yield* verifyKeyList(encode(list), listSignature, pinned);
      const index = stableIndexText(9, ['0.9.0']);
      const indexSignature = yield* Effect.promise(() => otherStable.sign(index));

      expect(yield* reasonOf(verifyStableIndex(encode(index), indexSignature, pinned))).toBe(
        'signature'
      );
      expect(
        (yield* verifyStableIndex(encode(index), indexSignature, [...pinned, ...keys])).sequence
      ).toBe(9);
    })
  );

  it.effect('refuses a key list signed by a CI key', () =>
    Effect.gen(function* () {
      const list = keyListText(1, [otherStable.pinned]);
      const signature = yield* Effect.promise(() => stable.sign(list));

      expect(yield* reasonOf(verifyKeyList(encode(list), signature, pinned))).toBe('signature');
    })
  );

  it.effect('refuses a key list older than one already seen', () =>
    Effect.gen(function* () {
      const list = keyListText(2, [otherStable.pinned]);
      const signature = yield* Effect.promise(() => recovery.sign(list));

      expect(yield* reasonOf(verifyKeyList(encode(list), signature, pinned, 3))).toBe('sequence');
    })
  );
});

describe('pinned keys', () => {
  it('pins exactly one beta, one stable and one recovery key', () => {
    expect(parsePinnedKeys(RELEASE_KEYS_PEM).map(key => key.role)).toEqual([
      'beta',
      'stable',
      'recovery',
    ]);
  });

  it('refuses a key file with a key that has no role line', () => {
    expect(() => parsePinnedKeys(RELEASE_KEYS_PEM.replace('# role beta\n', ''))).toThrow();
  });

  it.each([
    { version: '0.7.0', channel: 'stable' },
    { version: '0.7.0-beta.3', channel: 'beta' },
  ] as const)('requires $version to be signed for the $channel channel', ({ version, channel }) => {
    expect(channelForVersion(version)).toBe(channel);
  });
});
