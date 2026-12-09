import { Data, Effect, Equal, FileSystem, Option, Path, Schema } from 'effect';
import { ExpectedFailure } from 'src/effects/expected-failure';
import { JSONParse, JsonRecordSchema } from 'src/effects/json';
import { atomicWriteFileString } from 'src/utils/atomic-write';
import {
  type AgentHost,
  type BridgeHookHost,
  type GroupedHookHost,
  type HookHost,
  isBridgeHookHost,
  isGroupedHookHost,
} from './agent-host';
import bridgeSource from './agent-hook-bridge.js.txt' with { type: 'text' };
import { hookConfigFile } from './agent-hook-host';
import { NodeProcess } from './node-process';

const EVENTS = [
  { key: 'SessionStart', command: 'session-start', timeout: 8 },
  { key: 'UserPromptSubmit', command: 'user-prompt-submit', timeout: 5 },
] as const;
const GROK_EVENTS = [
  EVENTS[0],
  { key: 'PostCompact', command: 'session-start', timeout: 8 },
] as const;
const MANAGED_BRIDGE = '// Managed by Composio CLI\n';
const decodeRecord = Schema.decodeUnknownOption(JsonRecordSchema);
const decodeList = Schema.decodeUnknownOption(Schema.Array(Schema.Unknown));
const decodeGroup = Schema.decodeUnknownOption(
  Schema.StructWithRest(Schema.Struct({ hooks: Schema.Array(Schema.Unknown) }), [JsonRecordSchema])
);
const decodeCommand = Schema.decodeUnknownOption(
  Schema.Struct({ type: Schema.Literal('command'), command: Schema.String })
);
const decodeAntigravityGroup = Schema.decodeUnknownOption(
  Schema.StructWithRest(
    Schema.Struct({
      SessionStart: Schema.Array(Schema.Unknown),
      PreInvocation: Schema.Array(Schema.Unknown),
      enabled: Schema.optionalKey(Schema.Boolean),
    }),
    [JsonRecordSchema]
  )
);

class AgentHookConfigError extends Data.TaggedError('services/AgentHookConfigError')<{
  readonly file: string;
  readonly message: string;
  readonly cause?: unknown;
}> {
  get [ExpectedFailure]() {
    return true;
  }
}
const configError = (file: string, message: string, cause?: unknown) =>
  new AgentHookConfigError({
    file,
    message: `Composio did not change ${file}: ${message}. Fix the file, then rerun the command.`,
    cause,
  });

const isExecutable = (path: Path.Path, file: string) =>
  path.isAbsolute(file) &&
  /^composio(?:\.exe)?$/iu.test(path.basename(file)) &&
  !/["$`%\r\n]/u.test(file);

const ownsHook = (path: Path.Path, args: string) => (value: unknown) =>
  Option.exists(decodeCommand(value), ({ command }) => {
    if (!command.endsWith(args)) return false;
    const executable = command.slice(0, -args.length);
    if (executable === 'composio') return true;
    if (/^"[^"]+"$/u.test(executable)) return isExecutable(path, executable.slice(1, -1));
    const literalPath = path.sep === '\\' ? /^[\w./:\\-]+$/u : /^[\w./-]+$/u;
    return literalPath.test(executable) && isExecutable(path, executable);
  });

const sourceAt = (file: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    // lstat distinguishes a dangling link from an absent config.
    const info = yield* fs
      .lstat(file)
      .pipe(Effect.catchReason('PlatformError', 'NotFound', () => Effect.succeed(undefined)));
    if (info === undefined) return { target: file, raw: undefined, symlink: false };

    const symlink = info.type === 'SymbolicLink';
    const message = symlink
      ? 'its symbolic link target could not be resolved'
      : 'it could not be read';
    const target = yield* fs
      .realPath(file)
      .pipe(Effect.mapError(cause => configError(file, message, cause)));
    const resolved = symlink ? yield* fs.stat(target) : info;
    if (resolved.type !== 'File') return yield* configError(file, 'it is not a regular file');
    return { target, raw: yield* fs.readFileString(target), symlink };
  }).pipe(
    Effect.catchTag('PlatformError', cause =>
      Effect.fail(configError(file, 'it could not be read', cause))
    )
  );

