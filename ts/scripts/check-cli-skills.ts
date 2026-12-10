#!/usr/bin/env bun
import { Console, Data, Effect, FileSystem, Runtime } from 'effect';
import { Command, Flag } from 'effect/cli';
import { spawn as spawnCommand } from '../../scripts/lib/command';
import { attempt } from '../../scripts/lib/errors';
import { posixPath as path } from '../../scripts/lib/platform';
import { runScript } from '../../scripts/lib/runtime';

const root = path.resolve(import.meta.dirname, '../..');
const references = [
  '.agents/skills/effect-v4/references/cli-surface.md',
  '.agents/skills/cli-command/references/command-example.md',
];

const LINKED_EXAMPLE = /^```(?:ts|typescript) no-check repo-file=(\S+)\n([\s\S]*?)^```/gm;
const isRepoPath = (file: string) => !path.isAbsolute(file) && !file.split('/').includes('..');

/** Linked excerpts must still occur in the source that the compiler and behavior tests exercise. */
export const checkLinkedExamples = (
  markdown: string,
  readSource: (file: string) => string
): number => {
  const blocks = [...markdown.matchAll(LINKED_EXAMPLE)];

  if (blocks.length === 0) throw new Error('Expected at least one repo-linked TypeScript example');

  for (const [, file, code] of blocks) {
    if (!file || !isRepoPath(file)) {
      throw new Error(`Invalid example source path: ${file}`);
    }

    const normalize = (text: string) =>
      text
        .split('\n')
        .map(line => line.trim())
        .join('\n')
        .trim();

    if (!code?.trim()) throw new Error(`Empty example from ${file}`);

    if (!normalize(readSource(file)).includes(normalize(code))) {
      throw new Error(`Example differs from ${file}`);
    }
  }

  return blocks.length;
};

export type ShellCommand = readonly string[];

const cliContractTests = [
  'test/skills/command-example.test.ts',
  'test/src/commands/registration.test.ts',
  'test/src/commands/surface.test.ts',
  'test/src/commands/surface.acting-user.test.ts',
  'test/src/invocation/invocation.test.ts',
  'test/src/invocation/command-identity.test.ts',
  'test/src/services/composio-client-singleton.test.ts',
  'test/src/services/terminal-ui.test.ts',
  'test/src/run-main.test.ts',
  'test/src/services/shutdown-signal.test.ts',
  'test/src/commands/triggers/sink-failures.test.ts',
  'test/src/commands/listen/listen.cmd.test.ts',
  'test/src/commands/triggers/triggers.listen.cmd.test.ts',
];

/**
 * Commands that certify the CLI skills after the linked excerpts match.
 * `excerptsOnly` skips the CLI package typecheck and contract tests.
 * Effect diagnostics (`pnpm --filter @composio/cli run lint:effect`) are
 * owned by `ts.typecheck.yml`, so neither mode runs them.
 */
export const cliSkillCommands = ({ excerptsOnly }: { excerptsOnly: boolean }): ShellCommand[] => {
  const standaloneExamples: ShellCommand = [
    'node',
    '.agents/skills/effect-v4/scripts/check-examples.mjs',
  ];

  if (excerptsOnly) return [standaloneExamples];

  return [
    standaloneExamples,
    ['pnpm', 'exec', 'turbo', 'run', 'typecheck', '--filter=@composio/cli'],
    ['pnpm', '--filter', '@composio/cli', 'exec', 'bun', 'test', '--isolate', ...cliContractTests],
  ];
};

/** Runs commands in order and returns the first failing exit code, or 0. */
export const runCommands = (
  commands: readonly ShellCommand[],
  spawn: (command: ShellCommand) => number | null
): number => {
  for (const command of commands) {
    const exitCode = spawn(command);

    if (exitCode !== 0) return exitCode || 1;
  }

  return 0;
};

export class CommandFailedError extends Data.TaggedError('CommandFailedError')<{
  readonly exitCode: number;
}> {
  readonly [Runtime.errorReported] = false;
  get [Runtime.errorExitCode](): number {
    return this.exitCode;
  }
}

// Reads each reference and the sources it links up front, so the pure check can look them up.
const checkRepoExcerpts = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;

  let count = 0;

  for (const file of references) {
    const markdown = yield* fs.readFileString(path.join(root, file));
    const sources = new Map<string, string>();

    for (const [, source] of markdown.matchAll(LINKED_EXAMPLE)) {
      if (source && isRepoPath(source) && !sources.has(source))
        sources.set(source, yield* fs.readFileString(path.join(root, source)));
    }

    count += yield* attempt(() =>
      checkLinkedExamples(markdown, source => sources.get(source) ?? '')
    );
  }

  return count;
});

const runCommandsInRoot = (commands: readonly ShellCommand[]) =>
  Effect.gen(function* () {
    for (const [command = '', ...args] of commands) {
      yield* Console.log(`Checking: ${[command, ...args].join(' ')}`);
      const { exitCode } = yield* spawnCommand(command, args, { cwd: root, output: 'inherit' });

      if (exitCode !== 0) return exitCode || 1;
    }

    return 0;
  });

const excerptsOnlyFlag = Flag.Boolean('excerpts-only').pipe(
  Flag.withDescription(
    'Only check linked excerpts and standalone Effect examples, skipping CLI package typecheck and contract tests.'
  ),
  Flag.withDefault(false)
);

export interface CheckCliSkillsDeps {
  readonly checkExcerpts?: () => number;
  readonly spawn?: (command: ShellCommand) => number | null;
}

export const makeCheckCliSkillsCommand = (deps: CheckCliSkillsDeps = {}) => {
  const { checkExcerpts, spawn } = deps;

  return Command.make('check-cli-skills', { excerptsOnly: excerptsOnlyFlag }, ({ excerptsOnly }) =>
    Effect.gen(function* () {
      const count = checkExcerpts ? yield* attempt(checkExcerpts) : yield* checkRepoExcerpts;

      yield* Console.log(`${count} CLI skill excerpts match repo source`);
      const commands = cliSkillCommands({ excerptsOnly });
      const exitCode = spawn ? runCommands(commands, spawn) : yield* runCommandsInRoot(commands);

      if (exitCode !== 0) {
        return yield* Effect.fail(new CommandFailedError({ exitCode }));
      }

      yield* Console.log(
        excerptsOnly
          ? 'CLI skill excerpts and standalone Effect examples verified. CLI package contracts skipped (--excerpts-only).'
          : 'CLI skill examples compile and satisfy the selected invocation contracts. Agent task performance is not measured.'
      );
    })
  ).pipe(
    Command.withDescription(
      'Certify CLI skill linked excerpts, standalone Effect examples, and selected CLI invocation contracts.'
    )
  );
};

export const checkCliSkillsCommand = makeCheckCliSkillsCommand();

if (import.meta.main) {
  runScript(Command.run(checkCliSkillsCommand, { version: '0.0.0' }), {
    annotate: false,
    print: 'log',
  });
}
