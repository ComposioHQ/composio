/**
 * Live, repeated journey runs: the measurement a skill change is judged by.
 *
 *   bun run eval.ts run --model claude-haiku-5-5 [options]
 *   bun run eval.ts report <batch>
 *   bun run eval.ts compare <baseline batch> <candidate batch> [--arm skill]
 *   bun run eval.ts keep <batch> <decision-name>
 *
 * A batch is named by its id under `results/`, or by the path of a batch
 * directory kept in the repository (see `evals/`).
 *
 * `run` options:
 *   --agent claude-code|loop   Claude Code with the skill installed (default), or
 *                              the minimal loop with the skill as system prompt
 *   --runs <k>                 runs per journey and arm (default 3)
 *   --arms skill,no-skill      which arms to run (default skill)
 *   --split train|holdout|all  which journeys (default all)
 *   --journeys <id,id>         exactly these journeys
 *   --max-cost-usd <usd>       stop starting runs once this much is spent (default 2)
 *   --run-budget-usd <usd>     Claude Code stops a single run at this cost (default 0.5)
 *   --concurrency <n>          runs at once (default 2)
 *   --label <name>             appended to the batch id
 *   --force                    run everything, reusing no earlier run
 *   --dry                      print the plan; start nothing, spend nothing
 *   --smoke                    one journey, one run, to check the setup
 *
 * The API key is read from ANTHROPIC_API_KEY and stays in this process: the
 * agent reaches the model through `src/model-proxy.ts`. Results go to
 * `results/<batch>/` (git-ignored). See HILLCLIMB.md for how to use them.
 */

import { startJourneyContainer } from '@e2e-tests/utils';
import {
  Config,
  Console,
  Effect,
  FileSystem,
  Option,
  Path,
  Result,
  Schema,
  Stdio,
  Stream,
} from 'effect';
import { Argument, Command, Flag } from 'effect/cli';
import { run } from '../../../../scripts/lib/command';
import { attempt, fail, fromPromise, ReportedFailure } from '../../../../scripts/lib/errors';
import { appendFile, sha256Hex } from '../../../../scripts/lib/files';
import { onSignals } from '../../../../scripts/lib/platform';
import { requireSubcommand, runCommand } from '../../../../scripts/lib/runtime';
import { anthropicAdapter } from './src/anthropic-adapter';
import {
  AGENTS,
  ARMS,
  fingerprint,
  previousRuns,
  readBatch,
  renderComparison,
  renderSummary,
  treeHash,
  type Arm,
  type BatchInfo,
  type RunRecord,
} from './src/batch';
import { CLAUDE_CODE_VERSION, claudeCodeDriver, ensureClaudeCodeBinary } from './src/claude-code';
import { MAX_OUTPUT_TOKENS } from './src/adapters';
import { JOURNEYS, type Journey, type JourneyRun } from './src/journeys';
import { ALLOWED_MODELS, startModelProxy } from './src/model-proxy';
import { loopDriver, runJourneyWith, type Driver } from './src/run-journey';
import { buildSkill } from './src/skill';

const HERE = import.meta.dir;
/**
 * What drives and grades a run: the journeys and their checks, the person,
 * the agents, and the fake backend. A change here makes earlier results
 * incomparable. The reporting code (`batch.ts`, `metrics.ts`) is left out.
 */
const HARNESS_PATHS = [
  'e2e-tests/cli/fake-backend/src',
  ...[
    'agent.ts',
    'anthropic-adapter.ts',
    'claude-code.ts',
    'journeys.ts',
    'person.ts',
    'run-journey.ts',
    'scrub.ts',
    'skill.ts',
  ].map(file => `e2e-tests/cli/agent-journeys/src/${file}`),
];
/** Wall-clock limit for one run's agent. */
const RUN_DEADLINE_MS = 6 * 60_000;
/** Shell commands one run may start. The longest recorded run used eleven. */
const MAX_COMMANDS = 40;
const NAME_PATTERN = /^[a-z0-9][a-z0-9-]*$/;

/** Prints why the invocation cannot go on and exits 2. */
/** A harness or provider failure says nothing about the agent; otherwise every check decides. */
const runOutcome = (
  infra: boolean,
  checks: ReadonlyArray<{ readonly ok: boolean }>
): RunRecord['outcome'] => {
  if (infra) return 'infra';

  return checks.every(check => check.ok) ? 'passed' : 'failed';
};

