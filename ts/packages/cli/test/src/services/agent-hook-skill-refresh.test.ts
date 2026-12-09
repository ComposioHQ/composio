import { expect, it } from '@voila.dev/effect-bun-test';
import * as BunFileSystem from '@effect/platform-bun/BunFileSystem';
import * as BunPath from '@effect/platform-bun/BunPath';
import { ConfigProvider, Effect, Layer, Option } from 'effect';
import * as FileSystem from 'effect/FileSystem';
import { join } from 'node:path';
import { claimDailySkillRefresh, staleSkillTarget } from 'src/services/agent-hook-skill-refresh';
import { defaultNodeOs, NodeOs } from 'src/services/node-os';

const withHome = (home: string) => Effect.provideService(NodeOs, defaultNodeOs({ homedir: home }));

it.effect('reinstalls only through a link to the shared skill from another CLI release', () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const home = yield* fs.makeTempDirectoryScoped();
    const skill = join(home, '.agents/skills/composio-cli');
    const stale = (tag: string) => staleSkillTarget(tag).pipe(withHome(home));

    expect(yield* stale('v0.3.0')).toEqual(Option.none());
    yield* fs.makeDirectory(skill, { recursive: true });
    yield* fs.writeFileString(join(skill, '.composio-release-tag'), 'v0.2.0\n');
    expect(yield* stale('v0.3.0')).toEqual(Option.none());

    // The user's own skill directory under Claude, and a link of theirs elsewhere under OpenClaw.
    yield* fs.makeDirectory(join(home, '.claude/skills/composio-cli'), { recursive: true });
    yield* fs.makeDirectory(join(home, 'elsewhere'), { recursive: true });
    yield* fs.makeDirectory(join(home, '.openclaw/skills'), { recursive: true });
    yield* fs.symlink(join(home, 'elsewhere'), join(home, '.openclaw/skills/composio-cli'));
    expect(yield* stale('v0.3.0')).toEqual(Option.none());

    yield* fs.makeDirectory(join(home, '.codex/skills'), { recursive: true });
    yield* fs.symlink(skill, join(home, '.codex/skills/composio-cli'));
    expect(yield* stale('v0.3.0')).toEqual(Option.some('codex'));
    expect(yield* stale('v0.2.0')).toEqual(Option.none());
  }).pipe(Effect.provide(Layer.mergeAll(BunFileSystem.layer, BunPath.layer)))
);

it.effect('concurrent session starts claim a day once', () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const cache = yield* fs.makeTempDirectoryScoped();
    const claim = (now: Date) =>
      claimDailySkillRefresh(now).pipe(
        Effect.provideService(
          ConfigProvider.ConfigProvider,
          ConfigProvider.fromEnvRecord({ COMPOSIO_CACHE_DIR: cache })
        )
      );
    const day = new Date('2026-12-09T08:00:00Z');
    const claims = yield* Effect.all(
      Array.from({ length: 8 }, () => claim(day)),
      {
        concurrency: 'unbounded',
      }
    );
    expect(claims.filter(Boolean)).toHaveLength(1);
    expect(yield* claim(new Date('2026-12-09T23:59:00Z'))).toBe(false);
    expect(yield* claim(new Date('2026-12-10T00:01:00Z'))).toBe(true);
    expect(yield* fs.readDirectory(join(cache, 'agent-hook-skill-refresh'))).toEqual([
      '2026-12-10',
    ]);
  }).pipe(Effect.provide(Layer.mergeAll(BunFileSystem.layer, BunPath.layer, NodeOs.Default)))
);
