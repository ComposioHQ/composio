/**
 * What differs between the four hosts: how a turn is started and resumed, which variable
 * carries the credential, how the host is pointed at a model, and how its stream is read.
 * Everything else (the clean home, the installer, budgets, the trace) is shared in `runner.ts`.
 */
import { Effect, Schema } from 'effect';
import * as FileSystem from 'effect/FileSystem';
import type { ChildProcessSpawner } from 'effect/process';
import { firstTaskConfig, type HostConfig, type HostId, type ModelConfig } from '../config';
import type { TokenUsage } from '../domain';
import { costOf } from '../model/pricing';
import type { HostError } from '../services';
import { agyUsageOnLine, parseAgyStream } from './agy-stream';
import { setupFailed } from './blocked';
import { claudeUsageOnLine, parseClaudeStream } from './claude-stream';
import { codexUsageOnLine, parseCodexStream } from './codex-stream';
import { hostConfigDirectory, type HostLayout } from './environment';
import { runStep } from './home';
import { parsePiStream } from './pi-stream';
import { tail } from '../process';
import type { ParsedTurn } from './trace';

type Platform = FileSystem.FileSystem | ChildProcessSpawner.ChildProcessSpawner;

/** New money one stream line adds to the turn it belongs to. Zero when it reports none. */
export type LineMeter = (line: string) => number;

/**
 * What one line reports about a model request's usage, when it reports any. `key` names the
 * request the count belongs to: a stream that repeats a snapshot of one request's usage (Claude
 * Code) is charged the growth of that snapshot, and a line that reports a request once and for
 * all (Codex, Antigravity CLI) passes `null`.
 */
type UsageOnLine = (
  line: string
) => { readonly key: string | null; readonly usage: TokenUsage } | null;

/**
 * Prices a host's usage with the suite's own price table, so a turn's cost is noticed while it
 * runs instead of only after the host reports a total. Null when the config has no price for the
 * model: an unpriced stream stays unmetered, and the runner charges it its ceiling instead
 * (`runner.ts`). A host that caches prices its cached tokens as input here, so the figure is an
 * upper bound on the provider's own: a ceiling that errs high stops a cell early, never late.
 */
const meterOfUsage = (model: ModelConfig, usageOnLine: UsageOnLine): LineMeter | null => {
  if (model.price === null) return null;
  const highest = new Map<string, TokenUsage>();
  return line => {
    const found = usageOnLine(line);
    if (found === null) return 0;
    if (found.key === null) return costOf(found.usage, model).amount ?? 0;
    const before = highest.get(found.key) ?? { inputTokens: 0, outputTokens: 0 };
    const now = {
      inputTokens: Math.max(before.inputTokens, found.usage.inputTokens),
      outputTokens: Math.max(before.outputTokens, found.usage.outputTokens),
    };
    highest.set(found.key, now);
    const grown = {
      inputTokens: now.inputTokens - before.inputTokens,
      outputTokens: now.outputTokens - before.outputTokens,
    };
    return costOf(grown, model).amount ?? 0;
  };
};

export interface PrepareContext {
  readonly layout: HostLayout;
  readonly host: HostConfig;
  readonly model: ModelConfig;
  /** The provider's catalog ID for `model`. */
  readonly catalogId: string;
  /** The cell environment, credential included. */
  readonly env: Readonly<Record<string, string>>;
  /** Where the provider is reached for this run: the provider itself, or a local stand-in. */
  readonly providerBaseUrl: string;
}

export interface Prepared {
  /** The model argument the host is given. */
  readonly modelId: string;
  readonly extraEnv: Readonly<Record<string, string>>;
  /** Extra arguments every turn needs (Codex's provider override). */
  readonly extraArgs: ReadonlyArray<string>;
  readonly facts: Readonly<Record<string, string>>;
}

export interface TurnRequest {
  readonly prepared: Prepared;
  readonly prompt: string;
  /** Null on the first turn; the previous turn's session, thread or conversation id after. */
  readonly sessionId: string | null;
  /** What is left of `budget.maxCellCost`. */
  readonly remainingBudget: number;
  readonly wallSeconds: number;
}

export interface TurnCommand {
  readonly args: ReadonlyArray<string>;
  /** The prompt, for hosts that read it from stdin. */
  readonly stdin?: string;
}

