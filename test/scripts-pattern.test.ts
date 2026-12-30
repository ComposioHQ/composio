import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

// Every repository script and every SDK and CLI tooling script declares its interface with
// effect/cli and starts through the shared runner, so each one parses arguments, prints --help and
// reports failures the same way. The globs match the scripts override in .oxlintrc.json.
const root = path.join(import.meta.dir, '..');
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');
const scriptGlobs = [
  'scripts/**/*.ts',
  'ts/scripts/**/*.ts',
  'ts/packages/*/scripts/**/*.ts',
  'ts/e2e-tests/_utils/scripts/**/*.ts',
  'ts/e2e-tests/cli/agent-journeys/{eval,mutate,record}.ts',
  'ts/e2e-tests/cli/fake-backend/src/main.ts',
  'test/fixtures/json-schema/*.ts',
  'test/fixtures/mime/*.ts',
  'harness/*.ts',
];
const entryPoints = [
  ...new Set(
    scriptGlobs.flatMap(pattern =>
      [...new Bun.Glob(pattern).scanSync({ cwd: root })].map(file => file.split(path.sep).join('/'))
    )
  ),
]
  .filter(file => read(file).includes('import.meta.main'))
  .sort();

test('finds the repository entry points', () => {
  expect(entryPoints).toContain('scripts/agent-task.ts');
  expect(entryPoints).toContain('ts/scripts/check-peer-deps.ts');
  expect(entryPoints).toContain('ts/packages/cli/scripts/build-binary.ts');
  expect(entryPoints).toContain('ts/packages/core/scripts/generate-docs.ts');
  expect(entryPoints).toContain('ts/packages/experimental/scripts/build-python-helpers.ts');
  expect(entryPoints).toContain('ts/e2e-tests/_utils/scripts/docker-build.ts');
  expect(entryPoints).toContain('ts/e2e-tests/cli/agent-journeys/eval.ts');
  expect(entryPoints).toContain('ts/e2e-tests/cli/fake-backend/src/main.ts');
  expect(entryPoints).toContain('test/fixtures/mime/generate-mime-tables.ts');
  expect(entryPoints).toContain('harness/run.ts');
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
