import { describe, expect, it } from '@voila.dev/effect-bun-test';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as BunFileSystem from '@effect/platform-bun/BunFileSystem';
import * as BunPath from '@effect/platform-bun/BunPath';
import * as FileSystem from 'effect/FileSystem';
import type * as Path from 'effect/Path';
import { ConfigProvider, Deferred, Duration, Effect, Fiber, Layer, Option } from 'effect';
import { TestClock } from 'effect/testing';
import * as tempy from 'tempy';
import {
  matchToolkitKeyword,
  normalizeHookText,
  readToolkitKeywords,
  refreshToolkitCache,
  TOOLKIT_CACHE_FILENAME,
  toolkitKeywords,
} from 'src/services/agent-hook-toolkit-cache';
import { ComposioToolkitsRepository } from 'src/services/composio-clients';
import { HttpDecodingError } from 'src/services/composio-errors';
import { defaultNodeOs, NodeOs } from 'src/services/node-os';
import { makeToolkitFixture } from 'test/__utils__/models/toolkits';
import { makeToolkitsRepositoryStub } from 'test/__utils__/services/toolkits-repository-stub';

const inHome =
  (home: string, env: Record<string, string> = {}) =>
  <A, E>(effect: Effect.Effect<A, E, FileSystem.FileSystem | Path.Path | NodeOs>) =>
    effect.pipe(
      Effect.provide(
        Layer.mergeAll(
          BunFileSystem.layer,
          BunPath.layer,
          Layer.succeed(NodeOs, defaultNodeOs({ homedir: home }))
        )
      ),
      Effect.provideService(ConfigProvider.ConfigProvider, ConfigProvider.fromEnvRecord(env))
    );

describe('normalizeHookText', () => {
  it.each([
    { text: 'Google Calendar', expected: 'google calendar' },
    { text: '  Send it via   GMAIL!!  ', expected: 'send it via gmail' },
    { text: 'microsoft_teams', expected: 'microsoft teams' },
    { text: 'Café — Notion\n\tsync', expected: 'caf notion sync' },
    { text: '', expected: '' },
  ])('normalizes $text', ({ text, expected }) => {
    expect(normalizeHookText(text)).toBe(expected);
  });
});

describe('toolkitKeywords', () => {
  it('keeps each distinct normalized slug and name, in order', () => {
    expect(
      toolkitKeywords([
        { slug: 'gmail', name: 'Gmail' },
        { slug: 'googlecalendar', name: 'Google Calendar' },
        { slug: 'microsoft_teams', name: 'Microsoft Teams' },
        { slug: '___', name: '' },
      ])
    ).toStrictEqual(['gmail', 'googlecalendar', 'google calendar', 'microsoft teams']);
  });
});

describe('matchToolkitKeyword', () => {
  const keywords = ['gmail', 'google calendar', 'github', 'linear'];

  it.each([
    { prompt: 'Draft a reply in Gmail', expected: 'gmail' },
    { prompt: 'add standup to my Google   Calendar.', expected: 'google calendar' },
    { prompt: 'open a GitHub issue', expected: 'github' },
    { prompt: 'gmail', expected: 'gmail' },
    { prompt: '{"prompt":"x","note":"GitHub"}', expected: 'github' },
  ])('matches "$prompt"', ({ prompt, expected }) => {
    expect(matchToolkitKeyword(prompt, keywords)).toStrictEqual(Option.some(expected));
  });

  it.each([
    { prompt: 'refactor the git module' },
    { prompt: 'emails are in mygmail folder' },
    { prompt: 'google the calendar format' },
    { prompt: '' },
  ])('does not match "$prompt"', ({ prompt }) => {
    expect(matchToolkitKeyword(prompt, keywords)).toStrictEqual(Option.none());
  });

  it('matches nothing without keywords', () => {
    expect(matchToolkitKeyword('use gmail', [])).toStrictEqual(Option.none());
  });
});

