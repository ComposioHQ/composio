import * as FileSystem from 'effect/FileSystem';
import * as Path from 'effect/Path';
import { Effect, Option } from 'effect';
import type { AgentHost } from './agent-host';
import { exportAgentSessionToClaude, recordAgentCompaction } from './agent-hook-compaction';
import type { AgentHookInput } from './agent-hook-input';
import { isLegacyPluginActive } from './agent-hook-legacy-plugin';
import {
  matchToolkitKeyword,
  readToolkitKeywords,
  refreshToolkitCache,
} from './agent-hook-toolkit-cache';
import { ComposioToolkitsRepository } from './composio-clients';
import { NodeOs } from './node-os';
import { newerStableRelease, readCachedLatestStableVersion } from './update-check';
import { ComposioUserContext } from './user-context';

/**
 * The agent host hooks the CLI runs as `composio internal hook <event> --host <host>`, ported
 * from the `composio-plugin-cc` (Claude Code) and `composio-plugin-openai` (Codex) shell hooks.
 * Each returns the JSON line the host reads from the hook's stdout, or none for no output.
 * None of them fails: a hook must never disrupt the host's session.
 */

export type AgentHookEvent = 'SessionStart' | 'UserPromptSubmit';

/** The line a host reads from a hook's stdout to add `additionalContext` to the chat. */
export const agentHookOutput = (event: AgentHookEvent, additionalContext: string): string =>
  JSON.stringify({ hookSpecificOutput: { hookEventName: event, additionalContext } });

export interface SessionStatus {
  readonly loggedIn: boolean;
  /** A newer stable CLI release than the running one, when the release cache knows one. */
  readonly upgrade: Option.Option<string>;
}

const upgradeNudge = (upgrade: Option.Option<string>): string =>
  Option.match(upgrade, {
    onNone: () => '',
    onSome: version =>
      ` A newer Composio CLI (${version}) is available — run \`composio upgrade\`.`,
  });

/** The SessionStart context for `host`, worded as the plugin hooks word it. */
export const sessionStartContext = (host: AgentHost, status: SessionStatus): string => {
  const nudge = upgradeNudge(status.upgrade);
  if (host === 'claude') {
    const auth = status.loggedIn
      ? "You're signed in to Composio."
      : 'Run `composio login` to connect.';
    return `Composio is available in this session. For any task involving an external app or service (email, calendar, GitHub, Slack, CRMs, docs — 1,000+ apps), resolve the tool just-in-time with \`composio search "<task>"\`, then run it with \`composio execute\`. Auth is fully managed. ${auth}${nudge} Run \`composio --help\` for full usage; \`composio login\` also installs the composio-cli skill with detailed guidance.`;
  }
  const cliStatus = status.loggedIn
    ? 'The local Composio CLI is available and signed in.'
    : 'The local Composio CLI is available but is not signed in; run `composio login` before choosing it.';
  return `This is a terminal/Codex session. Prefer the local Composio CLI for Composio work, including direct SaaS actions and workflows involving local files, scripts, pipelines, or reproducible automation. ${cliStatus}${nudge} Use callable hosted Composio app tools when the CLI is unavailable, the user explicitly requests them, or the needed capability exists only there. Never automatically retry an uncertain write through the other surface.`;
};

/** The UserPromptSubmit nudge for `host`, worded as the plugin hooks word it. */
export const userPromptSubmitContext = (host: AgentHost): string =>
  host === 'claude'
    ? 'You mentioned an app Composio can act on. Resolve the tool just-in-time: `composio search "<task>"` then `composio execute` (managed auth).'
    : 'You mentioned a service Composio can act on. This terminal/Codex session has the local Composio CLI, so prefer it for the task. Use callable hosted Composio app tools only if the user explicitly requests them or the needed capability exists only there. Never replay an uncertain write through the other surface.';

/**
 * SessionStart: records the chat for compaction tracking (and, under Claude Code, exports it to
 * `CLAUDE_ENV_FILE`), refreshes the toolkit cache within its budget, and returns the session
 * context with the local login state and any upgrade the release cache knows of. The login state
 * is read from the stored credentials: no request is made for it. Silent while the legacy plugin
 * runs its own hooks for `host` (`agent-hook-legacy-plugin.ts`).
 */
export const runSessionStartHook = (params: {
  readonly host: AgentHost;
  readonly input: AgentHookInput;
  readonly now: Date;
  /** The running CLI's version, compared with the release cache for the upgrade nudge. */
  readonly cliVersion: string;
}): Effect.Effect<
  Option.Option<string>,
  never,
  FileSystem.FileSystem | Path.Path | NodeOs | ComposioUserContext | ComposioToolkitsRepository
> =>
  Effect.gen(function* () {
    if (yield* isLegacyPluginActive(params.host)) return Option.none<string>();

    const recorded = yield* recordAgentCompaction(params);
    if (params.host === 'claude' && Option.isSome(recorded)) {
      yield* exportAgentSessionToClaude(recorded.value);
    }

    const loggedIn = (yield* ComposioUserContext).isLoggedIn();
    const [, latest] = yield* Effect.all(
      [refreshToolkitCache({ loggedIn, now: params.now }), readCachedLatestStableVersion],
      { concurrency: 'unbounded' }
    );
    const upgrade = Option.flatMap(latest, version =>
      newerStableRelease(params.cliVersion, version)
    );
    return Option.some(
      agentHookOutput('SessionStart', sessionStartContext(params.host, { loggedIn, upgrade }))
    );
  }).pipe(Effect.catchCause(() => Effect.succeed(Option.none<string>())));

/**
 * UserPromptSubmit: returns the one-line nudge when the prompt names a toolkit in the cache the
 * SessionStart hook keeps, else none. Reads local files only: no network call, no login check.
 * The prompt is the payload's `prompt` field, or the whole payload when it has none. Silent
 * while the legacy plugin runs its own hooks for `host`.
 */
export const runUserPromptSubmitHook = (params: {
  readonly host: AgentHost;
  readonly input: AgentHookInput;
}): Effect.Effect<Option.Option<string>, never, FileSystem.FileSystem | Path.Path | NodeOs> =>
  Effect.gen(function* () {
    if (yield* isLegacyPluginActive(params.host)) return Option.none<string>();
    const keywords = yield* readToolkitKeywords;
    if (keywords.length === 0) return Option.none<string>();
    const prompt =
      params.input.prompt !== undefined && params.input.prompt.length > 0
        ? params.input.prompt
        : params.input.raw;
    return Option.map(matchToolkitKeyword(prompt, keywords), () =>
      agentHookOutput('UserPromptSubmit', userPromptSubmitContext(params.host))
    );
  }).pipe(Effect.catchCause(() => Effect.succeed(Option.none<string>())));
