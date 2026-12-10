import { execFileSync, spawnSync } from 'node:child_process';
import { lstatSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'bun:test';
import { temporaryDirectoryTask } from 'tempy';

/**
 * Every CLI executable (the host build, the release cross-compiles, the e2e
 * Docker images) is compiled by `compileExecutable` in `scripts/_shared.ts`,
 * so a flag or build plugin added there reaches every build that tests or ships
 * the CLI. A second `bun build --compile` command drifts from it silently; this
 * test finds one in any tracked file except documentation and vendored sources.
 */
const REPO_ROOT = path.resolve(import.meta.dirname, '../../../../../..');
const COMPILE_FLAG = /(?<![\w-])--compile(?![\w-])/;
const BUILD_FILE_PATHS = [
  '--',
  '.',
  ':(exclude,glob)**/*.md',
  ':(exclude)ts/vendor',
  ':(exclude)ts/packages/cli/scripts/_shared.ts',
  ':(exclude)ts/packages/cli/test/src/scripts/executable-build-paths.test.ts',
];

const findCompileFlags = (relativePath: string, contents: string): ReadonlyArray<string> =>
  contents
    .split('\n')
    .flatMap((line, index) =>
      COMPILE_FLAG.test(line) ? [`${relativePath}:${index + 1}: ${line.trim()}`] : []
    );

const trackedFilesContainingCompile = (root: string): ReadonlyArray<string> => {
  // Git's working-tree search skips files omitted by the checkout.
  const entries = execFileSync('git', ['ls-files', '--stage', '-z', ...BUILD_FILE_PATHS], {
    cwd: root,
    encoding: 'utf8',
  }).split('\0');

  entries.forEach(entry => {
    if (!/^100(644|755) /.test(entry)) return; // The index also lists symlinks and submodules.

    const relativePath = entry.slice(entry.indexOf('\t') + 1);

    if (!lstatSync(path.join(root, relativePath), { throwIfNoEntry: false })?.isFile()) {
      throw new Error(`Expected a tracked regular file in the working tree: ${relativePath}`);
    }
  });

  // Let Git find literal candidates in the working tree before checking flag boundaries.
  const result = spawnSync(
    'git',
    [
      'grep',
      '--no-recurse-submodules',
      '--files-with-matches',
      '--null',
      '--fixed-strings',
      '-e',
      '--compile',
      ...BUILD_FILE_PATHS,
    ],
    { cwd: root, encoding: 'utf8' }
  );

  if (result.status === 1) return []; // git grep found no candidates.

  if (result.status !== 0) {
    throw new Error(`git grep failed: ${result.stderr}`, { cause: result.error });
  }

  return result.stdout.split('\0').filter(Boolean);
};

describe('CLI executable builds', () => {
  it('compile only through compileExecutable in scripts/_shared.ts', () => {
    const offenders = trackedFilesContainingCompile(REPO_ROOT).flatMap(relativePath => {
      const contents = readFileSync(path.join(REPO_ROOT, relativePath), 'utf8');

      return findCompileFlags(relativePath, contents);
    });

    expect(offenders).toStrictEqual([]);
  });

  it('fails when a tracked build file is missing from the working tree', async () => {
    await temporaryDirectoryTask(root => {
      const trackedFile = path.join(root, 'build.sh');

      execFileSync('git', ['init', '--quiet'], { cwd: root });
      writeFileSync(trackedFile, 'bun build ./src/bin.ts --compile\n');
      execFileSync('git', ['add', '--', 'build.sh'], { cwd: root });
      expect(trackedFilesContainingCompile(root)).toStrictEqual(['build.sh']);

      unlinkSync(trackedFile);
      expect(() => trackedFilesContainingCompile(root)).toThrow(
        'Expected a tracked regular file in the working tree: build.sh'
      );
    });
  });

  it('finds the flag in shell commands and in argument arrays', () => {
    const found = findCompileFlags(
      'example',
      [
        'RUN bun build ./src/bin.ts --compile --outfile /out/composio',
        "  '--compile',",
        'args.push("--compile")',
        'bun build --compile=true',
        'bun build --compile-jit-policy=2',
        'echo --compiled',
      ].join('\n')
    );

    expect(found.map(line => line.split(':')[1])).toStrictEqual(['1', '2', '3', '4']);
  });
});
