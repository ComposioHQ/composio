import { describe, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Effect, Result } from 'effect';
import { effectiveSdkEntryPoint, firstTaskConfig } from '../src/config';
import {
  fetchFixtureArchive,
  FIXTURES_LOCK_FILE,
  packFixtureArchive,
} from '../src/fixtures/archive';
import { checkBundle, sdkVersionMatches, type Manifest } from '../src/fixtures/manifest';

const sampleManifest = (overrides: Partial<Manifest> = {}): Manifest => ({
  format: 1,
  rowId: 'seed-hn-8863__staging__sdk-typescript__no-model__t1',
  case: { id: 'seed-hn-8863', sourceHash: 'sha256:case' },
  surface: { kind: 'sdk', entryPoint: 'typescript' },
  model: null,
  recordedAt: '2026-12-03T19:38:17.292Z',
  provenance: { batchId: 'test', repoSha: 'abc1234', recordedBy: 'trusted-live' },
  toolSchemaDigest: 'sha256:tools',
  promptRevisionDigest: 'sha256:prompt',
  versions: { sdk: 'published:0.33.0', cli: null, host: null, plugin: null },
  lastLiveVerdict: {
    status: 'passed',
    turns: [{ turn: 1, passed: true }],
    firstAttempt: true,
    recovered: false,
  },
  turns: { llm: [], backend: [], judge: [] },
  files: [],
  ...overrides,
});

describe('fixture archive pack and fetch', () => {
  test('packs fixtures/, writes fixtures.lock.json, verifies SHA-256, and skips cache hits', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'first-task-archive-'));

    try {
      const sourceFixtures = join(dir, 'source', 'fixtures');

      mkdirSync(join(sourceFixtures, 'row__t1'), { recursive: true });
      writeFileSync(
        join(sourceFixtures, 'index.json'),
        JSON.stringify({
          format: 1,
          bundles: [{ rowId: 'row__t1', recordedAt: '2026-12-04T00:00:00.000Z' }],
        })
      );
      writeFileSync(join(sourceFixtures, 'row__t1', 'manifest.json'), '{"rowId":"row__t1"}');

      const archivePath = join(dir, 'first-task-fixtures-test.tar.gz');
      const lockPath = join(dir, 'target', FIXTURES_LOCK_FILE);

      mkdirSync(join(dir, 'target'), { recursive: true });

      const lock = await Effect.runPromise(
        packFixtureArchive({
          fixturesDir: sourceFixtures,
          lockPath,
          outPath: archivePath,
          tag: 'first-task-fixtures-test',
        })
      );

      expect(lock.bundles).toBe(1);
      expect(lock.recordedAtRange).toEqual([
        '2026-12-04T00:00:00.000Z',
        '2026-12-04T00:00:00.000Z',
      ]);
      expect(lock.url).toBe(
        'https://github.com/ComposioHQ/composio/releases/download/first-task-fixtures-test/first-task-fixtures-test.tar.gz'
      );

      const targetFixtures = join(dir, 'target', 'fixtures');
      const first = await Effect.runPromise(
        fetchFixtureArchive({
          packageRoot: join(dir, 'target'),
          fixturesDir: targetFixtures,
          lockPath,
          archiveOverride: archivePath,
        })
      );

      expect(first.status).toBe('hydrated');
      expect(readFileSync(join(targetFixtures, 'row__t1', 'manifest.json'), 'utf8')).toBe(
        '{"rowId":"row__t1"}'
      );

      const second = await Effect.runPromise(
        fetchFixtureArchive({
          packageRoot: join(dir, 'target'),
          fixturesDir: targetFixtures,
          lockPath,
          archiveOverride: archivePath,
        })
      );

      expect(second.status).toBe('up-to-date');

      writeFileSync(archivePath, 'tampered');
      const tampered = await Effect.runPromise(
        fetchFixtureArchive({
          packageRoot: join(dir, 'target'),
          fixturesDir: targetFixtures,
          lockPath,
          archiveOverride: archivePath,
          force: true,
        }).pipe(Effect.result)
      );

      expect(Result.isFailure(tampered)).toBe(true);

      if (Result.isFailure(tampered)) {
        expect(tampered.failure.operation).toBe('verify');
        expect(tampered.failure.message).toContain('SHA-256 mismatch');
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

/** The configured SDK entry point with this ID, failing the test when there is none. */
const sdkEntryPoint = (id: string) => {
  const entry = firstTaskConfig.sdkEntryPoints.find(each => each.id === id);

  if (entry === undefined) throw new Error(`the config has no ${id} SDK entry point`);

  return entry;
};

describe('checkout SDK override and PR replay freshness', () => {
  test('effectiveSdkEntryPoint switches published SDKs to checkout only when requested', () => {
    const ts = sdkEntryPoint('typescript');
    const pySync = sdkEntryPoint('python-sync');

    expect(effectiveSdkEntryPoint(ts, '').artifact.kind).toBe('published');
    expect(effectiveSdkEntryPoint(ts, 'checkout').artifact).toEqual({
      kind: 'checkout',
      package: '@composio/core',
      path: 'ts/packages/core',
    });
    expect(effectiveSdkEntryPoint(pySync, 'checkout').artifact).toEqual({
      kind: 'checkout',
      package: 'composio',
      path: 'python',
    });
  });

  test('sdkVersionMatches accepts checkout of the same version as a published recording', () => {
    expect(sdkVersionMatches('published:0.33.0', 'checkout:0.33.0', false)).toBe(true);
    expect(sdkVersionMatches('published:0.33.0', 'checkout:0.34.0', false)).toBe(false);
    expect(sdkVersionMatches('published:0.33.0', 'checkout:0.34.0', true)).toBe(true);
    expect(sdkVersionMatches('checkout:0.35.1', 'checkout:0.36.0', true)).toBe(true);
    expect(sdkVersionMatches('checkout:0.35.1', 'checkout:0.36.0', false)).toBe(true);
    expect(sdkVersionMatches('checkout:0.35.1', 'published:0.35.1', false)).toBe(false);
  });

  test('checkBundle allows expired age when allowExpired is true while still catching real drift', () => {
    const manifest = sampleManifest();
    const expired = checkBundle(manifest, {
      now: '2027-02-01T00:00:00.000Z',
      caseSourceHash: 'sha256:case',
      toolSchemaDigest: 'sha256:tools',
      promptRevisionDigest: 'sha256:prompt',
      sdkVersion: 'checkout:0.33.0',
      modelAdvertisedId: null,
      allowExpired: false,
    });

    expect(expired.status).toBe('stale');

    const warned = checkBundle(manifest, {
      now: '2027-02-01T00:00:00.000Z',
      caseSourceHash: 'sha256:case',
      toolSchemaDigest: 'sha256:tools',
      promptRevisionDigest: 'sha256:prompt',
      sdkVersion: 'checkout:0.33.0',
      modelAdvertisedId: null,
      allowExpired: true,
    });

    expect(warned.status).toBe('fresh');

    const drifted = checkBundle(manifest, {
      now: '2027-02-01T00:00:00.000Z',
      caseSourceHash: 'sha256:changed',
      toolSchemaDigest: 'sha256:tools',
      promptRevisionDigest: 'sha256:prompt',
      sdkVersion: 'checkout:0.33.0',
      modelAdvertisedId: null,
      allowExpired: true,
    });

    expect(drifted.status).toBe('stale');
  });
});
