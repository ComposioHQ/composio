import { Console, Effect, Option, Stdio, Stream } from 'effect';
import { Command, Flag } from 'effect/cli';
import { runScript } from '../lib/runtime';
import { readOptionalFile } from '../lib/files';

const isGeneratedRelease = (contents: string, skipCliReleases: boolean) => {
  const [opening, ...lines] = contents.split(/\r?\n/);

  if (opening !== '---') return false;

  for (const line of lines) {
    if (line === '---') break;

    if (/^sdkRelease\s*:\s*\S/.test(line)) return true;

    if (skipCliReleases && /^cliRelease\s*:\s*\S/.test(line)) return true;
  }

  return false;
};

const command = Command.make(
  'changelog-filter',
  {
    skipCliReleases: Flag.Boolean('skip-cli-releases').pipe(
      Flag.withDefault(false),
      Flag.withDescription('Skip generated CLI release entries as well as SDK release entries.')
    ),
  },
  ({ skipCliReleases }) =>
    Effect.gen(function* () {
      const stdio = yield* Stdio.Stdio;

      yield* stdio.stdin.pipe(
        Stream.decodeText(),
        Stream.splitLines,
        Stream.filter(file => file !== ''),
        Stream.runForEach(file =>
          Effect.gen(function* () {
            const contents = yield* readOptionalFile(file);

            if (
              !isGeneratedRelease(
                Option.getOrElse(contents, () => ''),
                skipCliReleases
              )
            ) {
              yield* Console.log(file);
            }
          })
        )
      );
    })
).pipe(
  Command.withDescription('Filter generated release entries from changelog paths read on stdin.')
);

if (import.meta.main)
  runScript(Command.run(command, { version: '1', renderErrors: false }), { annotate: false });
