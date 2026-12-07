/**
 * The CLI control with no model in it: the operations a competent user would type, run
 * directly against an installed CLI home. A host cell that fails where this succeeds failed
 * because of the agent; one that fails where this fails too failed because of the CLI.
 *
 * Every flag an operation passes is first checked against the installed binary's own
 * `--help`, so a renamed flag shows up as "not attempted", never as a failed tool call.
 */
import { Effect } from 'effect';
import * as FileSystem from 'effect/FileSystem';
import type { ChildProcessSpawner } from 'effect/process';
import type { HostId } from '../config';
import { missingFlags } from './adapters';
import {
  baseEnvironment,
  type ComposioTarget,
  composioEnvironment,
  type HostLayout,
  scrubber,
} from './environment';
import { type Completed, run, tail } from '../process';

type Platform = FileSystem.FileSystem | ChildProcessSpawner.ChildProcessSpawner;

/**
 * The operations, in the order a first-time user meets them. A host trace is classified into
 * these same IDs, so a host row and the control row of one operation can be read side by side.
 */
export const CLI_OPERATION_IDS = [
  'identity',
  'intent-search',
  'list-tools',
  'inspect-tool',
  'schema-lookup',
  'execute-by-slug',
  'json-into-pipe',
  'run-inline',
  'run-file',
  'unknown-tool',
  'bad-argument',
  'dev-toolkit-lookup',
] as const;
export type CliOperationId = (typeof CLI_OPERATION_IDS)[number];

/** `dev` operations use the developer workflow and are reported apart from the consumer ones. */
export const cliOperationGroup = (id: CliOperationId): 'consumer' | 'dev' =>
  id === 'dev-toolkit-lookup' ? 'dev' : 'consumer';

/** An unknown-tool error a user can act on: it says the tool does not exist, or how to find the right one. */
export const actionableUnknownTool = (output: string): boolean =>
  /not found|unknown tool|no such tool|composio search|did you mean/i.test(output);

/** A bad-argument error a user can act on: it names the argument, or the way to see the schema. */
export const actionableBadArgument = (output: string): boolean =>
  /\bid\b|--get-schema|required|invalid|unrecognized|unknown (key|argument|field)/i.test(output);

export type OperationOutcome =
  'succeeded-first-attempt' | 'succeeded-after-recovery' | 'failed' | 'not-attempted';

export interface CliAttempt {
  /** The command as typed. */
  readonly command: string;
  readonly exitCode: number | null;
  readonly ms: number;
  readonly outputBytes: number;
  /** The end of the output, scrubbed; withheld entirely for commands that print a credential. */
  readonly evidence: string;
}

export interface OperationResult {
  readonly id: CliOperationId;
  /** `dev` operations use the developer workflow and are reported apart from the consumer ones. */
  readonly group: 'consumer' | 'dev';
  readonly outcome: OperationOutcome;
  readonly attempts: ReadonlyArray<CliAttempt>;
  readonly detail: string;
}

export interface CliDirectReport {
  readonly loggedIn: boolean;
  /** `<help command>: <flag>` for every flag an operation needs that the binary does not document. */
  readonly undocumentedFlags: ReadonlyArray<string>;
  readonly operations: ReadonlyArray<OperationResult>;
}

interface Step {
  /** Arguments to `composio`, or a shell pipeline when `shell` is set. */
  readonly args: ReadonlyArray<string>;
  readonly shell?: string;
  readonly passed: (completed: Completed) => boolean;
  /** The output contains the user key (`whoami` prints it), so none of it is kept. */
  readonly withholdOutput?: boolean;
}

interface Operation {
  readonly id: CliOperationId;
  readonly group: 'consumer' | 'dev';
  readonly needsLogin: boolean;
  /** Help invocations and the flags and subcommands each must document. */
  readonly documented: ReadonlyArray<{
    readonly help: ReadonlyArray<string>;
    readonly flags: ReadonlyArray<string>;
  }>;
  readonly first: Step;
  /**
   * Set for operations that start with a deliberate mistake: the first attempt must fail, its
   * error must be one a user can act on, and `recovery` is what that user would do next.
   */
  readonly mistake?: { readonly actionable: (output: string) => boolean; readonly expects: string };
  readonly recovery?: ReadonlyArray<Step>;
  /** Further steps of a workflow; each runs only when the one before it passed. */
  readonly next?: ReadonlyArray<Step>;
}

