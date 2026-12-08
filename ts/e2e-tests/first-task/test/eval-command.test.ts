import { expect, test } from 'bun:test';
import { resolve } from 'node:path';

const cwd = resolve(import.meta.dir, '..');

test('eval selects requested cases and models without applying product matrix model rules', () => {
  const result = Bun.spawnSync(
    [
      process.execPath,
      'run',
      'src/bin.ts',
      'eval',
      '--case',
      'seed-hn-8863',
      '--model',
      'haiku-5.5,gpt-6.2-sol',
      '--dry-run',
    ],
    { cwd }
  );
  expect(result.exitCode).toBe(0);
  expect(result.stderr.toString()).toBe('');
  expect(result.stdout.toString().trim().split('\n')).toEqual([
    'seed-hn-8863 / haiku-5.5',
    'seed-hn-8863 / gpt-6.2-sol',
    'Replay has no provider spend.',
  ]);
});

test('eval rejects a host-only case even when the other case is valid', () => {
  const result = Bun.spawnSync(
    [
      process.execPath,
      'run',
      'src/bin.ts',
      'eval',
      '--case',
      'seed-hn-8863,first-run-without-login',
      '--dry-run',
    ],
    { cwd }
  );
  expect(result.exitCode).toBe(2);
  expect(result.stderr.toString()).toContain('Choose case IDs from');
  expect(result.stdout.toString()).toBe('');
});
