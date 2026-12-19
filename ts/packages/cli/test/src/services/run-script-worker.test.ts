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

  it('keeps import.meta.main true in the script that was asked for', () => {
    const script = write('main.ts', wrapFileSourceForRun('console.log(import.meta.main)'));

    expect(runWorker('file', script).stdout).toBe('true');
  });
});
