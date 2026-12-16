/**
 * Records one journey with a real model.
 *
 *   ANTHROPIC_API_KEY=… bun run record.ts --set <name> --journey <id> --provider anthropic --model <model>
 *   OPENAI_API_KEY=…    bun run record.ts --set <name> --journey <id> --provider openai    --model <model>
 *
 * aimock sits between the agent loop and the provider, forwards each request,
 * and records the answer. The run is judged by the journey's own checks: a run
 * that reached the goal becomes `fixtures/<journey>.<provider>.<model>.json`;
 * a run that did not leaves the fixtures alone. Either way the transcript is
 * kept in `transcripts/<set>/`, where a set names what was being measured.
 *
 * One command records one journey with one model, once. There are no retries.
 */

import { LLMock, type RecordProviderKey } from '@copilotkit/aimock';
import { Config, Console, Effect, FileSystem, Option, Path, Schema } from 'effect';
import { Command, Flag } from 'effect/cli';
import { run } from '../../../../scripts/lib/command';
import { attempt, fail, fromPromise, ReportedFailure } from '../../../../scripts/lib/errors';
import { parseJson, sha256Hex } from '../../../../scripts/lib/files';
import { runCommand } from '../../../../scripts/lib/runtime';
import { adapterFor } from './src/adapters';
import { fixturePath, HAND_AUTHORED, type Provider } from './src/fixtures';
import { journeyById, JOURNEYS } from './src/journeys';
import { runJourney } from './src/run-journey';
import { buildSkill } from './src/skill';

const HERE = import.meta.dir;

const UPSTREAMS: Record<Provider, { url: string; keyVariable: string }> = {
  anthropic: { url: 'https://api.anthropic.com', keyVariable: 'ANTHROPIC_API_KEY' },
  openai: { url: 'https://api.openai.com', keyVariable: 'OPENAI_API_KEY' },
};

const usage = () =>
  [
    'Usage: bun run record.ts --set <name> --journey <id> --provider <anthropic|openai> --model <model>',
    `Journeys: ${JOURNEYS.map(journey => journey.id).join(', ')}`,
  ].join('\n');

const ProviderName = Schema.Literals(['anthropic', 'openai']);
const SetName = Schema.String.check(Schema.isPattern(/^[a-z0-9][a-z0-9-]*$/));

/** An object with these fields that keeps every other field it has. */
const Loose = <const Fields extends Schema.Struct.Fields>(fields: Fields) =>
  Schema.StructWithRest(Schema.Struct(fields), [Schema.Record(Schema.String, Schema.Unknown)]);

/** What aimock's recorder writes: one file per answered request. */
const RecordedFile = Schema.Struct({
  fixtures: Schema.NonEmptyArray(
    Loose({
      match: Loose({ turnIndex: Schema.optional(Schema.Number) }),
      response: Loose({
        toolCalls: Schema.optional(Schema.Array(Loose({ id: Schema.optional(Schema.String) }))),
      }),
    })
  ),
});

const CLI_PACKAGE = ':/ts/packages/cli';

const git = (...args: string[]) =>
  run('git', args, { cwd: HERE }).pipe(Effect.map(output => output.trim()));

interface RecordOptions {
  readonly journey: Option.Option<string>;
  readonly provider: Option.Option<string>;
  readonly model: Option.Option<string>;
  readonly set: Option.Option<string>;
  readonly upstream: Option.Option<string>;
}

