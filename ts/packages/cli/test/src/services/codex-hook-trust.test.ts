import * as BunPath from '@effect/platform-bun/BunPath';
import { expect, it } from '@voila.dev/effect-bun-test';
import { Effect, Path } from 'effect';
import { matchesHookFile } from 'src/services/codex-hook-trust';

it.effect('matches Windows drive and UNC hook paths with or without a verbatim prefix', () =>
  Effect.gen(function* () {
    const path = yield* Path.Path;
    const drive = 'C:/Users/me/.codex/hooks.json';
    const share = '//server/share/.codex/hooks.json';

    expect(matchesHookFile(path, drive, String.raw`\\?\C:\Users\me\.codex\hooks.json`)).toBe(true);
    expect(matchesHookFile(path, share, String.raw`\\?\UNC\server\share\.codex\hooks.json`)).toBe(
      true
    );
    expect(matchesHookFile(path, drive, String.raw`\\?\D:\Users\me\.codex\hooks.json`)).toBe(false);
    expect(matchesHookFile(path, share, String.raw`\\?\UNC\server\other\.codex\hooks.json`)).toBe(
      false
    );
  }).pipe(Effect.provide(BunPath.layerWin32))
);
