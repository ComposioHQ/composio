/**
 * Grader mutation: plays each journey's hand-authored path with one command
 * left out, and reports whether the journey's checks noticed.
 *
 *   bun run mutate.ts [--journeys <id,id>] [--json] [--strict]
 *
 * The path is played with no model (`src/scripted.ts`) against a fresh rig,
 * first whole, then once per dropped command, and graded by the same checks as
 * a replay. Verdicts are explained in `src/mutation.ts`.
 *
 * What a report shows: which commands of the taught path the checks depend
 * on, and which could go without any check failing. What it does not show:
 * that the checks catch a wrong path the hand-authored file never takes, or
 * anything about a real model.
 *
 * Exits 1 when an unmutated path fails a check, and with `--strict` also when
 * a step is `check-too-weak`: a way to end somewhere else that no check
 * noticed. `unused` is reported and never fails, because a read or a command
 * that fails on purpose changes nothing for an outcome check to notice.
 * Results go to `results/<batch>/` (git-ignored). Needs Docker; spends nothing.
 */

import { Console, Effect, FileSystem, Option, Path, Stdio, Stream } from 'effect';
import { Command, Flag } from 'effect/cli';
import { attempt, fail, fromPromise, ReportedFailure } from '../../../../scripts/lib/errors';
import { runCommand } from '../../../../scripts/lib/runtime';
import { HAND_AUTHORED, listFixtures } from './src/fixtures';
import { journeyById, JOURNEYS, type Journey } from './src/journeys';
import {
  exitCodeOf,
  failuresOf,
  grade,
  renderReports,
  reportJourney,
  type Graded,
  type JourneyReport,
} from './src/mutation';
import { runJourneyWith } from './src/run-journey';
import { readScriptedPath, scriptedCommands, scriptedDriver } from './src/scripted';

const HERE = import.meta.dir;
const USAGE = 'Usage: bun run mutate.ts [--journeys <id,id>] [--json] [--strict]';

const writeStdout = (text: string) =>
  Effect.flatMap(Stdio.Stdio, stdio => Stream.run(Stream.make(text), stdio.stdout()));

const selected = (journeys: Option.Option<string>) =>
  attempt(() =>
    Option.match(journeys, {
      onNone: () => JOURNEYS,
      onSome: ids => ids.split(',').map(journeyById),
    })
  ).pipe(
    Effect.catchTag('ScriptError', error =>
      Console.error(error.message).pipe(
        Effect.andThen(Console.error(USAGE)),
        Effect.andThen(Effect.fail(new ReportedFailure({ exitCode: 2 })))
      )
    )
  );

const play = (journey: Journey, path: string, drop?: number) =>
  Effect.acquireUseRelease(
    fromPromise(() => runJourneyWith(journey, scriptedDriver(path, { drop }))),
    run => attempt((): Graded => grade(journey, run)),
    run => Effect.promise(() => run.rig.stop())
  );

const main = Effect.fnUntraced(function* (options: {
  readonly journeys: Option.Option<string>;
  readonly json: boolean;
  readonly strict: boolean;
}) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const journeys = yield* selected(options.journeys);
  const scripted = new Map(
    (yield* attempt(listFixtures))
      .filter(fixture => fixture.provider === 'openai' && fixture.model === HAND_AUTHORED)
      .map(fixture => [fixture.journeyId, fixture.path])
  );
  const reports: JourneyReport[] = [];

  for (const journey of journeys) {
    const fixturePath = scripted.get(journey.id);

    // e2e.test.ts already fails when a journey has no hand-authored path.
    if (!fixturePath) return yield* fail(`${journey.id} has no hand-authored fixture`);

    const fixture = path.relative(HERE, fixturePath);
    const commands = scriptedCommands(yield* attempt(() => readScriptedPath(fixturePath)));

    yield* Console.error(`${journey.id}: unmutated path`);
    const unmutated = yield* play(journey, fixturePath);
    const mutated: Array<{ command: string; graded: Graded }> = [];

    if (unmutated.checks.every(check => check.ok)) {
      for (const [index, command] of commands.entries()) {
        yield* Console.error(`${journey.id}: without step ${index + 1}, ${command.slice(0, 80)}`);
        mutated.push({ command, graded: yield* play(journey, fixturePath, index) });
      }
    }

    reports.push(reportJourney({ journey: journey.id, fixture, unmutated, mutated }));
  }

  const table = renderReports(reports);
  const batch = `${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}-mutate`;
  const directory = path.join(HERE, 'results', batch);

  yield* fs.makeDirectory(directory, { recursive: true });
  yield* fs.writeFileString(
    path.join(directory, 'mutations.json'),
    `${JSON.stringify(reports, null, 2)}\n`
  );
  yield* fs.writeFileString(path.join(directory, 'summary.txt'), table);

  yield* writeStdout(options.json ? `${JSON.stringify(reports, null, 2)}\n` : table);
  yield* Console.error(`written   ${path.relative(path.resolve('.'), directory)}`);

  for (const failure of failuresOf(reports, options.strict))
    yield* Console.error(`failed    ${failure}`);

  const exitCode = exitCodeOf(reports, options.strict);

  if (exitCode !== 0) return yield* new ReportedFailure({ exitCode });
});

const command = Command.make(
  'mutate',
  {
    journeys: Flag.String('journeys').pipe(
      Flag.withDescription(
        'Comma-separated ids of the journeys to mutate; every journey by default.'
      ),
      Flag.optional
    ),
    json: Flag.Boolean('json').pipe(
      Flag.withDescription('Print the reports as JSON instead of a table.'),
      Flag.withDefault(false)
    ),
    strict: Flag.Boolean('strict').pipe(
      Flag.withDescription('Also exit 1 when a step is check-too-weak.'),
      Flag.withDefault(false)
    ),
  },
  main
).pipe(
  Command.withDescription(
    "Play each journey's hand-authored path with one command left out, and report whether the journey's checks noticed."
  )
);

if (import.meta.main) runCommand(command);