const usageError = (message: string) =>
  Console.error(message).pipe(Effect.andThen(Effect.fail(new ReportedFailure({ exitCode: 2 }))));

const writeStdout = (text: string) =>
  Effect.flatMap(Stdio.Stdio, stdio => Stream.run(Stream.make(text), stdio.stdout()));

const git = (...args: string[]) =>
  run('git', args, { cwd: HERE }).pipe(Effect.map(output => output.trim()));

const paths = Effect.map(Path.Path, path => ({
  path,
  results: path.join(HERE, 'results'),
  repoTs: path.resolve(HERE, '..', '..', '..'),
}));

/** A batch id under `results/`, or the path of a batch directory kept elsewhere (`evals/`). */
const batchDirectory = Effect.fnUntraced(function* (name: string) {
  const fs = yield* FileSystem.FileSystem;
  const { path, results } = yield* paths;

  return (yield* fs.exists(path.join(name, 'batch.json')))
    ? path.resolve(name)
    : path.resolve(results, name);
});

const readBatchAt = (name: string) =>
  Effect.flatMap(batchDirectory(name), directory => attempt(() => readBatch(directory)));

const report = Effect.fnUntraced(function* (batch: string) {
  const { info, runs } = yield* readBatchAt(batch);

  yield* writeStdout(renderSummary(info, runs));
});

const keep = Effect.fnUntraced(function* (batch: string, decision: string) {
  const fs = yield* FileSystem.FileSystem;
  const { path } = yield* paths;

  if (!NAME_PATTERN.test(decision)) {
    return yield* usageError('Usage: bun run eval.ts keep <batch> <decision-name>');
  }

  const source = yield* batchDirectory(batch);
  const { info } = yield* attempt(() => readBatch(source));
  const target = path.join(HERE, 'evals', decision, info.id);

  yield* fs.makeDirectory(target, { recursive: true });

  // The records and the summary, not the logs: they are large and hold every command's output.
  for (const name of ['batch.json', 'runs.jsonl', 'summary.md']) {
    const text = yield* fs.readFileString(path.join(source, name));

    if (/sk-ant-|sk-journey-/.test(text)) {
      return yield* usageError(`${name} holds a key or a proxy token; not kept.`);
    }

    yield* fs.writeFileString(path.join(target, name), text);
  }

  yield* Console.log(`kept      ${path.relative(path.resolve('.'), target)}`);
});

const compare = Effect.fnUntraced(function* (options: {
  readonly baseline: string;
  readonly candidate: string;
  readonly arm: string;
  readonly allowHarnessChange: boolean;
}) {
  const arm = Schema.decodeUnknownOption(Schema.Literals(ARMS))(options.arm);

  if (Option.isNone(arm)) {
    return yield* usageError(
      'Usage: bun run eval.ts compare <baseline batch> <candidate batch> [--arm skill|no-skill]'
    );
  }

  yield* writeStdout(
    renderComparison(yield* readBatchAt(options.baseline), yield* readBatchAt(options.candidate), {
      arm: arm.value,
      allowHarnessChange: options.allowHarnessChange,
    })
  );
});

const Positive = Schema.NumberFromString.check(Schema.isGreaterThan(0));
const IntBetween = (minimum: number, maximum: number) =>
  Schema.NumberFromString.check(Schema.isInt(), Schema.isBetween({ minimum, maximum }));

/** The `run` options, from their command-line text. */
export const RunOptions = Schema.Struct({
  model: Schema.Literals(ALLOWED_MODELS),
  agent: Schema.Literals(AGENTS),
  runs: IntBetween(1, 20),
  arms: Schema.Array(Schema.Literals(ARMS)).check(Schema.isMinLength(1)),
  split: Schema.Literals(['train', 'holdout', 'all']),
  maxCostUsd: Positive,
  runBudgetUsd: Positive,
  concurrency: IntBetween(1, 8),
  label: Schema.optional(Schema.String.check(Schema.isPattern(NAME_PATTERN))),
});

