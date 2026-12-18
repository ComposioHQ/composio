import { Effect, FileSystem, Option, Path, Result } from 'effect';
import { readInstallId } from 'src/analytics/dispatch';
import { TELEMETRY_CONFIG } from 'src/config/telemetry';
import * as constants from 'src/constants';
import { inspectManagedSkill, SKILL_RELEASE_TAG_FILENAME } from 'src/effects/install-skill';
import { getVersion } from 'src/effects/version';
import { isLegacyPluginActive } from 'src/services/agent-hook-legacy-plugin';
import { hookExecutable, inspectHookRegistration } from 'src/services/agent-hook-registration';
import {
  COMPOSIO_AGENT_PLUGIN_ID,
  HOOK_HOST_PROFILES,
  type HookHost,
} from 'src/services/agent-host';
import { detectCodexHookTrust } from 'src/services/codex-hook-trust';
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

/**
 * `text` without control or format characters, so a path or name read from a file cannot drive
 * the terminal or reorder what it shows, in the checklist or in the JSON report.
 */
const printable = (text: string) => text.replace(/[\p{Cc}\p{Cf}]/gu, '');

const check = (id: string, status: DoctorStatus, detail: string, fix?: string): DoctorCheck =>
  fix === undefined
    ? { id, status, detail: printable(detail) }
    : { id, status, detail: printable(detail), fix: printable(fix) };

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

/** Whether a login is stored, read without creating, repairing, or migrating any file. */
export const authCheck = Effect.map(ComposioUserContext, ctx =>
  ctx.isLoggedIn()
    ? check('auth', 'ok', 'An API key is stored. `composio whoami` checks it with Composio.')
    : check('auth', 'fail', 'Not logged in.', 'composio login')
).pipe(Effect.provide(ComposioUserContextForInspection));

/** Whether `~/.agents/skills/composio-cli` holds `file`. */
const managedSkillHas = (file: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const { homedir } = yield* NodeOs;

    return yield* fs.stat(path.join(homedir, '.agents', 'skills', MANAGED_SKILL_NAME, file)).pipe(
      Effect.map(info => info.type === 'File'),
      Effect.orElseSucceed(() => false)
    );
  });

export const skillInstalledCheck = (hosts: ReadonlyArray<HookHost>) =>
  Effect.gen(function* () {
    const metadata = yield* readInstalledSkillMetadata;
    const install = `composio setup skill ${hosts[0] ?? 'claude'}`;

    if (!(yield* managedSkillHas('SKILL.md'))) {
      return check('skill.installed', 'fail', 'The composio-cli skill is not installed.', install);
    }

    if (Option.isNone(metadata)) {
      return (yield* managedSkillHas(SKILL_RELEASE_TAG_FILENAME))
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

/** Whether the hooks' executables are files the host can run, and whether they are this CLI. */
const binaryCheck = (host: HookHost, executables: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const id = `hooks.${host}.binary`;
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const { execPath, platform } = yield* NodeProcess;
    const running = hookExecutable(path, execPath);
    // A bare `composio` resolves on the host's PATH, which this process cannot see. Windows file
    // modes carry no execute bits.
    const broken = yield* Effect.filter(executables, executable =>
      executable === 'composio'
        ? Effect.succeed(false)
        : fs.stat(executable).pipe(
            Effect.map(
              info => info.type !== 'File' || (platform !== 'win32' && (info.mode & 0o111) === 0)
            ),
            Effect.orElseSucceed(() => true)
          )
    );

    if (broken.length > 0) {
      return check(
        id,
        'fail',
        `The hooks run ${broken.join(' and ')}, which is not an executable file.`,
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

const codexTrustCheck = Effect.map(detectCodexHookTrust, trust => {
  const id = 'hooks.codex.trust';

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

/**
 * Every hook check for `host`, in report order. While the enabled `composio@composio` plugin
 * serves the hooks, the CLI hooks stand by, so only that owner is reported.
 */
export const hookChecks = (host: HookHost) =>
  Effect.gen(function* () {
    const id = (name: string) => `hooks.${host}.${name}`;

    if (yield* isLegacyPluginActive(host)) {
      return [
        check(
          id('owner'),
          'ok',
          `Hooks served by the ${COMPOSIO_AGENT_PLUGIN_ID} plugin. The CLI hooks stand by while it is enabled.`
        ),
      ];
    }

    const registration = yield* Effect.result(inspectHookRegistration(host));

    if (Result.isFailure(registration)) {
      const { file, reason } = registration.failure;

      return [
        check(
          id('registered'),
          'fail',
          `${file}: ${reason}.`,
          `Repair ${file}, then run \`${setupHooks(host)}\``
        ),
      ];
    }

    const { file, events } = registration.success;
    const missing = events.filter(({ executables }) => executables.length === 0);
    const executables = [...new Set(events.flatMap(({ executables }) => executables))];
    const registered =
      missing.length === 0
        ? check(id('registered'), 'ok', `Registered in ${file}.`)
        : check(
            id('registered'),
            'fail',
            `${missing.map(({ event }) => event).join(' and ')} ${missing.length === 1 ? 'is' : 'are'} not registered in ${file}.`,
            setupHooks(host)
          );

    if (executables.length === 0) return [registered];

    return [
      registered,
      yield* binaryCheck(host, executables),
      ...(host === 'codex' ? [yield* codexTrustCheck] : []),
      check(id('owner'), 'ok', 'Hooks served by the Composio CLI.'),
    ];
  });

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
