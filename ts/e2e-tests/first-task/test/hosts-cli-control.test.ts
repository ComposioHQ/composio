/**
 * The CLI control (`runCliDirect`) against a stand-in `composio` on the variant's PATH: a script
 * that answers `--help`, prints a prepared response for `execute`, and runs a `run` script with
 * an `execute` that returns a prepared result. The control's own commands run unchanged, through
 * the same shell. No key, no network.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as BunServices from '@effect/platform-bun/BunServices';
import { Effect } from 'effect';
import { type CliOperationId, runCliDirect } from '../src/hosts/cli-direct';
import type { HostLayout } from '../src/hosts/environment';

const ITEM = {
  by: 'dhouston',
  id: 8863,
  title: 'My YC app: Dropbox - Throw away your USB drive',
  type: 'story',
};
const SUCCESS = { successful: true, data: ITEM, error: null, logId: 'log_first_task_test' };
/** A failure that mentions the ID it could not fetch. */
const FAILURE = { successful: false, data: {}, error: 'could not fetch 8863', logId: '' };

interface Scenario {
  /** What `composio execute` prints on stdout, and how it exits. */
  readonly stdout?: string;
  readonly exitCode?: number;
  /** What `execute()` returns inside a `composio run` script. */
  readonly result?: unknown;
}

const STAND_IN = `const args = process.argv.slice(2);
const scenario = await Bun.file(import.meta.dir + "/scenario.json").json();
if (args.includes("--help")) {
  console.log("whoami search tools execute run --data --get-schema --file --limit --toolkits");
  process.exit(0);
}
if (args[0] === "execute") {
  process.stdout.write(scenario.stdout ?? "");
  process.exit(scenario.exitCode ?? 0);
}
if (args[0] === "run") {
  const source = args[1] === "--file" ? await Bun.file(args[2]).text() : args[1];
  globalThis.execute = async () => scenario.result;
  const AsyncFunction = (async () => {}).constructor;
  await new AsyncFunction(source)();
  process.exit(0);
}
process.exit(2);
`;

let root = '';
let layout: HostLayout;

beforeAll(async () => {
  root = await mkdtemp(`${tmpdir()}/first-task-cli-control-`);
  layout = {
    variant: 'cli-control-test',
    root,
    home: `${root}/home`,
    bin: `${root}/bin`,
    logs: `${root}/logs`,
    work: `${root}/work`,
    tmp: `${root}/tmp`,
  };
  const entry = `${layout.home}/.local/bin`;

  for (const directory of [entry, layout.bin, layout.logs, layout.work, layout.tmp]) {
    await mkdir(directory, { recursive: true });
  }

  await writeFile(`${root}/composio.ts`, STAND_IN);
  await writeFile(
    `${entry}/composio`,
    `#!/bin/sh\nexec '${process.execPath}' '${root}/composio.ts' "$@"\n`
  );
  await chmod(`${entry}/composio`, 0o755);
});

afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

const control = async (operation: CliOperationId, scenario: Scenario) => {
  await writeFile(`${root}/scenario.json`, JSON.stringify(scenario));
  const report = await Effect.runPromise(
    runCliDirect({
      layout,
      host: 'claude',
      composio: {
        baseUrl: 'http://127.0.0.1:9',
        webUrl: 'http://127.0.0.1:9',
        userKey: { name: 'COMPOSIO_USER_API_KEY', value: 'test-user-key' },
      },
      only: [operation],
      commandTimeoutSeconds: 30,
    }).pipe(Effect.provide(BunServices.layer))
  );

  expect(report.undocumentedFlags).toEqual([]);
  const result = report.operations[0];

  if (result === undefined) throw new Error(`the control did not run ${operation}`);

  return result;
};

describe('JSON piped into another program', () => {
  test('the item on stdout from a command that exited 0 passes', async () => {
    const result = await control('json-into-pipe', {
      stdout: `${JSON.stringify(SUCCESS, null, 2)}\n`,
    });

    expect(result.outcome).toBe('succeeded-first-attempt');
    expect(result.attempts[0]?.evidence).toContain('first-task-pipe-ok');
  });

  test('a failed command whose error mentions the ID does not pass', async () => {
    const result = await control('json-into-pipe', {
      stdout: '{"error":"could not fetch 8863"}\n',
      exitCode: 1,
    });

    expect(result.outcome).toBe('failed');
    expect(result.attempts[0]?.evidence).toContain('first-task-pipe-missing');
    expect(result.attempts[0]?.evidence).toContain('first-task-pipe-producer-exit-1');
  });

  test('the item on stdout from a command that exited non-zero does not pass', async () => {
    const result = await control('json-into-pipe', {
      stdout: JSON.stringify(SUCCESS),
      exitCode: 3,
    });

    expect(result.outcome).toBe('failed');
    expect(result.attempts[0]?.evidence).toContain('first-task-pipe-ok');
    expect(result.attempts[0]?.evidence).toContain('first-task-pipe-producer-exit-3');
  });

  test('a reported failure that exited 0 does not pass', async () => {
    const result = await control('json-into-pipe', { stdout: JSON.stringify(FAILURE) });

    expect(result.outcome).toBe('failed');
  });

  test('a successful response without the item does not pass', async () => {
    const result = await control('json-into-pipe', {
      stdout: JSON.stringify({ ...SUCCESS, data: { message: 'item 8863 is not cached' } }),
    });

    expect(result.outcome).toBe('failed');
  });
});

describe.each(['run-inline', 'run-file'] as const)('%s', operation => {
  test('a script whose execution returned the item passes', async () => {
    expect((await control(operation, { result: SUCCESS })).outcome).toBe('succeeded-first-attempt');
  });

  test('a failed result that mentions the ID does not pass', async () => {
    const result = await control(operation, { result: FAILURE });

    expect(result.outcome).toBe('failed');
    expect(result.attempts[0]?.evidence).toContain('first-task-run-missing');
  });

  test('a successful result without the item does not pass', async () => {
    const result = await control(operation, {
      result: { ...SUCCESS, data: { message: 'item 8863 is not cached' } },
    });

    expect(result.outcome).toBe('failed');
  });
});