interface RunFlags {
  readonly model: Option.Option<string>;
  readonly agent: string;
  readonly runs: string;
  readonly arms: string;
  readonly split: string;
  readonly maxCostUsd: string;
  readonly runBudgetUsd: string;
  readonly concurrency: string;
  readonly journeys: Option.Option<string>;
  readonly label: Option.Option<string>;
  readonly force: boolean;
  readonly dry: boolean;
  readonly smoke: boolean;
}

interface Planned {
  readonly journey: Journey;
  readonly arm: Arm;
  readonly attempt: number;
  readonly fingerprint: string;
}

const runBatch = Effect.fnUntraced(function* (flags: RunFlags) {
  const fs = yield* FileSystem.FileSystem;
  const { path, results, repoTs } = yield* paths;
  const decoded = yield* Schema.decodeUnknownEffect(RunOptions)({
    model: Option.getOrUndefined(flags.model),
    agent: flags.agent,
    runs: flags.smoke ? '1' : flags.runs,
    arms: flags.arms.split(',').map(arm => arm.trim()),
    split: flags.split,
    maxCostUsd: flags.maxCostUsd,
    runBudgetUsd: flags.runBudgetUsd,
    concurrency: flags.concurrency,
    label: Option.getOrUndefined(flags.label),
  }).pipe(Effect.result);

  if (Result.isFailure(decoded)) {
    return yield* usageError(`${decoded.failure.message}\n\nModels: ${ALLOWED_MODELS.join(', ')}`);
  }

  const options = decoded.success;
  const named = Option.getOrUndefined(flags.journeys)
    ?.split(',')
    .map(id => id.trim());
  const unknown = named?.filter(id => !JOURNEYS.some(journey => journey.id === id)) ?? [];

  if (unknown.length > 0) return yield* usageError(`Unknown journeys: ${unknown.join(', ')}`);

  let journeys: ReadonlyArray<Journey> = JOURNEYS.filter(
    journey =>
      (named === undefined || named.includes(journey.id)) &&
      (options.split === 'all' || journey.split === options.split)
  );

  if (flags.smoke) journeys = journeys.slice(0, 1);

  if (journeys.length === 0) return yield* usageError('No journey matches.');

  const apiKey = Option.getOrUndefined(
    Option.filter(yield* Config.option(Config.String('ANTHROPIC_API_KEY')), key => key !== '')
  );

  if (!apiKey && !flags.dry) {
    return yield* usageError('ANTHROPIC_API_KEY is not set; nothing was started.');
  }

  // What the batch measures. The CLI is the binary a journey container would
  // run now: starting one builds the image when the checkout changed. The
  // binary is hashed, not the image, which also holds the test sources.
  const binaries = yield* Effect.acquireUseRelease(
    fromPromise(() => startJourneyContainer({ label: 'eval-probe' })),
    probe =>
      fromPromise(() =>
        probe.exec('cd /usr/local/bin && sha256sum composio *.mjs | sha256sum', { cwd: '/' })
      ),
    probe => Effect.promise(() => probe.stop())
  );

  if (binaries.exitCode !== 0) {
    return yield* usageError(`Could not hash the CLI binary: ${binaries.stderr}`);
  }

  const cliSha256 = binaries.stdout.split(' ')[0]!.trim();
  const agentVersion = options.agent === 'claude-code' ? CLAUDE_CODE_VERSION : 'loop';
  const skillSha256 = yield* sha256Hex(JSON.stringify(buildSkill()));
  const harnessSha256 = yield* attempt(() => treeHash(repoTs, HARNESS_PATHS));
  const startedAt = new Date();
  const batchId = `${startedAt.toISOString().replace(/[:.]/g, '-').slice(0, 19)}-${options.agent}-${options.model}${options.label ? `-${options.label}` : ''}`;
  const info: BatchInfo = {
    id: batchId,
    startedAt: startedAt.toISOString(),
    agent: options.agent,
    agentVersion,
    model: options.model,
    runs: options.runs,
    arms: [...options.arms],
    journeys: journeys.map(journey => journey.id),
    revision: yield* git('rev-parse', '--short', 'HEAD'),
    dirty:
      (yield* git('status', '--porcelain', '--', ':/ts/packages/cli', ':/ts/e2e-tests/cli')) !== '',
    skillSha256,
    harnessSha256,
    cliSha256,
    maxCostUsd: options.maxCostUsd,
  };
  const earlier = flags.force
    ? new Map<string, RunRecord[]>()
    : yield* attempt(() => previousRuns(results));
  const reused: RunRecord[] = [];
  const planned: Planned[] = [];

  for (const journey of journeys) {
    for (const arm of options.arms) {
      const print = fingerprint({
        journey: journey.id,
        arm,
        agent: options.agent,
        agentVersion,
        model: options.model,
        skillSha256,
        harnessSha256,
        cliSha256,
      });
      const available = (earlier.get(print) ?? []).slice(-options.runs);

      reused.push(...available.map((run, index) => ({ ...run, attempt: index + 1 })));

      for (let attempt = available.length + 1; attempt <= options.runs; attempt += 1) {
        planned.push({ journey, arm, attempt, fingerprint: print });
      }
    }
  }

  yield* Console.log(`batch     ${batchId}`);
  yield* Console.log(`agent     ${options.agent} ${agentVersion}, ${options.model}`);
  yield* Console.log(
    `journeys  ${journeys.map(journey => `${journey.id} (${journey.split})`).join(', ')}`
  );
  yield* Console.log(`arms      ${options.arms.join(', ')}; ${options.runs} run(s) each`);
  yield* Console.log(
    `runs      ${planned.length} new, ${reused.length} reused; budget $${options.maxCostUsd}`
  );

  if (flags.dry) {
    for (const run of planned) {
      yield* Console.log(`  would run ${run.journey.id} ${run.arm} #${run.attempt}`);
    }

    return;
  }

  // Checked above: only a dry run goes on without a key.
  if (apiKey === undefined)
    return yield* usageError('ANTHROPIC_API_KEY is not set; nothing was started.');

  const key = apiKey;
  const directory = path.join(results, batchId);

  yield* fs.makeDirectory(path.join(directory, 'logs'), { recursive: true });
  yield* fs.writeFileString(
    path.join(directory, 'batch.json'),
    `${JSON.stringify(info, null, 2)}\n`
  );

  const record = (run: RunRecord) =>
    appendFile(path.join(directory, 'runs.jsonl'), `${JSON.stringify(run)}\n`);

  for (const run of reused) yield* record(run);

  yield* Effect.scoped(
    Effect.gen(function* () {
      const proxy = yield* Effect.acquireRelease(
        fromPromise(() => startModelProxy({ apiKey: key })),
        proxy => Effect.promise(() => proxy.close())
      );
      const binary =
        options.agent === 'claude-code' ? yield* attempt(ensureClaudeCodeBinary) : undefined;

      let spent = 0;
      let interrupted = false;

      yield* Effect.acquireRelease(
        Effect.sync(() =>
          onSignals(['SIGINT'], () => {
            interrupted = true;
            Effect.runSync(
              Console.log('\ninterrupted: finishing the runs in flight, starting no more')
            );
          })
        ),
        restore => Effect.sync(restore)
      );

      /** Nothing that could carry a credential is written. */
      const redact = (text: string) => {
        const cleaned = text.replaceAll(proxy.token, '<proxy-token>');

        return cleaned.includes(key) || /sk-ant-/.test(cleaned)
          ? fail('Refusing to write a log that contains an API key.')
          : Effect.succeed(cleaned);
      };

      const driverFor = (arm: Arm, budgetUsd: number, onEvent: (event: unknown) => void): Driver =>
        // The Claude Code binary exists exactly when the batch runs Claude Code.
        binary !== undefined
          ? claudeCodeDriver({
              model: options.model,
              proxy,
              binary,
              withSkill: arm === 'skill',
              budgetUsd,
              deadlineMs: RUN_DEADLINE_MS,
              maxCommands: MAX_COMMANDS,
              onEvent,
            })
          : loopDriver(
              inputs =>
                anthropicAdapter({
                  baseURL: 'https://api.anthropic.com',
                  apiKey: key,
                  model: options.model,
                  maxTokens: MAX_OUTPUT_TOKENS,
                  ...inputs,
                }),
              { skill: arm === 'skill' ? 'system-prompt' : 'none', scrubbed: false }
            );

      const runOne = Effect.fnUntraced(function* (plan: Planned) {
        const name = `${plan.journey.id}.${plan.arm}.${plan.attempt}`;
        const remaining = options.maxCostUsd - spent;

        if (interrupted || remaining <= 0) {
          yield* Console.log(`  skipped ${name}: ${interrupted ? 'interrupted' : 'budget spent'}`);
          return;
        }

        const events: unknown[] = [];
        const started = Date.now();
        const refusedBefore = proxy.refused().length;

        let run: JourneyRun | undefined;

        yield* Effect.gen(function* () {
          const finished = yield* fromPromise(() =>
            runJourneyWith(
              plan.journey,
              driverFor(plan.arm, Math.min(options.runBudgetUsd, remaining), event =>
                events.push(event)
              )
            )
          );

          run = finished;
          const { result, detours, costUsd } = yield* attempt(() => {
            const checks = plan.journey.checks(finished);
            const detours = (plan.journey.detours?.(finished) ?? []).filter(detour => !detour.ok);
            const stop =
              typeof finished.transcript.stop === 'string'
                ? finished.transcript.stop
                : finished.transcript.stop.provider;
            // A harness or provider failure says nothing about the agent.
            const refused = proxy.refused().slice(refusedBefore);
            const infra = stop.startsWith('exited ') || refused.length > 0;
            const costUsd = finished.usage?.costUsd ?? 0;
            const result: RunRecord = {
              journey: plan.journey.id,
              split: plan.journey.split,
              arm: plan.arm,
              attempt: plan.attempt,
              fingerprint: plan.fingerprint,
              outcome: runOutcome(infra, checks),
              checks: checks.map(check => ({
                name: check.name,
                ok: check.ok,
                // JSON leaves out an undefined `seen`, so a passing check records none.
                seen: check.ok ? undefined : JSON.stringify(check.seen ?? null).slice(0, 500),
              })),
              detours: detours.map(detour => ({
                name: detour.name,
                ok: false,
                seen: JSON.stringify(detour.seen ?? null).slice(0, 500),
              })),
              stop,
              modelTurns: finished.transcript.modelTurns,
              commands: finished.transcript.commands.map(item => ({
                command: item.command,
                exitCode: item.exitCode,
              })),
              costUsd,
              durationMs: Date.now() - started,
              error: infra ? `stop: ${stop}; proxy refused: ${refused.join('; ')}` : undefined,
            };

            return { result, detours, costUsd };
          });

          spent += costUsd;
          yield* fs.writeFileString(
            path.join(directory, 'logs', `${name}.json`),
            yield* redact(
              JSON.stringify(
                {
                  ...result,
                  transcript: finished.transcript,
                  requests: finished.requests,
                  events,
                },
                null,
                2
              )
            )
          );
          yield* record(result);
          yield* Console.log(
            `  ${result.outcome.padEnd(6)} ${name}  $${costUsd.toFixed(3)}  ${result.commands.length} cmd  ${detours.length} detour(s)`
          );
        }).pipe(
          Effect.catch(error =>
            Effect.gen(function* () {
              const message = error.message;

              yield* record({
                journey: plan.journey.id,
                split: plan.journey.split,
                arm: plan.arm,
                attempt: plan.attempt,
                fingerprint: plan.fingerprint,
                outcome: 'infra',
                checks: [],
                detours: [],
                stop: 'error',
                modelTurns: 0,
                commands: [],
                costUsd: 0,
                durationMs: Date.now() - started,
                error: (yield* redact(message)).slice(0, 1000),
              });
              yield* Console.log(`  infra  ${name}  ${message.slice(0, 200)}`);
            })
          ),
          Effect.ensuring(
            Effect.suspend(() => {
              const finished = run;

              return finished === undefined
                ? Effect.void
                : Effect.promise(() => finished.rig.stop());
            })
          )
        );
      });

      yield* Effect.forEach(planned, runOne, {
        concurrency: options.concurrency,
        discard: true,
      });
    })
  );

  const summary = renderSummary(info, (yield* attempt(() => readBatch(directory))).runs);

  yield* fs.writeFileString(path.join(directory, 'summary.md'), summary);
  yield* writeStdout(`\n${summary}`);
  yield* Console.log(`results   ${directory}`);
});

