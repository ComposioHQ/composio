import * as BunServices from '@effect/platform-bun/BunServices';
import { expect, layer } from '@voila.dev/effect-bun-test';
import { Effect, FileSystem, Path } from 'effect';

import { configFile, copyConfig, resolveGitPath } from '../scripts/check-typescript-readability';
import { run, spawn } from '../scripts/sdk-release/runtime';

const fixture = Effect.fnUntraced(function* (files: Readonly<Record<string, string>>) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const cwd = yield* fs.makeTempDirectoryScoped({ prefix: 'typescript-readability-' });
  const script = yield* path.fromFileUrl(
    new URL('../scripts/check-typescript-readability.ts', import.meta.url)
  );
  const config = yield* path.fromFileUrl(new URL('../.oxlintrc.readability.json', import.meta.url));

  const git = (...args: string[]) =>
    run(
      'git',
      [
        '-c',
        `core.hooksPath=${path.join(cwd, '.git', 'disabled-hooks')}`,
        '-c',
        'commit.gpgsign=false',
        ...args,
      ],
      { cwd }
    );

  const write = Effect.fnUntraced(function* (file: string, contents: string) {
    const destination = path.join(cwd, file);

    yield* fs.makeDirectory(path.dirname(destination), { recursive: true });
    yield* fs.writeFileString(destination, contents);
  });

  yield* copyConfig(config, path.join(cwd, configFile));
  yield* git('init', '-q');

  for (const [file, contents] of Object.entries(files)) {
    yield* write(file, contents);
  }

  yield* git('add', '--all');
  yield* git(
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
    add: (file: string) => git('add', '--', file),
    move: (from: string, to: string) => git('mv', '--', from, to),
    check: (base = 'HEAD') => spawn('bun', [script, base], { cwd }),
  };
});

