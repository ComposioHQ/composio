/**
 * Whether a host cell could run at all, found out without a Composio credential and without a
 * model request: is the host installed at the configured version, does it still document the
 * unattended flags the runner passes, can it reach each configured model, can the plugin be
 * installed. Run it before a batch so a blocked cell is known before any money is spent.
 */
import { Effect, Option, Result } from 'effect';
import * as FileSystem from 'effect/FileSystem';
import type { ChildProcessSpawner } from 'effect/process';
import {
  firstTaskConfig,
  type HostCondition,
  type HostConfig,
  type HostId,
  type ModelConfig,
  modelByLabel,
} from '../config';
import { missingFlags } from '../process';
import { Endpoints, type HostError } from '../services';
import { ADAPTERS, piListsModel } from './adapters';
import { type HostBlockReason, hostBlockOf } from './blocked';
import { baseEnvironment, hostConfigDirectory, type HostLayout } from './environment';
import { createLayout, type HostBinary, linkHostBinary, runStep } from './home';

type Platform = FileSystem.FileSystem | ChildProcessSpawner.ChildProcessSpawner;

export interface ModelPreflight {
  readonly label: string;
  /** The provider's catalog ID from the config; null when the config has none yet. */
  readonly requestedId: string | null;
  /** True or false when the host could be asked; null when it has no way to say without a request. */
  readonly resolvable: boolean | null;
  readonly detail: string;
}

export interface HostPreflight {
  readonly host: HostId;
  readonly condition: HostCondition;
  readonly installed: boolean;
  readonly source: 'path' | 'mise' | null;
  readonly version: string | null;
  readonly versionMatchesConfig: boolean;
  readonly canRunUnattended: { readonly ok: boolean; readonly detail: string };
  readonly providerCredentialPresent: boolean;
  readonly composioUserKeyPresent: boolean;
  readonly models: ReadonlyArray<ModelPreflight>;
  /** Null when the condition installs no plugin. */
  readonly pluginInstallable: boolean | null;
  readonly pluginDetail: string;
  /** Every reason a live cell of this host and condition would be blocked today, cheapest first. */
  readonly blocked: ReadonlyArray<HostBlockReason>;
}

export interface PreflightOptions {
  /** Let mise download a host that is neither on PATH nor in this package's cache. */
  readonly allowMise: boolean;
}

interface Probe {
  readonly layout: HostLayout;
  readonly host: HostConfig;
  /** The cell environment, with the provider credential when one is available. */
  readonly env: Readonly<Record<string, string>>;
  readonly credentialPresent: boolean;
}

/** A command's whole output, empty when it could not run. */
const output = (probe: Probe, args: ReadonlyArray<string>, timeoutSeconds = 60) =>
  runStep(probe.host.id, 'preflight', {
    command: probe.host.binary,
    args,
    env: probe.env,
    cwd: probe.layout.work,
    timeoutSeconds,
  }).pipe(
    Effect.map(completed => ({
      exitCode: completed.exitCode,
      text: `${completed.stdout}\n${completed.stderr}`,
    })),
    Effect.orElseSucceed(() => ({ exitCode: -1, text: '' }))
  );

type ModelCheck = (
  probe: Probe,
  models: ReadonlyArray<ModelConfig & { readonly catalogId: string }>
) => Effect.Effect<ReadonlyArray<Pick<ModelPreflight, 'resolvable' | 'detail'>>, never, Platform>;

const unknown =
  (detail: string): ModelCheck =>
  (_probe, models) =>
    Effect.succeed(models.map(() => ({ resolvable: null, detail })));

const needsCredential = (probe: Probe): string =>
  `${probe.host.binary} lists models only with ${probe.host.credentialEnv} set`;