const runCommandDefinition = Command.make(
  'run',
  {
    model: Flag.String('model').pipe(
      Flag.withDescription(`The model the agent runs with: ${ALLOWED_MODELS.join(', ')}.`),
      Flag.optional
    ),
    agent: Flag.String('agent').pipe(
      Flag.withDescription(
        'claude-code: Claude Code with the skill installed; loop: the minimal loop with the skill as system prompt.'
      ),
      Flag.withDefault('claude-code')
    ),
    runs: Flag.String('runs').pipe(
      Flag.withDescription('Runs per journey and arm.'),
      Flag.withDefault('3')
    ),
    arms: Flag.String('arms').pipe(
      Flag.withDescription('Which arms to run: skill, no-skill, or both separated by a comma.'),
      Flag.withDefault('skill')
    ),
    split: Flag.String('split').pipe(
      Flag.withDescription('Which journeys: train, holdout or all.'),
      Flag.withDefault('all')
    ),
    journeys: Flag.String('journeys').pipe(
      Flag.withDescription('Exactly these journeys, by comma-separated id.'),
      Flag.optional
    ),
    maxCostUsd: Flag.String('max-cost-usd').pipe(
      Flag.withDescription('Stop starting runs once this much is spent, in USD.'),
      Flag.withDefault('2')
    ),
    runBudgetUsd: Flag.String('run-budget-usd').pipe(
      Flag.withDescription('Claude Code stops a single run at this cost, in USD.'),
      Flag.withDefault('0.5')
    ),
    concurrency: Flag.String('concurrency').pipe(
      Flag.withDescription('Runs at once.'),
      Flag.withDefault('2')
    ),
    label: Flag.String('label').pipe(
      Flag.withDescription('Appended to the batch id.'),
      Flag.optional
    ),
    force: Flag.Boolean('force').pipe(
      Flag.withDescription('Run everything, reusing no earlier run.'),
      Flag.withDefault(false)
    ),
    dry: Flag.Boolean('dry').pipe(
      Flag.withDescription('Print the plan; start nothing, spend nothing.'),
      Flag.withDefault(false)
    ),
    smoke: Flag.Boolean('smoke').pipe(
      Flag.withDescription('One journey, one run, to check the setup.'),
      Flag.withDefault(false)
    ),
  },
  runBatch
).pipe(Command.withDescription('Run the journeys live, repeatedly, and record a batch.'));

