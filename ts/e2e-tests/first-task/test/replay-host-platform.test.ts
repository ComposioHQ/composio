import { describe, expect, test } from 'bun:test';
import { firstTaskConfig } from '../src/config';
import type { Row } from '../src/domain';
import { batchProblems, hostPlatformBlock } from '../src/run/replay';

const recordedOn = firstTaskConfig.recording.hostPlatform;
const other = recordedOn === 'linux' ? 'darwin' : 'linux';
const host = { surface: { kind: 'host', host: 'claude', condition: 'plugin' } } as const;
const sdk = { surface: { kind: 'sdk', entryPoint: 'typescript' } } as const;

describe('a host bundle replayed on another OS', () => {
  test('is blocked as a platform mismatch, naming both systems', () => {
    const block = hostPlatformBlock(host as never, other);

    expect(block?.reason).toBe('replay-platform-mismatch');
    expect(block?.detail).toContain(recordedOn);
    expect(block?.detail).toContain(other);
  });

  test('replays on the OS it was recorded on, and other surfaces replay anywhere', () => {
    expect(hostPlatformBlock(host as never, recordedOn)).toBeNull();
    expect(hostPlatformBlock(host as never, other, other)).toBeNull();
    expect(hostPlatformBlock(sdk as never, other)).toBeNull();
  });

  test('deliberately blocked replays leave the batch green when other rows ran', () => {
    // The gate reads a row's surface as well: an sdk row here, so nothing about another OS's
    // host bundles is expected of it.
    const surface = { kind: 'sdk', entryPoint: 'typescript' } as const;
    const passed = { rowId: 'other', status: 'passed', blocked: null, surface } as unknown as Row;

    const blocked = (reason: string) =>
      ({ rowId: 'committed', status: 'blocked', blocked: { reason }, surface }) as unknown as Row;

    const problems = (reason: string) =>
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