describe('readToolkitKeywords', () => {
  it.effect('[Given] no cache [Then] it reads no keyword', () =>
    Effect.gen(function* () {
      const home = tempy.temporaryDirectory();
      expect(yield* readToolkitKeywords.pipe(inHome(home))).toStrictEqual([]);
    })
  );

  it.effect('[Given] a cache [Then] it reads its normalized non-empty lines', () =>
    Effect.gen(function* () {
      const home = tempy.temporaryDirectory();
      fs.mkdirSync(path.join(home, '.composio'));
      fs.writeFileSync(
        path.join(home, '.composio', TOOLKIT_CACHE_FILENAME),
        'gmail\r\n\nGoogle Calendar\n   \n'
      );
      expect(yield* readToolkitKeywords.pipe(inHome(home))).toStrictEqual([
        'gmail',
        'google calendar',
      ]);
    })
  );

  it.effect('[Given] COMPOSIO_CACHE_DIR [Then] it reads the cache there', () =>
    Effect.gen(function* () {
      const home = tempy.temporaryDirectory();
      const cacheDir = tempy.temporaryDirectory();
      fs.writeFileSync(path.join(cacheDir, TOOLKIT_CACHE_FILENAME), 'slack\n');
      expect(
        yield* readToolkitKeywords.pipe(inHome(home, { COMPOSIO_CACHE_DIR: cacheDir }))
      ).toStrictEqual(['slack']);
    })
  );

  it.effect('[Given] a directory where the cache belongs [Then] it reads no keyword', () =>
    Effect.gen(function* () {
      const home = tempy.temporaryDirectory();
      fs.mkdirSync(path.join(home, '.composio', TOOLKIT_CACHE_FILENAME), { recursive: true });
      expect(yield* readToolkitKeywords.pipe(inHome(home))).toStrictEqual([]);
    })
  );
});

describe('refreshToolkitCache', () => {
  const hit = {
    items: [makeToolkitFixture('gmail', 'Gmail')],
    next_cursor: null,
    total_items: 1,
    total_pages: 1,
  };
  const empty = { ...hit, items: [], total_items: 0, total_pages: 0 };
  const day = Duration.toMillis(Duration.hours(24));

  it.effect.each(['empty', 'error', 'timeout'] as const)(
    'keeps the previous keywords and throttles retries for 24 hours after %s',
    outcome =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const home = yield* fs.makeTempDirectoryScoped();
        const cacheDir = path.join(home, '.composio');
        const cacheFile = path.join(cacheDir, TOOLKIT_CACHE_FILENAME);
        const start = Date.parse('2026-01-01T00:00:00.000Z');
        const stale = new Date(start - day);
        yield* fs.makeDirectory(cacheDir);
        yield* fs.writeFileString(cacheFile, 'slack\n');
        yield* fs.utimes(cacheFile, stale, stale);

        const searchStarted = yield* Deferred.make<void>();
        let calls = 0;
        const repository = makeToolkitsRepositoryStub({
          searchToolkits: () =>
            Effect.suspend(() => {
              calls += 1;
              if (calls > 1) return Effect.succeed(hit);
              if (outcome === 'empty') return Effect.succeed(empty);
              if (outcome === 'error') return Effect.fail(new HttpDecodingError({}));
              return Deferred.succeed(searchStarted, undefined).pipe(Effect.andThen(Effect.never));
            }),
        });

        const refresh = (now: number) =>
          refreshToolkitCache({ loggedIn: true, now: new Date(now) }).pipe(
            Effect.provideService(ComposioToolkitsRepository, repository),
            inHome(home)
          );
        if (outcome === 'timeout') {
          const fiber = yield* Effect.forkChild(refresh(start));
          yield* Deferred.await(searchStarted);
          yield* TestClock.adjust('4 seconds');
          yield* Fiber.join(fiber);
        } else {
          yield* refresh(start);
        }

        yield* refresh(start + day - 1);
        expect(calls).toBe(1);
        expect(yield* fs.readFileString(cacheFile)).toBe('slack\n');

        yield* refresh(start + day);
        expect(calls).toBe(2);
        expect(yield* fs.readFileString(cacheFile)).toBe('gmail\n');
      }).pipe(Effect.provide(BunFileSystem.layer))
  );

  it.effect('leaves the cache directory untouched while logged out', () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const home = yield* fs.makeTempDirectoryScoped();
      let calls = 0;
      const repository = makeToolkitsRepositoryStub({
        searchToolkits: () =>
          Effect.sync(() => {
            calls += 1;
            return hit;
          }),
      });
      yield* refreshToolkitCache({ loggedIn: false, now: new Date() }).pipe(
        Effect.provideService(ComposioToolkitsRepository, repository),
        inHome(home)
      );

      expect(calls).toBe(0);
      expect(yield* fs.readDirectory(home)).toStrictEqual([]);
    }).pipe(Effect.provide(BunFileSystem.layer))
  );
});
