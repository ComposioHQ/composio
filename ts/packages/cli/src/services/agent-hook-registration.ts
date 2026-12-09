import * as FileSystem from 'effect/FileSystem';
import * as Path from 'effect/Path';
import { Data, Effect, Option, Predicate, Schema } from 'effect';
import { ExpectedFailure } from 'src/effects/expected-failure';
import type { AgentHost } from './agent-host';
import { hostConfigDirectory } from './agent-host-env';
import type { AgentHookEvent } from './agent-hooks';
import { NodeOs } from './node-os';
import { NodeProcess } from './node-process';

/**
 * Registers the CLI's agent hooks (`composio internal hook …`) in each host's user-level hook
 * configuration, and removes them:
 *
 * - Claude Code: `hooks` in `settings.json` under its config directory (`CLAUDE_CONFIG_DIR`, by
 *   default `~/.claude`).
 * - Codex: `hooks` in `hooks.json` under its home (`CODEX_HOME`, by default `~/.codex`).
 *
 * Both use the same shape: `{ "hooks": { "<Event>": [{ "matcher"?, "hooks": [{ "type":
 * "command", "command", "timeout" }] }] } }`. A hook is Composio's when its command runs
 * `composio internal hook <event>`; the hosts validate these files, so no marker field is
 * added. Every other key, group, and hook is kept as it was, in its place. Registering twice
 * changes nothing; so does removing hooks that are not there.
 */

export const AGENT_HOOK_EVENTS: ReadonlyArray<AgentHookEvent> = [
  'SessionStart',
  'UserPromptSubmit',
];

const HOOK_SUBCOMMANDS: Readonly<Record<AgentHookEvent, string>> = {
  SessionStart: 'session-start',
  UserPromptSubmit: 'user-prompt-submit',
};

/** The SessionStart sources each host's plugin hook ran for. */
const SESSION_START_MATCHERS: Readonly<Record<AgentHost, string>> = {
  claude: 'startup|resume|clear|compact|fork',
  codex: 'startup|resume|clear|compact',
};

/** Seconds the host gives each hook, as the plugins declared them. */
const HOOK_TIMEOUTS: Readonly<Record<AgentHookEvent, number>> = {
  SessionStart: 8,
  UserPromptSubmit: 5,
};

const HOOK_CONFIG_FILES: Readonly<Record<AgentHost, string>> = {
  claude: 'settings.json',
  codex: 'hooks.json',
};

