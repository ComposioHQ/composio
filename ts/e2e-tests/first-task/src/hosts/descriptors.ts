/**
 * Host protocol definitions. The runner owns the common lifecycle and interprets these
 * descriptors. Hooks handle the host-specific setup, output and accounting protocols.
 */
import { Effect, Schema } from 'effect';
import * as FileSystem from 'effect/FileSystem';
import type { ChildProcessSpawner } from 'effect/process';
import { firstTaskConfig, type HostConfig, type HostId, type ModelConfig } from '../config';
import type { TokenUsage } from '../domain';
import { costOf } from '../model/pricing';
import type { HostError } from '../services';
import { agyUsageOnLine, parseAgyStream } from './agy-stream';
import { cannotRunUnattended, setupFailed } from './blocked';
import { claudeUsageOnLine, parseClaudeStream } from './claude-stream';
import { codexUsageOnLine, parseCodexStream } from './codex-stream';
import { hostConfigDirectory, type HostLayout } from './environment';
import { runStep } from './home';
import { argument as arg, type HostInvocation, type HostPermissions } from './invocation';
import {
  piListsModel,
  probeAgyModels,
  probeCodexModels,
  probeOpenCodeModels,
  probePiModels,
  type ModelProbe,
} from './model-probes';
import { opencodeCostOnLine, parseOpenCodeStream } from './opencode-stream';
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
 * upper bound on the provider's own: a ceiling that errs high stops a variant early, never late.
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
  /** The variant environment, credential included. */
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

export interface HostInstallation {
  readonly method: 'path-or-mise' | 'path';
  readonly platforms: ReadonlyArray<NodeJS.Platform>;
  readonly architectures: ReadonlyArray<string>;
}

export interface HostDescriptor {
  readonly id: HostId;
  readonly install: HostInstallation;
  readonly invocation: HostInvocation;
  readonly permissions: HostPermissions;
  /** `call`: one `model` event per model request. `turn`: one per user turn (Codex). */
  readonly modelCallGranularity: 'call' | 'turn';
  /**
   * Which events of the stream carry a duration of their own. Every other event has `ms: 0`
   * because the host reports none, so a row's time comes from the wall clock of its turns.
   */
  readonly perCallTiming: 'model-and-tool-calls' | 'tool-calls-only' | 'none';
  /** The variable the host reads its provider credential from. */
  readonly credentialEnv?: string;
  /** Set only when the provider is reached through a recording or replay proxy. */
  readonly providerBaseUrlEnv?: string;
  /** Help invocations and the flags each must still document for the turn commands to be valid. */
  readonly requiredFlags: ReadonlyArray<{
    readonly args: ReadonlyArray<string>;
    readonly flags: ReadonlyArray<string>;
  }>;
  readonly modelProbe?: ModelProbe;
  readonly prepare?: (context: PrepareContext) => Effect.Effect<Prepared, HostError, Platform>;
  /** Extracts the answer, session ID, and trace events from the host stream. */
  readonly parse: (lines: ReadonlyArray<string>, turn: number) => ParsedTurn;
  /**
   * A fresh counter for one turn: fed every stream line, it returns the model requests seen so
   * far (for Codex, the commands, since its stream does not show requests).
   */
  readonly modelCallCounter: () => (line: string) => number;
  /** Cost a stream line reports for one model request, and how a host is priced while it runs. */
  readonly lineCost: (model: ModelConfig) => LineMeter | null;
  /** How the variant's cost bound is enforced, as the report shows it. */
  readonly costBound: string;
  /** Whether the session reported the plugin as loaded. Null when the stream cannot tell. */
  readonly sessionLoadedPlugin?: (
    facts: Readonly<Record<string, string>>,
    pluginId: string
  ) => boolean | null;
  /** The model the session actually used, when the host records it outside the stream. */
  readonly recordedModel?: (
    layout: HostLayout,
    sessionId: string
  ) => Effect.Effect<string | null, never, Platform>;
  /** Proof gathered outside a session that the host would load the plugin. */
  readonly pluginProbe?: (
    context: Pick<PrepareContext, 'layout' | 'host' | 'env'>,
    pluginId: string
  ) => Effect.Effect<PluginProbeResult, never, Platform>;
}

