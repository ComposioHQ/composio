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

test('eval lists controlled cases and configured models without running them', () => {
  const result = Bun.spawnSync([process.execPath, 'run', 'src/bin.ts', 'eval', '--list'], { cwd });

  expect(result.exitCode).toBe(0);
  expect(result.stdout.toString()).toContain('migration-decision');
  expect(result.stdout.toString()).toContain('gpt-6.2-sol');
  expect(result.stdout.toString()).not.toContain('first-run-without-login');
});

test('eval --list puts the shared task first, apart from held-out and diagnostic cases', () => {
  const result = Bun.spawnSync([process.execPath, 'run', 'src/bin.ts', 'eval', '--list'], { cwd });
  const text = result.stdout.toString();
  const shared = text.indexOf('Shared task.');
  const heldOut = text.indexOf('Held-out rewordings');
  const diagnostic = text.indexOf('Diagnostic cases.');

  expect(shared).toBe(0);
  expect(text.indexOf('  migration-decision  ')).toBeLessThan(heldOut);
  expect(text.indexOf('  migration-decision-paraphrase  ')).toBeGreaterThan(heldOut);
  expect(text.indexOf('  seed-hn-8863  ')).toBeGreaterThan(diagnostic);
});

test('eval with no --case selects the shared task', () => {
  const result = Bun.spawnSync(
    [process.execPath, 'run', 'src/bin.ts', 'eval', '--model', 'haiku-5.5', '--dry-run'],
    { cwd }
  );

  expect(result.exitCode).toBe(0);
  expect(result.stdout.toString().trim().split('\n')).toEqual([
    'migration-decision / haiku-5.5',
    'Replay has no provider spend.',
  ]);
});

test('bare eval plans only the shared task', () => {
  const result = Bun.spawnSync([process.execPath, 'run', 'src/bin.ts', 'eval', '--dry-run'], {
    cwd,
  });

  expect(result.exitCode).toBe(0);
  const lines = result.stdout.toString().trim().split('\n');

  expect(lines.at(-1)).toBe('Replay has no provider spend.');
  const planned = lines.slice(0, -1);

  expect(planned.length).toBeGreaterThan(0);
  expect(planned.every(line => line.startsWith('migration-decision / '))).toBe(true);
});

test('refresh dry-run selects a single product row', () => {
  const row = 'seed-hn-8863__staging__sdk-typescript__no-model__t1';
  const result = Bun.spawnSync(
    [process.execPath, 'run', 'src/bin.ts', 'refresh', '--row', row, '--dry-run'],
    { cwd }
  );

  expect(result.exitCode).toBe(0);
  expect(result.stdout.toString()).toContain('Planned rows: 1');
  expect(result.stdout.toString()).toContain(row);
});
