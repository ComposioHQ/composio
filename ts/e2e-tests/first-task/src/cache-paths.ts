import { realpathSync, type Stats } from 'node:fs';
import { lstat, mkdir, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { Data, Effect } from 'effect';

class PrivateCacheError extends Data.TaggedError('PrivateCacheError')<{
  readonly message: string;
  readonly cause: unknown;
}> {}

export const cachePath = (name: string, override?: string): string =>
  override
    ? resolve(override)
    : join(realpathSync(tmpdir()), `composio-first-task-${process.geteuid?.()}`, name);

const makeDirectory = (directory: string): Promise<void> =>
  mkdir(directory, { mode: 0o700 }).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'EEXIST') throw error;
  });

const checkDirectory = (directory: string, info: Stats, uid: number, privateRoot: boolean) => {
  const trustedOwner = info.uid === uid || (!privateRoot && info.uid === 0);
  // A trusted sticky parent such as /tmp protects another user's directory entry from replacement.
  const safeMode = privateRoot
    ? (info.mode & 0o077) === 0
    : (info.mode & 0o022) === 0 || (info.mode & 0o1000) !== 0;

  if (!info.isDirectory() || !trustedOwner || !safeMode) {
    throw new Error(
      privateRoot
        ? `Cache root must be a private directory owned by the current user: ${directory}`
        : `Cache ancestor must be a trusted directory: ${directory}`
    );
  }
};

const trustedParent = async (directory: string, uid: number): Promise<string> => {
  const parent = dirname(directory);

  if (parent === directory) return directory;

  const next = join(await trustedParent(parent, uid), basename(directory));

  await makeDirectory(next);
  const info = await lstat(next);

  // Resolve system aliases like /var on macOS. The canonical path must still have trusted
  // ancestors, and a caller uses the canonical path for every cache operation below it.
  if (info.isSymbolicLink() && info.uid === 0) return trustedParent(await realpath(next), uid);

  checkDirectory(next, info, uid, false);
  return next;
};

/** Traverse trusted parents before creating or reusing a directory that can hold executable code. */
const safeDirectory = async (directory: string, uid: number): Promise<string> => {
  const root = join(await trustedParent(dirname(directory), uid), basename(directory));

  await makeDirectory(root);
  checkDirectory(root, await lstat(root), uid, true);
  return root;
};

export const privateCacheDirectory = (directory: string) =>
  Effect.tryPromise({
    try: async () => {
      const uid = process.geteuid?.();

      if (uid === undefined) throw new Error('First-task caches require Unix file ownership');

      return safeDirectory(resolve(directory), uid);
    },
    catch: cause =>
      new PrivateCacheError({ message: `Cannot use cache directory ${directory}`, cause }),
  });
