import { describe, expect, test } from 'bun:test';
import { firstTaskConfig } from '../src/config';
import type { Row } from '../src/domain';
import type { BlockInfo, PlannedVariant } from '../src/plan';
import { batchProblems, hostPlatformBlock } from '../src/run/replay';

const recordedOn = firstTaskConfig.recording.hostPlatform;
const other = recordedOn === 'linux' ? 'darwin' : 'linux';

type SurfaceOnly = Pick<PlannedVariant, 'surface'>;

const host = {
  surface: { kind: 'host', host: 'claude', condition: 'plugin' },
} satisfies SurfaceOnly;
const sdk = { surface: { kind: 'sdk', entryPoint: 'typescript' } } satisfies SurfaceOnly;

describe('a host bundle replayed on another OS', () => {
  test('is blocked as a platform mismatch, naming both systems', () => {
    const block = hostPlatformBlock(host, other);

    expect(block?.reason).toBe('replay-platform-mismatch');
    expect(block?.detail).toContain(recordedOn);
    expect(block?.detail).toContain(other);
  });

  test('replays on the OS it was recorded on, and other surfaces replay anywhere', () => {
    expect(hostPlatformBlock(host, recordedOn)).toBeNull();
    expect(hostPlatformBlock(host, other, other)).toBeNull();
    expect(hostPlatformBlock(sdk, other)).toBeNull();
  });

  test('deliberately blocked replays leave the batch green when other rows ran', () => {
    // The gate reads a row's surface as well: an sdk row here, so nothing about another OS's
    // host bundles is expected of it.
    const surface = { kind: 'sdk', entryPoint: 'typescript' } as const;
    // SAFETY: batchProblems reads only the rowId, status, blocked reason and surface of a passed
    // or a blocked row, so the Row fields these leave out are never read.
    const passed = { rowId: 'other', status: 'passed', blocked: null, surface } as Row;

    // SAFETY: as for `passed` above.
    const blocked = (reason: BlockInfo['reason']) =>
      ({ rowId: 'committed', status: 'blocked', blocked: { reason }, surface }) as Row;

    const problems = (reason: BlockInfo['reason']) =>
      batchProblems({
        mode: 'replay',
        rows: [passed, blocked(reason)],
        indexedRowIds: ['committed'],
      });

    expect(problems('replay-platform-mismatch')).toEqual([]);
    expect(problems('host-variants-not-enabled')).toEqual([]);
    expect(problems('cli-replay-not-enabled')).toEqual([]);
    expect(problems('no-recording')).toEqual([
      'committed has a recorded bundle and was blocked (no-recording)',
    ]);
  });
});
