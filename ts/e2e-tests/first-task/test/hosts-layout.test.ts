/**
 * A variant runs outside this repository. Its home, host config, shims and logs show up in what a
 * host tells the model and in `which composio`; a path into the repository led agents to read
 * the suite's own sources, fixtures and recorded answers. Only the logs come back, to
 * `.cache/hosts`, when the run ends. The home also starts with the CLI's update check done,
 * so a variant spends none of GitHub's anonymous API quota on it.
 */
import { afterAll, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { readdir, readFile, rm } from 'node:fs/promises';
import * as BunServices from '@effect/platform-bun/BunServices';
import { Effect } from 'effect';
import { firstTaskConfig, type HostId } from '../src/config';
import { hostConfigDirectory, HOST_CONFIG_DIRECTORY } from '../src/hosts/environment';
import {
  BROWSER_LOG,
  createLayout,
  hostsCacheRoot,
  hostToolsRoot,
  packageRoot,
} from '../src/hosts/home';
import { hostNormalizer, PLACEHOLDERS } from '../src/llm/normalize';

const VARIANT = 'hosts-test-layout';
const repoRoot = Bun.spawnSync(['git', 'rev-parse', '--show-toplevel'], { cwd: packageRoot })
  .stdout.toString()
  .trim();

afterAll(async () => {
  await rm(`${hostsCacheRoot}/${VARIANT}`, { recursive: true, force: true });
});

const inside = (path: string): boolean =>
  [packageRoot, repoRoot].some(
    root => root !== '' && (path === root || path.startsWith(`${root}/`))
  );

test('every path of a variant, and every shim it gets, is outside the repository', async () => {
  // SAFETY: HOST_CONFIG_DIRECTORY is a Record<HostId, ...> literal, so its keys are host IDs.
  const hosts = Object.keys(HOST_CONFIG_DIRECTORY) as Array<HostId>;
  const seen = await Effect.runPromise(
    Effect.gen(function* () {
      const layout = yield* createLayout('claude', VARIANT);
      const paths = [
        layout.root,
        layout.home,
        layout.bin,
        layout.logs,
        layout.work,
        layout.tmp,
        ...hosts.map(host => hostConfigDirectory(layout, host)),
      ];
      const shims = yield* Effect.promise(async () =>
        Promise.all(
          (await readdir(layout.bin)).map(name => readFile(`${layout.bin}/${name}`, 'utf8'))
        )
      );
      const updateCheck = yield* Effect.promise(() =>
        readFile(`${layout.home}/.composio/update-check.json`, 'utf8')
      );

      yield* Effect.promise(() =>
        Bun.write(`${layout.logs}/${BROWSER_LOG}`, 'https://connect.example/link/abc\n')
      );
      return { layout, paths, shims, updateCheck };
    }).pipe(Effect.scoped, Effect.provide(BunServices.layer))
  );

  expect(repoRoot).not.toBe('');

  for (const path of [...seen.paths, hostToolsRoot]) expect(inside(path)).toBe(false);

  expect(seen.shims.length).toBeGreaterThan(0);

  for (const shim of seen.shims) {
    expect(shim).not.toContain(packageRoot);
    expect(shim).not.toContain(repoRoot);
  }

  // The run's directory is gone and its logs are kept under the same run name.
  expect(existsSync(seen.layout.root)).toBe(false);
  expect(existsSync(seen.layout.work)).toBe(false);
  const run = seen.layout.root.slice(seen.layout.root.lastIndexOf('/') + 1);

  expect(await readdir(`${hostsCacheRoot}/${VARIANT}`)).toContain(run);
  expect(await readFile(`${hostsCacheRoot}/${VARIANT}/${run}/logs/${BROWSER_LOG}`, 'utf8')).toBe(
    'https://connect.example/link/abc\n'
  );
  // The CLI finds its update check fresh and naming the pinned release: no request, no notice.
  const state: { lastChecked: string; latestVersion: string } = JSON.parse(seen.updateCheck);

  expect(`@composio/cli@${state.latestVersion}`).toBe(firstTaskConfig.cli.releaseTag);
  expect(Date.now() - Date.parse(state.lastChecked)).toBeLessThan(60_000);
});

test('two runs with the run directory beside the working directory reach the same key', () => {
  const keyOf = (outside: string, run: string) => {
    const normalizer = hostNormalizer({ packageRoot, home: '/Users/dev' });

    normalizer.layout({ root: `${outside}/${run}`, work: `${outside}/work` });
    const short = outside.replace(/^\/private/, '');
    const text = [
      `HOME=${outside}/${run}/home`,
      `which composio: ${short}/${run}/home/.local/bin/composio`,
      `cwd: ${short}/work`,
    ].join('\n');

    return { key: normalizer.key(text), local: normalizer.local(normalizer.portable(text)) };
  };

  const first = keyOf('/private/tmp/first-task-Qw3rTy', 'run-a1B2c3');
  const second = keyOf('/private/tmp/first-task-As5dFg', 'run-Zx9Yw8');

  expect(first.key).toBe(second.key);
  expect(first.key).toContain(`${PLACEHOLDERS.variantRoot}/home/.local/bin/composio`);
  expect(first.local).toContain('/private/tmp/first-task-Qw3rTy/run-a1B2c3/home/.local/bin');
});
