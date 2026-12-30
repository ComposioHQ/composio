import { commandInputError } from 'src/commands/errors';
import * as FileSystem from 'effect/FileSystem';
import * as Path from 'effect/Path';
import { Effect, Option } from 'effect';
import { Argument, Command } from 'effect/cli';
import { ComposioCliUserConfig } from 'src/services/cli-user-config';
import { TerminalUI } from 'src/services/terminal-ui';
import { NodeOs } from 'src/services/node-os';
import {
  MANAGED_SKILL_NAME,
  readInstalledSkillMetadata,
  readInstalledSkillMetadataAt,
} from 'src/services/skill-manifest';
import { APP_VERSION, CLI_EXPERIMENTAL_FEATURES } from 'src/constants';
import { discoverSkillRoots } from 'src/effects/discover-skill-roots';
import { SKILL_RELEASE_TAG_FILENAME } from 'src/effects/install-skill';
import { buildComposioCliSkill } from '../../../skills-src/composio-cli/index';
import type { SkillFeatureFlag } from '../../../skills-src/composio-cli/reference-schema';

const knownFeatures: ReadonlyArray<SkillFeatureFlag> = Object.values(CLI_EXPERIMENTAL_FEATURES);

const invalidState = commandInputError('config experimental');

const featureArg = Argument.String('feature').pipe(
  Argument.withDescription(
    `Experimental feature name. Known features: ${knownFeatures.join(', ')}`
  ),
  Argument.optional
);

const stateArg = Argument.String('state').pipe(
  Argument.withDescription('Set to "on" or "off"'),
  Argument.optional
);

const rebuildSkill = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const ui = yield* TerminalUI;
  const os = yield* NodeOs;
  const cliConfig = yield* ComposioCliUserConfig;
  const hasManifestSkill = Option.isSome(yield* readInstalledSkillMetadata);
  const discoveredRoots = yield* discoverSkillRoots(os.homedir, {
    canonicalFallback: !hasManifestSkill,
  });
  const roots = yield* Effect.filter(discoveredRoots, root =>
    readInstalledSkillMetadataAt(path.join(root, MANAGED_SKILL_NAME)).pipe(
      Effect.map(Option.isNone)
    )
  );
  // Build the feature overrides from the current config
  const featureOverrides: Partial<Record<SkillFeatureFlag, boolean>> = {};

  for (const name of knownFeatures) {
    featureOverrides[name] = cliConfig.isExperimentalFeatureEnabled(name);
  }

  for (const root of roots) {
    const markerPath = path.join(root, MANAGED_SKILL_NAME, SKILL_RELEASE_TAG_FILENAME);
    const releaseTag = yield* fs
      .readFileString(markerPath)
      .pipe(Effect.orElseSucceed(() => `@composio/cli@${APP_VERSION}\n`));

    yield* Effect.try(() =>
      buildComposioCliSkill({
        channel: cliConfig.channel,
        outputRoot: root,
        featureOverrides,
      })
    );
    yield* fs.writeFileString(markerPath, releaseTag);
  }

  if (roots.length > 0) {
    yield* ui.log.step(
      roots.length === 1
        ? `Rebuilt skill in ${roots[0]}`
        : `Rebuilt skill in ${roots.length} locations`
    );
  }

  if (hasManifestSkill) {
    yield* ui.log.info('The Composio skill refreshes from the published manifest.');
  }
});

export const configExperimentalCmd = Command.make(
  'experimental',
  { feature: featureArg, state: stateArg },
  ({ feature, state }) =>
    Effect.gen(function* () {
      const ui = yield* TerminalUI;
      const cliConfig = yield* ComposioCliUserConfig;

      // No args: list all experimental features and their state
      if (Option.isNone(feature)) {
        const features = cliConfig.data.experimentalFeatures;
        const lines: string[] = [];

        for (const name of knownFeatures) {
          const enabled = cliConfig.isExperimentalFeatureEnabled(name);
          const configured = name in features;
          const suffix = configured ? '' : ` (default, channel: ${cliConfig.channel})`;

          lines.push(`  ${name}: ${enabled ? 'on' : 'off'}${suffix}`);
        }

        // Show any custom features not in the known list
        for (const [name, value] of Object.entries(features)) {
          if (!knownFeatures.some(feature => feature === name)) {
            lines.push(`  ${name}: ${value ? 'on' : 'off'}`);
          }
        }

        if (lines.length === 0) {
          yield* ui.log.info('No experimental features available.');
        } else {
          yield* ui.note(lines.join('\n'), 'Experimental Features');
          yield* ui.output(JSON.stringify(features));
        }

        return;
      }

      const featureName = feature.value;

      // Feature name only: show current state
      if (Option.isNone(state)) {
        const enabled = cliConfig.isExperimentalFeatureEnabled(featureName);

        yield* ui.log.info(`${featureName}: ${enabled ? 'on' : 'off'}`);
        yield* ui.output(enabled ? 'on' : 'off');
        return;
      }

      const stateValue = state.value.toLowerCase();

      if (stateValue !== 'on' && stateValue !== 'off') {
        return yield* Effect.fail(
          invalidState(`Invalid state "${state.value}". Use "on" or "off".`, '<state>')
        );
      }

      const enabled = stateValue === 'on';

      yield* cliConfig.update({
        experimentalFeatures: {
          ...cliConfig.data.experimentalFeatures,
          [featureName]: enabled,
        },
      });

      yield* ui.log.success(`${featureName}: ${stateValue}`);

      // Legacy skills incorporate the local feature flags.
      yield* rebuildSkill.pipe(
        Effect.tapError(error =>
          Effect.all([
            Effect.logDebug('Skill rebuild failed:', error),
            ui.log.warn('Could not rebuild skill (non-fatal)'),
          ])
        ),
        Effect.ignore
      );

      yield* ui.output(stateValue);
    })
).pipe(
  Command.withDescription(
    [
      'View or toggle experimental feature flags.',
      '',
      'Usage:',
      '  composio config experimental                    List all features',
      '  composio config experimental <feature>          Show current state',
      '  composio config experimental <feature> on|off   Enable or disable',
      '',
      `Known features: ${knownFeatures.join(', ')}`,
    ].join('\n')
  ),
  Command.withExamples([
    { command: 'composio config experimental' },
    { command: 'composio config experimental listen on' },
    { command: 'composio config experimental listen off' },
  ])
);
