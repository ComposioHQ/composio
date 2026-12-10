/**
 * A variant never opens a page on the developer's screen: `open` on its PATH is a stand-in that
 * records the request. A connect page asking the developer for an account is what this prevents.
 */
import { expect, test } from 'bun:test';
import { readFile, rm } from 'node:fs/promises';
import * as BunServices from '@effect/platform-bun/BunServices';
import { Effect } from 'effect';
import { baseEnvironment } from '../src/hosts/environment';
import { BROWSER_LOG, BROWSER_OPENERS, createLayout, hostsCacheRoot } from '../src/hosts/home';
import { run } from '../src/process';

const VARIANT = 'hosts-test-browser';

test("a variant's open records the page and starts no browser", async () => {
  const logged = await Effect.runPromise(
    Effect.gen(function* () {
      const layout = yield* createLayout('claude', VARIANT);
      const env = baseEnvironment(layout, 'claude');

      for (const opener of BROWSER_OPENERS) {
        const opened = yield* run({
          command: opener,
          args: ['https://connect.example/link/abc'],
          env,
          cwd: layout.work,
          timeout: '20 seconds',
        });

        expect(opened.exitCode).toBe(0);
      }

      return yield* Effect.promise(() => readFile(`${layout.logs}/${BROWSER_LOG}`, 'utf8'));
    }).pipe(Effect.scoped, Effect.provide(BunServices.layer))
  );

  expect(logged.trim().split('\n')).toEqual(
    BROWSER_OPENERS.map(() => 'https://connect.example/link/abc')
  );
  await rm(`${hostsCacheRoot}/${VARIANT}`, { recursive: true, force: true });
});
