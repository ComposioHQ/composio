import * as BunFileSystem from '@effect/platform-bun/BunFileSystem';
import * as BunPath from '@effect/platform-bun/BunPath';
import { describe, expect, layer, test } from '@voila.dev/effect-bun-test';
import { Effect, FileSystem, Layer } from 'effect';
import * as TestClock from 'effect/testing/TestClock';
import { DetachedProcessSpawnError } from 'src/services/detached-process';
import { defaultNodeOs, NodeOs } from 'src/services/node-os';
import { isSkillRefreshInvocation, queueSkillRefresh } from 'src/services/skill-refresh';

describe('background skill refresh', () => {
  test.each([
    { path: ['execute'], refresh: true },
    { path: ['proxy'], refresh: true },
    { path: ['run'], refresh: true },
    { path: ['setup'], refresh: false },
    { path: ['dev', 'playground-execute'], refresh: false },
    { path: [], refresh: false },
  ])('refresh eligibility for $path', ({ path, refresh }) => {
    expect(isSkillRefreshInvocation(path)).toBe(refresh);
  });

  layer(Layer.mergeAll(BunFileSystem.layer, BunPath.layer))(it => {
    it.effect(
      'allows one refresh per home and interval across concurrent invocations',
      Effect.fnUntraced(function* () {
        const fs = yield* FileSystem.FileSystem;
        const home = yield* fs.makeTempDirectoryScoped();

        let launches = 0;

        const queue = queueSkillRefresh(
          Effect.sync(() => {
            launches += 1;
          })
        ).pipe(Effect.provideService(NodeOs, defaultNodeOs({ homedir: home })));

        yield* Effect.all([queue, queue, queue], { concurrency: 'unbounded', discard: true });
        expect(launches).toBe(1);

        yield* TestClock.adjust('5 hours');
        yield* queue;
        expect(launches).toBe(1);

        yield* TestClock.adjust('1 hour');
        yield* queue;
        expect(launches).toBe(2);
      })
    );

    it.effect(
      'lets the next command retry after a failed worker spawn',
      Effect.fnUntraced(function* () {
        const fs = yield* FileSystem.FileSystem;
        const home = yield* fs.makeTempDirectoryScoped();
        const os = defaultNodeOs({ homedir: home });

        let launched = false;

        yield* queueSkillRefresh(
          Effect.fail(new DetachedProcessSpawnError({ command: 'composio', cause: 'unavailable' }))
        ).pipe(Effect.provideService(NodeOs, os));
        yield* queueSkillRefresh(
          Effect.sync(() => {
            launched = true;
          })
        ).pipe(Effect.provideService(NodeOs, os));

        expect(launched).toBe(true);
      })
    );
  });
});
