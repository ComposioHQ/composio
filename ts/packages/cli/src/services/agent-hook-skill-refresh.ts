import * as FileSystem from 'effect/FileSystem';
import * as Path from 'effect/Path';
import { Effect, Option } from 'effect';
import { APP_VERSION } from 'src/constants';
import {
  DEFAULT_SKILL_NAME,
  resolveTargetSkillPath,
  SKILL_RELEASE_TAG_FILENAME,
  type SkillInstallTarget,
} from 'src/effects/install-skill';
import { resolveCacheDir } from 'src/effects/setup-cache-dir';
import { getDetachedCliSpawnArgs, spawnDetached } from './detached-process';
import { NodeOs } from './node-os';
import { NodeProcess } from './node-process';
import { resolveRunningCliReleaseTag } from './run-companion-modules';

const SKILL_REFRESH_CLAIMS_DIRNAME = 'agent-hook-skill-refresh';
const SKILL_TARGETS: ReadonlyArray<SkillInstallTarget> = ['claude', 'codex', 'openclaw'];

/**
 * The agent whose skill link to reinstall through, when the installed Composio skill came from
 * another CLI release than the running one. None when no skill is installed: the hook never
 * installs a skill the user did not ask for.
 *
 * `composio setup skill <agent>` deletes whatever sits at the agent's skill path, so only a
 * link that resolves to the shared copy under `~/.agents/skills` qualifies: a directory or a
 * link of the user's own there is never chosen. Every qualifying link points at that one copy,
 * so reinstalling through one agent refreshes all of them.
 */
export const staleSkillTarget = (runningReleaseTag: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const { homedir } = yield* NodeOs;
    const shared = path.join(homedir, '.agents', 'skills', DEFAULT_SKILL_NAME);
    const installed = yield* fs.readFileString(path.join(shared, SKILL_RELEASE_TAG_FILENAME)).pipe(
      Effect.map(tag => tag.trim()),
      Effect.option
    );
    if (!Option.exists(installed, tag => tag !== '' && tag !== runningReleaseTag))
      return Option.none<SkillInstallTarget>();
    const sharedReal = yield* fs.realPath(shared);
    const linked = yield* Effect.filter(SKILL_TARGETS, target => {
      const link = resolveTargetSkillPath({
        home: homedir,
        path,
        skillName: DEFAULT_SKILL_NAME,
        target,
      });
      return fs.readLink(link).pipe(
        Effect.andThen(fs.realPath(link)),
        Effect.map(real => real === sharedReal),
        Effect.orElseSucceed(() => false)
      );
    });
    return Option.fromUndefinedOr(linked[0]);
  }).pipe(Effect.orElseSucceed(() => Option.none<SkillInstallTarget>()));

/**
 * Claims today's refresh (UTC) for this machine. Creating the day's marker is exclusive, so of
 * several session starts racing, exactly one gets `true` and starts an installer: two installers
 * share `~/.agents/.tmp-skill-install` and the installed copy, and would break each other.
 */
export const claimDailySkillRefresh = (now: Date) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const directory = path.join(yield* Effect.orDie(resolveCacheDir), SKILL_REFRESH_CLAIMS_DIRNAME);
    const today = now.toISOString().slice(0, 10);
    yield* fs.makeDirectory(directory, { recursive: true });
    const claimed = yield* fs.writeFileString(path.join(directory, today), '', { flag: 'wx' }).pipe(
      Effect.as(true),
      Effect.orElseSucceed(() => false)
    );
    if (claimed) {
      const earlier = yield* fs.readDirectory(directory).pipe(Effect.orElseSucceed(() => []));
      yield* Effect.forEach(
        earlier.filter(name => name !== today),
        name => Effect.ignore(fs.remove(path.join(directory, name)))
      );
    }
    return claimed;
  }).pipe(Effect.orElseSucceed(() => false));

/**
 * The session start hook's skill refresh, at most once a day per machine. Today it reinstalls a
 * Composio skill left over from an earlier CLI release, in a detached `composio setup skill`
 * so the hook never waits on a download. Once skills are delivered apart from CLI releases,
 * this is where the hook asks for the current one.
 */
export const refreshAgentSkill = (params: { readonly now: Date }) =>
  Effect.gen(function* () {
    const { execPath } = yield* NodeProcess;
    const target = yield* staleSkillTarget(
      yield* resolveRunningCliReleaseTag(execPath, APP_VERSION)
    );
    if (Option.isNone(target) || !(yield* claimDailySkillRefresh(params.now))) return;
    const { command, args } = yield* getDetachedCliSpawnArgs(['setup', 'skill', target.value]);
    yield* spawnDetached(command, args);
  }).pipe(Effect.catchCause(() => Effect.void));