const main = Effect.fnUntraced(function* (options: RecordOptions) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const provider = Schema.decodeUnknownOption(ProviderName)(
    Option.getOrUndefined(options.provider)
  );
  const set = Schema.decodeUnknownOption(SetName)(Option.getOrUndefined(options.set));
  const journeyId = Option.getOrUndefined(options.journey);
  const model = Option.getOrUndefined(options.model);

  if (
    Option.isNone(set) ||
    !journeyId ||
    Option.isNone(provider) ||
    !model ||
    model === HAND_AUTHORED
  ) {
    yield* Console.error(usage());
    return yield* new ReportedFailure({ exitCode: 2 });
  }

  const journey = yield* attempt(() => journeyById(journeyId));
  const upstream = UPSTREAMS[provider.value];
  const upstreamUrl = Option.getOrUndefined(options.upstream);
  const apiKey = Option.getOrUndefined(
    Option.filter(yield* Config.option(Config.String(upstream.keyVariable)), key => key !== '')
  );

  if (!apiKey && !upstreamUrl) {
    yield* Console.error(`${upstream.keyVariable} is not set; nothing was sent.`);
    return yield* new ReportedFailure({ exitCode: 2 });
  }

  const outDirectory = path.join(HERE, 'transcripts', set.value);

  yield* fs.makeDirectory(outDirectory, { recursive: true });

  /** What the run measured: the checkout, and the skill text the model was given. */
  const provenance = {
    recordedOn: new Date().toISOString().slice(0, 10),
    revision: yield* git('rev-parse', '--short', 'HEAD'),
    // Uncommitted changes to the CLI or the skill mean the revision alone does not name what ran.
    cliPackageModified: (yield* git('status', '--porcelain', '--', CLI_PACKAGE)) !== '',
    // The system prompt and the reference files the model can open.
    skillSha256: yield* sha256Hex(JSON.stringify(buildSkill())),
  };
  const rawDirectory = yield* Effect.acquireRelease(
    fs.makeTempDirectory({ prefix: 'composio-agent-journey-recording-' }),
    directory => fs.remove(directory, { recursive: true, force: true }).pipe(Effect.orDie)
  );
  const providerKey: RecordProviderKey = provider.value;
  const mock = new LLMock({
    port: 0,
    logLevel: 'silent',
    record: {
      providers: { [providerKey]: upstreamUrl ?? upstream.url },
      // The agent loop only ever sends a placeholder; aimock holds the real key.
      providerKeys: apiKey ? { [providerKey]: apiKey } : {},
      fixturePath: rawDirectory,
    },
  });
  const baseURL = yield* Effect.acquireRelease(
    fromPromise(() => mock.start()),
    () => Effect.promise(() => mock.stop())
  );
  const run = yield* Effect.acquireRelease(
    fromPromise(() => runJourney(journey, adapterFor(provider.value, model, baseURL))),
    run => Effect.promise(() => run.rig.stop())
  );
  const checks = journey.checks(run);
  const reachedGoal = checks.every(check => check.ok);
  // Reported, never a failure: what the model tried on the way.
  const detours = journey.detours?.(run) ?? [];
  const recordedFiles = yield* fs.readDirectory(rawDirectory, { recursive: true });
  const recorded = (yield* Effect.forEach(
    recordedFiles.filter(name => name.endsWith('.json')),
    name =>
      fs
        .readFileString(path.join(rawDirectory, name))
        .pipe(Effect.flatMap(text => parseJson(RecordedFile, text)))
  ))
    .flatMap(file => file.fixtures)
    .sort((left, right) => (left.match.turnIndex ?? 0) - (right.match.turnIndex ?? 0));

  // The recorder keys a turn on its position only. Each turn after the first
  // is also tied to the call it answers and to that command's exit code, so a
  // CLI that now exits differently leaves the replay without a match.
  let commandsSeen = 0;
  const fixtures = recorded.map((fixture, index) => {
    const previous = index === 0 ? undefined : recorded[index - 1];
    const previousCalls = previous?.response.toolCalls ?? [];

    commandsSeen += previousCalls.length;
    const answered = run.transcript.commands[commandsSeen - 1];
    const lastCallId = previousCalls.at(-1)?.id;

    return previous && lastCallId && answered
      ? {
          ...fixture,
          match: {
            ...fixture.match,
            toolCallId: lastCallId,
            toolResultContains: `"exit_code":${answered.exitCode},`,
          },
        }
      : fixture;
  });
  const fixtureFile = JSON.stringify(
    {
      $comment: `Recorded from ${provider.value} ${model} by record.ts. Do not edit by hand; record again.`,
      fixtures,
    },
    null,
    2
  );
  const transcriptFile = JSON.stringify(
    {
      journey: journey.id,
      provider: provider.value,
      model,
      ...provenance,
      prompt: journey.prompt,
      reachedGoal,
      stop: run.transcript.stop,
      modelTurns: run.transcript.modelTurns,
      checks,
      detours,
      commands: run.transcript.commands.map(({ command, exitCode: code, stdout, stderr }) => ({
        command,
        exitCode: code,
        stdout,
        stderr,
      })),
      messages: run.transcript.messages,
      replies: run.transcript.replies,
    },
    null,
    2
  );
  // Nothing that could carry a credential is kept, whatever the recorder did.
  const leaks = [fixtureFile, transcriptFile].flatMap(text => [
    ...(apiKey && text.includes(apiKey) ? ['the API key'] : []),
    // A provider key by its prefix, or a credential header recorded as a JSON key.
    ...(/sk-ant-|sk-proj-|"(?:x-api-key|authorization)"\s*:/i.test(text)
      ? ['a credential marker']
      : []),
  ]);

  if (leaks.length > 0) {
    return yield* fail(
      `Refusing to write: the recording contains ${[...new Set(leaks)].join(' and ')}.`
    );
  }

  const stem = `${journey.id}.${provider.value}.${model}`;
  const transcriptPath = path.join(outDirectory, `${stem}.json`);

  yield* fs.writeFileString(transcriptPath, `${transcriptFile}\n`);

  yield* Console.log(`journey   ${journey.id}`);
  yield* Console.log(`model     ${provider.value} ${model}`);
  yield* Console.log(
    `stop      ${JSON.stringify(run.transcript.stop)} after ${run.transcript.modelTurns} model turn(s)`
  );

  for (const command of run.transcript.commands) {
    yield* Console.log(`  [${command.exitCode}] ${command.command}`);
  }

  for (const check of checks) {
    yield* Console.log(
      `  ${check.ok ? 'ok  ' : 'FAIL'} ${check.name}${check.ok ? '' : ` (saw ${check.seen ?? 'nothing'})`}`
    );
  }

  for (const detour of detours.filter(taken => !taken.ok)) {
    yield* Console.log(`  detour ${detour.name} (saw ${detour.seen ?? 'it'})`);
  }

  yield* Console.log(`transcript ${transcriptPath}`);

  if (!reachedGoal) {
    yield* Console.log('fixture    not written: the run did not reach the goal');
    return yield* new ReportedFailure({ exitCode: 1 });
  }

  const target = fixturePath(journey.id, provider.value, model);

  yield* fs.writeFileString(target, `${fixtureFile}\n`);
  yield* Console.log(`fixture    ${target} (${fixtures.length} turn(s))`);
}, Effect.scoped);

const command = Command.make(
  'record',
  {
    set: Flag.String('set').pipe(
      Flag.withDescription(
        'What the recording measures; its transcript goes to transcripts/<set>/.'
      ),
      Flag.optional
    ),
    journey: Flag.String('journey').pipe(
      Flag.withDescription('The id of the journey to record.'),
      Flag.optional
    ),
    provider: Flag.String('provider').pipe(
      Flag.withDescription('anthropic or openai.'),
      Flag.optional
    ),
    model: Flag.String('model').pipe(
      Flag.withDescription('The model to record with.'),
      Flag.optional
    ),
    // For rehearsing the recorder against a local stand-in for the provider.
    upstream: Flag.String('upstream').pipe(
      Flag.withDescription('A local stand-in for the provider, for rehearsing the recorder.'),
      Flag.optional
    ),
  },
  main
).pipe(
  Command.withDescription(
    "Record one journey with a real model; a run that reaches the goal becomes the journey's fixture."
  )
);

if (import.meta.main) runCommand(command);