const MODEL_CHECKS: Readonly<Record<HostId, ModelCheck>> = {
  claude: unknown('claude has no model listing; an unknown ID fails on the first request'),
  codex: (probe, models) =>
    output(probe, ['debug', 'models']).pipe(
      Effect.map(listing =>
        models.map(model =>
          listing.exitCode !== 0
            ? { resolvable: null, detail: `\`codex debug models\` exited ${listing.exitCode}` }
            : listing.text.includes(`"slug":"${model.catalogId}"`)
              ? { resolvable: true, detail: 'listed by `codex debug models`' }
              : { resolvable: false, detail: 'not listed by `codex debug models`' }
        )
      )
    ),
  pi: (probe, models) =>
    Effect.forEach(
      models,
      (model): Effect.Effect<Pick<ModelPreflight, 'resolvable' | 'detail'>, never, Platform> =>
        probe.credentialPresent
          ? output(probe, ['--list-models', model.catalogId], 90).pipe(
              Effect.map(listing =>
                piListsModel(listing.text, 'openrouter', model.catalogId)
                  ? { resolvable: true, detail: "in pi's built-in catalog" }
                  : // Pi sends any ID declared in models.json unchanged; whether the provider serves it shows on the first request.
                    {
                      resolvable: true,
                      detail: "not in pi's catalog; the runner declares it in models.json",
                    }
              )
            )
          : Effect.succeed({ resolvable: null, detail: needsCredential(probe) })
    ),
  agy: (probe, models) =>
    Effect.gen(function* () {
      if (!probe.credentialPresent) {
        return models.map(() => ({ resolvable: null, detail: needsCredential(probe) }));
      }
      const fs = yield* FileSystem.FileSystem;
      yield* fs
        .writeFileString(
          `${hostConfigDirectory(probe.layout, 'agy')}/settings.json`,
          '{"modelProvider":"gemini"}'
        )
        .pipe(Effect.ignore);
      const listing = yield* output(probe, ['models'], 90);
      const slugs = listing.text.split('\n').flatMap(line => line.split('\t')[0]?.trim() ?? []);
      return models.map(model => {
        const variants = slugs.filter(slug => slug.startsWith(`${model.catalogId}-`));
        return listing.exitCode !== 0
          ? { resolvable: null, detail: `\`agy models\` exited ${listing.exitCode}` }
          : slugs.includes(model.catalogId)
            ? { resolvable: true, detail: 'listed by `agy models`' }
            : variants.length > 0
              ? {
                  resolvable: true,
                  detail: `listed per reasoning effort only: ${variants.join(', ')}`,
                }
              : { resolvable: false, detail: 'not listed by `agy models`' };
      });
    }),
};

const checkModels = (probe: Probe): Effect.Effect<ReadonlyArray<ModelPreflight>, never, Platform> =>
  Effect.gen(function* () {
    const configured = probe.host.models.map(label => ({ label, model: modelByLabel(label) }));
    const resolved = configured.flatMap(({ model }) =>
      model !== undefined && model.catalogId !== null
        ? [{ ...model, catalogId: model.catalogId }]
        : []
    );
    const checked = yield* MODEL_CHECKS[probe.host.id](probe, resolved);
    return configured.map(({ label, model }): ModelPreflight => {
      const index = resolved.findIndex(candidate => candidate.label === label);
      const result = checked[index];
      return result === undefined || model === undefined
        ? {
            label,
            requestedId: null,
            resolvable: false,
            detail: model?.unresolved?.note ?? 'the config has no catalog ID for it',
          }
        : { label, requestedId: model.catalogId, ...result };
    });
  });

const checkUnattended = (probe: Probe) =>
  Effect.gen(function* () {
    const adapter = ADAPTERS[probe.host.id];
    const missing = yield* Effect.forEach(adapter.requiredFlags, required =>
      output(probe, required.args).pipe(
        Effect.map(help =>
          missingFlags(help.text, required.flags).map(
            flag => `${[probe.host.binary, ...required.args].join(' ')}: ${flag}`
          )
        )
      )
    );
    const absent = missing.flat();
    return absent.length === 0
      ? { ok: true, detail: adapter.permissionMode }
      : {
          ok: false,
          detail: `the installed ${probe.host.binary} no longer documents: ${absent.join('; ')}`,
        };
  });

const checkPlugin = (probe: Probe, condition: HostCondition) =>
  Effect.gen(function* () {
    const plugin = probe.host.plugin;
    if (plugin === null || condition !== 'plugin') {
      return { installable: null, detail: 'this condition installs no plugin' };
    }
    const help = yield* output(probe, ['plugin', '--help']);
    if (help.exitCode !== 0 || !help.text.includes('marketplace')) {
      return {
        installable: false,
        detail: `\`${probe.host.binary} plugin --help\` documents no marketplace command`,
      };
    }
    // The published installer adds the plugin's repository as a marketplace; it has to be reachable.
    const remote = yield* runStep(probe.host.id, 'preflight', {
      command: '/usr/bin/git',
      args: ['ls-remote', `https://github.com/${plugin.repository}.git`, 'HEAD'],
      env: { ...baseEnvironment(probe.layout, probe.host.id), GIT_TERMINAL_PROMPT: '0' },
      cwd: probe.layout.work,
      timeoutSeconds: 30,
    }).pipe(Effect.option);
    const head = Option.match(remote, {
      onNone: () => null,
      onSome: completed =>
        completed.exitCode === 0 ? (completed.stdout.split(/\s/)[0] ?? null) : null,
    });
    return head === null || head === ''
      ? { installable: false, detail: `https://github.com/${plugin.repository} is not reachable` }
      : { installable: true, detail: `${plugin.id} from ${plugin.repository} at ${head}` };
  });