export interface HostAdapter {
  readonly id: HostId;
  /** The unattended mode the host runs in, as the report shows it. */
  readonly permissionMode: string;
  /** `call`: one `model` event per model request. `turn`: one per user turn (Codex). */
  readonly modelCallGranularity: 'call' | 'turn';
  /**
   * Which events of the stream carry a duration of their own. Every other event has `ms: 0`
   * because the host reports none, so a row's time comes from the wall clock of its turns.
   */
  readonly perCallTiming: 'model-and-tool-calls' | 'tool-calls-only' | 'none';
  /** The variable the host reads its provider credential from. */
  readonly credentialVariable: (host: HostConfig) => string;
  /** Help invocations and the flags each must still document for the turn commands to be valid. */
  readonly requiredFlags: ReadonlyArray<{
    readonly args: ReadonlyArray<string>;
    readonly flags: ReadonlyArray<string>;
  }>;
  readonly prepare: (context: PrepareContext) => Effect.Effect<Prepared, HostError, Platform>;
  readonly turnCommand: (request: TurnRequest) => TurnCommand;
  readonly parse: (lines: ReadonlyArray<string>, turn: number) => ParsedTurn;
  /**
   * A fresh counter for one turn: fed every stream line, it returns the model requests seen so
   * far (for Codex, the commands, since its stream does not show requests).
   */
  readonly modelCallCounter: () => (line: string) => number;
  /** Cost a stream line reports for one model request, and how a host is priced while it runs. */
  readonly lineCost: (model: ModelConfig) => LineMeter | null;
  /** How the cell's cost bound is enforced, as the report shows it. */
  readonly costBound: string;
  /** Whether the session reported the plugin as loaded. Null when the stream cannot tell. */
  readonly sessionLoadedPlugin: (
    facts: Readonly<Record<string, string>>,
    pluginId: string
  ) => boolean | null;
  /** The model the session actually used, when the host records it outside the stream. */
  readonly recordedModel: (
    layout: HostLayout,
    sessionId: string
  ) => Effect.Effect<string | null, never, Platform>;
  /** Proof gathered outside a session that the host would load the plugin. */
  readonly pluginProbe: (
    context: Pick<PrepareContext, 'layout' | 'host' | 'env'>,
    pluginId: string
  ) => Effect.Effect<Readonly<Record<string, string>>, never, Platform>;
}

const defaultBaseUrl = (model: ModelConfig): string =>
  firstTaskConfig.providers[model.provider].baseUrl;

/** The variable that redirects a host to a provider stand-in, set only when one is in use. */
const baseUrlOverride = (context: PrepareContext, variable: string): Record<string, string> =>
  context.providerBaseUrl === defaultBaseUrl(context.model)
    ? {}
    : { [variable]: context.providerBaseUrl };

/** Counts the lines `marks` accepts, for hosts whose stream has one line per model request. */
const countLines = (marks: (line: string) => boolean) => () => {
  let count = 0;
  return (line: string): number => {
    if (marks(line)) count += 1;
    return count;
  };
};

const noRecordedModel = (): Effect.Effect<string | null> => Effect.succeed(null);
const noPluginProbe = (): Effect.Effect<Readonly<Record<string, string>>> => Effect.succeed({});

/**
 * The tools Claude Code runs without asking. Its web tools are allowed so it has the same web
 * policy as Codex, Antigravity CLI and Pi: a denied web tool reads to the model like a rule the
 * user set, and the graders already measure whether a host chose Composio over the web.
 */
const CLAUDE_ALLOWED_TOOLS = 'Bash,WebSearch,WebFetch';

