import { Console, Effect, FileSystem, Path } from 'effect';
import { Command, Flag } from 'effect/cli';
import { runCommand } from '../../../../scripts/lib/runtime';
import { buildComposioCliSkill, type SkillReleaseChannel } from '../skills-src/composio-cli/index';

const main = Effect.fnUntraced(function* (channel: SkillReleaseChannel, outputDirArg: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const outputDir = path.resolve(outputDirArg);

  yield* fs.makeDirectory(outputDir, { recursive: true });
  const skillDir = buildComposioCliSkill({ channel, outputRoot: outputDir });

  yield* Console.log(`Built composio-cli skill for ${channel} at ${skillDir}`);
});

const command = Command.make(
  'build-skills',
  {
    channel: Flag.Literals('channel', ['stable', 'beta']).pipe(
      Flag.withDescription('The release channel the skill is built for.'),
      Flag.withDefault('stable')
    ),
    outputDir: Flag.String('output-dir').pipe(
      Flag.withDescription('Where to write the skill, relative to the working directory.'),
      Flag.withDefault('dist/skills')
    ),
  },
  ({ channel, outputDir }) => main(channel, outputDir)
).pipe(Command.withDescription('Build the composio-cli agent skill.'));

if (import.meta.main) runCommand(command);
