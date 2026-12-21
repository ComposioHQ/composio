import { Effect, Option } from 'effect';
import { commandInputError } from 'src/commands/errors';
import { APP_VERSION } from 'src/constants';
import { installSkillSafe } from 'src/effects/install-skill';
import {
  type AutoUpdateDecision,
  runningInstallation,
  switchAutoUpdate,
} from 'src/services/auto-update';
import { waitingForWriterMessage } from 'src/services/install-lock';
import { TerminalUI } from 'src/services/terminal-ui';
import { UpgradeBinary } from 'src/services/upgrade-binary';

/** The flags and argument of `composio upgrade`. */
export type UpgradeParams = {
  readonly beta: boolean;
  readonly auto: Option.Option<'on' | 'off'>;
  readonly pin: boolean;
  readonly version: Option.Option<string>;
};

const usageError = commandInputError('upgrade');

/** Why the updater still won't run after `--auto on`, for the decisions the user can't fix here. */
const STILL_OFF_BECAUSE: Partial<Record<AutoUpdateDecision, string>> = {
  'source-build': 'this build of the CLI never updates itself',
  disabled: 'COMPOSIO_NO_AUTO_UPDATE is set',
  ci: 'CI is set',
  container: 'the CLI is running in a container',
  'inside-run-script': 'this command runs inside a composio run script',
  'project-env-file': 'this directory has a .env file',
  pinned: 'COMPOSIO_GITHUB_TAG names a release',
};

const runAutoSwitch = (setting: 'on' | 'off') =>
  Effect.gen(function* () {
    const ui = yield* TerminalUI;
    const { decision, liftedPin } = yield* switchAutoUpdate(
      runningInstallation(),
      setting === 'on',
      holder => ui.log.info(waitingForWriterMessage(holder))
    );

    if (setting === 'off') {
      yield* ui.log.success('Background updates are off for this install.');
      return;
    }

    yield* ui.log.success('Background updates are on for this install.');

    if (liftedPin) {
      yield* ui.log.info(
        'This lifted the pin: background updates can now replace the release it kept installed.'
      );
    }

    const reason = STILL_OFF_BECAUSE[decision];

    if (reason !== undefined) {
      yield* ui.log.warn(`They won't run here while ${reason}.`);
    }
  });

const RELEASE_TAG_PREFIX = '@composio/cli@';

/**
 * The release tag a version argument names: a full `@composio/cli@…` tag as given, otherwise the
 * version (a leading `v` allowed, e.g. `v0.13.1`) under the CLI's tag prefix.
 */
export const normalizeReleaseTag = (input: string): string => {
  const trimmed = input.trim();

  if (trimmed.startsWith(RELEASE_TAG_PREFIX)) return trimmed;

  const stripped = trimmed.replace(/^v/, '');

  return `${RELEASE_TAG_PREFIX}${stripped}`;
};

/**
 * Replaces the running binary with the requested release, or the latest one on the chosen
 * channel, then installs the skill of whichever release is now installed: the new one, else the
 * requested one, else the running version's.
 */
export const runUpgrade = ({ beta, auto, pin, version }: UpgradeParams) =>
  Effect.gen(function* () {
    if (Option.isSome(auto)) {
      if (Option.isSome(version) || beta || pin) {
        return yield* usageError(
          '--auto changes the update setting only: run it without a version, --beta or --pin.',
          '--auto'
        );
      }

      return yield* runAutoSwitch(auto.value);
    }

    if (pin && Option.isNone(version)) {
      return yield* usageError(
        '--pin needs a version, as in: composio upgrade 0.13.1 --pin',
        '--pin'
      );
    }

    if (pin && beta) {
      return yield* usageError(
        '--pin needs an exact version, not --beta: composio upgrade 0.13.1-beta.42 --pin',
        '--pin'
      );
    }

    const upgradeBinary = yield* UpgradeBinary;
    const tag = Option.getOrUndefined(Option.map(version, normalizeReleaseTag));
    const newReleaseTag = yield* upgradeBinary.upgrade({ prerelease: beta, tag, pin });

    yield* installSkillSafe({
      releaseTag: newReleaseTag ?? tag ?? `${RELEASE_TAG_PREFIX}${APP_VERSION}`,
    });
  });