/** A command that runs one of Composio's hooks, however the executable is spelled. */
const MANAGED_HOOK_COMMAND =
  /composio(?:\.exe)?["']?\s+internal\s+hook\s+(?:session-start|user-prompt-submit)(?:\s|$)/iu;

export class AgentHookConfigError extends Data.TaggedError('services/AgentHookConfigError')<{
  readonly message: string;
  readonly file: string;
  readonly cause?: unknown;
}> {
  get [ExpectedFailure]() {
    return true;
  }
}

type JsonObject = Record<string, unknown>;

const isJsonObject = (value: unknown): value is JsonObject =>
  Predicate.isObject(value) && !Array.isArray(value);

export const isManagedHook = (hook: unknown): boolean =>
  isJsonObject(hook) && typeof hook.command === 'string' && MANAGED_HOOK_COMMAND.test(hook.command);

/**
 * How a hook command names the CLI: the absolute path of the running `composio` executable, in
 * double quotes as the plugins quoted their scripts, so the hook runs even when the host's
 * `PATH` lacks it (a host started from a desktop launcher); else `composio` from `PATH` (an npm
 * or source install, which runs under a runtime). A path a shell would expand is not used.
 */
export const resolveHookExecutable = Effect.gen(function* () {
  const path = yield* Path.Path;
  const { execPath } = yield* NodeProcess;
  const name = path
    .basename(execPath)
    .toLowerCase()
    .replace(/\.exe$/u, '');
  if (name !== 'composio' || !path.isAbsolute(execPath) || /["$`%\r\n]/u.test(execPath)) {
    return 'composio';
  }
  return `"${execPath}"`;
});

export const hookCommand = (executable: string, event: AgentHookEvent, host: AgentHost): string =>
  `${executable} internal hook ${HOOK_SUBCOMMANDS[event]} --host ${host}`;

/** The group Composio registers for `event`. */
export const managedHookGroup = (
  executable: string,
  event: AgentHookEvent,
  host: AgentHost
): JsonObject => ({
  ...(event === 'SessionStart' ? { matcher: SESSION_START_MATCHERS[host] } : {}),
  hooks: [
    {
      type: 'command',
      command: hookCommand(executable, event, host),
      timeout: HOOK_TIMEOUTS[event],
    },
  ],
});

const sameJson = (left: unknown, right: unknown): boolean =>
  JSON.stringify(left) === JSON.stringify(right);

/**
 * `groups` without Composio's hooks. A group left with no hook by the removal is dropped; one
 * that keeps other hooks stays, with only those.
 */
const withoutManagedHooks = (groups: ReadonlyArray<unknown>): ReadonlyArray<unknown> =>
  groups.flatMap(group => {
    if (!isJsonObject(group) || !Array.isArray(group.hooks)) return [group];
    const hooks = group.hooks.filter(hook => !isManagedHook(hook));
    if (hooks.length === group.hooks.length) return [group];
    return hooks.length === 0 ? [] : [{ ...group, hooks }];
  });

const hasManagedHook = (group: unknown): boolean =>
  isJsonObject(group) && Array.isArray(group.hooks) && group.hooks.some(isManagedHook);

export type HookRegistrationMode = 'install' | 'uninstall';

/**
 * The configuration `settings` becomes once Composio's hooks are registered (`install`) or
 * removed (`uninstall`). Fails, changing nothing, when `hooks` or one of its events is not the
 * shape the hosts define.
 */
export const applyHookRegistration = (params: {
  readonly settings: JsonObject;
  readonly host: AgentHost;
  readonly executable: string;
  readonly mode: HookRegistrationMode;
}): Effect.Effect<JsonObject, string> =>
  Effect.gen(function* () {
    const current = params.settings.hooks;
    if (current !== undefined && !isJsonObject(current)) {
      return yield* Effect.fail('its `hooks` setting is not an object');
    }
    const hooks: JsonObject = { ...current };
    for (const event of AGENT_HOOK_EVENTS) {
      const groups = hooks[event];
      if (groups !== undefined && !Array.isArray(groups)) {
        return yield* Effect.fail(`its \`hooks.${event}\` setting is not a list`);
      }
      const existing: ReadonlyArray<unknown> = groups ?? [];
      const desired = managedHookGroup(params.executable, event, params.host);
      const managed = existing.filter(hasManagedHook);
      if (params.mode === 'install' && managed.length === 1 && sameJson(managed[0], desired)) {
        continue;
      }
      if (params.mode === 'uninstall' && managed.length === 0) continue;
      const next = [
        ...withoutManagedHooks(existing),
        ...(params.mode === 'install' ? [desired] : []),
      ];
      if (next.length === 0) delete hooks[event];
      else hooks[event] = next;
    }
    if (sameJson(hooks, current ?? {})) return params.settings;
    if (Object.keys(hooks).length === 0) {
      return Object.fromEntries(Object.entries(params.settings).filter(([key]) => key !== 'hooks'));
    }
    return { ...params.settings, hooks };
  });

export interface HookRegistrationResult {
  readonly host: AgentHost;
  readonly file: string;
  /** Whether the file was written. */
  readonly changed: boolean;
  /** Whether every Composio hook is registered, as the CLI would register it, after the run. */
  readonly registered: boolean;
}

/** Where `host` reads its user-level hooks. */
export const hookConfigFile = (host: AgentHost) =>
  Effect.gen(function* () {
    const path = yield* Path.Path;
    return path.join(yield* hostConfigDirectory(host), HOOK_CONFIG_FILES[host]);
  });

const decodeJson = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Unknown));

