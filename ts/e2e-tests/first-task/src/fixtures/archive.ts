/**
 * Packs and hydrates the replay fixture directory from a content-addressed `.tar.gz` archive
 * pinned in `fixtures.lock.json`.
 *
 * The repository keeps only `fixtures.lock.json` (~300 bytes) in git; weekly recording runs
 * publish the compressed tarball to a GitHub Release on `ComposioHQ/composio` and open a PR
 * that updates the lockfile. Pull-request replay and local runs fetch and verify the tarball
 * by SHA-256 without credentials.
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { Data, Effect, Schema } from 'effect';
import { INDEX_FILE } from './bundle';

export const FIXTURES_LOCK_FILE = 'fixtures.lock.json';
export const DEFAULT_FIXTURES_REPOSITORY = 'ComposioHQ/composio';

export const FixtureArchiveLock = Schema.Struct({
  format: Schema.Literal(1),
  tag: Schema.String,
  asset: Schema.String,
  url: Schema.String,
  sha256: Schema.String,
  sizeBytes: Schema.Number,
  bundles: Schema.Number,
  recordedAtRange: Schema.NullOr(Schema.Tuple([Schema.String, Schema.String])),
});
export type FixtureArchiveLock = Schema.Schema.Type<typeof FixtureArchiveLock>;

const LockJson = Schema.fromJsonString(FixtureArchiveLock);
const IndexSummaryJson = Schema.fromJsonString(
  Schema.Struct({
    bundles: Schema.optional(
      Schema.Array(Schema.Struct({ recordedAt: Schema.optional(Schema.String) }))
    ),
  })
);

export class FixtureArchiveError extends Data.TaggedError('FixtureArchiveError')<{
  readonly operation: string;
  readonly message: string;
  readonly cause?: unknown;
}> {}

const sha256OfFile = (filePath: string): string =>
  createHash('sha256').update(readFileSync(filePath)).digest('hex');

/** How many bundles the fixture index lists, and the first and last time one was recorded. */
interface IndexSummary {
  readonly bundles: number;
  readonly recordedAtRange: readonly [string, string] | null;
}

const readIndexSummary = (fixturesDir: string): IndexSummary => {
  const indexPath = join(fixturesDir, INDEX_FILE);

  if (!existsSync(indexPath)) {
    throw new Error(`${indexPath} is missing; rebuild the fixture index before packing`);
  }

  const parsed = Schema.decodeUnknownSync(IndexSummaryJson)(readFileSync(indexPath, 'utf8'));
  const bundles = parsed.bundles ?? [];
  const timestamps = bundles
    .map(entry => entry.recordedAt)
    .filter((value): value is string => value !== undefined && value.length > 0)
    .sort((left, right) => left.localeCompare(right));
  const first = timestamps[0];
  const last = timestamps.at(-1);

  return {
    bundles: bundles.length,
    recordedAtRange: first === undefined || last === undefined ? null : [first, last],
  };
};

export const readFixtureLock = (
  lockPath: string
): Effect.Effect<FixtureArchiveLock, FixtureArchiveError> =>
  Effect.try({
    try: () => readFileSync(lockPath, 'utf8'),
    catch: cause =>
      new FixtureArchiveError({
        operation: 'read-lock',
        message: `cannot read ${lockPath}`,
        cause,
      }),
  }).pipe(
    Effect.flatMap(text =>
      Schema.decodeUnknownEffect(LockJson)(text).pipe(
        Effect.mapError(
          cause =>
            new FixtureArchiveError({
              operation: 'parse-lock',
              message: `${lockPath} does not match the fixture archive lock schema`,
              cause,
            })
        )
      )
    )
  );

export interface PackArchiveOptions {
  readonly fixturesDir: string;
  readonly lockPath: string;
  readonly outPath: string;
  readonly tag: string;
  readonly repository?: string;
}

export const packFixtureArchive = (
  options: PackArchiveOptions
): Effect.Effect<FixtureArchiveLock, FixtureArchiveError> =>
  Effect.try({
    try: () => {
      const fixturesDir = resolve(options.fixturesDir);
      const outPath = resolve(options.outPath);
      const summary = readIndexSummary(fixturesDir);

      mkdirSync(dirname(outPath), { recursive: true });
      execFileSync('tar', ['-czf', outPath, '-C', dirname(fixturesDir), basename(fixturesDir)], {
        env: { ...process.env, COPYFILE_DISABLE: '1' },
        stdio: 'pipe',
      });
      const sha256 = sha256OfFile(outPath);
      const sizeBytes = statSync(outPath).size;
      const asset = basename(outPath);
      const repo = options.repository ?? DEFAULT_FIXTURES_REPOSITORY;
      const lock: FixtureArchiveLock = {
        format: 1,
        tag: options.tag,
        asset,
        url: `https://github.com/${repo}/releases/download/${options.tag}/${asset}`,
        sha256,
        sizeBytes,
        bundles: summary.bundles,
        recordedAtRange: summary.recordedAtRange,
      };

      writeFileSync(options.lockPath, `${JSON.stringify(lock, null, 2)}\n`, 'utf8');
      return lock;
    },
    catch: cause =>
      new FixtureArchiveError({
        operation: 'pack',
        message: cause instanceof Error ? cause.message : String(cause),
        cause,
      }),
  });

