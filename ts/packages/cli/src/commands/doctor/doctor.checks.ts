import { Duration, Effect, FileSystem, Layer, Option, Path } from 'effect';
import { readInstallId } from 'src/analytics/dispatch';
import { TELEMETRY_CONFIG } from 'src/config/telemetry';
import * as constants from 'src/constants';
import {
  inspectManagedSkill,
  selectManifestSkill,
  SKILL_RELEASE_TAG_FILENAME,
} from 'src/effects/install-skill';
import { isRejectedUserApiKey, keyFromEnv } from 'src/effects/rejected-user-api-key';
import { getVersion } from 'src/effects/version';
import { isLegacyPluginActive } from 'src/services/agent-hook-legacy-plugin';
import { hookExecutable, inspectHookRegistration } from 'src/services/agent-hook-registration';
import {
  COMPOSIO_AGENT_PLUGIN_ID,
  HOOK_HOST_PROFILES,
  type HookHost,
} from 'src/services/agent-host';
import { detectCodexHookTrust } from 'src/services/codex-hook-trust';
import { getSessionInfoByUserApiKey } from 'src/services/composio-account';
import { ComposioClientSingleton } from 'src/services/composio-clients';
import { NodeOs } from 'src/services/node-os';
import { NodeProcess } from 'src/services/node-process';
import { MANAGED_SKILL_NAME, readInstalledSkillMetadata } from 'src/services/skill-manifest';
import { readCachedStableUpgrade } from 'src/services/update-check';
import { ComposioUserContext, ComposioUserContextForInspection } from 'src/services/user-context';

export type DoctorStatus = 'ok' | 'warn' | 'fail' | 'skip';

export interface DoctorCheck {
  readonly id: string;
  readonly status: DoctorStatus;
  readonly detail: string;
  readonly fix?: string;
}

const check = (id: string, status: DoctorStatus, detail: string, fix?: string): DoctorCheck =>
  fix === undefined ? { id, status, detail } : { id, status, detail, fix };

const SESSION_CHECK_TIMEOUT = Duration.seconds(10);

const label = (host: HookHost) => HOOK_HOST_PROFILES[host].label;

const setupHooks = (host: HookHost) => `composio setup hooks --target ${host} --yes`;

export const cliVersionCheck = Effect.gen(function* () {
  const version = yield* getVersion;
  const upgrade = yield* readCachedStableUpgrade(version);

  return Option.match(upgrade, {
    onNone: () => check('cli.version', 'ok', `composio ${version}`),
    onSome: latest =>
      check(
        'cli.version',
        'warn',
        `composio ${version} is installed and ${latest} is available.`,
        'composio upgrade'
      ),
  });
});

// Reads the login without repairing `user_data.json` or `config.json`, so the doctor can name a
// file it cannot read instead of replacing it.
const inspectedLogin = Layer.provideMerge(
  ComposioClientSingleton.OverUserContext,
  ComposioUserContextForInspection
);

/** Whether a login is stored and, with `online`, whether Composio still accepts its key. */
export const authCheck = (online: boolean) =>
  Effect.gen(function* () {
    const ctx = yield* ComposioUserContext;
    // COMPOSIO_USER_API_KEY overrides any stored login, so logging in again cannot replace it.
    const rejected = (yield* keyFromEnv)
      ? check(
          'auth',
          'fail',
          'Composio rejected the API key in COMPOSIO_USER_API_KEY.',
          'Replace the key in COMPOSIO_USER_API_KEY'
        )
      : check('auth', 'fail', 'Composio rejected the stored API key.', 'composio login');

    if (Option.isNone(ctx.data.apiKey)) {
      return check('auth', 'fail', 'Not logged in.', 'composio login');
    }

    if (!online) {
      return check('auth', 'ok', 'An API key is stored. Run with --online to check it.');
    }

    const accepted = check('auth', 'ok', 'Composio accepted the stored API key.');

    // Unlike `composio whoami`, this never links the analytics identity.
    return yield* getSessionInfoByUserApiKey({
      userApiKey: ctx.data.apiKey.value,
      orgId: Option.getOrUndefined(ctx.data.orgId),
    }).pipe(
      Effect.timeoutOption(SESSION_CHECK_TIMEOUT),
      Effect.map(
        Option.match({
          onSome: () => accepted,
          onNone: () =>
            check(
              'auth',
              'warn',
              'Composio did not answer the session check in time.',
              'composio doctor --online'
            ),
        })
      ),
      // A session the CLI cannot fully read still proves the key works, as in `composio whoami`.
      Effect.catchTag('services/HttpDecodingError', () => Effect.succeed(accepted)),
      Effect.catch(error =>
        Effect.succeed(
          isRejectedUserApiKey(error)
            ? rejected
            : check(
                'auth',
                'warn',
                'Could not reach Composio to check the stored API key.',
                'Check your network connection, then run `composio doctor --online`'
              )
        )
      )
    );
  }).pipe(
    Effect.provide(inspectedLogin),
    Effect.catchTag('services/UserDataReadError', ({ file }) =>
      Effect.succeed(check('auth', 'fail', `Could not read ${file}.`, 'composio login'))
    )
  );

