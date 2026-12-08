import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'bun:test';

/**
 * Every CLI executable (the host build, the release cross-compiles, the e2e
 * Docker images) is compiled by `compileExecutable` in `scripts/_shared.ts`,
 * so a flag or build plugin added there reaches every build that tests or ships
 * the CLI. A second `bun build --compile` command drifts from it silently; this
 * test finds one in any tracked file except documentation and vendored sources.
 */
const REPO_ROOT = path.resolve(import.meta.dirname, '../../../../../..');
const COMPILE_FLAG = /(?<![\w-])--compile(?![\w-])/;

const findCompileFlags = (relativePath: string, contents: string): ReadonlyArray<string> =>
  contents
    .split('\n')
    .flatMap((line, index) =>
      COMPILE_FLAG.test(line) ? [`${relativePath}:${index + 1}: ${line.trim()}`] : []
    );

const trackedFilesContainingCompile = (): ReadonlyArray<string> => {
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
      '--',
      '.',
      ':(exclude,glob)**/*.md',
      ':(exclude)ts/vendor',
      ':(exclude)ts/packages/cli/scripts/_shared.ts',
      ':(exclude)ts/packages/cli/test/src/scripts/executable-build-paths.test.ts',
    ],
    { cwd: REPO_ROOT, encoding: 'utf8' }
  );

  if (result.status === 1) return []; // git grep found no candidates.
  if (result.status !== 0) {
    throw new Error(`git grep failed: ${result.stderr}`, { cause: result.error });
  }
  return result.stdout.split('\0').filter(Boolean);
};

describe('CLI executable builds', () => {
  it('compile only through compileExecutable in scripts/_shared.ts', () => {
    const offenders = trackedFilesContainingCompile().flatMap(relativePath => {
      const contents = readFileSync(path.join(REPO_ROOT, relativePath), 'utf8');
      return findCompileFlags(relativePath, contents);
    });

    expect(offenders).toStrictEqual([]);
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
