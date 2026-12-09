import * as FileSystem from 'effect/FileSystem';
import * as Path from 'effect/Path';
import { Data, Effect, Equal, Option, Schema } from 'effect';
import { ExpectedFailure } from 'src/effects/expected-failure';
import { JsonRecordSchema } from 'src/effects/json';
import { atomicWriteFileString } from 'src/utils/atomic-write';
import type { AgentHost } from './agent-host';
import { hostConfigDirectory } from './agent-host-env';
import type { AgentHookEvent } from './agent-hooks';
import { NodeProcess } from './node-process';

const HOOK_SUBCOMMANDS: Readonly<Record<AgentHookEvent, string>> = {
  SessionStart: 'session-start',
  UserPromptSubmit: 'user-prompt-submit',
};

const AGENT_HOOK_EVENTS: ReadonlyArray<AgentHookEvent> = ['SessionStart', 'UserPromptSubmit'];

const SESSION_START_MATCHERS: Readonly<Record<AgentHost, string>> = {
  claude: 'startup|resume|clear|compact|fork',
  codex: 'startup|resume|clear|compact',
};

const HOOK_TIMEOUTS: Readonly<Record<AgentHookEvent, number>> = {
  SessionStart: 8,
  UserPromptSubmit: 5,
};

const HOOK_CONFIG_FILES: Readonly<Record<AgentHost, string>> = {
  claude: 'settings.json',
  codex: 'hooks.json',
};

export class AgentHookConfigError extends Data.TaggedError('services/AgentHookConfigError')<{
  readonly message: string;
  readonly file: string;
  readonly cause?: unknown;
}> {
  get [ExpectedFailure]() {
    return true;
  }
}

type JsonObject = typeof JsonRecordSchema.Type;

const decodeConfigJson = Schema.decodeUnknownEffect(Schema.fromJsonString(JsonRecordSchema));
const decodeRecord = Schema.decodeUnknownOption(JsonRecordSchema);
const decodeHookList = Schema.decodeUnknownOption(Schema.Array(Schema.Unknown));
const decodeCommandHook = Schema.decodeUnknownOption(
  Schema.Struct({ type: Schema.Literal('command'), command: Schema.String })
);

