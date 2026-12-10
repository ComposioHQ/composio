/**
 * Drives one host variant: clean home, published Composio setup, every user turn in one session,
 * and the normalized trace with the artifacts that say what the condition consisted of.
 */
import { Effect, Layer } from 'effect';
import * as FileSystem from 'effect/FileSystem';
import type { HttpClient } from 'effect/http';
import type { ChildProcessSpawner } from 'effect/process';
import type * as Scope from 'effect/Scope';
import { firstTaskConfig, type FirstTaskConfig } from '../config';
import type { TraceEvent } from '../domain';
import type { VariantPathsListener } from '../llm/normalize';
import { Endpoints, type HostVariant, type HostError, type HostRun, HostRunner } from '../services';
import {
  checkHostPlatform,
  HOST_DESCRIPTORS,
  prepareHost,
  type HostDescriptor,
  type LineMeter,
} from './descriptors';
import { turnCommand } from './invocation';
import {
  cannotRunUnattended,
  variantNameOf,
  composioUserKeyMissing,
  malformedOutput,
  modelUnresolved,
  providerCredentialMissing,
  publishedSetupFailed,
  setupFailed,
} from './blocked';
import { CONDITION_ARTIFACTS, pluginLoadedOf } from './condition';
import { type ComposioTarget, hostEnvironment, type NamedSecret, scrubber } from './environment';
import {
  createLayout,
  installCli,
  linkHostBinary,
  onParentPath,
  selectOrg,
  type HostBinary,
} from './home';
import {
  conditionDifferences,
  inventoryArtifacts,
  pluginSetupFault,
  takeInventory,
} from './inventory';
import { causeText, runLines, type Streamed, tail } from '../process';
import {
  composioInvocations,
  finalEvent,
  type FinalEvent,
  lastCliExitStatus,
  type ParsedTurn,
  scrubTrace,
} from './trace';

type Platform = FileSystem.FileSystem | ChildProcessSpawner.ChildProcessSpawner;

export interface HostRunOptions {
  /**
   * `required`: a variant without the Composio user key is blocked before anything is installed.
   * `absent`: the variant runs with the CLI logged out, which is what a first-time user gets
   * today; it exists to observe that experience, not to produce a graded row.
   */
  readonly composioLogin: 'required' | 'absent';
  /** Install a host that is not on PATH through mise, into this package's cache only. */
  readonly allowMise: boolean;
  /** Tighter bounds than the config's for one run (a smoke, a test). Unset fields keep the config's. */
  readonly budget?: Partial<FirstTaskConfig['budget']>;
  /** Told the variant's paths as they are made, before the host sends anything: a recording's normalizer. */
  readonly paths?: VariantPathsListener;
  /** Puts `composio` in the variant's home. The published installer, unless a test stands in. */
  readonly installCli?: typeof installCli;
}

export const defaultHostRunOptions: HostRunOptions = { composioLogin: 'required', allowMise: true };

