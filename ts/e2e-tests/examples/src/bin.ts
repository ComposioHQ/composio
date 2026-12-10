#!/usr/bin/env bun
/**
 * The published-examples command line.
 *
 *   check [--strict]                     compare the working tree with the lock
 *   update                               rewrite the lock, coverage.md, existing-checks.md
 *   run [--only a,b] [--max-cost usd] [--static-report-only]
 *                                        execute examples, then refresh coverage.md
 *
 * `--only` takes run plan IDs, `plan@model` for one execution of an LLM example, or a group:
 * typescript, python, cli, installer, offline, static (the published-dependency type-check).
 * Any other name, or an empty list, exits 2 with the valid names before anything runs.
 *
 * Results go to stdout and progress to stderr. `run` exits 1 when an example row failed or a
 * snippet failed the type-check; --static-report-only keeps the type-check failures in
 * coverage.md and run-summary.json and out of the exit code.
 */
import * as BunRuntime from '@effect/platform-bun/BunRuntime';
import * as BunServices from '@effect/platform-bun/BunServices';
import { Effect, Option } from 'effect';
import { Command, Flag } from 'effect/cli';
import { ExamplesLive, examplesCheck, examplesRun, examplesUpdate } from './cli';

const exitWith = (code: number): Effect.Effect<void> =>
  Effect.sync(() => {
    process.exitCode = code;
  });

/** `a,b` as a list; an absent flag as no filter. */
const listOf = (flag: Option.Option<string>): ReadonlyArray<string> | undefined =>
  Option.match(flag, {
    onNone: () => undefined,
    onSome: text =>
      text
        .split(',')
        .map(part => part.trim())
        .filter(part => part !== ''),
  });

const check = Command.make(
  'check',
  {
    strict: Flag.Boolean('strict').pipe(
      Flag.withDescription('Also fail on blocks the lock does not hold yet'),
      Flag.withDefault(false)
    ),
  },
  Effect.fn(function* (flags) {
    yield* exitWith(yield* examplesCheck(flags.strict).pipe(Effect.provide(ExamplesLive)));
  })
).pipe(Command.withDescription('Compare the working tree with the lock'));

const update = Command.make(
  'update',
  {},
  Effect.fn(function* () {
    yield* exitWith(yield* examplesUpdate.pipe(Effect.provide(ExamplesLive)));
  })
).pipe(Command.withDescription('Rewrite the lock and coverage.md'));

const run = Command.make(
  'run',
  {
    only: Flag.String('only').pipe(
      Flag.withDescription(
        'Comma-separated run plan IDs, plan@model, or: typescript, python, cli, installer, offline, static. Any other name exits 2 and lists the valid ones'
      ),
      Flag.optional
    ),
    maxCost: Flag.Finite('max-cost').pipe(
      Flag.withDescription(
        'Stop starting model examples once this much is spent, in budget.currency; defaults to budget.maxBatchCost'
      ),
      Flag.optional
    ),
    staticReportOnly: Flag.Boolean('static-report-only').pipe(
      Flag.withDescription(
        'Print and record type-check failures without counting them in the exit code'
      ),
      Flag.withDefault(false)
    ),
  },
  Effect.fn(function* (flags) {
    const limits = Option.match(flags.maxCost, {
      onNone: () => ({}),
      onSome: maxCostUsd => ({ maxCostUsd }),
    });

    yield* exitWith(
      yield* examplesRun(listOf(flags.only), {
        ...limits,
        staticReportOnly: flags.staticReportOnly,
      }).pipe(Effect.provide(ExamplesLive))
    );
  })
).pipe(
  Command.withDescription(
    'Execute examples and type-check snippets, then refresh coverage.md. Exits 1 when an example or a type-check failed'
  )
);

Command.make('examples').pipe(
  Command.withDescription('The published-examples inventory'),
  Command.withSubcommands([check, update, run]),
  Command.run({ version: '0.0.0' }),
  Effect.provide(BunServices.layer),
  BunRuntime.runMain
);
