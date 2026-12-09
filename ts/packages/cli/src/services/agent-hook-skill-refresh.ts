import * as FileSystem from 'effect/FileSystem';
import * as Path from 'effect/Path';
import { Duration, Effect, Option, Schema } from 'effect';
import { APP_VERSION } from 'src/constants';
import {
  DEFAULT_SKILL_NAME,
  resolveTargetSkillPath,
  SKILL_RELEASE_TAG_FILENAME,
  type SkillInstallTarget,
} from 'src/effects/install-skill';
import { resolveCacheDir } from 'src/effects/setup-cache-dir';
import { atomicWriteFileString } from 'src/utils/atomic-write';
import { getDetachedCliSpawnArgs, spawnDetached } from './detached-process';
import { NodeOs } from './node-os';
import { NodeProcess } from './node-process';
import { resolveRunningCliReleaseTag } from './run-companion-modules';

const SKILL_REFRESH_ATTEMPT_FILENAME = 'agent-hook-skill-refresh.attempt';
const SKILL_REFRESH_INTERVAL_MS = Duration.toMillis(Duration.hours(24));
const SKILL_TARGETS: ReadonlyArray<SkillInstallTarget> = ['claude', 'codex', 'openclaw'];

const decodeAttemptTime = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Int));

/**
 * The agent whose skill link to reinstall through, when the installed Composio skill came from
 * another CLI release than the running one. None when no skill is installed: the hook never
 * installs a skill the user did not ask for. Every link points at the one copy under
 * `~/.agents/skills`, so reinstalling through one agent refreshes all of them.
 */
export const staleSkillTarget = (runningReleaseTag: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const { homedir } = yield* NodeOs;
    const installed = yield* fs
      .readFileString(
        path.join(homedir, '.agents', 'skills', DEFAULT_SKILL_NAME, SKILL_RELEASE_TAG_FILENAME)
      )
      .pipe(
        Effect.map(tag => tag.trim()),
        Effect.option
      );
    if (!Option.exists(installed, tag => tag !== '' && tag !== runningReleaseTag))
      return Option.none<SkillInstallTarget>();
    const linked = yield* Effect.filter(SKILL_TARGETS, target =>
      fs
        .exists(
          resolveTargetSkillPath({ home: homedir, path, skillName: DEFAULT_SKILL_NAME, target })
        )
        .pipe(Effect.orElseSucceed(() => false))
    );
    return Option.fromUndefinedOr(linked[0]);
  });

/**
 * The session start hook's skill refresh, at most one attempt a day. Today it reinstalls a
 * Composio skill left over from an earlier CLI release, in a detached `composio setup skill`
 * so the hook never waits on a download. Once skills are delivered apart from CLI releases,
 * this is where the hook asks for the current one.
 */
export const refreshAgentSkill = (params: { readonly now: Date }) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const cacheDir = yield* Effect.orDie(resolveCacheDir);
    const attemptFile = path.join(cacheDir, SKILL_REFRESH_ATTEMPT_FILENAME);
    const now = params.now.getTime();
    const lastAttempt = yield* fs
      .readFileString(attemptFile)
      .pipe(Effect.option, Effect.map(Option.flatMap(decodeAttemptTime)));
    if (Option.exists(lastAttempt, time => now - time < SKILL_REFRESH_INTERVAL_MS)) return;

    const { execPath } = yield* NodeProcess;
    const target = yield* staleSkillTarget(
      yield* resolveRunningCliReleaseTag(execPath, APP_VERSION)
    );
    if (Option.isNone(target)) return;

    yield* fs.makeDirectory(cacheDir, { recursive: true });
    yield* atomicWriteFileString({ fs, target: attemptFile, contents: JSON.stringify(now) });
    const { command, args } = yield* getDetachedCliSpawnArgs(['setup', 'skill', target.value]);
    yield* spawnDetached(command, args);
  }).pipe(Effect.catchCause(() => Effect.void));
