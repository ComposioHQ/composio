import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { copyConfig } from '../scripts/check-typescript-readability.mjs';

const script = fileURLToPath(
  new URL('../scripts/check-typescript-readability.mjs', import.meta.url)
);

function fixture(t, files) {
  const cwd = mkdtempSync(join(tmpdir(), 'typescript-readability-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));

  const git = (...args) =>
    execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], {
      cwd,
      stdio: 'pipe',
    });
  const write = (file, contents) => {
    const path = join(cwd, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, contents);
  };

  copyConfig(
    new URL('../.oxlintrc.readability.json', import.meta.url),
    join(cwd, '.oxlintrc.readability.json')
  );
  git('init', '-q');
  for (const [file, contents] of Object.entries(files)) write(file, contents);
  git('add', '--all');
  git(
    '-c',
    'user.name=Fixture',
    '-c',
    'user.email=fixture@example.invalid',
    'commit',
    '-qm',
    'Base'
  );

  return {
    write,
    add: file => git('add', '--', file),
    move: (from, to) => git('mv', '--', from, to),
    check: (base = 'HEAD') => {
      const { status, stderr, stdout } = spawnSync(process.execPath, [script, base], {
        cwd,
        encoding: 'utf8',
      });

      return { status, output: stderr + stdout };
    },
  };
}

test('ignores untouched lint findings and checks new ones in the same file', t => {
  const base = 'export const old = a ? (b ? 1 : 2) : 3;\n';
  const repo = fixture(t, { 'sample.ts': base });
  repo.write('sample.ts', `${base}\nexport const current = a ? 1 : 2;\n`);
  const clean = repo.check();
  assert.equal(clean.status, 0, clean.output);

  repo.write('sample.ts', `${base}\nexport const current = a ? (b ? 1 : 2) : 3;\n`);
  const newFinding = repo.check();
  assert.equal(newFinding.status, 1, newFinding.output);
  assert.match(newFinding.output, /sample\.ts:3:\d+: .*no-nested-ternary/);
  assert.doesNotMatch(newFinding.output, /sample\.ts:1:\d+:/);
});

test('catches a deleted blank line between a local function and the next statement', t => {
  const base = 'export function sample() {\n  const read = () => 1;\n\n  return read();\n}\n';
  const repo = fixture(t, { 'sample.ts': base });
  repo.write('sample.ts', base.replace('\n\n', '\n'));
  const result = repo.check();
  assert.equal(result.status, 1, result.output);
  assert.match(result.output, /padding-line-between-statements/);
});

test('catches a missing blank line reported on an unchanged statement', t => {
  const base = 'export function sample() {\n  // Return the value.\n  return 1;\n}\n';
  const repo = fixture(t, { 'sample.ts': base });
  repo.write('sample.ts', base.replace('  //', '  const read = () => 1;\n  //'));
  const result = repo.check();
  assert.equal(result.status, 1, result.output);
  assert.match(result.output, /sample\.ts:4:\d+: .*padding-line-between-statements/);
});

test('preserves the baseline for a renamed TypeScript file', t => {
  const repo = fixture(t, { 'old.ts': 'export const old = a ? (b ? 1 : 2) : 3;\n' });
  repo.move('old.ts', 'new.ts');
  const result = repo.check();
  assert.equal(result.status, 0, result.output);
});

test('reports the matching locations when an identical finding is added', t => {
  const line = 'call(a ? (b ? 1 : 2) : 3);\n';
  const repo = fixture(t, { 'sample.ts': line });
  repo.write('sample.ts', `${line}\n${line}`);
  const result = repo.check();
  assert.equal(result.status, 1, result.output);
  assert.match(result.output, /2 matching locations/);
  assert.match(result.output, /sample\.ts:3:\d+: .*no-nested-ternary/);
});

test('checks staged TypeScript formatting and excludes generated and vendored files', t => {
  const repo = fixture(t, { 'README.md': '# Fixture\n' });
  const unformatted = 'export const answer=42\n';
  repo.write('ts/packages/convex/src/component/_generated/generated.ts', unformatted);
  repo.write('tools/oxlint/vendor/generated.ts', unformatted);
  repo.add('.');
  const excluded = repo.check();
  assert.equal(excluded.status, 0, excluded.output);

  repo.write('sample.ts', unformatted);
  repo.add('sample.ts');
  const result = repo.check();
  assert.equal(result.status, 1, result.output);
  assert.match(result.output, /Code style issues found/);

  repo.write('sample.ts', 'export const answer = 42;\n');
  const clean = repo.check();
  assert.equal(clean.status, 0, clean.output);
});

test('enforces the direct await rule in CLI source', t => {
  const repo = fixture(t, { 'README.md': '# Fixture\n' });
  const file = 'ts/packages/cli/src/sample.ts';
  repo.write(file, 'export async function run() {\n  return enabled ? await start() : false;\n}\n');
  repo.add(file);
  const result = repo.check();
  assert.equal(result.status, 1, result.output);
  assert.match(result.output, /Use if\/else when a ternary branch directly awaits/);
});
