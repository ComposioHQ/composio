import { mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from '@voila.dev/effect-bun-test';
import * as BunFileSystem from '@effect/platform-bun/BunFileSystem';
import * as BunPath from '@effect/platform-bun/BunPath';
import { Effect, Layer, Option } from 'effect';
import { HttpClient, HttpClientResponse } from 'effect/http';
import * as tempy from 'tempy';
import { defaultNodeOs, NodeOs } from 'src/services/node-os';
import {
  decodeSkillManifest,
  DEFAULT_SKILL_MANIFEST_URL,
  fetchSkillManifest,
  MANAGED_SKILL_NAME,
  readInstalledSkillMetadata,
  resolveSkillBundleSource,
  selectSkillVariant,
  SKILL_METADATA_FILENAME,
} from 'src/services/skill-manifest';

const SAMPLE_MANIFEST = {
  schemaVersion: 1,
  generatedAt: '2026-12-09T00:00:00.000Z',
  commit: 'abcdef1234567890abcdef1234567890abcdef12',
  defaultVariant: 'control',
  variants: {
    control: {
      version: '0.1.0+abcdef1',
      weight: 50,
      url: 'https://example.test/composio-skill-control-abcdef1.zip',
      sha256: 'a'.repeat(64),
    },
    'web-first': {
      version: '0.1.0+abcdef1',
      weight: 50,
      url: 'https://example.test/composio-skill-web-first-abcdef1.zip',
      sha256: 'b'.repeat(64),
    },
  },
};

const parsedSample = Option.getOrThrow(decodeSkillManifest(JSON.stringify(SAMPLE_MANIFEST)));

const TestPlatform = Layer.mergeAll(BunFileSystem.layer, BunPath.layer);

const withTempDir = Effect.acquireRelease(
  Effect.sync(() => tempy.temporaryDirectory()),
  dir => Effect.sync(() => rmSync(dir, { recursive: true, force: true }))
);

describe('selectSkillVariant', () => {
  it.effect('honors explicit overrideVariant when present in manifest', () =>
    Effect.gen(function* () {
      const selected = yield* selectSkillVariant({
        manifest: parsedSample,
        bucketKey: 'install-1',
        overrideVariant: Option.some('web-first'),
      });

      expect(selected.variant).toBe('web-first');
    })
  );

  it.effect('is deterministic for a given bucketKey regardless of variant key order', () =>
    Effect.gen(function* () {
      const reordered = {
        ...SAMPLE_MANIFEST,
        variants: {
          'web-first': SAMPLE_MANIFEST.variants['web-first'],
          control: SAMPLE_MANIFEST.variants.control,
        },
      };
      const first = yield* selectSkillVariant({ manifest: parsedSample, bucketKey: 'user-42' });
      const second = yield* selectSkillVariant({
        manifest: Option.getOrThrow(decodeSkillManifest(JSON.stringify(reordered))),
        bucketKey: 'user-42',
      });

      expect(first).toEqual(second);
    })
  );

  it.effect('distributes bucketKeys across weighted variants', () =>
    Effect.gen(function* () {
      const keys = Array.from({ length: 40 }, (_, i) => `install-${i}`);
      const results = yield* Effect.forEach(keys, bucketKey =>
        selectSkillVariant({ manifest: parsedSample, bucketKey })
      );
      const seen = new Set(results.map(item => item.variant));

      expect(seen.has('control')).toBe(true);
      expect(seen.has('web-first')).toBe(true);
    })
  );

  it.effect('keeps stickyVariant when active and no explicit override is set', () =>
    Effect.gen(function* () {
      const selected = yield* selectSkillVariant({
        manifest: parsedSample,
        bucketKey: 'any-key',
        stickyVariant: Option.some('web-first'),
      });

      expect(selected.variant).toBe('web-first');
    })
  );
});

describe('resolveSkillBundleSource', () => {
  it('restricts default manifest bundles to official ComposioHQ/plugins HTTPS releases', () => {
    const manifest = { kind: 'official', url: new URL(DEFAULT_SKILL_MANIFEST_URL) } as const;
    const release = 'https://github.com/ComposioHQ/plugins/releases/download/skills-abc1234';

    expect(
      resolveSkillBundleSource(new URL(`${release}/composio-skill-control-abc1234.zip`), manifest)
    ).toEqual(
      Option.some({ kind: 'official', publishedManifestUrl: new URL(`${release}/manifest.json`) })
    );
    expect(
      Option.isNone(resolveSkillBundleSource(new URL('https://evil.example/payload.zip'), manifest))
    ).toBe(true);
    expect(
      Option.isNone(
        resolveSkillBundleSource(
          new URL('http://github.com/ComposioHQ/plugins/releases/download/skills-abc1234/x.zip'),
          manifest
        )
      )
    ).toBe(true);
  });

  it('allows same-origin URLs when COMPOSIO_SKILL_MANIFEST_URL is explicitly overridden', () => {
    const manifest = {
      kind: 'override',
      url: new URL('https://skills.example.test/manifest.json'),
    } as const;

    expect(
      resolveSkillBundleSource(new URL('https://skills.example.test/bundle.zip'), manifest)
    ).toEqual(Option.some({ kind: 'override' }));
    expect(
      Option.isNone(
        resolveSkillBundleSource(new URL('https://other.example.test/bundle.zip'), manifest)
      )
    ).toBe(true);
  });
});

describe('decodeSkillManifest', () => {
  it('normalizes the digest and resolves the default variant at decode time', () => {
    const control = { ...SAMPLE_MANIFEST.variants.control, sha256: 'A'.repeat(64) };
    const manifest = { ...SAMPLE_MANIFEST, variants: { control } };
    const decoded = Option.getOrThrow(decodeSkillManifest(JSON.stringify(manifest)));

    expect(decoded.defaultVariant).toMatchObject({
      variant: 'control',
      url: new URL(control.url),
      sha256: 'a'.repeat(64),
    });
  });

  it.each([
    { ...SAMPLE_MANIFEST, defaultVariant: 'missing' },
    {
      ...SAMPLE_MANIFEST,
      variants: { control: { ...SAMPLE_MANIFEST.variants.control, url: 'invalid' } },
    },
    {
      ...SAMPLE_MANIFEST,
      variants: { control: { ...SAMPLE_MANIFEST.variants.control, sha256: 'invalid' } },
    },
    {
      ...SAMPLE_MANIFEST,
      variants: { control: { ...SAMPLE_MANIFEST.variants.control, version: 'current' } },
    },
  ])('rejects an unusable manifest', manifest => {
    expect(Option.isNone(decodeSkillManifest(JSON.stringify(manifest)))).toBe(true);
  });
});

describe('fetchSkillManifest', () => {
  it.effect('decodes a valid manifest response', () =>
    Effect.gen(function* () {
      const client = HttpClient.make(req =>
        Effect.succeed(
          HttpClientResponse.fromWeb(
            req,
            new Response(JSON.stringify(SAMPLE_MANIFEST), { status: 200 })
          )
        )
      );
      const result = yield* fetchSkillManifest(
        client,
        new URL('https://example.test/manifest.json')
      );

      expect(Option.isSome(result)).toBe(true);
      expect(Option.getOrThrow(result).defaultVariant.variant).toBe('control');
    })
  );

  it.effect('returns None on HTTP 404 or invalid schema', () =>
    Effect.gen(function* () {
      const notFound = HttpClient.make(req =>
        Effect.succeed(HttpClientResponse.fromWeb(req, new Response('missing', { status: 404 })))
      );
      const invalid = HttpClient.make(req =>
        Effect.succeed(
          HttpClientResponse.fromWeb(req, new Response('{"schemaVersion":99}', { status: 200 }))
        )
      );

      expect(
        Option.isNone(
          yield* fetchSkillManifest(notFound, new URL('https://example.test/manifest.json'))
        )
      ).toBe(true);
      expect(
        Option.isNone(
          yield* fetchSkillManifest(invalid, new URL('https://example.test/manifest.json'))
        )
      ).toBe(true);
    })
  );
});

describe('readInstalledSkillMetadata', () => {
  it.effect('reads valid metadata and ignores missing or symlinked files', () =>
    Effect.gen(function* () {
      const home = yield* withTempDir;
      const layer = Layer.mergeAll(
        TestPlatform,
        Layer.succeed(NodeOs, defaultNodeOs({ homedir: home }))
      );
      const absent = yield* readInstalledSkillMetadata.pipe(Effect.provide(layer));

      expect(Option.isNone(absent)).toBe(true);

      const skillDir = join(home, '.agents', 'skills', MANAGED_SKILL_NAME);

      mkdirSync(skillDir, { recursive: true });
      writeFileSync(
        join(skillDir, SKILL_METADATA_FILENAME),
        JSON.stringify({
          version: '0.1.0+abcdef1',
          variant: 'web-first',
          sha256: 'b'.repeat(64),
          installedAt: '2026-12-09T00:00:00.000Z',
        })
      );

      const loaded = yield* readInstalledSkillMetadata.pipe(Effect.provide(layer));

      expect(Option.isSome(loaded)).toBe(true);
      expect(Option.getOrThrow(loaded).variant).toBe('web-first');

      if (process.platform !== 'win32') {
        const outside = join(home, 'outside.json');

        writeFileSync(
          outside,
          JSON.stringify({ version: '1', variant: 'x', sha256: 'y', installedAt: 'z' })
        );
        const symlinkHome = yield* withTempDir;
        const symDir = join(symlinkHome, '.agents', 'skills', MANAGED_SKILL_NAME);

        mkdirSync(symDir, { recursive: true });
        symlinkSync(outside, join(symDir, SKILL_METADATA_FILENAME));
        const symLayer = Layer.mergeAll(
          TestPlatform,
          Layer.succeed(NodeOs, defaultNodeOs({ homedir: symlinkHome }))
        );
        const symResult = yield* readInstalledSkillMetadata.pipe(Effect.provide(symLayer));

        expect(Option.isNone(symResult)).toBe(true);
      }
    }).pipe(Effect.scoped)
  );
});