const claude: HostAdapter = {
  id: 'claude',
  permissionMode: `dontAsk + allowedTools=${CLAUDE_ALLOWED_TOOLS}`,
  modelCallGranularity: 'call',
  perCallTiming: 'tool-calls-only',
  credentialVariable: host => host.credentialEnv,
  requiredFlags: [
    {
      args: ['--help'],
      flags: [
        '--print',
        '--output-format',
        'stream-json',
        '--verbose',
        '--include-hook-events',
        '--permission-mode',
        'dontAsk',
        '--allowedTools',
        '--max-budget-usd',
        '--resume',
        '--model',
      ],
    },
    { args: ['plugin', 'list', '--help'], flags: ['--json'] },
  ],
  prepare: context =>
    Effect.succeed({
      modelId: context.catalogId,
      extraEnv: baseUrlOverride(context, 'ANTHROPIC_BASE_URL'),
      extraArgs: [],
      facts: {},
    }),
  turnCommand: request => ({
    args: [
      '--print',
      '--model',
      request.prepared.modelId,
      '--output-format',
      'stream-json',
      '--verbose',
      // Output only: hook lifecycle lines show whether a plugin's hooks ran in this session.
      '--include-hook-events',
      '--permission-mode',
      'dontAsk',
      `--allowedTools=${CLAUDE_ALLOWED_TOOLS}`,
      '--max-budget-usd',
      request.remainingBudget.toFixed(2),
      ...(request.sessionId === null ? [] : ['--resume', request.sessionId]),
    ],
    stdin: request.prompt,
  }),
  parse: parseClaudeStream,
  modelCallCounter: () => {
    // One message arrives as several `assistant` lines, so each message id counts once.
    const seen = new Set<string>();
    return line => {
      if (line.startsWith('{"type":"assistant"'))
        seen.add(/"id":"(msg_[^"]+)"/.exec(line)?.[1] ?? line);
      return seen.size;
    };
  },
  lineCost: model => meterOfUsage(model, claudeUsageOnLine),
  costBound:
    'host flag --max-budget-usd; the runner stops the stream once the same spend, priced from the table, passes what is left of the cell ceiling',
  sessionLoadedPlugin: (facts, pluginId) =>
    facts.sessionPlugins === undefined ? null : facts.sessionPlugins.includes(`"${pluginId}`),
  recordedModel: noRecordedModel,
  pluginProbe: noPluginProbe,
};

const CODEX_SANDBOX = 'danger-full-access';

const codex: HostAdapter = {
  id: 'codex',
  permissionMode: `exec, sandbox ${CODEX_SANDBOX}, approvals never`,
  modelCallGranularity: 'turn',
  perCallTiming: 'none',
  // Codex ignores OPENAI_API_KEY in the environment; CODEX_API_KEY is the variable `codex exec` reads.
  credentialVariable: () => 'CODEX_API_KEY',
  requiredFlags: [
    {
      args: ['exec', '--help'],
      flags: ['--json', '--skip-git-repo-check', '--sandbox', CODEX_SANDBOX, '--model', '--config'],
    },
    { args: ['exec', 'resume', '--help'], flags: ['--model', '--config', 'SESSION_ID'] },
    { args: ['plugin', 'list', '--help'], flags: ['--json'] },
    { args: ['debug', '--help'], flags: ['prompt-input', 'models'] },
  ],
  prepare: context =>
    Effect.succeed({
      modelId: context.catalogId,
      extraEnv: {},
      // `OPENAI_BASE_URL` is ignored; a named provider is the override that skips the WebSocket attempt.
      extraArgs:
        context.providerBaseUrl === defaultBaseUrl(context.model)
          ? []
          : [
              '-c',
              'model_provider="first-task"',
              '-c',
              'model_providers.first-task.name="first-task"',
              '-c',
              `model_providers.first-task.base_url="${context.providerBaseUrl}/v1"`,
              '-c',
              'model_providers.first-task.env_key="CODEX_API_KEY"',
              '-c',
              'model_providers.first-task.wire_api="responses"',
            ],
      facts: {},
    }),
  turnCommand: request => ({
    // `resume` has no `--sandbox` and does not restore `--model`, so both are passed again as config.
    args: [
      'exec',
      ...(request.sessionId === null ? [] : ['resume', request.sessionId]),
      '--json',
      '--skip-git-repo-check',
      '-c',
      `sandbox_mode="${CODEX_SANDBOX}"`,
      '-m',
      request.prepared.modelId,
      ...request.prepared.extraArgs,
      '-',
    ],
    stdin: request.prompt,
  }),
  parse: parseCodexStream,
  modelCallCounter: countLines(
    line => line.includes('"type":"item.completed"') && line.includes('"type":"command_execution"')
  ),
  lineCost: model =>
    meterOfUsage(model, line => {
      const usage = codexUsageOnLine(line);
      return usage === null ? null : { key: null, usage };
    }),
  costBound:
    'none in the host; the runner stops the stream once the usage the turn reports, priced from the table, passes what is left of the cell ceiling, and bounds wall time and commands per turn',
  sessionLoadedPlugin: () => null,
  recordedModel: (layout, sessionId) =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const sessions = `${hostConfigDirectory(layout, 'codex')}/sessions`;
      const files = yield* fs.readDirectory(sessions, { recursive: true });
      const rollout = files.find(file => file.includes(sessionId) && file.endsWith('.jsonl'));
      if (rollout === undefined) return null;
      const text = yield* fs.readFileString(`${sessions}/${rollout}`);
      // Each turn's context records the model Codex sent it to; the last one is the session's final model.
      const models = [...text.matchAll(/"type":"turn_context"[^\n]*?"model":"([^"]+)"/g)];
      return models.at(-1)?.[1] ?? null;
    }).pipe(Effect.orElseSucceed(() => null)),
  pluginProbe: (context, pluginId) =>
    runStep('codex', 'plugin-probe', {
      command: context.host.binary,
      args: ['debug', 'prompt-input', 'hi'],
      env: context.env,
      cwd: context.layout.work,
      timeoutSeconds: 60,
    }).pipe(
      Effect.map(completed => {
        const plugin = pluginId.split('@')[0] ?? pluginId;
        // Plugin skills are listed in the prompt as `<plugin>:<skill>`.
        const skills = [
          ...completed.stdout.matchAll(/- ([A-Za-z0-9_.-]+:[A-Za-z0-9_-]+):/g),
        ].flatMap(match => (match[1]?.startsWith(`${plugin}:`) === true ? [match[1]] : []));
        return {
          promptInputExitCode: String(completed.exitCode),
          promptInputPluginSkills: JSON.stringify([...new Set(skills)].sort()),
        };
      }),
      Effect.orElseSucceed(() => ({ promptInputExitCode: 'not-run' }))
    ),
};

