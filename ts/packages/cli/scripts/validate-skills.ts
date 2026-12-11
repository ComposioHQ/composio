import { Console, Effect, FileSystem, Path } from 'effect';
import { Command } from 'effect/cli';
import { ensure, fail } from '../../../../scripts/lib/errors';
import { runCommand } from '../../../../scripts/lib/runtime';
import {
  buildComposioCliSkill,
  renderComposioCliSkill,
  validateSkillSources,
} from '../skills-src/composio-cli/index';

const BETA_ONLY_LISTEN_HEADING = '## `listen` - Subscribe To Trigger Events';

const main = Effect.scoped(
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const tempRoot = yield* fs.makeTempDirectoryScoped({ prefix: 'composio-skill-validate-' });
    const sourceErrors = validateSkillSources();

    if (sourceErrors.length > 0) return yield* fail(sourceErrors.join('\n'));

    const stableDir = buildComposioCliSkill({
      channel: 'stable',
      outputRoot: path.join(tempRoot, 'stable'),
    });
    const betaDir = buildComposioCliSkill({
      channel: 'beta',
      outputRoot: path.join(tempRoot, 'beta'),
    });
    const stableSkill = yield* fs.readFileString(path.join(stableDir, 'SKILL.md'));
    const betaSkill = yield* fs.readFileString(path.join(betaDir, 'SKILL.md'));

    yield* ensure(
      stableSkill.includes('<!-- release-channel: stable -->'),
      'Stable skill output is missing its release channel marker.'
    );
    yield* ensure(
      betaSkill.includes('<!-- release-channel: beta -->'),
      'Beta skill output is missing its release channel marker.'
    );
    yield* ensure(
      !stableSkill.includes(BETA_ONLY_LISTEN_HEADING),
      'Stable skill output unexpectedly includes beta-only listen guidance.'
    );
    yield* ensure(
      betaSkill.includes(BETA_ONLY_LISTEN_HEADING),
      'Beta skill output is missing beta-only listen guidance.'
    );
    yield* ensure(
      stableSkill === renderComposioCliSkill('stable'),
      'Stable skill build is not reproducible from the renderer.'
    );
    yield* ensure(
      betaSkill === renderComposioCliSkill('beta'),
      'Beta skill build is not reproducible from the renderer.'
    );

    for (const relativePath of [
      'agents/openai.yaml',
      'references/composio-dev.md',
      'references/power-user-examples.md',
      'references/troubleshooting.md',
    ]) {
      yield* ensure(
        yield* fs.exists(path.join(stableDir, relativePath)),
        `Stable build is missing ${relativePath}`
      );
      yield* ensure(
        yield* fs.exists(path.join(betaDir, relativePath)),
        `Beta build is missing ${relativePath}`
      );
    }

    yield* Console.log('Validated composio-cli skill builds for stable and beta.');
  })
);

const command = Command.make('validate-skills', {}, () => main).pipe(
  Command.withDescription('Build the composio-cli skill for both channels and check the output.')
);

if (import.meta.main) runCommand(command);
