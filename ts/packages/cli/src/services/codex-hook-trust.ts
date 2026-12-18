import { Duration, Effect, FileSystem, Option, Schema, Stream } from 'effect';
import * as Path from 'effect/Path';
import { APP_VERSION } from 'src/constants';
import { HOOK_HOST_PROFILES } from './agent-host';
import { hostConfigDirectory, rawHostEnvironment } from './agent-host-env';
import { composioHookCommands, type AgentHookEvent } from './agent-hook-registration';
import { hostCommand } from './setup';

/**
 * Whether Codex runs the Composio CLI hooks. Codex runs a user hook only after the user trusted
 * its current definition in `/hooks`. `modified` means the definition changed since then.
 */
export type CodexHookTrust = 'trusted' | 'untrusted' | 'modified' | 'unknown';

const TRUST_CHECK_TIMEOUT = Duration.seconds(5);
const HOOKS_LIST_REQUEST_ID = 2;

const CODEX_EVENT_NAMES: Readonly<Record<AgentHookEvent, string>> = {
  SessionStart: 'sessionStart',
  UserPromptSubmit: 'userPromptSubmit',
};

/** Codex's trust status for a hook, by the state it means here. Any other status is unknown. */
const TRUST_BY_CODEX_STATUS = new Map<string, CodexHookTrust>([
  ['trusted', 'trusted'],
  ['managed', 'trusted'],
  ['untrusted', 'untrusted'],
  ['modified', 'modified'],
]);

/** Both hooks together are in the first state either of them is in. */
const TRUST_PRECEDENCE: ReadonlyArray<CodexHookTrust> = [
  'untrusted',
  'modified',
  'unknown',
  'trusted',
];

const CodexHook = Schema.Struct({
  source: Schema.String,
  sourcePath: Schema.String,
  eventName: Schema.String,
  command: Schema.optionalKey(Schema.String),
  trustStatus: Schema.String,
});

const decodeHooksListReply = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Struct({
      id: Schema.Literal(HOOKS_LIST_REQUEST_ID),
      result: Schema.Struct({
        data: Schema.Array(Schema.Struct({ hooks: Schema.Array(CodexHook) })),
      }),
    })
  )
);

// The app-server protocol answers in order, so all three messages go out at once. Closing stdin
// stops the server before it answers, so stdin stays open until the reply arrives.
const appServerInput = (cwd: string) =>
  [
    {
      id: 1,
      method: 'initialize',
      params: { clientInfo: { name: 'composio_cli', title: 'Composio CLI', version: APP_VERSION } },
    },
    { method: 'initialized' },
    { id: HOOKS_LIST_REQUEST_ID, method: 'hooks/list', params: { cwds: [cwd] } },
  ]
    .map(message => `${JSON.stringify(message)}\n`)
    .join('');

const listCodexHooks = (cwd: string) =>
  Effect.scoped(
    Effect.gen(function* () {
      const command = yield* hostCommand('codex', ['app-server'], {
        stdin: {
          stream: Stream.make(new TextEncoder().encode(appServerInput(cwd))),
          endOnDone: false,
        },
        stderr: 'ignore',
        // Scope cleanup otherwise waits indefinitely for a server that ignores SIGTERM.
        forceKillAfter: Duration.millis(250),
      });
      const server = yield* command;

      return yield* server.stdout.pipe(
        Stream.decodeText,
        Stream.splitLines,
        Stream.map(line => decodeHooksListReply(line)),
        Stream.filter(Option.isSome),
        Stream.runHead,
        Effect.map(Option.flatten)
      );
    })
  );

// Codex can return a verbatim Windows path while realPath returns an ordinary drive or UNC path.
export const matchesHookFile = (path: Path.Path, hookFile: string, sourcePath: string) =>
  path.isAbsolute(sourcePath) &&
  path.relative(path.toNamespacedPath(hookFile), path.toNamespacedPath(sourcePath)) === '';

const composioHookTrust = (
  path: Path.Path,
  hooks: ReadonlyArray<typeof CodexHook.Type>
): CodexHookTrust => {
  const states = composioHookCommands(path, 'codex').map(({ event, owns }) => {
    const hook = hooks.find(
      hook =>
        hook.eventName === CODEX_EVENT_NAMES[event] &&
        hook.command !== undefined &&
        owns(hook.command)
    );

    return hook === undefined
      ? 'unknown'
      : (TRUST_BY_CODEX_STATUS.get(hook.trustStatus) ?? 'unknown');
  });

  return TRUST_PRECEDENCE.find(state => states.includes(state)) ?? 'unknown';
};

/**
 * Asks Codex, through `codex app-server`'s `hooks/list`, whether it trusts the Composio CLI hooks
 * registered in its configuration directory. Reads only. Codex missing, slow, or answering in an
 * unexpected shape gives `unknown`.
 */
export const detectCodexHookTrust = Effect.gen(function* () {
  const path = yield* Path.Path;
  const fs = yield* FileSystem.FileSystem;
  const { codexHome } = yield* rawHostEnvironment;
  const home = yield* hostConfigDirectory('codex');

  // Codex preserves the default ~/.codex path and resolves links only for an explicit CODEX_HOME.
  let configDir = home;

  if (codexHome !== undefined) {
    configDir = yield* fs.realPath(home).pipe(Effect.orElseSucceed(() => home));
  }

  const hookFile = path.join(configDir, HOOK_HOST_PROFILES.codex.hookFile);
  const reply = yield* listCodexHooks(configDir).pipe(
    Effect.timeoutOption(TRUST_CHECK_TIMEOUT),
    Effect.map(Option.flatten),
    Effect.orElseSucceed(() => Option.none())
  );

  return Option.match(reply, {
    onNone: (): CodexHookTrust => 'unknown',
    onSome: ({ result }) =>
      composioHookTrust(
        path,
        result.data
          .flatMap(entry => entry.hooks)
          .filter(
            hook => hook.source === 'user' && matchesHookFile(path, hookFile, hook.sourcePath)
          )
      ),
  });
});