interface PluginProbeResult {
  readonly loaded: boolean | null;
  readonly source: string | null;
  readonly facts: Readonly<Record<string, string>>;
}

const defaultBaseUrl = (model: ModelConfig): string =>
  firstTaskConfig.providers[model.provider].baseUrl;

/** Defaults for hosts that use the provider's catalog ID directly. */
export const prepareHost = (host: HostDescriptor, context: PrepareContext) =>
  Effect.gen(function* () {
    const prepared =
      host.prepare === undefined
        ? { modelId: context.catalogId, extraEnv: {}, extraArgs: [], facts: {} }
        : yield* host.prepare(context);
    const variable = host.providerBaseUrlEnv;

    return variable === undefined || context.providerBaseUrl === defaultBaseUrl(context.model)
      ? prepared
      : { ...prepared, extraEnv: { ...prepared.extraEnv, [variable]: context.providerBaseUrl } };
  });

const pathOrMise = {
  method: 'path-or-mise',
  platforms: ['darwin', 'linux'],
  architectures: ['arm64', 'x64'],
} as const satisfies HostInstallation;

export const checkHostPlatform = (
  host: HostDescriptor,
  platform: NodeJS.Platform = process.platform,
  architecture: string = process.arch
): Effect.Effect<void, HostError> =>
  host.install.platforms.includes(platform) && host.install.architectures.includes(architecture)
    ? Effect.void
    : Effect.fail(
        cannotRunUnattended(
          host.id,
          `unsupported platform ${platform}/${architecture}. The runner supports ${host.install.platforms.join(', ')} on ${host.install.architectures.join(', ')}`
        )
      );

/** Counts the lines `marks` accepts, for hosts whose stream has one line per model request. */
const countLines = (marks: (line: string) => boolean) => () => {
  let count = 0;
  return (line: string): number => {
    if (marks(line)) count += 1;

    return count;
  };
};

/**
 * The tools Claude Code runs without asking. Its web tools are allowed so it has the same web
 * policy as Codex, Antigravity CLI and Pi: a denied web tool reads to the model like a rule the
 * user set, and the graders already measure whether a host chose Composio over the web.
 */
const claudeTools = ['Bash', 'WebSearch', 'WebFetch'];
const claudeToolList = claudeTools.join(',');
const claudePermission = 'dontAsk';

const claude = {
  id: 'claude',
  install: pathOrMise,
  permissions: {
    sandbox: 'host-default',
    preApprovedTools: { flag: '--allowedTools', names: claudeTools },
    args: ['--permission-mode', claudePermission],
    description: `${claudePermission} + allowedTools=${claudeToolList}`,
  },
  invocation: {
    prompt: 'stdin',
    resume: ['--resume'],
    args: [
      '--print',
      '--model',
      arg.model,
      '--output-format',
      'stream-json',
      '--verbose',
      // Hook lifecycle lines show whether the published plugin's hooks ran.
      '--include-hook-events',
      arg.permissions,
      '--max-budget-usd',
      arg.budget,
      arg.resume,
    ],
  },
  providerBaseUrlEnv: 'ANTHROPIC_BASE_URL',
  modelCallGranularity: 'call',
  perCallTiming: 'tool-calls-only',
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
        claudePermission,
        '--allowedTools',
        '--max-budget-usd',
        '--resume',
        '--model',
      ],
    },
    { args: ['plugin', 'list', '--help'], flags: ['--json'] },
  ],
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
    'host flag --max-budget-usd; the runner stops the stream once the same spend, priced from the table, passes what is left of the variant ceiling',
  sessionLoadedPlugin: (facts, pluginId) =>
    facts.sessionPlugins === undefined ? null : facts.sessionPlugins.includes(`"${pluginId}`),
} satisfies HostDescriptor;