const PiModels = Schema.fromJsonString(
  Schema.Struct({
    providers: Schema.Record(
      Schema.String,
      Schema.Struct({
        baseUrl: Schema.optional(Schema.String),
        models: Schema.optional(Schema.Array(Schema.Struct({ id: Schema.String }))),
      })
    ),
  })
);

/** Pi's name for the provider a model is configured under. */
const PI_PROVIDER: Readonly<Record<ModelConfig['provider'], string>> = {
  anthropic: 'anthropic',
  openai: 'openai',
  gemini: 'google',
  openrouter: 'openrouter',
};

/** True when `pi --list-models` printed a row for exactly this model of this provider. */
export const piListsModel = (listing: string, provider: string, id: string): boolean =>
  listing.split('\n').some(line => {
    const cells = line.trim().split(/\s+/);
    return cells[0] === provider && cells[1] === id;
  });

const pi: HostAdapter = {
  id: 'pi',
  permissionMode: 'default (pi asks no approvals and has no sandbox)',
  modelCallGranularity: 'call',
  perCallTiming: 'model-and-tool-calls',
  credentialVariable: host => host.credentialEnv,
  requiredFlags: [
    { args: ['--help'], flags: ['--print', '--mode', '--model', '--session', '--list-models'] },
  ],
  prepare: context =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const provider = PI_PROVIDER[context.model.provider];
      const listing = yield* runStep('pi', 'list-models', {
        command: context.host.binary,
        args: ['--list-models', context.catalogId],
        env: context.env,
        cwd: context.layout.work,
        timeoutSeconds: 90,
      });
      const builtIn = piListsModel(
        `${listing.stdout}\n${listing.stderr}`,
        provider,
        context.catalogId
      );
      const override = context.providerBaseUrl !== defaultBaseUrl(context.model);
      if (!builtIn || override) {
        // A model pi's catalog does not know yet is declared here; pi then sends its id unchanged.
        const models = yield* Schema.encodeEffect(PiModels)({
          providers: {
            [provider]: {
              ...(override ? { baseUrl: `${context.providerBaseUrl}/v1` } : {}),
              ...(builtIn ? {} : { models: [{ id: context.catalogId }] }),
            },
          },
        }).pipe(Effect.mapError(cause => setupFailed('pi', 'models.json', String(cause))));
        yield* fs
          .writeFileString(`${hostConfigDirectory(context.layout, 'pi')}/models.json`, models)
          .pipe(Effect.mapError(cause => setupFailed('pi', 'models.json', String(cause))));
      }
      return {
        modelId: `${provider}/${context.catalogId}`,
        extraEnv: {},
        extraArgs: [],
        facts: { modelSource: builtIn ? 'pi built-in catalog' : 'models.json in the clean home' },
      };
    }),
  turnCommand: request => ({
    args: [
      '--print',
      '--mode',
      'json',
      '--model',
      request.prepared.modelId,
      ...(request.sessionId === null ? [] : ['--session', request.sessionId]),
      '--',
      request.prompt,
    ],
  }),
  parse: parsePiStream,
  modelCallCounter: countLines(
    line => line.includes('"type":"message_end"') && line.includes('"role":"assistant"')
  ),
  // A finished assistant message carries that request's cost: the provider's figure when it sent
  // one, otherwise pi's estimate, which is zero for a model pi has no prices for.
  lineCost: () => line =>
    line.includes('"type":"message_end"') && line.includes('"role":"assistant"')
      ? Number(/"cost":\{[^}]*"total":([0-9.eE+-]+)/.exec(line)?.[1] ?? 0)
      : 0,
  costBound: 'the runner stops the stream once reported cost passes the cell budget',
  sessionLoadedPlugin: () => null,
  recordedModel: noRecordedModel,
  pluginProbe: noPluginProbe,
};