const notInstalled = (
  host: HostConfig,
  condition: HostCondition,
  error: HostError,
  present: { readonly provider: boolean; readonly userKey: boolean }
): HostPreflight => ({
  host: host.id,
  condition,
  installed: false,
  source: null,
  version: null,
  versionMatchesConfig: false,
  canRunUnattended: { ok: false, detail: error.message },
  providerCredentialPresent: present.provider,
  composioUserKeyPresent: present.userKey,
  models: host.models.map(label => ({
    label,
    requestedId: modelByLabel(label)?.catalogId ?? null,
    resolvable: null,
    detail: 'the host is not installed',
  })),
  pluginInstallable: host.plugin === null || condition !== 'plugin' ? null : false,
  pluginDetail: 'the host is not installed',
  blocked: [hostBlockOf(error)?.reason ?? 'binary-not-installed'],
});

/** The preflight of one host and condition. It never fails: every problem is a field of the result. */
export const preflightHost = (
  host: HostConfig,
  condition: HostCondition,
  options: PreflightOptions = { allowMise: false }
): Effect.Effect<HostPreflight, never, Platform | Endpoints> =>
  Effect.gen(function* () {
    const endpoints = yield* Endpoints;
    const provider = modelByLabel(host.models[0] ?? '')?.provider;
    const credential =
      provider === undefined
        ? Option.none<string>()
        : yield* Effect.option(endpoints.providerCredential(provider));
    const present = {
      provider: Option.isSome(credential),
      userKey: Option.isSome(yield* Effect.option(endpoints.composioUserKey)),
    };
    const layout = yield* createLayout(host.id, `preflight-${host.id}-${condition}`);
    const linked = yield* Effect.result(
      linkHostBinary(layout, host, { allowMise: options.allowMise, enforceVersion: false })
    );
    if (Result.isFailure(linked)) return notInstalled(host, condition, linked.failure, present);
    const binary: HostBinary = linked.success;
    const probe: Probe = {
      layout,
      host,
      env: {
        ...baseEnvironment(layout, host.id),
        ...Option.match(credential, {
          onNone: () => ({}),
          onSome: value => ({ [ADAPTERS[host.id].credentialVariable(host)]: value }),
        }),
      },
      credentialPresent: present.provider,
    };
    const canRunUnattended = yield* checkUnattended(probe);
    const models = yield* checkModels(probe);
    const plugin = yield* checkPlugin(probe, condition);
    const versionMatchesConfig = binary.version === host.version;
    const blocked: ReadonlyArray<HostBlockReason> = [
      ...(versionMatchesConfig ? [] : (['version-mismatch'] as const)),
      ...(present.provider ? [] : (['provider-credential-missing'] as const)),
      ...(present.userKey ? [] : (['composio-user-key-missing'] as const)),
      ...(canRunUnattended.ok ? [] : (['cannot-run-unattended'] as const)),
      ...(plugin.installable === false ? (['setup-failed'] as const) : []),
    ];
    return {
      host: host.id,
      condition,
      installed: true,
      source: binary.source,
      version: binary.version,
      versionMatchesConfig,
      canRunUnattended,
      providerCredentialPresent: present.provider,
      composioUserKeyPresent: present.userKey,
      models,
      pluginInstallable: plugin.installable,
      pluginDetail: plugin.detail,
      blocked,
    };
  }).pipe(
    Effect.scoped,
    Effect.catch((error: HostError) =>
      Effect.succeed(notInstalled(host, condition, error, { provider: false, userKey: false }))
    )
  );

/** Every configured host and condition; each uses its own scratch home, so they run side by side. */
export const preflightAll = (
  options: PreflightOptions = { allowMise: false }
): Effect.Effect<ReadonlyArray<HostPreflight>, never, Platform | Endpoints> =>
  Effect.forEach(
    firstTaskConfig.hosts.flatMap(host => host.conditions.map(condition => ({ host, condition }))),
    ({ host, condition }) => preflightHost(host, condition, options),
    { concurrency: 4 }
  );