const codexSandbox = 'danger-full-access';

const codex = {
  id: 'codex',
  install: pathOrMise,
  permissions: {
    sandbox: codexSandbox,
    preApprovedTools: null,
    args: ['-c', `sandbox_mode="${codexSandbox}"`],
    description: `exec, sandbox ${codexSandbox}, approvals never`,
  },
  invocation: {
    prompt: 'stdin',
    resume: ['resume'],
    // Resume takes the sandbox as config and needs the model on every invocation.
    args: [
      'exec',
      arg.resume,
      '--json',
      '--skip-git-repo-check',
      arg.permissions,
      '-m',
      arg.model,
      arg.extra,
      '-',
    ],
  },
  modelCallGranularity: 'turn',
  perCallTiming: 'none',
  // Codex ignores OPENAI_API_KEY in the environment; CODEX_API_KEY is the variable `codex exec` reads.
  credentialEnv: 'CODEX_API_KEY',
  requiredFlags: [
    {
      args: ['exec', '--help'],
      flags: ['--json', '--skip-git-repo-check', '--sandbox', codexSandbox, '--model', '--config'],
    },
    { args: ['exec', 'resume', '--help'], flags: ['--model', '--config', 'SESSION_ID'] },
    { args: ['plugin', 'list', '--help'], flags: ['--json'] },
    { args: ['debug', '--help'], flags: ['prompt-input', 'models'] },
  ],
  modelProbe: probeCodexModels,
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
    'none in the host; the runner stops the stream once the usage the turn reports, priced from the table, passes what is left of the variant ceiling, and bounds wall time and commands per turn',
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
          loaded: skills.length > 0,
          source: `\`${context.host.binary} debug prompt-input\` in the variant, outside the session`,
          facts: {
            promptInputExitCode: String(completed.exitCode),
            promptInputPluginSkills: JSON.stringify([...new Set(skills)].sort()),
          },
        };
      }),
      Effect.orElseSucceed(() => ({
        loaded: null,
        source: null,
        facts: { promptInputExitCode: 'not-run' },
      }))
    ),
} satisfies HostDescriptor;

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

const pi = {
  id: 'pi',
  install: pathOrMise,
  permissions: {
    sandbox: 'none',
    preApprovedTools: null,
    args: [],
    description: 'default (pi asks no approvals and has no sandbox)',
  },
  invocation: {
    prompt: 'argument',
    resume: ['--session'],
    args: ['--print', '--mode', 'json', '--model', arg.model, arg.resume, '--', arg.prompt],
  },
  modelCallGranularity: 'call',
  perCallTiming: 'model-and-tool-calls',
  requiredFlags: [
    { args: ['--help'], flags: ['--print', '--mode', '--model', '--session', '--list-models'] },
  ],
  modelProbe: probePiModels,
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
              ...(override && { baseUrl: `${context.providerBaseUrl}/v1` }),
              ...(!builtIn && { models: [{ id: context.catalogId }] }),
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
  costBound: 'the runner stops the stream once reported cost passes the variant budget',
} satisfies HostDescriptor;

const AgySettings = Schema.fromJsonString(Schema.Struct({ modelProvider: Schema.String }));

const agyPermissionFlag = '--dangerously-skip-permissions';

