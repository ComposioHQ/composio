import { expect, it } from '@voila.dev/effect-bun-test';
import * as BunFileSystem from '@effect/platform-bun/BunFileSystem';
import * as BunPath from '@effect/platform-bun/BunPath';
import { Effect, Layer, Option } from 'effect';
import * as FileSystem from 'effect/FileSystem';
import { join } from 'node:path';
import { staleSkillTarget } from 'src/services/agent-hook-skill-refresh';
import { defaultNodeOs, NodeOs } from 'src/services/node-os';

const withHome = (home: string) => Effect.provideService(NodeOs, defaultNodeOs({ homedir: home }));

it.effect('reinstalls only a linked skill from another CLI release', () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const home = yield* fs.makeTempDirectoryScoped();
    const skill = join(home, '.agents/skills/composio-cli');
    const stale = (tag: string) => staleSkillTarget(tag).pipe(withHome(home));

    expect(yield* stale('v0.3.0')).toEqual(Option.none());
    yield* fs.makeDirectory(skill, { recursive: true });
    yield* fs.writeFileString(join(skill, '.composio-release-tag'), 'v0.2.0\n');
    expect(yield* stale('v0.3.0')).toEqual(Option.none());

    yield* fs.makeDirectory(join(home, '.codex/skills'), { recursive: true });
    yield* fs.symlink(skill, join(home, '.codex/skills/composio-cli'));
    expect(yield* stale('v0.3.0')).toEqual(Option.some('codex'));
    expect(yield* stale('v0.2.0')).toEqual(Option.none());
  }).pipe(Effect.provide(Layer.mergeAll(BunFileSystem.layer, BunPath.layer)))
);