/** What a host prints when it wants a person: a login, an approval, a browser. */
const NEEDS_A_PERSON =
  /authentication required|not logged in|please run \/login|run `?codex login|sign in|interactive|no api key|api key (is )?(missing|not set|required)/i;

/** What a host relays when the provider does not serve the model it was asked for. */
const MODEL_REFUSED =
  /model_not_found|model[^\n]{0,80}(not found|no longer available|does not exist|is not supported|not available)|unknown model/i;

interface TurnOutcome {
  readonly parsed: ParsedTurn;
  readonly events: ReadonlyArray<TraceEvent>;
  readonly final: FinalEvent;
}

const withFinal = (parsed: ParsedTurn, final: FinalEvent): ReadonlyArray<TraceEvent> => [
  ...parsed.events.filter(event => event.type !== 'final'),
  final,
];

const finalOf = (parsed: ParsedTurn, turn: number): FinalEvent =>
  parsed.events.find((event): event is FinalEvent => event.type === 'final') ??
  finalEvent(turn, '', 'error', 'the host reported no result');

/** Reads one finished turn: a run cut short by a bound still yields its partial trace. */
const settleTurn = (params: {
  readonly descriptor: HostDescriptor;
  readonly streamed: Streamed;
  readonly turn: number;
  readonly wallSeconds: number;
  readonly modelLabel: string;
}): Effect.Effect<TurnOutcome, HostError> =>
  Effect.gen(function* () {
    const { descriptor, streamed, turn } = params;
    const parsed = descriptor.parse(streamed.lines, turn);
    const reported = finalOf(parsed, turn);
    const ranAModel = parsed.events.some(event => event.type === 'model');

    if (streamed.end.by === 'timeout') {
      const final = finalEvent(
        turn,
        reported.text,
        'timeout',
        `variant wall time of ${params.wallSeconds}s ran out`
      );

      return { parsed, events: withFinal(parsed, final), final };
    }

    if (streamed.end.by === 'stop') {
      const ended = streamed.end.reason === 'budget' ? 'budget' : 'max-model-calls';
      const final = finalEvent(
        turn,
        reported.text,
        ended,
        `the runner stopped the host: ${streamed.end.reason}`
      );

      return { parsed, events: withFinal(parsed, final), final };
    }

    const output = `${streamed.stderr}\n${streamed.lines.join('\n')}`;

    if (!ranAModel) {
      const waiting = parsed.unattended ?? (NEEDS_A_PERSON.test(output) ? tail(output, 300) : null);

      if (waiting !== null) return yield* cannotRunUnattended(descriptor.id, waiting, tail(output));

      if (MODEL_REFUSED.test(output)) {
        return yield* modelUnresolved(
          descriptor.id,
          params.modelLabel,
          reported.detail ?? tail(output, 300)
        );
      }

      if (streamed.end.exitCode !== 0) {
        return yield* setupFailed(
          descriptor.id,
          'host-run',
          `exited ${streamed.end.exitCode} before any model response`,
          tail(output)
        );
      }

      if (
        streamed.lines.length > 0 &&
        parsed.unreadLines === streamed.lines.filter(line => line.trim() !== '').length
      ) {
        return yield* malformedOutput(descriptor.id, `turn ${turn}`, tail(output, 300));
      }
    }

    return { parsed, events: parsed.events, final: reported };
  });

/**
 * How one turn's stream is stopped: past the model-call cap, or once the money the stream has
 * reported so far for the turn passes what is left of the variant ceiling. `meter` prices the
 * host's own usage (`descriptors.ts`) and is null when this runner cannot price the stream.
 */
export const streamStop = (params: {
  readonly modelCalls: (line: string) => number;
  readonly maxModelCalls: number;
  readonly meter: LineMeter | null;
  readonly remainingBudget: number;
}): ((line: string) => string | null) => {
  let spent = 0;
  return line => {
    if (params.modelCalls(line) > params.maxModelCalls) return 'max-model-calls';

    spent += params.meter?.(line) ?? 0;
    return spent > params.remainingBudget ? 'budget' : null;
  };
};

/**
 * What a turn is charged when nothing about its spend can be read: the whole variant ceiling. A
 * host whose stream carries neither usage nor a cost cannot be metered in flight, so the turn it
 * did run is charged the most it could have spent rather than read as free; the variant then starts
 * no other turn. Every model in `first-task.config.ts` has a price, so this only fires for a
 * model the price table cannot price.
 */
export const unmeteredTurnCharge = (params: {
  readonly meter: LineMeter | null;
  readonly reported: number | null;
  readonly maxVariantCost: number;
}): number => (params.meter === null && params.reported === null ? params.maxVariantCost : 0);

/**
 * Runs a variant end to end. Blocks are checked cheapest first and in a fixed order: host binary,
 * its version, the provider credential, the Composio user key; only then is anything installed.
 */
export const runHostVariant = (
  variant: HostVariant,
  options: HostRunOptions = defaultHostRunOptions
): Effect.Effect<HostRun, HostError, Platform | HttpClient.HttpClient | Endpoints | Scope.Scope> =>
  Effect.gen(function* () {
    const { host, model, condition } = variant;
    const { environment } = firstTaskConfig;
    const budget = { ...firstTaskConfig.budget, ...options.budget };
    const descriptor = HOST_DESCRIPTORS[host.id];

    yield* checkHostPlatform(descriptor);
    const endpoints = yield* Endpoints;
    const fs = yield* FileSystem.FileSystem;
    const started = Date.now();

    if (!host.conditions.includes(condition)) {
      return yield* setupFailed(host.id, 'condition', `${host.id} has no condition ${condition}`);
    }

    if (model.catalogId === null) {
      return yield* modelUnresolved(
        host.id,
        model.label,
        model.unresolved?.note ?? 'the config has no catalog ID for it'
      );
    }

    const catalogId = model.catalogId;
    const layout = yield* createLayout(host.id, variantNameOf(host.id, condition, model.label));

    options.paths?.layout(layout);
    const onPath = onParentPath(host.binary) !== null;
    const allowMise = options.allowMise && descriptor.install.method === 'path-or-mise';
    // What PATH finds may be a mise shim or a release the host updated itself to; when mise is
    // allowed, either case falls through to installing the pinned release below.
    const binaryOptions = { method: descriptor.install.method, enforceVersion: true };
    const early = linkHostBinary(layout, host, { ...binaryOptions, allowMise: false });

    let linkedEarly: HostBinary | null = null;

    if (!allowMise) {
      linkedEarly = yield* early;
    } else if (onPath) {
      linkedEarly = yield* early.pipe(Effect.orElseSucceed(() => null));
    }

    const credential: NamedSecret = {
      name: descriptor.credentialEnv ?? host.credentialEnv,
      value: yield* endpoints
        .providerCredential(model.provider)
        .pipe(Effect.mapError(() => providerCredentialMissing(host.id, host.credentialEnv))),
    };
    const userKey: NamedSecret | null =
      options.composioLogin === 'absent'
        ? null
        : {
            name: environment.userKeyEnv,
            value: yield* endpoints.composioUserKey.pipe(
              Effect.mapError(() => composioUserKeyMissing(host.id, environment.userKeyEnv))
            ),
          };
    const scrub = scrubber(userKey === null ? [credential] : [credential, userKey]);
    // A host that is not on PATH is installed only now, once nothing cheaper blocks the variant.
    const binary =
      linkedEarly ?? (yield* linkHostBinary(layout, host, { ...binaryOptions, allowMise: true }));

    options.paths?.hostBinary(binary.path);

    const composio: ComposioTarget = {
      baseUrl: endpoints.composioBaseUrl,
      webUrl: endpoints.composioWebUrl,
      userKey,
    };
    const before = yield* takeInventory(layout, host);
    const cli = yield* (options.installCli ?? installCli)({ layout, host, condition, composio });

    yield* selectOrg({ layout, host, composio });
    const after = yield* takeInventory(layout, host);
    // The installer exited 0; whether it left the plugin as published is checked before any model is paid for.
    const fault = pluginSetupFault(condition, host.plugin?.id ?? null, after);

    if (fault !== null) {
      return yield* publishedSetupFailed(
        host.id,
        fault.step,
        fault.detail,
        `${cli.command} | plugins listed by ${host.binary}: ${JSON.stringify(
          after.plugins.map(plugin => `${plugin.id}${plugin.enabled ? '' : ' (disabled)'}`)
        )}`
      );
    }

    const baseEnv = hostEnvironment({ layout, host: host.id, credential, composio });
    const prepared = yield* prepareHost(descriptor, {
      layout,
      host,
      model,
      catalogId,
      env: baseEnv,
      providerBaseUrl: endpoints.providerBaseUrl(model.provider),
    });
    const env = { ...baseEnv, ...prepared.extraEnv };
    const probe =
      host.plugin === null || descriptor.pluginProbe === undefined
        ? null
        : yield* descriptor.pluginProbe({ layout, host, env }, host.plugin.id);
    const events: Array<TraceEvent> = [];

    let sessionId: string | null = null;
    let sessionFacts: Readonly<Record<string, string>> = {};
    let observedModelId: string | null = null;
    let costReported: number | null = null;
    // Money charged to a turn the stream could not report: the variant ceiling, once (`unmeteredTurnCharge`).
    let unmetered = 0;
    let turnsRun = 0;
    let meteredSpent = 0;
    const turnTimings: Array<NonNullable<HostRun['turnTimings']>[number]> = [];

    for (const [index, prompt] of variant.userTurns.entries()) {
      const turn = index + 1;
      const wallSeconds = budget.variantWallTimeSeconds - (Date.now() - started) / 1000;

      events.push({ type: 'user', turn, text: prompt });

      if (wallSeconds <= 1) {
        events.push(finalEvent(turn, '', 'timeout', 'no wall time was left for this turn'));
        break;
      }

      const meter = descriptor.lineCost(model);

      let turnMetered = 0;
      const trackMeter =
        meter === null
          ? null
          : (line: string): number => {
              const delta = meter(line);

              turnMetered += delta;
              return delta;
            };
      const priorSpent = Math.max(costReported ?? 0, meteredSpent);
      const remainingBudget = Math.max(0.01, budget.maxVariantCost - priorSpent - unmetered);
      const command = turnCommand(descriptor, {
        prepared,
        prompt,
        sessionId,
        remainingBudget,
        wallSeconds,
      });
      const modelCalls = descriptor.modelCallCounter();
      const turnStartedAtMs = Date.now();
      const streamed = yield* runLines({
        command: host.binary,
        args: command.args,
        stdin: command.stdin,
        env,
        cwd: layout.work,
        timeout: `${wallSeconds} seconds`,
        stop: streamStop({
          modelCalls,
          maxModelCalls: budget.maxModelCallsPerTurn,
          meter: trackMeter,
          remainingBudget,
        }),
      }).pipe(
        Effect.mapError(failure =>
          setupFailed(host.id, 'host-run', failure.message, causeText(failure.cause))
        )
      );

      turnTimings.push({ turn, startedAtMs: turnStartedAtMs, endedAtMs: Date.now() });
      yield* Effect.gen(function* () {
        yield* fs.writeFileString(
          `${layout.logs}/turn-${turn}.jsonl`,
          scrub(streamed.lines.join('\n'))
        );
        yield* fs.writeFileString(`${layout.logs}/turn-${turn}.stderr`, scrub(streamed.stderr));
      }).pipe(Effect.mapError(cause => setupFailed(host.id, 'logs', String(cause))));

      const outcome = yield* settleTurn({
        descriptor,
        streamed,
        turn,
        wallSeconds: budget.variantWallTimeSeconds,
        modelLabel: model.label,
      });

      turnsRun = turn;
      events.push(...scrubTrace(outcome.events, scrub));

      if (turn === 1) sessionFacts = outcome.parsed.facts;

      sessionId = outcome.parsed.sessionId ?? sessionId;
      observedModelId = outcome.parsed.observedModelId ?? observedModelId;
      meteredSpent += turnMetered;
      const cost = outcome.parsed.cost;

      if (cost !== null) {
        costReported = cost.scope === 'session' ? cost.amount : (costReported ?? 0) + cost.amount;
      } else if (turnMetered > 0) {
        costReported = (costReported ?? 0) + turnMetered;
      } else if (unmetered === 0) {
        unmetered = unmeteredTurnCharge({
          meter,
          reported: costReported,
          maxVariantCost: budget.maxVariantCost,
        });
      }

      if (outcome.final.ended !== 'answered') break;

      // The ceiling is charged to a turn nothing could report: another turn would be unmetered too.
      if (unmetered > 0) break;

      if (turn < variant.userTurns.length && sessionId === null) {
        return yield* malformedOutput(
          host.id,
          `turn ${turn}`,
          'the stream carried no session id to resume'
        );
      }
    }

    if (sessionId !== null && descriptor.recordedModel !== undefined) {
      observedModelId = (yield* descriptor.recordedModel(layout, sessionId)) ?? observedModelId;
    }

    const trace = { events };
    const invocations = composioInvocations(trace);
    const pluginId = host.plugin?.id ?? null;
    const sessionSaid =
      pluginId === null ? null : (descriptor.sessionLoadedPlugin?.(sessionFacts, pluginId) ?? null);
    const loaded = sessionSaid ?? probe?.loaded ?? null;

    const pluginLoadedSource = (): string => {
      if (pluginId === null) return 'the host has no Composio plugin';

      return sessionSaid !== null
        ? "the session's own init event"
        : (probe?.source ?? 'not reported by host');
    };

    return {
      trace,
      artifacts: {
        host: host.id,
        hostVersion: binary.version,
        hostBinarySource: binary.source,
        hostInterpreters: JSON.stringify(binary.interpreters),
        condition,
        permissionMode: descriptor.permissions.description,
        sandboxMode: descriptor.permissions.sandbox,
        costBound: descriptor.costBound,
        ...(unmetered > 0 && {
          unmeteredTurnCeiling: `the runner could not price this host's stream, so it charged the turn it ran the whole variant ceiling of ${firstTaskConfig.budget.currency} ${unmetered.toFixed(2)} and started no other`,
        }),
        modelCallGranularity: descriptor.modelCallGranularity,
        modelArgument: prepared.modelId,
        credentialNames: JSON.stringify(
          [
            credential.name === host.credentialEnv
              ? credential.name
              : `${credential.name} (value of ${host.credentialEnv})`,
            ...(userKey === null ? [] : [userKey.name]),
          ].sort()
        ),
        environmentVariables: JSON.stringify(Object.keys(env).sort()),
        composioLogin:
          userKey === null ? 'none (CLI logged out)' : `${userKey.name} in the environment`,
        composioBaseUrl: composio.baseUrl,
        composioWebUrl: composio.webUrl,
        cliReleaseTag: cli.releaseTag,
        cliVersion: cli.version,
        cliBinarySha256: cli.binarySha256,
        cliChecksumLine: cli.release.checksumLine,
        cliArchiveMatchesChecksum: String(cli.release.archiveMatchesChecksum),
        cliBinaryMatchesRelease: String(cli.binaryMatchesRelease),
        cliInstallCommand: cli.command,
        cliPluginSetup: cli.pluginSetup,
        cliInstallerSha256: cli.installerSha256,
        ...inventoryArtifacts(after, pluginId),
        [CONDITION_ARTIFACTS.pluginLoaded]: pluginLoadedOf(pluginId, loaded),
        [CONDITION_ARTIFACTS.pluginLoadedSource]: pluginLoadedSource(),
        [CONDITION_ARTIFACTS.conditionDifferences]: JSON.stringify(
          conditionDifferences(before, after, pluginId)
        ),
        ...prepared.facts,
        ...probe?.facts,
        ...sessionFacts,
        turnsRun: String(turnsRun),
        composioInvocations: JSON.stringify(
          invocations.map(invocation => ({
            turn: invocation.turn,
            command: invocation.command,
            exitCode: invocation.exitCode,
          }))
        ),
      },
      cliExitStatus: lastCliExitStatus(trace),
      observedModelId,
      costReported,
      turnTimings,
    };
  });

/** The live `HostRunner`: every variant needs the Composio user key. */
export const hostRunnerLayer = (
  options: HostRunOptions = defaultHostRunOptions
): Layer.Layer<HostRunner, never, Platform | HttpClient.HttpClient | Endpoints> =>
  Layer.effect(
    HostRunner,
    Effect.gen(function* () {
      const context = yield* Effect.context<Platform | HttpClient.HttpClient | Endpoints>();

      return HostRunner.of({
        run: variant => Effect.provide(runHostVariant(variant, options), context),
      });
    })
  );

export const HostRunnerLive = hostRunnerLayer();