const agy = {
  id: 'agy',
  install: pathOrMise,
  permissions: {
    sandbox: 'host-default',
    preApprovedTools: null,
    args: [agyPermissionFlag],
    description: `${agyPermissionFlag} (session reports always-proceed)`,
  },
  invocation: {
    prompt: 'argument',
    resume: ['--conversation'],
    args: [
      '--print',
      arg.prompt,
      '--output-format',
      'stream-json',
      '--model',
      arg.model,
      arg.permissions,
      '--print-timeout',
      arg.timeout,
      arg.resume,
    ],
  },
  providerBaseUrlEnv: 'GOOGLE_GEMINI_BASE_URL',
  modelCallGranularity: 'call',
  perCallTiming: 'model-and-tool-calls',
  requiredFlags: [
    {
      args: ['--help'],
      flags: [
        '--print',
        '--output-format',
        '--conversation',
        '--model',
        agyPermissionFlag,
        '--print-timeout',
      ],
    },
  ],
  modelProbe: probeAgyModels,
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
        extraEnv: {},
        extraArgs: [],
        facts: { modelVariantsListed: JSON.stringify(variants) },
      };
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
    'none in the host; the runner stops the stream once the usage each finished step reports, priced from the table, passes what is left of the variant ceiling, and bounds wall time and model calls per turn',
} satisfies HostDescriptor;

const OpenCodeConfig = Schema.fromJsonString(
  Schema.Struct({
    $schema: Schema.optional(Schema.String),
    provider: Schema.optional(
      Schema.Record(
        Schema.String,
        Schema.Struct({
          options: Schema.optional(
            Schema.Struct({
              baseURL: Schema.optional(Schema.String),
            })
          ),
        })
      )
    ),
  })
);

const opencode = {
  id: 'opencode',
  install: pathOrMise,
  permissions: {
    sandbox: 'none',
    preApprovedTools: null,
    args: ['--auto'],
    description: '--auto (auto-approves tool permissions in a standalone session)',
  },
  invocation: {
    prompt: 'argument',
    resume: ['--session'],
    args: [
      'run',
      '--standalone',
      '--archived',
      arg.permissions,
      '--format',
      'json',
      '--model',
      arg.model,
      arg.resume,
      '--',
      arg.prompt,
    ],
  },
  modelCallGranularity: 'call',
  perCallTiming: 'model-and-tool-calls',
  requiredFlags: [
    {
      args: ['run', '--help'],
      flags: ['--standalone', '--archived', '--auto', '--format', '--model', '--session'],
    },
  ],
  modelProbe: probeOpenCodeModels,
  prepare: context =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const override = context.providerBaseUrl !== defaultBaseUrl(context.model);

      if (override) {
        const configDir = hostConfigDirectory(context.layout, 'opencode');

        yield* fs
          .makeDirectory(configDir, { recursive: true })
          .pipe(Effect.mapError(cause => setupFailed('opencode', 'opencode.json', String(cause))));
        const config = yield* Schema.encodeEffect(OpenCodeConfig)({
          provider: {
            [context.model.provider]: {
              options: { baseURL: `${context.providerBaseUrl}/v1` },
            },
          },
        }).pipe(Effect.mapError(cause => setupFailed('opencode', 'opencode.json', String(cause))));

        yield* fs
          .writeFileString(`${configDir}/opencode.json`, config)
          .pipe(Effect.mapError(cause => setupFailed('opencode', 'opencode.json', String(cause))));
      }

      return {
        modelId: `${context.model.provider}/${context.catalogId}`,
        extraEnv: {},
        extraArgs: [],
        facts: { baseUrlOverride: override ? `${context.providerBaseUrl}/v1` : 'none' },
      };
    }),
  parse: parseOpenCodeStream,
  modelCallCounter: countLines(line => line.includes('"type":"step_finish"')),
  lineCost: () => line => opencodeCostOnLine(line) ?? 0,
  costBound:
    'none in the host; the runner stops the stream once the cost each step_finish reports passes what is left of the variant ceiling, and bounds wall time and model calls per turn',
} satisfies HostDescriptor;

/** One descriptor per host, each under its own host ID. */
type HostDescriptorRegistry = { readonly [Id in HostId]: HostDescriptor & { readonly id: Id } };

export const HOST_DESCRIPTORS: HostDescriptorRegistry = {
  claude,
  codex,
  agy,
  pi,
  opencode,
};
