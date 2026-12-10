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
  DEFAULT_SKILL_MANIFEST_URL,
  fetchSkillManifest,
  MANAGED_SKILL_NAME,
  readInstalledSkillMetadata,
  resolveSkillBundleSource,
  selectSkillVariant,
  SKILL_METADATA_FILENAME,
  type SkillManifest,
} from 'src/services/skill-manifest';

const SAMPLE_MANIFEST: SkillManifest = {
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

const TestPlatform = Layer.mergeAll(BunFileSystem.layer, BunPath.layer);

const withTempDir = Effect.acquireRelease(
  Effect.sync(() => tempy.temporaryDirectory()),
  dir => Effect.sync(() => rmSync(dir, { recursive: true, force: true }))
);

describe('selectSkillVariant', () => {
  it.effect('honors explicit overrideVariant when present in manifest', () =>
    Effect.gen(function* () {
      const selected = yield* selectSkillVariant({
        manifest: SAMPLE_MANIFEST,
        bucketKey: 'install-1',
        overrideVariant: 'web-first',
      });
      expect(Option.isSome(selected)).toBe(true);
      expect(Option.getOrThrow(selected).variant).toBe('web-first');
    })
  );

  it.effect('is deterministic for a given bucketKey regardless of variant key order', () =>
    Effect.gen(function* () {
      const reordered: SkillManifest = {
        ...SAMPLE_MANIFEST,
        variants: {
          'web-first': SAMPLE_MANIFEST.variants['web-first']!,
          control: SAMPLE_MANIFEST.variants.control!,
        },
      };
      const first = yield* selectSkillVariant({ manifest: SAMPLE_MANIFEST, bucketKey: 'user-42' });
      const second = yield* selectSkillVariant({ manifest: reordered, bucketKey: 'user-42' });
      expect(first).toEqual(second);
    })
  );

  it.effect('distributes bucketKeys across weighted variants', () =>
    Effect.gen(function* () {
      const keys = Array.from({ length: 40 }, (_, i) => `install-${i}`);
      const results = yield* Effect.forEach(keys, bucketKey =>
        selectSkillVariant({ manifest: SAMPLE_MANIFEST, bucketKey })
      );
      const seen = new Set(results.map(item => Option.getOrThrow(item).variant));
      expect(seen.has('control')).toBe(true);
      expect(seen.has('web-first')).toBe(true);
    })
  );

  it.effect('keeps stickyVariant when active and no explicit override is set', () =>
    Effect.gen(function* () {
      const selected = yield* selectSkillVariant({
        manifest: SAMPLE_MANIFEST,
        bucketKey: 'any-key',
        stickyVariant: 'web-first',
      });
      expect(Option.getOrThrow(selected).variant).toBe('web-first');
    })
  );
});

describe('resolveSkillBundleSource', () => {
  it('restricts default manifest bundles to official ComposioHQ/plugins HTTPS releases', () => {
    const release = 'https://github.com/ComposioHQ/plugins/releases/download/skills-abc1234';
    const bundle = `${release}/composio-skill-control-abc1234.zip`;
    expect(resolveSkillBundleSource(bundle, DEFAULT_SKILL_MANIFEST_URL, false)).toEqual({
      url: bundle,
      publishedManifestUrl: `${release}/manifest.json`,
    });
    expect(
      resolveSkillBundleSource(
        'https://evil.example/payload.zip',
        DEFAULT_SKILL_MANIFEST_URL,
        false
      )
    ).toBeUndefined();
    expect(
      resolveSkillBundleSource(
        'http://github.com/ComposioHQ/plugins/releases/download/skills-abc1234/x.zip',
        DEFAULT_SKILL_MANIFEST_URL,
        false
      )
    ).toBeUndefined();
  });

  it('allows same-origin URLs when COMPOSIO_SKILL_MANIFEST_URL is explicitly overridden', () => {
    expect(
      resolveSkillBundleSource(
        'https://skills.example.test/bundle.zip',
        'https://skills.example.test/manifest.json',
        true
      )
    ).toEqual({ url: 'https://skills.example.test/bundle.zip' });
    expect(
      resolveSkillBundleSource(
        'https://other.example.test/bundle.zip',
        'https://skills.example.test/manifest.json',
        true
      )
    ).toBeUndefined();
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
      const result = yield* fetchSkillManifest(client, 'https://example.test/manifest.json');
      expect(Option.isSome(result)).toBe(true);
      expect(Option.getOrThrow(result).defaultVariant).toBe('control');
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
        Option.isNone(yield* fetchSkillManifest(notFound, 'https://example.test/manifest.json'))
      ).toBe(true);
      expect(
        Option.isNone(yield* fetchSkillManifest(invalid, 'https://example.test/manifest.json'))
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