const isComposioExecutable = (path: Path.Path, file: string): boolean =>
  path.isAbsolute(file) &&
  path
    .basename(file)
    .toLowerCase()
    .replace(/\.exe$/u, '') === 'composio' &&
  !/["$`%\r\n]/u.test(file);

/** A desktop launcher may start the host without the CLI on PATH. */
const resolveHookExecutable = Effect.gen(function* () {
  const path = yield* Path.Path;
  const { execPath } = yield* NodeProcess;
  return isComposioExecutable(path, execPath) ? `"${execPath}"` : 'composio';
});

const hookCommand = (executable: string, event: AgentHookEvent, host: AgentHost): string =>
  `${executable} internal hook ${HOOK_SUBCOMMANDS[event]} --host ${host}`;

// Host settings have no ownership marker. Recognize only the CLI invocation shape.
const ownsHook = (path: Path.Path, event: AgentHookEvent, host: AgentHost) => (entry: unknown) => {
  const hook = decodeCommandHook(entry);
  const args = hookCommand('', event, host);
  if (Option.isNone(hook) || !hook.value.command.endsWith(args)) return false;

  const executable = hook.value.command.slice(0, -args.length);
  if (executable === 'composio') return true;
  if (executable.startsWith('"') && executable.endsWith('"')) {
    return isComposioExecutable(path, executable.slice(1, -1));
  }
  // An older unquoted absolute path can be recognized as one literal executable token.
  const literalPath = path.sep === '\\' ? /^[\w./:\\-]+$/u : /^[\w./-]+$/u;
  return literalPath.test(executable) && isComposioExecutable(path, executable);
};

const managedHookGroup = (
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

const readHooks = (settings: JsonObject) =>
  settings.hooks === undefined
    ? Effect.succeed<JsonObject>({})
    : Effect.fromOption(decodeRecord(settings.hooks), () => 'its `hooks` setting is not an object');

const readEventGroups = (hooks: JsonObject, event: AgentHookEvent) =>
  hooks[event] === undefined
    ? Effect.succeed<ReadonlyArray<unknown>>([])
    : Effect.fromOption(
        decodeHookList(hooks[event]),
        () => `its \`hooks.${event}\` setting is not a list`
      );

const decodeHookGroup = (group: unknown) =>
  Option.flatMap(decodeRecord(group), record =>
    Option.map(decodeHookList(record.hooks), hooks => ({ record, hooks }))
  );

type HookRegistrationMode = 'install' | 'uninstall';

const reconcileGroups = (
  groups: ReadonlyArray<unknown>,
  desired: JsonObject,
  owns: (entry: unknown) => boolean,
  mode: HookRegistrationMode
): ReadonlyArray<unknown> => {
  let managedCount = 0;
  let hasDesired = false;
  const retained = groups.flatMap(group => {
    const parsed = decodeHookGroup(group);
    if (Option.isNone(parsed)) return [group];
    const { record, hooks } = parsed.value;
    const remaining = hooks.filter(hook => !owns(hook));
    if (remaining.length === hooks.length) return [group];
    managedCount++;
    hasDesired ||= Equal.equals(record, desired);
    return remaining.length === 0 ? [] : [{ ...record, hooks: remaining }];
  });
  if (mode === 'uninstall') return managedCount === 0 ? groups : retained;
  return managedCount === 1 && hasDesired ? groups : [...retained, desired];
};

const applyHookRegistration = (params: {
  readonly path: Path.Path;
  readonly settings: JsonObject;
  readonly host: AgentHost;
  readonly executable: string;
  readonly mode: HookRegistrationMode;
}): Effect.Effect<JsonObject, string> =>
  Effect.gen(function* () {
    const hooks = { ...(yield* readHooks(params.settings)) };
    let changed = false;
    for (const event of AGENT_HOOK_EVENTS) {
      const existing = yield* readEventGroups(hooks, event);
      const desired = managedHookGroup(params.executable, event, params.host);
      const next = reconcileGroups(
        existing,
        desired,
        ownsHook(params.path, event, params.host),
        params.mode
      );
      if (next === existing) continue;
      changed = true;
      if (next.length === 0) delete hooks[event];
      else hooks[event] = next;
    }
    if (!changed) return params.settings;
    if (Object.keys(hooks).length === 0) {
      return Object.fromEntries(Object.entries(params.settings).filter(([key]) => key !== 'hooks'));
    }
    return { ...params.settings, hooks };
  });

interface HookRegistrationResult {
  readonly host: AgentHost;
  readonly file: string;
  readonly changed: boolean;
  readonly registered: boolean;
}

const hookConfigFile = (host: AgentHost) =>
  Effect.gen(function* () {
    const path = yield* Path.Path;
    return path.join(yield* hostConfigDirectory(host), HOOK_CONFIG_FILES[host]);
  });

const configError = (file: string, message: string, cause?: unknown) =>
  new AgentHookConfigError({
    file,
    message: `Composio did not change ${file}: ${message}. Fix the file, then rerun the command.`,
    ...(cause === undefined ? {} : { cause }),
  });

const readConfigSource = (file: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const info = yield* fs.lstat(file).pipe(
      Effect.map(Option.some),
      Effect.catchReason('PlatformError', 'NotFound', () => Effect.succeed(Option.none()))
    );
    if (Option.isNone(info)) return { target: file, raw: undefined };

    // lstat sees dangling links, so a failed realPath protects them from replacement.
    const target = yield* fs
      .realPath(file)
      .pipe(
        Effect.mapError(cause =>
          configError(
            file,
            info.value.type === 'SymbolicLink'
              ? 'its symbolic link target could not be resolved'
              : 'it could not be read',
            cause
          )
        )
      );
    return { target, raw: yield* fs.readFileString(target) };
  }).pipe(
    Effect.catchTag('PlatformError', cause =>
      Effect.fail(configError(file, 'it could not be read', cause))
    )
  );

const decodeSettings = (file: string, raw: string | undefined) =>
  raw === undefined || raw.trim() === ''
    ? Effect.succeed<JsonObject>({})
    : decodeConfigJson(raw).pipe(
        Effect.mapError(cause => configError(file, 'it is not a JSON object', cause))
      );

export const updateHookRegistration = (host: AgentHost, mode: HookRegistrationMode) =>
  Effect.gen(function* () {
    const file = yield* hookConfigFile(host);
    const source = yield* readConfigSource(file);
    const settings = yield* decodeSettings(file, source.raw);
    const path = yield* Path.Path;
    const executable = yield* resolveHookExecutable;
    const next = yield* applyHookRegistration({ path, settings, host, executable, mode }).pipe(
      Effect.mapError(message => configError(file, message))
    );
    const changed = settings !== next;
    if (changed) {
      const fs = yield* FileSystem.FileSystem;
      const current = yield* readConfigSource(file);
      if (source.raw !== current.raw || source.target !== current.target) {
        return yield* configError(file, 'it changed during setup');
      }
      yield* fs.makeDirectory(path.dirname(source.target), { recursive: true }).pipe(
        Effect.andThen(
          atomicWriteFileString({
            fs,
            target: source.target,
            contents: `${JSON.stringify(next, null, 2)}\n`,
            preserveMode: true,
          })
        ),
        Effect.mapError(cause => configError(file, 'it could not be written', cause))
      );
    }
    return { host, file, changed, registered: mode === 'install' } satisfies HookRegistrationResult;
  });

/** Whether `host` has CLI commands registered for both supported events. */
export const hasRegisteredAgentHooks = (host: AgentHost) =>
  Effect.gen(function* () {
    const file = yield* hookConfigFile(host);
    const path = yield* Path.Path;
    const { raw } = yield* readConfigSource(file);
    const settings = yield* decodeSettings(file, raw);
    const hooks = yield* readHooks(settings);

    for (const event of AGENT_HOOK_EVENTS) {
      const owns = ownsHook(path, event, host);
      const groups = yield* readEventGroups(hooks, event);
      if (
        !groups.some(group =>
          Option.exists(decodeHookGroup(group), parsed => parsed.hooks.some(owns))
        )
      ) {
        return false;
      }
    }
    return true;
  }).pipe(Effect.orElseSucceed(() => false));
