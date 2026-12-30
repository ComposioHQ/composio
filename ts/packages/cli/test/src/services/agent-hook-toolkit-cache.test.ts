import { expect, it } from '@voila.dev/effect-bun-test';
import * as BunFileSystem from '@effect/platform-bun/BunFileSystem';
import * as BunPath from '@effect/platform-bun/BunPath';
import { ConfigProvider, Effect, Layer } from 'effect';
import * as FileSystem from 'effect/FileSystem';
import { countToolkitMentions, refreshToolkitCache } from 'src/services/agent-hook-toolkit-cache';
import { ComposioToolkitsRepository } from 'src/services/composio-clients';
import { HttpDecodingError } from 'src/services/composio-errors';
import { NodeOs } from 'src/services/node-os';
import { makeToolkitFixture } from 'test/__utils__/models/toolkits';
import { makeToolkitsRepositoryStub } from 'test/__utils__/services/toolkits-repository-stub';
import { join } from 'node:path';

it.effect.each([false, true])(
  'failed toolkit refresh preserves keywords and retries in 24h (error=%s)',
  error =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const home = yield* fs.makeTempDirectoryScoped();
      const file = join(home, 'agent-hook-toolkits.cache');
      const day = 86_400_000;
      const start = Date.UTC(2026, 0, 1);

      yield* fs.writeFileString(file, 'slack\n');
      yield* fs.utimes(file, new Date(start - day - 1), new Date(start - day - 1));

      let calls = 0;
      const repository = makeToolkitsRepositoryStub({
        searchToolkits: () =>
          Effect.suspend(() => {
            const items = ++calls === 1 ? [] : [makeToolkitFixture('gmail')];

            if (error && calls === 1) return Effect.fail(new HttpDecodingError({}));

            return Effect.succeed({
              items,
              next_cursor: null,
              total_items: items.length,
              total_pages: 1,
            });
          }),
      });

      const refresh = (now: number) =>
        refreshToolkitCache({ loggedIn: true, now: new Date(now) }).pipe(
          Effect.provideService(ComposioToolkitsRepository, repository),
          Effect.provideService(
            ConfigProvider.ConfigProvider,
            ConfigProvider.fromEnvRecord({ COMPOSIO_CACHE_DIR: home })
          )
        );

      yield* refresh(start);
      yield* refresh(start + day - 1);
      expect(calls).toBe(1);
      expect(yield* fs.readFileString(file)).toBe('slack\n');
      yield* refresh(start + day);
      expect(calls).toBe(2);
      expect(yield* fs.readFileString(file)).toBe('gmail\n');
    }).pipe(Effect.provide(Layer.mergeAll(BunFileSystem.layer, BunPath.layer, NodeOs.Default)))
);
it('countToolkitMentions counts each cached toolkit the prompt names once, as whole words', () => {
  expect(
    countToolkitMentions(
      'Email the Gmail thread to Slack, then file it in Google Drive (googledrive)',
      ['gmail', 'mail', 'notion', 'slack', 'googledrive', 'google drive']
    )
  ).toBe(3);
});
