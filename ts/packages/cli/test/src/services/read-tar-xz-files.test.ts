import { afterEach, describe, expect, it, mock, vi } from 'bun:test';
import { stubValue } from 'test/__utils__/test-state';
import { spawnSync } from 'node:child_process';
import { readTarXzFiles } from 'src/services/read-tar-xz-files';

await mock.module('xz-decompress', () => ({
  XzReadableStream: class extends ReadableStream<Uint8Array> {
    constructor() {
      super({
        start(controller) {
          // Reuse the buffer so the test exercises the accumulated decoded size
          // without allocating a 256 MiB archive.
          const chunk = new Uint8Array(1024 * 1024);
          Array.from({ length: 256 }, () => chunk).forEach(bytes => controller.enqueue(bytes));
          controller.enqueue(new Uint8Array(1));
          controller.close();
        },
      });
    }
  },
}));

const ARCHIVE_ROOT = 'composio-darwin-aarch64';

// Vitest uses Node. Run the path checks with Bun's tar reader and the real XZ
// decoder. Each fixture contains a candidate binary followed by the invalid entry.
const READ_ARCHIVE = `
  import { readTarXzFiles } from './src/services/read-tar-xz-files';
  const archive = await Bun.file(process.argv[1]).bytes();
  await readTarXzFiles(archive, process.argv[2]);
`;

describe('readTarXzFiles', () => {
  it.each([
    ['invalid-upgrade.tar.xz', 'unexpected-root/composio'],
    ['invalid-upgrade-parent-path.tar.xz', `${ARCHIVE_ROOT}/../sibling`],
  ])('rejects invalid paths in %s', (fixture, invalidPath) => {
    const result = spawnSync(
      'bun',
      ['-e', READ_ARCHIVE, `test/__fixtures__/${fixture}`, ARCHIVE_ROOT],
      { encoding: 'utf8', timeout: 5000 }
    );

    expect(result.status, result.stderr).toBe(1);
    expect(result.stderr).toContain(`Invalid release archive path: ${invalidPath}`);
  });

  it('rejects decoded data one byte above 256 MiB before parsing the archive', async () => {
    const parseArchive = vi.fn();
    stubValue(
      Bun,
      'Archive',
      class extends Bun.Archive {
        constructor(...args: ConstructorParameters<typeof Bun.Archive>) {
          super(...args);
          parseArchive();
        }
      }
    );

    expect(readTarXzFiles(new Uint8Array(), ARCHIVE_ROOT)).rejects.toThrow(
      'Decompressed release archive exceeds 256 MiB'
    );
    expect(parseArchive).not.toHaveBeenCalled();
  });
});
