import { describe, expect, it } from '@voila.dev/effect-bun-test';
import { Effect } from 'effect';
import { renderManifest } from '../../scripts/release-manifest';
import { parseManifest } from 'src/services/release-signature';

const expected = await Bun.file(
  new URL('../fixtures/release-manifest/expected.txt', import.meta.url)
).text();

const input = {
  version: '0.7.0',
  channel: 'stable',
  releasedAt: '2026-12-21T00:00:00Z',
  soakHours: 48,
  files: [
    { name: 'composio-linux-x64.tar.xz', sha256: 'a'.repeat(64), size: 10 },
    { name: 'composio-darwin-aarch64.zip', sha256: 'b'.repeat(64), size: 20 },
  ],
} as const;

describe('renderManifest', () => {
  it('writes the checked-in manifest, archives sorted by name', () => {
    expect(renderManifest(input)).toBe(expected);
  });

  it.effect('writes a manifest the client parser reads back', () =>
    Effect.gen(function* () {
      const manifest = yield* parseManifest(new TextEncoder().encode(renderManifest(input)));

      expect(manifest.files.get('composio-linux-x64.tar.xz')).toEqual({
        sha256: 'a'.repeat(64),
        size: 10,
      });
      expect(manifest.releasedAt.toISOString()).toBe('2026-12-21T00:00:00.000Z');
    })
  );
});
