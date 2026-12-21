import { Argument, Command, Flag } from 'effect/cli';
import { runUpgrade } from './upgrade.handler';

const betaOpt = Flag.Boolean('beta').pipe(
  Flag.withAlias('b'),
  Flag.withDefault(false),
  Flag.withDescription('Upgrade to the latest beta CLI release instead of the stable channel')
);

const autoOpt = Flag.Literals('auto', ['on', 'off'] as const).pipe(
  Flag.withDescription(
    'Turn background updates on or off for this install. Stays set across upgrades and reinstalls. Turning them on lifts a pin.'
  ),
  Flag.optional
);

const pinOpt = Flag.Boolean('pin').pipe(
  Flag.withDefault(false),
  Flag.withDescription(
    'Keep the requested version installed: background updates leave it alone until a plain "composio upgrade" or "composio upgrade --auto on"'
  )
);

const versionArg = Argument.String('version').pipe(
  Argument.withDescription(
    'Install a specific CLI release (e.g. "0.13.1", "0.13.1-beta.42", or full tag "@composio/cli@0.13.1"). If omitted, installs the latest release. Going back to an older release keeps background updates on and skips the releases you left.'
  ),
  Argument.optional
);

/**
 * CLI command to upgrade the CLI to the latest available version,
 * or to install a specific version when one is provided.
 *
 * @example
 * ```bash
 * composio upgrade
 * composio upgrade 0.13.1
 * composio upgrade 0.13.1-beta.42
 * composio upgrade --beta
 * composio upgrade 0.13.1 --pin
 * composio upgrade --auto off
 * ```
 */
export const upgradeCmd = Command.make(
  'upgrade',
  { beta: betaOpt, auto: autoOpt, pin: pinOpt, version: versionArg },
  runUpgrade
).pipe(
  Command.withDescription(
    'Upgrade your Composio CLI to the latest release or a given version (e.g. "0.13.1"), or turn background updates on or off with --auto.'
  )
);