/** Whether `~/.agents/skills/composio-cli` holds an install from a CLI release tag. */
const releaseTagSkillInstalled = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const { homedir } = yield* NodeOs;

  return yield* fs
    .exists(path.join(homedir, '.agents', 'skills', MANAGED_SKILL_NAME, SKILL_RELEASE_TAG_FILENAME))
    .pipe(Effect.orElseSucceed(() => false));
});

export const skillInstalledCheck = (hosts: ReadonlyArray<HookHost>) =>
  Effect.gen(function* () {
    const metadata = yield* readInstalledSkillMetadata;
    const install =
      hosts.length > 0 ? `composio setup skill ${hosts[0]}` : 'composio setup skill claude';

    if (Option.isNone(metadata)) {
      return (yield* releaseTagSkillInstalled)
        ? check(
            'skill.installed',
            'warn',
            'The composio-cli skill comes from a CLI release, so it does not follow the skill manifest.',
            install
          )
        : check('skill.installed', 'fail', 'The composio-cli skill is not installed.', install);
    }

    const { version, variant } = metadata.value;
    const linked = yield* Effect.filter(hosts, host =>
      Effect.map(inspectManagedSkill(host), Option.isSome)
    );
    const unlinked = hosts.filter(host => !linked.includes(host));
    const installed = `composio-cli ${version} (${variant})`;

    if (unlinked.length > 0) {
      return check(
        'skill.installed',
        'warn',
        `${installed} is installed but not linked for ${unlinked.map(label).join(' or ')}.`,
        unlinked.map(host => `composio setup skill ${host}`).join(' && ')
      );
    }

    return check(
      'skill.installed',
      'ok',
      linked.length > 0 ? `${installed}, linked for ${linked.map(label).join(' and ')}.` : installed
    );
  });

/** Compares the installed skill with the variant the skill manifest would assign now. */
export const skillAssignmentCheck = (online: boolean, hosts: ReadonlyArray<HookHost>) =>
  Effect.gen(function* () {
    if (!online) {
      return check(
        'skill.assignment',
        'skip',
        'Run with --online to compare with the skill manifest.'
      );
    }

    const installed = yield* readInstalledSkillMetadata;

    if (Option.isNone(installed)) {
      return check('skill.assignment', 'skip', 'No manifest-managed skill is installed.');
    }

    const selected = yield* selectManifestSkill(installed);

    if (Option.isNone(selected)) {
      return check(
        'skill.assignment',
        'warn',
        'Could not read a skill manifest that applies to this CLI.'
      );
    }

    const current = installed.value;
    const next = selected.value;
    const refresh = `composio setup skill ${hosts[0] ?? 'claude'}`;

    if (next.variant !== current.variant) {
      return check(
        'skill.assignment',
        'warn',
        `The manifest now assigns ${next.variant} ${next.version}; ${current.variant} ${current.version} is installed.`,
        refresh
      );
    }

    if (next.version !== current.version || next.sha256 !== current.sha256) {
      return check(
        'skill.assignment',
        'warn',
        `The manifest has ${next.variant} ${next.version}; ${current.version} is installed.`,
        refresh
      );
    }

    return check(
      'skill.assignment',
      'ok',
      `The manifest still assigns ${current.variant} ${current.version}.`
    );
  });

type Registration = Effect.Success<ReturnType<typeof inspectHookRegistration>>;

const registeredCheck = (host: HookHost, registration: Registration) => {
  const id = `hooks.${host}.registered`;
  const missing = registration.events.filter(({ executables }) => executables.length === 0);

  if (missing.length === 0) {
    return check(id, 'ok', `Registered in ${registration.file}.`);
  }

  return check(
    id,
    'fail',
    `${missing.map(({ event }) => event).join(' and ')} ${missing.length === 1 ? 'is' : 'are'} not registered in ${registration.file}.`,
    setupHooks(host)
  );
};

const binaryCheck = (host: HookHost, registration: Registration) =>
  Effect.gen(function* () {
    const id = `hooks.${host}.binary`;
    const executables = [...new Set(registration.events.flatMap(({ executables }) => executables))];

    if (executables.length === 0) return check(id, 'skip', 'No Composio hooks are registered.');

    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const { execPath } = yield* NodeProcess;
    const running = hookExecutable(path, execPath);
    const absent = yield* Effect.filter(executables, executable =>
      executable === 'composio'
        ? Effect.succeed(false)
        : Effect.map(
            fs.exists(executable).pipe(Effect.orElseSucceed(() => false)),
            exists => !exists
          )
    );

    if (absent.length > 0) {
      return check(
        id,
        'fail',
        `The hooks run ${absent.join(' and ')}, which does not exist.`,
        setupHooks(host)
      );
    }

    const others = executables.filter(executable => executable !== running);

    if (running !== 'composio' && others.length > 0) {
      return check(
        id,
        'warn',
        `The hooks run ${others.join(' and ')}, not this CLI at ${running}.`,
        setupHooks(host)
      );
    }

    return check(
      id,
      'ok',
      executables.length === 1 && executables[0] === 'composio'
        ? 'The hooks run `composio` from PATH.'
        : `The hooks run ${executables.join(' and ')}.`
    );
  });