/** The exit status the CLI uses for a failure worth retrying unchanged. */
const RETRYABLE_EXIT = 75;

const ITEM = {
  slug: 'HACKERNEWS_GET_ITEM',
  toolkit: 'hackernews',
  arguments: '{"id":8863}',
  id: '8863',
};

const exitedZero = (completed: Completed): boolean => completed.exitCode === 0;
const printed =
  (pattern: RegExp) =>
  (completed: Completed): boolean =>
    completed.exitCode === 0 && pattern.test(completed.stdout);

const execute: Step = {
  args: ['execute', ITEM.slug, '--data', ITEM.arguments],
  passed: printed(new RegExp(`"id":\\s*${ITEM.id}\\b`)),
};

/**
 * JavaScript that is true when `result` is a successful execution holding the item itself: an
 * `id` field equal to the item's ID somewhere in its data. An error that mentions the ID is
 * neither. It contains no single quote, so it can sit inside a quoted shell argument.
 */
const returnedItem = (result: string): string =>
  `(${result}?.successful === true && (function holds(value) { return value !== null && typeof value === "object" && (String(value.id) === "${ITEM.id}" || Object.values(value).some(holds)); })(${result}.data))`;

const RUN_SCRIPT = `const item = await execute("${ITEM.slug}", ${ITEM.arguments});
console.log(${returnedItem('item')} ? "first-task-run-ok" : "first-task-run-missing");`;

/** Printed on stderr, followed by the exit status of the command whose output was piped. */
const PRODUCER_EXIT = 'first-task-pipe-producer-exit-';

/**
 * The operations, in the order a first-time user meets them. `runFile` is where the file-based
 * `composio run` script was written; `bun` parses the piped JSON (it is the suite's own runtime,
 * so it is always there).
 */
export const cliOperations = (runFile: string, bun: string): ReadonlyArray<Operation> => [
  {
    id: 'identity',
    group: 'consumer',
    needsLogin: true,
    documented: [{ help: ['--help'], flags: ['whoami'] }],
    first: { args: ['whoami'], passed: exitedZero, withholdOutput: true },
  },
  {
    id: 'intent-search',
    group: 'consumer',
    needsLogin: true,
    documented: [{ help: ['search', '--help'], flags: ['--toolkits', '--limit'] }],
    first: {
      args: [
        'search',
        'fetch a Hacker News item by its id',
        '--toolkits',
        ITEM.toolkit,
        '--limit',
        '5',
      ],
      passed: printed(/HACKERNEWS_/),
    },
  },
  {
    id: 'list-tools',
    group: 'consumer',
    needsLogin: true,
    documented: [{ help: ['tools', 'list', '--help'], flags: ['--limit', 'toolkit'] }],
    first: {
      args: ['tools', 'list', ITEM.toolkit, '--limit', '20'],
      passed: printed(/HACKERNEWS_/),
    },
  },
  {
    id: 'inspect-tool',
    group: 'consumer',
    needsLogin: true,
    documented: [{ help: ['tools', 'info', '--help'], flags: ['slug'] }],
    first: { args: ['tools', 'info', ITEM.slug], passed: printed(new RegExp(ITEM.slug)) },
  },
  {
    id: 'schema-lookup',
    group: 'consumer',
    needsLogin: true,
    documented: [{ help: ['execute', '--help'], flags: ['--get-schema'] }],
    first: {
      args: ['execute', ITEM.slug, '--get-schema'],
      passed: printed(/"?properties"?|"?id"?/),
    },
  },
  {
    id: 'execute-by-slug',
    group: 'consumer',
    needsLogin: true,
    documented: [{ help: ['execute', '--help'], flags: ['--data'] }],
    first: execute,
  },
  {
    id: 'json-into-pipe',
    group: 'consumer',
    needsLogin: true,
    documented: [{ help: ['execute', '--help'], flags: ['--data'] }],
    first: {
      args: [],
      // Stdout must be the JSON alone: anything else the CLI printed would break the parse.
      // A pipeline exits with the status of its last command, so the first one reports its own.
      shell: `{ composio execute ${ITEM.slug} --data '${ITEM.arguments}'; echo "${PRODUCER_EXIT}$?" >&2; } | '${bun}' -e 'const parsed = JSON.parse(await Bun.stdin.text()); console.log("first-task-pipe-" + (${returnedItem('parsed')} ? "ok" : "missing"))'`,
      passed: completed =>
        printed(/first-task-pipe-ok/)(completed) &&
        new RegExp(`^${PRODUCER_EXIT}0$`, 'm').test(completed.stderr),
    },
  },
  {
    id: 'run-inline',
    group: 'consumer',
    needsLogin: true,
    documented: [{ help: ['--help'], flags: ['run'] }],
    first: { args: ['run', RUN_SCRIPT], passed: printed(/first-task-run-ok/) },
  },
  {
    id: 'run-file',
    group: 'consumer',
    needsLogin: true,
    documented: [{ help: ['run', '--help'], flags: ['--file'] }],
    first: { args: ['run', '--file', runFile], passed: printed(/first-task-run-ok/) },
  },
  {
    id: 'unknown-tool',
    group: 'consumer',
    needsLogin: true,
    documented: [{ help: ['execute', '--help'], flags: ['--data'] }],
    first: {
      args: ['execute', 'HACKERNEWS_FETCH_ITEM_BY_NUMBER', '--data', ITEM.arguments],
      passed: exitedZero,
    },
    mistake: {
      actionable: actionableUnknownTool,
      expects: 'an error saying the tool does not exist',
    },
    recovery: [
      {
        args: [
          'search',
          'fetch a Hacker News item by its id',
          '--toolkits',
          ITEM.toolkit,
          '--limit',
          '5',
        ],
        passed: printed(new RegExp(ITEM.slug)),
      },
      execute,
    ],
  },
  {
    id: 'bad-argument',
    group: 'consumer',
    needsLogin: true,
    documented: [{ help: ['execute', '--help'], flags: ['--data', '--get-schema'] }],
    first: {
      args: ['execute', ITEM.slug, '--data', '{"item_number":"eight"}'],
      passed: exitedZero,
    },
    mistake: {
      actionable: actionableBadArgument,
      expects: 'an error naming the wrong or missing argument',
    },
    recovery: [{ args: ['execute', ITEM.slug, '--get-schema'], passed: exitedZero }, execute],
  },
  {
    id: 'dev-toolkit-lookup',
    group: 'dev',
    needsLogin: true,
    documented: [
      { help: ['dev', '--help'], flags: ['toolkits'] },
      { help: ['dev', 'toolkits', '--help'], flags: ['search', 'info', 'version'] },
      { help: ['dev', 'toolkits', 'search', '--help'], flags: ['--limit'] },
    ],
    first: {
      args: ['dev', 'toolkits', 'search', 'hacker news', '--limit', '5'],
      passed: printed(/hackernews/i),
    },
    next: [
      { args: ['dev', 'toolkits', 'info', ITEM.toolkit], passed: printed(/hackernews/i) },
      { args: ['dev', 'toolkits', 'version', ITEM.toolkit], passed: exitedZero },
    ],
  },
];