layer(BunServices.layer)('TypeScript readability', it => {
  it.effect(
    'keeps inherited syntax findings through reformatting',
    Effect.fnUntraced(function* () {
      const repo = yield* fixture({
        'sample.ts':
          'export const old: { value: | number | undefined } = { value: enabled ? ready ? 1 : 2 : 3 }\n',
      });
      const formattedSource = `export const old: {
  value: number | undefined;
} = {
  value: enabled ? (ready ? 1 : 2) : 3,
};
`;

      yield* repo.write('sample.ts', formattedSource);
      const formatted = yield* repo.check();

      expect(formatted.exitCode, formatted.stderr).toBe(0);
      expect(formatted.stderr).toBe('');

      yield* repo.write('sample.ts', formattedSource.replace('? 1 : 2', '? 4 : 2'));
      const edited = yield* repo.check();

      expect(edited.exitCode, edited.stderr).toBe(1);
      expect(edited.stderr).toMatch(/no-nested-ternary/);
    })
  );

  it.effect(
    'reads a large JSON report when all findings already exist at the base',
    Effect.fnUntraced(function* () {
      const source = 'use(value!);\n'.repeat(120);
      const files = Object.fromEntries(
        Array.from({ length: 32 }, (_, index) => [`legacy-${index}.ts`, source])
      );
      const repo = yield* fixture(files);

      for (const file of Object.keys(files)) {
        yield* repo.write(file, `${source}\nexport const checked = true;\n`);
      }

      const result = yield* repo.check();

      expect(result.exitCode, result.stderr.slice(-1000)).toBe(0);
      expect(result.stdout).toContain('32 changed files');
    })
  );

  it.effect(
    'rejects paths outside the snapshot',
    Effect.fnUntraced(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const root = yield* fs.makeTempDirectoryScoped();
      const file = yield* resolveGitPath(root, 'src/fixture.ts');

      expect(file).toBe(path.join(root, 'src', 'fixture.ts'));

      const invalid = yield* Effect.flip(resolveGitPath(root, '../fixture.ts'));

      expect(invalid.message).toContain('Invalid Git path');
    })
  );

  it.effect(
    'ignores untouched lint findings and checks new ones in the same file',
    Effect.fnUntraced(function* () {
      const base = 'export const old = a ? (b ? 1 : 2) : 3;\n';
      const repo = yield* fixture({ 'sample.ts': base });

      yield* repo.write('sample.ts', `${base}\nexport const current = a ? 1 : 2;\n`);
      const clean = yield* repo.check();

      expect(clean.exitCode, clean.stderr).toBe(0);

      yield* repo.write('sample.ts', `${base}\nexport const current = a ? (b ? 1 : 2) : 3;\n`);
      const newFinding = yield* repo.check();

      expect(newFinding.exitCode, newFinding.stderr).toBe(1);
      expect(newFinding.stderr).toMatch(/sample\.ts:3:\d+: .*no-nested-ternary/);
      expect(newFinding.stderr).not.toMatch(/sample\.ts:1:\d+:/);
    })
  );

  it.effect(
    'catches a deleted blank line between a local function and the next statement',
    Effect.fnUntraced(function* () {
      const base = 'export function sample() {\n  const read = () => 1;\n\n  return read();\n}\n';
      const repo = yield* fixture({ 'sample.ts': base });

      yield* repo.write('sample.ts', base.replace('\n\n', '\n'));
      const result = yield* repo.check();

      expect(result.exitCode, result.stderr).toBe(1);
      expect(result.stderr).toMatch(/padding-line-between-statements/);
    })
  );

  it.effect(
    'catches a missing blank line reported on an unchanged statement',
    Effect.fnUntraced(function* () {
      const base = 'export function sample() {\n  // Return the value.\n  return 1;\n}\n';
      const repo = yield* fixture({ 'sample.ts': base });

      yield* repo.write('sample.ts', base.replace('  //', '  const read = () => 1;\n  //'));
      const result = yield* repo.check();

      expect(result.exitCode, result.stderr).toBe(1);
      expect(result.stderr).toMatch(/sample\.ts:4:\d+: .*padding-line-between-statements/);
    })
  );

  it.effect(
    'preserves the baseline for a renamed TypeScript file',
    Effect.fnUntraced(function* () {
      const repo = yield* fixture({ 'old.ts': 'export const old = a ? (b ? 1 : 2) : 3;\n' });

      yield* repo.move('old.ts', 'new.ts');
      const result = yield* repo.check();

      expect(result.exitCode, result.stderr).toBe(0);
    })
  );

  it.effect(
    'reports the matching locations when an identical finding is added',
    Effect.fnUntraced(function* () {
      const line = 'call(a ? (b ? 1 : 2) : 3);\n';
      const repo = yield* fixture({ 'sample.ts': line });

      yield* repo.write('sample.ts', `${line}\n${line}`);
      const result = yield* repo.check();

      expect(result.exitCode, result.stderr).toBe(1);
      expect(result.stderr).toMatch(/2 matching locations/);
      expect(result.stderr).toMatch(/sample\.ts:3:\d+: .*no-nested-ternary/);
    })
  );

  it.effect(
    'checks staged TypeScript formatting and excludes generated and vendored files',
    Effect.fnUntraced(function* () {
      const repo = yield* fixture({ 'README.md': '# Fixture\n' });
      const unformatted = 'export const answer=42\n';

      yield* repo.write('ts/packages/convex/src/component/_generated/generated.ts', unformatted);
      yield* repo.write('tools/oxlint/vendor/generated.ts', unformatted);
      yield* repo.add('.');
      const excluded = yield* repo.check();

      expect(excluded.exitCode, excluded.stderr).toBe(0);

      yield* repo.write('sample.ts', unformatted);
      yield* repo.add('sample.ts');
      const result = yield* repo.check();

      expect(result.exitCode, result.stderr).toBe(1);
      expect(result.stderr).toMatch(/Code style issues found/);

      yield* repo.write('sample.ts', 'export const answer = 42;\n');
      const clean = yield* repo.check();

      expect(clean.exitCode, clean.stderr).toBe(0);
    })
  );

  it.effect(
    'enforces the direct await rule in CLI source',
    Effect.fnUntraced(function* () {
      const repo = yield* fixture({ 'README.md': '# Fixture\n' });
      const file = 'ts/packages/cli/src/sample.ts';

      yield* repo.write(
        file,
        'export async function run() {\n  return enabled ? await start() : false;\n}\n'
      );
      yield* repo.add(file);
      const result = yield* repo.check();

      expect(result.exitCode, result.stderr).toBe(1);
      expect(result.stderr).toMatch(/Use if\/else when a ternary branch directly awaits/);
    })
  );
});