type ConfigSource = Effect.Success<ReturnType<typeof sourceAt>>;

const readSettings = (file: string, source: ConfigSource) =>
  JSONParse(source.raw?.trim() ? source.raw : '{}').pipe(
    Effect.mapError(cause => configError(file, 'it is not a JSON object', cause))
  );

const writeConfig = (file: string, source: ConfigSource, contents: string | undefined) =>
  Effect.gen(function* () {
    if (!Equal.equals(yield* sourceAt(file), source))
      return yield* configError(file, 'it changed during setup');
    const fs = yield* FileSystem.FileSystem;
    if (contents === undefined) return yield* fs.remove(file);
    const path = yield* Path.Path;
    yield* fs.makeDirectory(path.dirname(source.target), { recursive: true });
    yield* atomicWriteFileString({ fs, target: source.target, contents, preserveMode: true });
  }).pipe(
    Effect.catchTag('PlatformError', cause =>
      Effect.fail(configError(file, 'it could not be written', cause))
    )
  );

const hookArgs = (host: HookHost, command: string) => ` internal hook ${command} --host ${host}`;
const shellExecutable = (executable: string) =>
  executable === 'composio' ? executable : `"${executable}"`;
type RegistrationMode = 'install' | 'uninstall';

const loadGroupedHooks = (host: GroupedHookHost) =>
  Effect.gen(function* () {
    const path = yield* Path.Path;
    const file = yield* hookConfigFile(host);
    const source = yield* sourceAt(file);
    const settings = yield* readSettings(file, source);
    const hooks = yield* Effect.fromOption(
      decodeRecord(settings.hooks === undefined ? {} : settings.hooks),
      () => configError(file, 'its `hooks` setting is not an object')
    );
    const events = yield* Effect.forEach(host === 'grok' ? GROK_EVENTS : EVENTS, event =>
      Effect.fromOption(decodeList(hooks[event.key] === undefined ? [] : hooks[event.key]), () =>
        configError(file, `its \`hooks.${event.key}\` setting is not a list`)
      ).pipe(
        Effect.map(groups => ({
          ...event,
          groups,
          args: hookArgs(host, event.command),
        }))
      )
    );
    return { path, file, source, settings, hooks, events };
  });

const startMatchers: Readonly<Record<GroupedHookHost, string | undefined>> = {
  claude: 'startup|resume|clear|compact|fork',
  codex: 'startup|resume|clear|compact',
  grok: undefined,
};

const updateGroupedHooks = (host: GroupedHookHost, mode: RegistrationMode, executable: string) =>
  Effect.gen(function* () {
    const { path, file, source, settings, hooks: before, events } = yield* loadGroupedHooks(host);
    const registered = mode === 'install';
    const hooks = { ...before };

    for (const { key, groups, args, timeout } of events) {
      const owns = ownsHook(path, args);
      const matcher = key === 'SessionStart' ? startMatchers[host] : undefined;
      const desired = {
        ...(matcher === undefined ? {} : { matcher }),
        hooks: [{ type: 'command', command: shellExecutable(executable) + args, timeout }],
      };
      const managed = groups.filter(group =>
        Option.exists(decodeGroup(group), group => group.hooks.some(owns))
      );
      if (managed.length === 0 && !registered) continue;
      if (registered && managed.length === 1 && Equal.equals(managed[0], desired)) continue;
      const next = groups.flatMap(group => {
        const decoded = Option.getOrUndefined(decodeGroup(group));
        if (decoded === undefined) return [group];
        const remaining = decoded.hooks.filter(hook => !owns(hook));
        if (remaining.length === decoded.hooks.length) return [group];
        return remaining.length ? [{ ...decoded, hooks: remaining }] : [];
      });
      if (registered) next.push(desired);
      if (next.length) hooks[key] = next;
      else delete hooks[key];
    }

    const changed = !Equal.equals(hooks, before);
    if (!changed) return { host, file, changed, registered };
    const { hooks: _previousHooks, ...otherSettings } = settings;
    const next = Object.keys(hooks).length ? { ...settings, hooks } : otherSettings;
    yield* writeConfig(file, source, `${JSON.stringify(next, null, 2)}\n`);
    return { host, file, changed, registered };
  });