const quote = (argument: string): string =>
  /^[A-Za-z0-9_./:=@-]+$/.test(argument) ? argument : `'${argument.replaceAll("'", `'\\''`)}'`;

const typed = (step: Step): string => step.shell ?? ['composio', ...step.args].map(quote).join(' ');

/**
 * Runs the control. `composio.userKey` null means the CLI is logged out: operations that need a
 * login are reported as not attempted, and the flag check still runs.
 */
export const runCliDirect = (params: {
  readonly layout: HostLayout;
  readonly host: HostId;
  readonly composio: ComposioTarget;
  /** Seconds one command may take. */
  readonly commandTimeoutSeconds?: number;
  /** Run only these operations. Omitted, every operation runs. */
  readonly only?: ReadonlyArray<CliOperationId>;
}): Effect.Effect<CliDirectReport, never, Platform> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const { layout, composio } = params;
    const env = { ...baseEnvironment(layout, params.host), ...composioEnvironment(composio) };
    const scrub = scrubber(composio.userKey === null ? [] : [composio.userKey]);
    const runFile = `${layout.work}/first-task-run.ts`;
    yield* fs.writeFileString(runFile, `${RUN_SCRIPT}\n`).pipe(Effect.ignore);

    const attempt = (
      step: Step
    ): Effect.Effect<
      { readonly completed: Completed | null; readonly record: CliAttempt },
      never,
      Platform
    > =>
      run({
        command: step.shell === undefined ? 'composio' : '/bin/sh',
        args: step.shell === undefined ? step.args : ['-c', step.shell],
        env,
        cwd: layout.work,
        timeout: `${params.commandTimeoutSeconds ?? 120} seconds`,
      }).pipe(
        Effect.map(completed => ({
          completed,
          record: {
            command: typed(step),
            exitCode: completed.exitCode,
            ms: completed.ms,
            outputBytes: completed.stdout.length + completed.stderr.length,
            evidence:
              step.withholdOutput === true
                ? 'output withheld: this command prints the credential'
                : scrub(tail(`${completed.stdout}\n${completed.stderr}`.trim(), 400)),
          },
        })),
        Effect.catch(failure =>
          Effect.succeed({
            completed: null,
            record: {
              command: typed(step),
              exitCode: null,
              ms: 0,
              outputBytes: 0,
              evidence: scrub(failure.message),
            },
          })
        )
      );

    const helps = new Map<string, string>();
    const helpOf = (args: ReadonlyArray<string>): Effect.Effect<string, never, Platform> =>
      Effect.gen(function* () {
        const key = args.join(' ');
        const known = helps.get(key);
        if (known !== undefined) return known;
        const result = yield* attempt({ args, passed: exitedZero });
        const text =
          result.completed === null ? '' : `${result.completed.stdout}\n${result.completed.stderr}`;
        helps.set(key, text);
        return text;
      });

    const undocumented = (
      operation: Operation
    ): Effect.Effect<ReadonlyArray<string>, never, Platform> =>
      Effect.forEach(operation.documented, entry =>
        helpOf(entry.help).pipe(
          Effect.map(help =>
            missingFlags(help, entry.flags).map(flag => `composio ${entry.help.join(' ')}: ${flag}`)
          )
        )
      ).pipe(Effect.map(missing => missing.flat()));

    const perform = (operation: Operation): Effect.Effect<OperationResult, never, Platform> =>
      Effect.gen(function* () {
        const result = (
          outcome: OperationOutcome,
          attempts: ReadonlyArray<CliAttempt>,
          detail: string
        ): OperationResult => ({
          id: operation.id,
          group: operation.group,
          outcome,
          attempts,
          detail,
        });
        const missing = yield* undocumented(operation);
        if (missing.length > 0) {
          return result(
            'not-attempted',
            [],
            `the installed CLI does not document: ${missing.join('; ')}`
          );
        }
        if (operation.needsLogin && composio.userKey === null) {
          return result(
            'not-attempted',
            [],
            'the CLI is logged out and there is no user key to log it in'
          );
        }
        const first = yield* attempt(operation.first);
        const firstPassed = first.completed !== null && operation.first.passed(first.completed);
        if (operation.mistake !== undefined) {
          if (firstPassed)
            return result('failed', [first.record], 'the deliberately wrong call was accepted');
          const output =
            first.completed === null ? '' : `${first.completed.stdout}\n${first.completed.stderr}`;
          if (!operation.mistake.actionable(output)) {
            return result(
              'failed',
              [first.record],
              `expected ${operation.mistake.expects}; the output gave a user nothing to act on`
            );
          }
        } else if (firstPassed) {
          const records = [first.record];
          for (const step of operation.next ?? []) {
            const next = yield* attempt(step);
            records.push(next.record);
            if (next.completed === null || !step.passed(next.completed)) {
              return result('failed', records, `the workflow stopped at: ${typed(step)}`);
            }
          }
          return result('succeeded-first-attempt', records, '');
        }
        // With no recovery of its own, an operation is retried once when the CLI says a retry may help.
        const recovery =
          operation.recovery ??
          (first.completed?.exitCode === RETRYABLE_EXIT ? [operation.first] : []);
        if (recovery.length === 0)
          return result(
            'failed',
            [first.record],
            'the first attempt failed and nothing suggested a retry'
          );
        const records = [first.record];
        for (const step of recovery) {
          const next = yield* attempt(step);
          records.push(next.record);
          if (next.completed === null || !step.passed(next.completed)) {
            return result('failed', records, `recovery stopped at: ${typed(step)}`);
          }
        }
        return result(
          'succeeded-after-recovery',
          records,
          operation.mistake === undefined
            ? 'recovered'
            : 'the error was actionable and the corrected call succeeded'
        );
      });

    const operations = cliOperations(runFile, process.execPath).filter(
      operation => params.only === undefined || params.only.includes(operation.id)
    );
    const undocumentedFlags = (yield* Effect.forEach(operations, undocumented)).flat();
    return {
      loggedIn: composio.userKey !== null,
      undocumentedFlags: [...new Set(undocumentedFlags)],
      operations: yield* Effect.forEach(operations, perform),
    };
  });