const TRUST_FIX =
  'Start Codex, choose "Review hooks" at the "Hooks need review" prompt, or open `/hooks`, and trust the two Composio CLI hooks.';

const codexTrustCheck = (registration: Registration) =>
  Effect.gen(function* () {
    const id = 'hooks.codex.trust';

    if (registration.events.every(({ executables }) => executables.length === 0)) {
      return check(id, 'skip', 'No Composio hooks are registered.');
    }

    const trust = yield* detectCodexHookTrust;

    switch (trust) {
      case 'trusted':
        return check(id, 'ok', 'Codex trusts the Composio CLI hooks.');
      case 'untrusted':
        return check(
          id,
          'fail',
          'Codex has not trusted the Composio CLI hooks, so it does not run them.',
          TRUST_FIX
        );
      case 'modified':
        return check(
          id,
          'fail',
          'The Composio CLI hooks changed since Codex trusted them, so it does not run them.',
          TRUST_FIX
        );
      case 'unknown':
        return check(
          id,
          'warn',
          'Could not ask `codex app-server` whether Codex trusts the Composio CLI hooks.',
          TRUST_FIX
        );
    }
  });

/** Whether the CLI hooks are in the host's configuration, as far as the doctor could read it. */
type CliHooks =
  { readonly _tag: 'Registered' | 'Missing' } | { readonly _tag: 'Unread'; readonly file: string };

/** Who serves the hooks. The enabled plugin and the CLI hooks are both valid owners. */
const ownerCheck = (host: HookHost, cliHooks: CliHooks) =>
  Effect.map(isLegacyPluginActive(host), pluginServes => {
    const id = `hooks.${host}.owner`;

    if (pluginServes) {
      return check(
        id,
        'ok',
        `Hooks served by the ${COMPOSIO_AGENT_PLUGIN_ID} plugin. The CLI hooks stand by while it is enabled.`
      );
    }

    switch (cliHooks._tag) {
      case 'Registered':
        return check(id, 'ok', 'Hooks served by the Composio CLI.');
      case 'Missing':
        return check(id, 'skip', 'No Composio hooks are registered.');
      case 'Unread':
        return check(id, 'skip', `Could not read ${cliHooks.file}.`);
    }
  });

/** Every hook check for `host`, in report order. */
export const hookChecks = (host: HookHost) =>
  inspectHookRegistration(host).pipe(
    Effect.matchEffect({
      onFailure: error =>
        Effect.map(ownerCheck(host, { _tag: 'Unread', file: error.file }), owner => {
          const unread = (name: string) =>
            check(`hooks.${host}.${name}`, 'skip', `Could not read ${error.file}.`);

          return [
            check(
              `hooks.${host}.registered`,
              'fail',
              `${error.file}: ${error.reason}.`,
              `Repair ${error.file}, then run \`${setupHooks(host)}\``
            ),
            unread('binary'),
            ...(host === 'codex' ? [unread('trust')] : []),
            owner,
          ];
        }),
      onSuccess: registration =>
        Effect.all([
          Effect.succeed(registeredCheck(host, registration)),
          binaryCheck(host, registration),
          ...(host === 'codex' ? [codexTrustCheck(registration)] : []),
          ownerCheck(host, {
            _tag: registration.events.some(({ executables }) => executables.length > 0)
              ? 'Registered'
              : 'Missing',
          }),
        ]),
    })
  );

/** Whether CLI events are sent, every reason they are not, and whether an install ID exists. */
export const telemetryCheck = Effect.gen(function* () {
  const optOuts = yield* Effect.orDie(TELEMETRY_CONFIG.ACTIVE_OPT_OUTS);
  const projectKey = yield* Effect.orDie(TELEMETRY_CONFIG.POSTHOG_PROJECT_API_KEY);
  const installId = yield* readInstallId;
  const reasons = [
    constants.POSTHOG_ENABLED ? '' : 'This build sends no events (POSTHOG_ENABLED is false).',
    optOuts.length > 0 ? `Turned off by ${optOuts.join(', ')}.` : '',
    projectKey.length > 0 ? '' : 'No PostHog project key is set.',
  ].filter(Boolean);
  const state = reasons.length > 0 ? `Off. ${reasons.join(' ')}` : 'On.';

  return check(
    'telemetry',
    'ok',
    `${state} Install ID ${Option.isSome(installId) ? 'present' : 'absent'}.`
  );
});
