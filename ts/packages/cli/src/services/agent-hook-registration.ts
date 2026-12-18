import { Data, Effect, Equal, FileSystem, Option, Path, Schema } from 'effect';
import { ExpectedFailure } from 'src/effects/expected-failure';
import { JSONParse, JsonRecordSchema } from 'src/effects/json';
import { atomicWriteFileString } from 'src/utils/atomic-write';
import { HOOK_HOST_PROFILES, type HookHost } from './agent-host';
import { hostConfigDirectory } from './agent-host-env';
import { NodeProcess } from './node-process';

const EVENTS = [
  { key: 'SessionStart', command: 'session-start', timeout: 8 },
  { key: 'UserPromptSubmit', command: 'user-prompt-submit', timeout: 5 },
] as const;

const decodeRecord = Schema.decodeUnknownOption(JsonRecordSchema);
const decodeList = Schema.decodeUnknownOption(Schema.Array(Schema.Unknown));
const decodeGroup = Schema.decodeUnknownOption(
  Schema.StructWithRest(Schema.Struct({ hooks: Schema.Array(Schema.Unknown) }), [JsonRecordSchema])
);
const decodeCommand = Schema.decodeUnknownOption(
  Schema.Struct({ type: Schema.Literal('command'), command: Schema.String })
);

class AgentHookConfigError extends Data.TaggedError('services/AgentHookConfigError')<{
  readonly file: string;
  /** What is wrong with the file, without advice. */
  readonly reason: string;
  readonly message: string;
  readonly cause?: unknown;
}> {
  get [ExpectedFailure]() {
    return true;
  }
}

const configError = (file: string, reason: string, cause?: unknown) =>
  new AgentHookConfigError({
    file,
    reason,
    message: `Composio did not change ${file}: ${reason}. Fix the file, then rerun the command.`,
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

const writeConfig = (file: string, source: ConfigSource, contents: string) =>
  Effect.gen(function* () {
    if (!Equal.equals(yield* sourceAt(file), source))
      return yield* configError(file, 'it changed during setup');

    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;

    yield* fs.makeDirectory(path.dirname(source.target), { recursive: true });
    yield* atomicWriteFileString({ fs, target: source.target, contents, preserveMode: true });
  }).pipe(
    Effect.catchTag('PlatformError', cause =>
      Effect.fail(configError(file, 'it could not be written', cause))
    )
  );

const hookArgs = (host: HookHost, command: string) => ` internal hook ${command} --host ${host}`;

export type AgentHookEvent = (typeof EVENTS)[number]['key'];

/** The events Composio registers on `host`, each with a test for the command it registers. */
export const composioHookCommands = (path: Path.Path, host: HookHost) =>
  EVENTS.map(({ key, command }) => {
    const owns = ownsHook(path, hookArgs(host, command));

    return { event: key, owns: (value: string) => owns({ type: 'command', command: value }) };
  });

/** The executable `composio setup hooks` registers when the CLI runs from `execPath`. */
export const hookExecutable = (path: Path.Path, execPath: string) =>
  isExecutable(path, execPath) ? execPath : 'composio';

const shellExecutable = (executable: string) =>
  executable === 'composio' ? executable : `"${executable}"`;

type RegistrationMode = 'install' | 'uninstall';

const hookConfigFile = (host: HookHost) =>
  Effect.gen(function* () {
    const path = yield* Path.Path;

    return path.join(yield* hostConfigDirectory(host), HOOK_HOST_PROFILES[host].hookFile);
  });

const loadHostHooks = (host: HookHost) =>
  Effect.gen(function* () {
    const path = yield* Path.Path;
    const file = yield* hookConfigFile(host);
    const source = yield* sourceAt(file);
    const settings = yield* readSettings(file, source);
    const hooks = yield* Effect.fromOption(
      decodeRecord(settings.hooks === undefined ? {} : settings.hooks),
      () => configError(file, 'its `hooks` setting is not an object')
    );
    const events = yield* Effect.forEach(EVENTS, event =>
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

export const updateHookRegistration = (host: HookHost, mode: RegistrationMode) =>
  Effect.gen(function* () {
    const { path, file, source, settings, hooks: before, events } = yield* loadHostHooks(host);
    const { execPath } = yield* NodeProcess;
    const executable = hookExecutable(path, execPath);
    const registered = mode === 'install';
    const hooks = { ...before };

    for (const { key, groups, args, timeout } of events) {
      const owns = ownsHook(path, args);
      const matcher = key === 'SessionStart' ? HOOK_HOST_PROFILES[host].startMatcher : undefined;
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

/**
 * The executables of the Composio hooks registered on `host`, by event, without changing
 * anything. Fails with the file and what is wrong with it when the configuration cannot be read.
 */
export const inspectHookRegistration = (host: HookHost) =>
  loadHostHooks(host).pipe(
    Effect.map(({ path, file, events }) => ({
      file,
      events: events.map(({ key, groups, args }) => {
        const owns = ownsHook(path, args);
        const commands = groups
          .flatMap(group =>
            Option.match(decodeGroup(group), { onNone: () => [], onSome: ({ hooks }) => hooks })
          )
          .filter(owns)
          .flatMap(hook => Option.toArray(decodeCommand(hook)));

        return {
          event: key,
          executables: commands.map(({ command }) =>
            command.slice(0, -args.length).replace(/^"(.*)"$/u, '$1')
          ),
        };
      }),
    }))
  );

export const hasRegisteredAgentHooks = (host: HookHost) =>
  inspectHookRegistration(host).pipe(
    Effect.map(({ events }) => events.every(({ executables }) => executables.length > 0)),
    Effect.orElseSucceed(() => false)
  );