const AgySettings = Schema.fromJsonString(Schema.Struct({ modelProvider: Schema.String }));

const agy: HostAdapter = {
  id: 'agy',
  permissionMode: '--dangerously-skip-permissions (session reports always-proceed)',
  modelCallGranularity: 'call',
  perCallTiming: 'model-and-tool-calls',
  credentialVariable: host => host.credentialEnv,
  requiredFlags: [
    {
      args: ['--help'],
      flags: [
        '--print',
        '--output-format',
        '--conversation',
        '--model',
        '--dangerously-skip-permissions',
        '--print-timeout',
      ],
    },
  ],
  prepare: context =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      // Without this setting agy ignores GEMINI_API_KEY and waits for an interactive Google login.
      const settings = yield* Schema.encodeEffect(AgySettings)({ modelProvider: 'gemini' }).pipe(
        Effect.mapError(cause => setupFailed('agy', 'settings.json', String(cause)))
      );
      yield* fs
        .writeFileString(`${hostConfigDirectory(context.layout, 'agy')}/settings.json`, settings)
        .pipe(Effect.mapError(cause => setupFailed('agy', 'settings.json', String(cause))));
      const listed = yield* runStep('agy', 'models', {
        command: context.host.binary,
        args: ['models'],
        env: context.env,
        cwd: context.layout.work,
        timeoutSeconds: 90,
      });
      const slugs = listed.stdout.split('\n').flatMap(line => line.split('\t')[0]?.trim() ?? []);
      // `agy models` lists one slug per reasoning effort (`<id>-low`, …); the bare id is accepted too.
      const variants = slugs.filter(slug => slug.startsWith(`${context.catalogId}-`));
      if (listed.exitCode !== 0) {
        return yield* setupFailed(
          'agy',
          'models',
          `\`agy models\` exited ${listed.exitCode}`,
          tail(listed.stdout + listed.stderr)
        );
      }
      return {
        modelId: context.catalogId,
        extraEnv: baseUrlOverride(context, 'GOOGLE_GEMINI_BASE_URL'),
        extraArgs: [],
        facts: { modelVariantsListed: JSON.stringify(variants) },
      };
    }),
  turnCommand: request => ({
    args: [
      '--print',
      request.prompt,
      '--output-format',
      'stream-json',
      '--model',
      request.prepared.modelId,
      '--dangerously-skip-permissions',
      '--print-timeout',
      `${Math.max(1, Math.floor(request.wallSeconds))}s`,
      ...(request.sessionId === null ? [] : ['--conversation', request.sessionId]),
    ],
  }),
  parse: parseAgyStream,
  modelCallCounter: countLines(
    line => line.includes('"step_type":"agent_response"') && line.includes('"state":"DONE"')
  ),
  lineCost: model =>
    meterOfUsage(model, line => {
      const usage = agyUsageOnLine(line);
      return usage === null ? null : { key: null, usage };
    }),
  costBound:
    'none in the host; the runner stops the stream once the usage each finished step reports, priced from the table, passes what is left of the cell ceiling, and bounds wall time and model calls per turn',
  sessionLoadedPlugin: () => null,
  recordedModel: noRecordedModel,
  pluginProbe: noPluginProbe,
};

export const ADAPTERS: Readonly<Record<HostId, HostAdapter>> = { claude, codex, agy, pi };

/** Options are present in a help text when each appears as a whole word. */
export const missingFlags = (help: string, flags: ReadonlyArray<string>): ReadonlyArray<string> =>
  flags.filter(
    flag =>
      !new RegExp(
        `(^|[^A-Za-z0-9-])${flag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^A-Za-z0-9-])`,
        'm'
      ).test(help)
  );
