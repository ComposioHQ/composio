/**
 * Whether a host variant could run at all, found out without a Composio credential and without a
 * model request: is the host installed at the configured version, does it still document the
 * unattended flags the runner passes, can it reach each configured model, can the plugin be
 * installed. Run it before a batch so a blocked variant is known before any money is spent.
 */
import { Effect, Option, Result } from 'effect';
import type * as FileSystem from 'effect/FileSystem';
import type { ChildProcessSpawner } from 'effect/process';
import {
  firstTaskConfig,
  type HostCondition,
  type HostConfig,
  type HostId,
  modelByLabel,
} from '../config';
import { missingFlags } from '../process';
import { Endpoints, type HostError } from '../services';
import { checkHostPlatform, HOST_DESCRIPTORS } from './descriptors';
import { type HostBlockReason, hostBlockOf } from './blocked';
import { baseEnvironment } from './environment';
import { createLayout, type HostBinary, linkHostBinary, runStep } from './home';
import { probeOutput, type ModelAvailability, type Probe } from './model-probes';

type Platform = FileSystem.FileSystem | ChildProcessSpawner.ChildProcessSpawner;

export interface ModelPreflight extends ModelAvailability {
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
  /** Every reason a live variant of this host and condition would be blocked today, cheapest first. */
  readonly blocked: ReadonlyArray<HostBlockReason>;
}

export interface PreflightOptions {
  /** Let mise download a host that is neither on PATH nor in this package's cache. */
  readonly allowMise: boolean;
}

const checkModels = (probe: Probe): Effect.Effect<ReadonlyArray<ModelPreflight>, never, Platform> =>
  Effect.gen(function* () {
    const configured = probe.host.models.map(label => ({ label, model: modelByLabel(label) }));
    const resolved = configured.flatMap(({ model }) =>
      model !== undefined && model.catalogId !== null
        ? [{ ...model, catalogId: model.catalogId }]
        : []
    );
    const descriptor = HOST_DESCRIPTORS[probe.host.id];
    const checked =
      descriptor.modelProbe === undefined
        ? resolved.map(() => ({
            resolvable: null,
            detail: `${probe.host.binary} has no model listing; an unknown ID fails on the first request`,
          }))
        : yield* descriptor.modelProbe(probe, resolved);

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
    const descriptor = HOST_DESCRIPTORS[probe.host.id];
    const missing = yield* Effect.forEach(descriptor.requiredFlags, required =>
      probeOutput(probe, required.args).pipe(
        Effect.map(help =>
          missingFlags(help.text, required.flags).map(
            flag => `${[probe.host.binary, ...required.args].join(' ')}: ${flag}`
          )
        )
      )
    );
    const absent = missing.flat();

    return absent.length === 0
      ? { ok: true, detail: descriptor.permissions.description }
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

    const help = yield* probeOutput(probe, ['plugin', '--help']);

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
    const descriptor = HOST_DESCRIPTORS[host.id];

    yield* checkHostPlatform(descriptor);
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
      linkHostBinary(layout, host, {
        method: descriptor.install.method,
        allowMise: options.allowMise,
        enforceVersion: false,
      })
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
          onSome: value => ({ [descriptor.credentialEnv ?? host.credentialEnv]: value }),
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