const batchArgument = (name: string, description: string) =>
  Argument.String(name).pipe(Argument.withDescription(description));
const BATCH_DESCRIPTION = 'A batch id under results/, or the path of a kept batch directory.';

const reportCommand = Command.make(
  'report',
  { batch: batchArgument('batch', BATCH_DESCRIPTION) },
  ({ batch }) => report(batch)
).pipe(Command.withDescription("Print a batch's summary."));

const compareCommand = Command.make(
  'compare',
  {
    baseline: batchArgument('baseline', `The baseline batch. ${BATCH_DESCRIPTION}`),
    candidate: batchArgument('candidate', `The candidate batch. ${BATCH_DESCRIPTION}`),
    arm: Flag.String('arm').pipe(
      Flag.withDescription('The arm to compare: skill or no-skill.'),
      Flag.withDefault('skill')
    ),
    allowHarnessChange: Flag.Boolean('allow-harness-change').pipe(
      Flag.withDescription('Compare batches whose harness differs.'),
      Flag.withDefault(false)
    ),
  },
  compare
).pipe(Command.withDescription('Compare a candidate batch with a baseline batch.'));

const keepCommand = Command.make(
  'keep',
  {
    batch: batchArgument('batch', BATCH_DESCRIPTION),
    decision: Argument.String('decision-name').pipe(
      Argument.withDescription(
        'The decision the batch supports; its records go to evals/<decision-name>/.'
      )
    ),
  },
  ({ batch, decision }) => keep(batch, decision)
).pipe(Command.withDescription("Copy a batch's records and summary into evals/<decision-name>/."));

const command = Command.make('eval', {}, () => requireSubcommand('eval')).pipe(
  Command.withDescription(
    'Live, repeated journey runs: the measurement a skill change is judged by.'
  ),
  Command.withSubcommands([runCommandDefinition, reportCommand, compareCommand, keepCommand])
);

// A SIGINT during `run` lets the runs in flight finish, so the runner does not interrupt on it.
if (import.meta.main) runCommand(command, { interruptOnSignal: false });
