import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

// Every repository script declares its interface with effect/cli and starts through the shared
// runner, so each one parses arguments, prints --help and reports failures the same way.
const root = path.join(import.meta.dir, '..');
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');
const entryPoints = ['scripts', 'ts/scripts']
  .flatMap(directory =>
    [...new Bun.Glob('**/*.ts').scanSync({ cwd: path.join(root, directory) })].map(file =>
      path.posix.join(directory, file.split(path.sep).join('/'))
    )
  )
  .filter(file => read(file).includes('import.meta.main'))
  .sort();

test('finds the repository entry points', () => {
  expect(entryPoints).toContain('scripts/agent-task.ts');
  expect(entryPoints).toContain('ts/scripts/check-peer-deps.ts');
});

test('no hand-written argument parser remains', () => {
  expect(existsSync(path.join(root, 'scripts/lib/args.ts'))).toBe(false);
});

describe.each(entryPoints)('%s', file => {
  const source = read(file);

  test('declares its interface with effect/cli', () => {
    expect(source).toMatch(/^import \{[^}]*\bCommand\b[^}]*\} from 'effect\/cli';$/m);
  });

  test('starts through runCommand', () => {
    expect(source).toMatch(
      /^import \{[^}]*\brunCommand\b[^}]*\} from '[./]+(?:\/scripts)?\/lib\/runtime(?:\.ts)?';$/m
    );
    expect(source).toMatch(/^if \(import\.meta\.main\)\s*\{?\s*runCommand\(/m);
  });
});