const configError = (file: string, message: string, cause?: unknown) =>
  new AgentHookConfigError({
    file,
    message: `Composio did not change ${file}: ${message}. Fix the file, then rerun the command.`,
    ...(cause === undefined ? {} : { cause }),
  });

/** The JSON object in `file`; none when the file does not exist. */
const readConfig = (file: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    if (!(yield* fs.exists(file))) return Option.none<JsonObject>();
    const raw = yield* fs.readFileString(file);
    if (raw.trim() === '') return Option.some<JsonObject>({});
    const parsed = Option.getOrUndefined(decodeJson(raw));
    if (!isJsonObject(parsed)) {
      return yield* configError(file, 'it is not a JSON object');
    }
    return Option.some(parsed);
  }).pipe(
    Effect.catchTag('PlatformError', cause =>
      Effect.fail(configError(file, 'it could not be read', cause))
    )
  );

/**
 * Writes `settings` to `file` through a sibling file renamed over it, so the host never reads
 * half a configuration. A symbolic link (a dotfiles checkout) is written through, not replaced,
 * and an existing file keeps its permissions.
 */
const writeConfig = (file: string, settings: JsonObject) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const target = (yield* fs.exists(file)) ? yield* fs.realPath(file) : file;
    const mode = Option.getOrUndefined(
      Option.map(yield* Effect.option(fs.stat(target)), info => info.mode & 0o777)
    );
    yield* fs.makeDirectory(path.dirname(target), { recursive: true });
    const staging = `${target}.composio-${crypto.randomUUID()}.tmp`;
    yield* fs
      .writeFileString(
        staging,
        `${JSON.stringify(settings, null, 2)}\n`,
        mode === undefined ? undefined : { mode }
      )
      .pipe(
        Effect.andThen(fs.rename(staging, target)),
        Effect.tapError(() => Effect.ignore(fs.remove(staging, { force: true })))
      );
  }).pipe(
    Effect.catchTag('PlatformError', cause =>
      Effect.fail(configError(file, 'it could not be written', cause))
    )
  );

/**
 * Registers (`install`) or removes (`uninstall`) Composio's hooks for `host`, writing the file
 * only when that changes it.
 */
export const updateHookRegistration = (host: AgentHost, mode: HookRegistrationMode) =>
  Effect.gen(function* () {
    const file = yield* hookConfigFile(host);
    const executable = yield* resolveHookExecutable;
    const current = yield* readConfig(file);
    if (Option.isNone(current) && mode === 'uninstall') {
      return { host, file, changed: false, registered: false } satisfies HookRegistrationResult;
    }
    const settings = Option.getOrElse(current, (): JsonObject => ({}));
    const next = yield* applyHookRegistration({ settings, host, executable, mode }).pipe(
      Effect.mapError(message => configError(file, message))
    );
    const changed = Option.isNone(current) || !sameJson(settings, next);
    if (changed) yield* writeConfig(file, next);
    return {
      host,
      file,
      changed,
      registered: mode === 'install',
    } satisfies HookRegistrationResult;
  });

/** Whether `host` has every Composio hook registered as this CLI registers them. Never fails. */
export const isHookRegistrationCurrent = (
  host: AgentHost
): Effect.Effect<boolean, never, FileSystem.FileSystem | Path.Path | NodeOs | NodeProcess> =>
  Effect.gen(function* () {
    const file = yield* hookConfigFile(host);
    const current = yield* readConfig(file);
    if (Option.isNone(current)) return false;
    const executable = yield* resolveHookExecutable;
    const next = yield* applyHookRegistration({
      settings: current.value,
      host,
      executable,
      mode: 'install',
    });
    return sameJson(current.value, next);
  }).pipe(Effect.orElseSucceed(() => false));
