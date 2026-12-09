import { Effect, Match, Option } from 'effect';
import { telemetryDisabled } from 'src/config';
import type { HookHost } from './agent-host';
import { recordAgentCompaction } from './agent-hook-compaction';
import type { AgentHookInput } from './agent-hook-input';
import { isLegacyPluginActive } from './agent-hook-legacy-plugin';
import {
  matchToolkitKeyword,
  readToolkitKeywords,
  refreshToolkitCache,
} from './agent-hook-toolkit-cache';
import { readCachedStableUpgrade } from './update-check';
import { ComposioUserContext } from './user-context';

export type AgentHookEvent = 'SessionStart' | 'UserPromptSubmit';

const agentHookOutput = (host: HookHost, event: AgentHookEvent, text: string): string =>
  Match.value(host).pipe(
    Match.whenOr('claude', 'codex', () =>
      JSON.stringify({ hookSpecificOutput: { hookEventName: event, additionalContext: text } })
    ),
    Match.when('antigravity', () =>
      JSON.stringify({ injectSteps: [{ systemMessage: { systemMessage: text } }] })
    ),
    Match.orElse(() => text)
  );

function claudeSessionContext(loggedIn: boolean, nudge: string) {
  const auth = loggedIn ? "You're signed in to Composio." : 'Run `composio login` to connect.';
  return `Composio is available in this session. For any task involving an external app or service (email, calendar, GitHub, Slack, CRMs, docs — 1,000+ apps), resolve the tool just-in-time with \`composio search "<task>"\`, then run it with \`composio execute\`. Auth is fully managed. ${auth}${nudge} Run \`composio --help\` for full usage; \`composio login\` also installs the composio-cli skill with detailed guidance.`;
}

function codexSessionContext(loggedIn: boolean, nudge: string) {
  const cliStatus = loggedIn
    ? 'The local Composio CLI is available and signed in.'
    : 'The local Composio CLI is available but is not signed in; run `composio login` before choosing it.';
  return `This is a terminal/Codex session. Prefer the local Composio CLI for Composio work, including direct SaaS actions and workflows involving local files, scripts, pipelines, or reproducible automation. ${cliStatus}${nudge} Use callable hosted Composio app tools when the CLI is unavailable, the user explicitly requests them, or the needed capability exists only there. Never automatically retry an uncertain write through the other surface.`;
}

function genericSessionContext(loggedIn: boolean, nudge: string) {
  const auth = loggedIn ? 'You are signed in.' : 'Run `composio login` to connect.';
  return `Composio is available through the local CLI. ${auth}${nudge} Use \`composio search "<task>"\` to find tools, then \`composio execute\` to run them.`;
}

function sessionStartContext(host: HookHost, loggedIn: boolean, upgrade: Option.Option<string>) {
  const nudge = Option.match(upgrade, {
    onNone: () => '',
    onSome: version =>
      ` A newer Composio CLI (${version}) is available — run \`composio upgrade\`.`,
  });
  return Match.value(host).pipe(
    Match.when('claude', () => claudeSessionContext(loggedIn, nudge)),
    Match.when('codex', () => codexSessionContext(loggedIn, nudge)),
    Match.orElse(() => genericSessionContext(loggedIn, nudge))
  );
}

const userPromptSubmitContext = (host: HookHost): string =>
  host === 'codex'
    ? 'You mentioned a service Composio can act on. This terminal/Codex session has the local Composio CLI, so prefer it for the task. Use callable hosted Composio app tools only if the user explicitly requests them or the needed capability exists only there. Never replay an uncertain write through the other surface.'
    : 'You mentioned an app Composio can act on. Resolve the tool just-in-time: `composio search "<task>"` then `composio execute` (managed auth).';

export const runSessionStartHook = (params: {
  readonly host: HookHost;
  readonly input: AgentHookInput;
  readonly now: Date;
  readonly cliVersion: string;
}) =>
  Effect.gen(function* () {
    if (params.input.foreign || (yield* isLegacyPluginActive(params.host)))
      return Option.none<string>();
    yield* Effect.when(
      recordAgentCompaction(params),
      Effect.map(
        telemetryDisabled,
        disabled => !disabled && params.host !== 'antigravity' && params.host !== 'opencode'
      )
    );
    if (params.host === 'grok' || (params.host === 'pi' && params.input.source === 'compact'))
      return Option.none<string>();
    const loggedIn = (yield* ComposioUserContext).isLoggedIn();
    const [, upgrade] = yield* Effect.all(
      [
        refreshToolkitCache({ loggedIn, now: params.now }),
        readCachedStableUpgrade(params.cliVersion),
      ],
      { concurrency: 'unbounded' }
    );
    return Option.some(
      agentHookOutput(
        params.host,
        'SessionStart',
        sessionStartContext(params.host, loggedIn, upgrade)
      )
    );
  }).pipe(Effect.catchCause(() => Effect.succeed(Option.none<string>())));

export const runUserPromptSubmitHook = (params: {
  readonly host: HookHost;
  readonly input: AgentHookInput;
}) =>
  Effect.gen(function* () {
    const prompt = params.input.prompt || params.input.raw;
    if (
      !prompt ||
      params.input.foreign ||
      params.host === 'grok' ||
      (yield* isLegacyPluginActive(params.host))
    )
      return Option.none<string>();
    const keywords = yield* readToolkitKeywords;
    if (keywords.length === 0) return Option.none<string>();
    return Option.map(matchToolkitKeyword(prompt, keywords), () =>
      agentHookOutput(params.host, 'UserPromptSubmit', userPromptSubmitContext(params.host))
    );
  }).pipe(Effect.catchCause(() => Effect.succeed(Option.none<string>())));
