/**
 * Shared by the run tests: replays a recorded bundle through the variant runner with no key and
 * no network, and makes tampered copies of a bundle to prove the faults a replay must catch.
 */
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import * as BunServices from '@effect/platform-bun/BunServices';
import { Effect } from 'effect';
import { firstTaskConfig } from '../src/config';
import type { Row } from '../src/domain';
import { INDEX_FILE, MANIFEST_FILE } from '../src/fixtures/bundle';
import { packageRoot } from '../src/hosts/home';
import {
  describeCases,
  planMatrix,
  surfaceKey,
  type ExecutableOptions,
  type PlannedVariant,
} from '../src/plan';
import { RUN_CASES, runPlannedVariant } from '../src/run/variants';
import type { BatchContext } from '../src/run/context';

export const committedFixtures = join(packageRoot, firstTaskConfig.recording.fixturesDir);

/** Row IDs of the bundles committed under `fixtures/`. */
export const committedRowIds = (): ReadonlyArray<string> =>
  existsSync(committedFixtures)
    ? readdirSync(committedFixtures)
        .filter(name => existsSync(join(committedFixtures, name, MANIFEST_FILE)))
        .sort()
    : [];

export const variantOf = (rowId: string): PlannedVariant => {
  const plan = planMatrix(describeCases(RUN_CASES).descriptors, { filters: { row: rowId } });
  const variant = plan.variants[0];

  if (variant === undefined) throw new Error(`${rowId} is not a planned row`);

  return variant;
};

export const replayContext = (fixturesRoot: string): BatchContext => ({
  batchId: 'test-replay',
  startedAt: new Date().toISOString(),
  mode: 'replay',
  repoSha: 'test',
  packageRoot,
  resultsRoot: mkdtempSync(join(tmpdir(), 'first-task-results-')),
  fixturesRoot,
  gate: () => null,
  aimockVersion: 'test',
  progress: () => undefined,
});

/** Replays one row from `fixturesRoot` exactly as `run --mode replay` does: no live services. */
export const replayRow = (
  rowId: string,
  fixturesRoot: string = committedFixtures,
  options: ExecutableOptions = {}
): Promise<Row> =>
  Effect.runPromise(
    runPlannedVariant(variantOf(rowId), {
      context: replayContext(fixturesRoot),
      live: null,
      ...options,
    }).pipe(Effect.provide(BunServices.layer))
  );

/**
 * Writes `index.json` for the bundles under `root`, as promoting them would. A replay
 * refuses a bundle the index does not list, or lists with another manifest.
 */
export const reindex = (root: string): void => {
  const bundles = readdirSync(root)
    .filter(name => existsSync(join(root, name, MANIFEST_FILE)))
    .sort()
    .map(name => {
      const text = readFileSync(join(root, name, MANIFEST_FILE), 'utf8');
      const manifest = JSON.parse(text);

      return {
        rowId: manifest.rowId,
        caseId: manifest.case.id,
        caseSourceHash: manifest.case.sourceHash,
        surface: surfaceKey(manifest.surface),
        model: manifest.model?.label ?? null,
        recordedAt: manifest.recordedAt,
        manifestSha256: createHash('sha256').update(text).digest('hex'),
        files: manifest.files.length,
      };
    });

  writeJson(join(root, INDEX_FILE), { format: firstTaskConfig.recording.format, bundles });
};

/** A fixtures directory and the one bundle it holds. */
export type BundleCopy = { readonly root: string; readonly dir: string };

/**
 * A private copy of a recorded bundle: `root` is a fixtures directory holding only it,
 * with an index that lists it.
 */
export const copyBundle = (rowId: string): BundleCopy => {
  const root = mkdtempSync(join(tmpdir(), 'first-task-fixtures-'));
  const dir = join(root, rowId);

  cpSync(join(committedFixtures, rowId), dir, { recursive: true });
  reindex(root);
  return { root, dir };
};

/** A JSON file the suite wrote or recorded, in the shape the caller names. */
export const readJson = <T = unknown>(file: string): T =>
  // SAFETY: nothing here checks the shape; each caller names the shape of a bundle file the
  // recorder or writeJson wrote, and a test fails on its own assertions when that shape is wrong.
  JSON.parse(readFileSync(file, 'utf8')) as T;

export const writeJson = (file: string, value: unknown): void =>
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);

/**
 * Makes the manifest agree with the bundle's files again, and the index with the manifest, as
 * a recording that really had the tampered content would. Without it a changed file is refused on read as corrupt, which is
 * its own protection and not the one a fault test is after.
 */
export const reseal = (dir: string): void => {
  const manifestFile = join(dir, MANIFEST_FILE);
  const manifest = readJson<{ files: Array<{ path: string; sha256: string; bytes: number }> }>(
    manifestFile
  );

  manifest.files = manifest.files.map(file => {
    const bytes = readFileSync(join(dir, ...file.path.split('/')));

    return {
      path: file.path,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      bytes: bytes.byteLength,
    };
  });
  writeJson(manifestFile, manifest);
  reindex(dirname(dir));
};

/** The decisive checks a row failed, by ID. */
export const failedChecks = (row: Row): ReadonlyArray<string> =>
  row.turns.flatMap(turn =>
    turn.checks.filter(check => !check.passed && check.diagnostic !== true).map(check => check.id)
  );