function ownsAntigravityGroup(
  path: Path.Path,
  group: NonNullable<ReturnType<typeof existingAntigravityGroup>>
) {
  const [session, prompt] = [group.SessionStart, group.PreInvocation];
  return (
    Object.keys(group).every(
      key => key === 'SessionStart' || key === 'PreInvocation' || key === 'enabled'
    ) &&
    session.length === 1 &&
    ownsHook(path, hookArgs('antigravity', EVENTS[0].command))(session[0]) &&
    prompt.length === 1 &&
    ownsHook(path, hookArgs('antigravity', EVENTS[1].command))(prompt[0])
  );
}

const existingAntigravityGroup = (value: unknown) =>
  Option.getOrUndefined(decodeAntigravityGroup(value));

const updateAntigravityHooks = (host: 'antigravity', mode: RegistrationMode, executable: string) =>
  Effect.gen(function* () {
    const file = yield* hookConfigFile(host);
    const source = yield* sourceAt(file);
    const settings = yield* readSettings(file, source);
    const path = yield* Path.Path;
    const handler = (event: (typeof EVENTS)[number]) => ({
      type: 'command',
      command: shellExecutable(executable) + hookArgs(host, event.command),
      timeout: event.timeout,
    });
    const groupName = 'composio-cli';
    const { [groupName]: existing, ...rest } = settings;
    const group = existingAntigravityGroup(existing);
    if (existing !== undefined && (!group || !ownsAntigravityGroup(path, group)))
      return yield* configError(file, 'its `composio-cli` hook group contains custom settings');
    const desired = {
      ...group,
      SessionStart: [handler(EVENTS[0])],
      PreInvocation: [handler(EVENTS[1])],
    };
    const registered = mode === 'install';
    const changed = registered ? !Equal.equals(existing, desired) : existing !== undefined;
    if (changed) {
      const next = registered ? { ...rest, [groupName]: desired } : rest;
      yield* writeConfig(file, source, `${JSON.stringify(next, null, 2)}\n`);
    }
    return { host, file, changed, registered };
  });

/**
 * Writes or removes the generated extension. A symbolic link is followed like any other config
 * file: the contents it points to decide whether Composio owns it, an install rewrites the
 * target, and an uninstall removes only the link.
 */
const updateBridge = (host: BridgeHookHost, mode: RegistrationMode, executable: string) =>
  Effect.gen(function* () {
    const file = yield* hookConfigFile(host);
    const source = yield* sourceAt(file);
    if (source.raw !== undefined && !source.raw.startsWith(MANAGED_BRIDGE))
      return yield* configError(file, 'it is not a Composio-managed extension');
    const registered = mode === 'install';
    const entry = host === 'pi' ? 'piExtension' : 'openCodePlugin';
    const contents = registered
      ? `${MANAGED_BRIDGE}const executable = ${JSON.stringify(executable)};\nconst host = ${JSON.stringify(host)};\n${bridgeSource}\nexport default ${entry};\n`
      : undefined;
    const changed = source.raw !== contents;
    if (changed) yield* writeConfig(file, source, contents);
    return { host, file, changed, registered };
  });

export const updateHookRegistration = (host: HookHost, mode: RegistrationMode) =>
  Effect.gen(function* () {
    const path = yield* Path.Path;
    const { execPath } = yield* NodeProcess;
    const executable = isExecutable(path, execPath) ? execPath : 'composio';
    if (isBridgeHookHost(host)) return yield* updateBridge(host, mode, executable);
    if (isGroupedHookHost(host)) return yield* updateGroupedHooks(host, mode, executable);
    return yield* updateAntigravityHooks(host, mode, executable);
  });

export const hasRegisteredAgentHooks = (host: AgentHost) =>
  loadGroupedHooks(host).pipe(
    Effect.map(({ path, events }) =>
      events.every(({ groups, args }) => {
        const owns = ownsHook(path, args);
        return groups.some(group =>
          Option.exists(decodeGroup(group), ({ hooks }) => hooks.some(owns))
        );
      })
    ),
    Effect.orElseSucceed(() => false)
  );
