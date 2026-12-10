import { afterAll, expect, test } from 'bun:test';
import { chmod, lstat, mkdir, mkdtemp, realpath, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Effect } from 'effect';
import { privateCacheDirectory } from '../src/cache-paths';

const scratch = await mkdtemp(join(await realpath(tmpdir()), 'first-task-cache-test-'));

afterAll(() => rm(scratch, { recursive: true, force: true }));

test('creates a private cache and reuses it on a second call', async () => {
  const cache = join(scratch, 'new-parent', 'cache');

  expect(await Effect.runPromise(privateCacheDirectory(cache))).toBe(cache);
  expect((await lstat(cache)).mode & 0o777).toBe(0o700);
  expect(await Effect.runPromise(privateCacheDirectory(cache))).toBe(cache);
});

test('rejects a cache that is open to other users or reached through a symlink', async () => {
  const cache = join(scratch, 'shared');

  await mkdir(cache);
  await chmod(cache, 0o755);
  const sharedFailure = await Effect.runPromise(Effect.flip(privateCacheDirectory(cache)));

  expect(sharedFailure.message).toContain('Cannot use cache');

  await chmod(cache, 0o700);
  const link = join(scratch, 'cache-link');

  await symlink(cache, link);
  const linkFailure = await Effect.runPromise(Effect.flip(privateCacheDirectory(link)));

  expect(linkFailure.message).toContain('Cannot use cache');
});

test('rejects a private cache entry if its parent allows other users to replace it', async () => {
  const parent = join(scratch, 'writable');

  await mkdir(parent);
  await chmod(parent, 0o777);
  const cache = join(parent, 'cache');

  await mkdir(cache, { mode: 0o700 });
  const sharedFailure = await Effect.runPromise(Effect.flip(privateCacheDirectory(cache)));

  expect(sharedFailure.message).toContain('Cannot use cache');
});
