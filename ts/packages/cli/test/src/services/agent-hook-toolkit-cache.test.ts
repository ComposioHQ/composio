import { describe, expect, it } from '@voila.dev/effect-bun-test';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as BunFileSystem from '@effect/platform-bun/BunFileSystem';
import * as BunPath from '@effect/platform-bun/BunPath';
import type * as FileSystem from 'effect/FileSystem';
import type * as Path from 'effect/Path';
import { ConfigProvider, Effect, Layer, Option } from 'effect';
import * as tempy from 'tempy';
import {
  matchToolkitKeyword,
  normalizeHookText,
  readToolkitKeywords,
  TOOLKIT_CACHE_FILENAME,
  toolkitKeywords,
} from 'src/services/agent-hook-toolkit-cache';
import { defaultNodeOs, NodeOs } from 'src/services/node-os';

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
