import { Clock, Effect, Option } from 'effect';
import { getAgentHookNudgedEvent, getAgentSessionStartedEvent } from 'src/analytics/events';
import { trackCliEventEffect } from 'src/analytics/dispatch';
import { HOST_CONFIG, telemetryDisabled } from 'src/config';
import type { HookHost } from './agent-host';
import { recordAgentCompaction } from './agent-hook-compaction';
import type { AgentHookInput } from './agent-hook-input';
import { isLegacyPluginActive } from './agent-hook-legacy-plugin';
import {
  countToolkitMentions,
  readToolkitKeywords,
  refreshToolkitCache,
} from './agent-hook-toolkit-cache';
import { readCachedStableUpgrade } from './update-check';
import { ComposioUserContext } from './user-context';

export type AgentHookEvent = 'SessionStart' | 'UserPromptSubmit';

const agentHookOutput = (event: AgentHookEvent, text: string): string =>
  JSON.stringify({ hookSpecificOutput: { hookEventName: event, additionalContext: text } });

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

function upgradeNudge(upgrade: Option.Option<string>) {
  return Option.match(upgrade, {
    onNone: () => '',
    onSome: version =>
      ` A newer Composio CLI (${version}) is available — run \`composio upgrade\`.`,
  });
}

const sessionContextFor = (host: HookHost, loggedIn: boolean, nudge: string): string =>
  host === 'codex' ? codexSessionContext(loggedIn, nudge) : claudeSessionContext(loggedIn, nudge);

const userPromptSubmitContext = (host: HookHost): string =>
  host === 'codex'
    ? 'You mentioned a service Composio can act on. This terminal/Codex session has the local Composio CLI, so prefer it for the task. Use callable hosted Composio app tools only if the user explicitly requests them or the needed capability exists only there. Never replay an uncertain write through the other surface.'
    : 'You mentioned an app Composio can act on. Resolve the tool just-in-time: `composio search "<task>"` then `composio execute` (managed auth).';

const sessionContext = (params: {
  readonly host: HookHost;
  readonly input: AgentHookInput;
  readonly now: Date;
  readonly cliVersion: string;
  readonly loggedIn: boolean;
}) =>
  Effect.gen(function* () {
    yield* Effect.when(
      recordAgentCompaction(params),
      Effect.map(telemetryDisabled, disabled => !disabled)
    );
    // Phase 2: manifest-based detached skill refresh plugs into this Effect.all.
    const [, upgrade] = yield* Effect.all(
      [
        refreshToolkitCache({ loggedIn: params.loggedIn, now: params.now }),
        readCachedStableUpgrade(params.cliVersion),
      ],
      { concurrency: 'unbounded' }
    );

    return agentHookOutput(
      'SessionStart',
      sessionContextFor(params.host, params.loggedIn, upgradeNudge(upgrade))
    );
  });

/**
 * What `composio internal hook` prints. `hook` learns whether the enabled `composio@composio`
 * plugin's own hooks answer, which they do when the host ran this hook from the CLI's
 * registration. A plugin hook that runs the CLI prints what the CLI prints, or its own output when
 * the CLI prints nothing, so the CLI answers it with `{}` when it has nothing to add. A failure
 * prints nothing, which leaves the answer to that plugin hook.
 */
const answerFor = <E, R>(
  host: HookHost,
  hook: (pluginAnswers: boolean) => Effect.Effect<Option.Option<string>, E, R>
) =>
  Effect.gen(function* () {
    const caller = yield* Effect.orDie(HOST_CONFIG.HOOK_CALLER);
    const output = yield* hook(caller === 'registration' && (yield* isLegacyPluginActive(host)));

    return caller === 'plugin' ? Option.some(Option.getOrElse(output, () => '{}')) : output;
  });

export const runSessionStartHook = (params: {
  readonly host: HookHost;
  readonly input: AgentHookInput;
  readonly now: Date;
  readonly cliVersion: string;
}) =>
  answerFor(params.host, legacyPluginActive =>
    Effect.gen(function* () {
      if (params.input.foreign) return Option.none<string>();

      const startedAt = yield* Clock.currentTimeMillis;
      const loggedIn = (yield* ComposioUserContext).isLoggedIn();
      const output = legacyPluginActive
        ? Option.none<string>()
        : Option.some(yield* sessionContext({ ...params, loggedIn }));

      yield* trackCliEventEffect(
        getAgentSessionStartedEvent({
          host: params.host,
          hostSessionId: params.input.sessionId,
          source: params.input.source,
          loggedIn,
          legacyPluginActive,
          durationMs: (yield* Clock.currentTimeMillis) - startedAt,
        })
      );

      return output;
    })
  );

export const runUserPromptSubmitHook = (params: {
  readonly host: HookHost;
  readonly input: AgentHookInput;
}) =>
  answerFor(params.host, legacyPluginActive =>
    Effect.gen(function* () {
      const prompt = params.input.prompt || params.input.raw;

      if (!prompt || params.input.foreign || legacyPluginActive) return Option.none<string>();

      const mentions = countToolkitMentions(prompt, yield* readToolkitKeywords);

      if (mentions === 0) return Option.none<string>();

      yield* trackCliEventEffect(
        getAgentHookNudgedEvent({
          host: params.host,
          hostSessionId: params.input.sessionId,
          toolkitCount: mentions,
        })
      );

      return Option.some(agentHookOutput('UserPromptSubmit', userPromptSubmitContext(params.host)));
    })
  );