export interface FetchArchiveOptions {
  readonly packageRoot: string;
  readonly fixturesDir: string;
  readonly lockPath: string;
  readonly archiveOverride?: string;
  readonly force?: boolean;
}

export interface FetchArchiveResult {
  readonly status: 'up-to-date' | 'hydrated';
  readonly source: string;
  readonly lock: FixtureArchiveLock;
}

const stampPathOf = (packageRoot: string): string => join(packageRoot, '.cache', 'fixtures.sha256');

export const fetchFixtureArchive = (
  options: FetchArchiveOptions
): Effect.Effect<FetchArchiveResult, FixtureArchiveError> =>
  Effect.gen(function* () {
    const lock = yield* readFixtureLock(options.lockPath);
    const fixturesDir = resolve(options.fixturesDir);
    const stampPath = stampPathOf(options.packageRoot);

    if (
      !options.force &&
      existsSync(join(fixturesDir, INDEX_FILE)) &&
      existsSync(stampPath) &&
      readFileSync(stampPath, 'utf8').trim() === lock.sha256
    ) {
      return { status: 'up-to-date', source: 'cache', lock } satisfies FetchArchiveResult;
    }

    const override = options.archiveOverride ?? process.env.FIRST_TASK_FIXTURES_ARCHIVE;
    const stagingParent = dirname(fixturesDir);

    mkdirSync(stagingParent, { recursive: true });
    const workDir = mkdtempSync(join(stagingParent, '.fixtures-fetch-'));

    try {
      let archivePath: string;
      let source: string;

      if (override !== undefined && override !== '') {
        archivePath = resolve(override);
        source = archivePath;

        if (!existsSync(archivePath)) {
          return yield* new FixtureArchiveError({
            operation: 'read-archive',
            message: `local fixture archive does not exist: ${archivePath}`,
          });
        }
      } else {
        archivePath = join(workDir, lock.asset);
        source = lock.url;
        yield* Effect.tryPromise({
          try: async () => {
            const response = await fetch(lock.url, { redirect: 'follow' });

            if (!response.ok) {
              throw new Error(`HTTP ${response.status} fetching ${lock.url}`);
            }

            const bytes = new Uint8Array(await response.arrayBuffer());

            writeFileSync(archivePath, bytes);
          },
          catch: cause =>
            new FixtureArchiveError({
              operation: 'download',
              message: cause instanceof Error ? cause.message : String(cause),
              cause,
            }),
        });
      }

      const actualSha256 = sha256OfFile(archivePath);

      if (actualSha256 !== lock.sha256) {
        return yield* new FixtureArchiveError({
          operation: 'verify',
          message: `SHA-256 mismatch for ${source}: expected ${lock.sha256}, got ${actualSha256}`,
        });
      }

      const extractDir = join(workDir, 'extract');

      mkdirSync(extractDir, { recursive: true });
      yield* Effect.try({
        try: () => {
          execFileSync('tar', ['-xzf', archivePath, '-C', extractDir], { stdio: 'pipe' });
        },
        catch: cause =>
          new FixtureArchiveError({
            operation: 'extract',
            message: `cannot extract ${archivePath}`,
            cause,
          }),
      });

      const extracted = join(extractDir, basename(fixturesDir));

      if (!existsSync(join(extracted, INDEX_FILE))) {
        return yield* new FixtureArchiveError({
          operation: 'extract',
          message: `archive did not contain ${basename(fixturesDir)}/${INDEX_FILE}`,
        });
      }

      const backup = `${fixturesDir}.previous-${process.pid}`;

      rmSync(backup, { recursive: true, force: true });

      if (existsSync(fixturesDir)) renameSync(fixturesDir, backup);

      try {
        renameSync(extracted, fixturesDir);
        rmSync(backup, { recursive: true, force: true });
      } catch (cause) {
        if (!existsSync(fixturesDir) && existsSync(backup)) renameSync(backup, fixturesDir);

        return yield* new FixtureArchiveError({
          operation: 'swap',
          message: `cannot move hydrated fixtures into ${fixturesDir}`,
          cause,
        });
      }

      mkdirSync(dirname(stampPath), { recursive: true });
      writeFileSync(stampPath, `${lock.sha256}\n`, 'utf8');
      return { status: 'hydrated', source, lock } satisfies FetchArchiveResult;
    } finally {
      rmSync(workDir, { recursive: true, force: true });
    }
  });
