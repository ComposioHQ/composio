import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterAll, describe, expect, it } from 'bun:test';
import { wrapFileSourceForRun } from 'src/commands/run-source-transforms';
import { RUN_SCRIPT_WORKER_FLAG, type RunScriptMode } from 'src/services/run-script-worker';

const packageRoot = path.resolve(import.meta.dirname, '../../..');
const directory = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'run-script-worker-')));
const write = (name: string, source: string) => {
  const target = path.join(directory, name);

  fs.writeFileSync(target, source);
  return target;
};

const preload = write('preload.mjs', 'globalThis.fromPreload = "preloaded";');
const report = 'console.log(fromPreload, JSON.stringify(process.argv.slice(1)));';

afterAll(() => fs.rmSync(directory, { recursive: true, force: true }));

const runWorker = (mode: RunScriptMode, target: string, args: ReadonlyArray<string> = []) => {
  const child = Bun.spawnSync(
    [process.execPath, 'src/bin.ts', RUN_SCRIPT_WORKER_FLAG, preload, mode, target, ...args],
    { cwd: packageRoot }
  );

  return { exitCode: child.exitCode, stdout: child.stdout.toString().trim() };
};

describe('composio run script worker', () => {
  it('runs inline TypeScript after the preload, with the arguments bun would give it', () => {
    expect(runWorker('eval', `const n: number = 1; ${report}`, ['a', '--', 'b'])).toEqual({
      exitCode: 0,
      stdout: 'preloaded ["a","--","b"]',
    });
  });

  it('runs a script file and keeps its exit code', () => {
    const script = write('script.ts', `${report} process.exit(3);`);

    expect(runWorker('file', script, ['a'])).toEqual({
      exitCode: 3,
      stdout: `preloaded ${JSON.stringify([script, 'a'])}`,
    });
  });

  it('fails when the script throws', () => {
    expect(runWorker('eval', 'throw new Error("boom")').exitCode).toBe(1);
  });

  it('makes the script file the entry point, and no module it imports', () => {
    write('dependency.ts', 'export const dependencyIsMain = import.meta.main;');
    const script = write(
      'main.ts',
      wrapFileSourceForRun(`import { dependencyIsMain } from './dependency.ts';
        const { main } = import.meta;
        console.log(import.meta.main, main, import.meta['main'], dependencyIsMain, Bun.main);`)
    );

    expect(runWorker('file', script).stdout).toBe(`true true true false ${script}`);
  });

  it('makes a script file behind a symlinked directory the entry point', () => {
    const script = write('linked.ts', 'console.log(import.meta.main, Bun.main, process.argv[1]);');
    const link = path.join(directory, 'link');

    // A junction needs no elevated rights on Windows; other systems ignore the type.
    fs.symlinkSync(directory, link, 'junction');
    expect(runWorker('file', path.join(link, 'linked.ts')).stdout).toBe(`true ${script} ${script}`);
  });

  it('makes inline code the entry point', () => {
    expect(runWorker('eval', 'console.log(import.meta.main, Bun.main)').stdout).toBe(
      `true ${path.join(packageRoot, '[eval]')}`
    );
  });

  it.each([
    ['a generic arrow function', 'const same = <T>(x: T) => x; console.log(same("ok"))', 'ok'],
    [
      'JSX',
      '/** @jsxRuntime classic @jsx h */ const h = (tag: string) => tag; console.log(<b />)',
      'b',
    ],
  ])('runs inline code with %s', (_name, source, stdout) => {
    expect(runWorker('eval', source)).toEqual({ exitCode: 0, stdout });
  });
});
