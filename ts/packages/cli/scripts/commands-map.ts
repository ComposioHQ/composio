/**
 * Keeps `src/commands/COMMANDS.md` in step with the command tree: one row per command
 * registration, with its help summary and the file that defines it.
 * `pnpm --filter @composio/cli run commands:map` rewrites the file; `pnpm test` fails while it is stale.
 *
 * A registration's source file is the `.cmd.ts` module that exports its definition.
 * Effect 4.1 resolves examples anew when copying a command, so match their values,
 * the name and description instead of array identity. Ambiguous definitions and
 * commands assembled by a function are listed explicitly in `ASSEMBLED`.
 */
import { Effect, Equal, FileSystem, Order } from 'effect';
import { Command } from 'effect/cli';
import * as prettier from 'prettier';
import { attempt, fromPromise } from '../../../../scripts/lib/errors';
import { hostPath as path } from '../../../../scripts/lib/platform';
import { runCommand } from '../../../../scripts/lib/runtime';
import { buildRootCommand } from 'src/commands';
import { commandPathOf } from 'src/invocation/command-identity';
import { EVERY_FEATURE, type Registration, registrationsOf } from '../test/__utils__/command-tree';
import { collectCommandTests } from './command-tests';

const packageRoot = path.resolve(import.meta.dirname, '..');
const repoRoot = path.resolve(packageRoot, '../../..');
const commandsDir = path.join(packageRoot, 'src', 'commands');

const commandFile = (name: string) => path.join(commandsDir, name);
const repoPath = (file: string) => path.relative(repoRoot, file).split(path.sep).join('/');

/** Commands built by a function at assembly time, by command path, with the file that builds them. */
const ASSEMBLED: Readonly<Record<string, string>> = {
  dev: 'dev.cmd.ts',
  help: 'root-help.ts',
  signup: 'signup/signup.cmd.ts',
  'agent signup': 'agent/signup/agent.signup.cmd.ts',
};

interface Definition {
  readonly file: string;
  readonly commands: ReadonlyArray<Command.Command.Any>;
}

interface Row {
  readonly registration: Registration;
  readonly path: string;
  readonly source: string;
}

/** Each `.cmd.ts` module under src/commands/ with the commands it exports. */
const loadDefinitions = Effect.gen(function* () {
  const { commands } = yield* collectCommandTests(packageRoot);

  return yield* Effect.forEach(
    commands,
    file =>
      fromPromise(async () => {
        const module: Record<string, unknown> = await import(commandFile(file));

        return {
          file: repoPath(commandFile(file)),
          commands: Object.values(module).filter(Command.isCommand),
        } satisfies Definition;
      }),
    { concurrency: 'unbounded' }
  );
});

const sameDefinition = (a: Command.Command.Any, b: Command.Command.Any) =>
  a.name === b.name && a.description === b.description && Equal.equals(a.examples, b.examples);

/** The `.cmd.ts` file that exports `registration`'s definition, or why there is not one. */
const sourceOf = (
  definitions: ReadonlyArray<Definition>,
  { identity, command }: Registration
): string => {
  const assembled = ASSEMBLED[identity.path.join(' ')];

  if (assembled !== undefined) {
    return repoPath(commandFile(assembled));
  }

  const files = [
    ...new Set(
      definitions.flatMap(({ commands, file }) =>
        commands.some(candidate => sameDefinition(candidate, command)) ? [file] : []
      )
    ),
  ];
  const [file] = files;

  if (files.length !== 1 || file === undefined) {
    throw new Error(
      `\`${commandPathOf(identity)}\` matches ${files.length === 0 ? 'no exported command' : files.join(', ')}; export its definition from one .cmd.ts file, or list it in ASSEMBLED.`
    );
  }

  return file;
};

const code = (text: string | undefined) => (text ? `\`${text}\`` : '');

/** Quote command help without letting table separators or placeholders change the Markdown. */
export const helpSummary = (command: Command.Command.Any): string => {
  const summary = (command.shortDescription ?? command.description)?.split('\n')[0]?.trim();

  return summary
    ? `“${summary.replace(/[\\|]/g, '\\$&').replace(/</g, '&lt;').replace(/>/g, '&gt;')}”`
    : '';
};

/** The COMMANDS.md document, before formatting. */
const commandsMarkdown = (definitions: ReadonlyArray<Definition>) => {
  const withoutExperiments = new Set(
    registrationsOf(
      buildRootCommand({ ...EVERY_FEATURE, isExperimentalFeatureEnabled: () => false })
    ).map(({ identity }) => commandPathOf(identity))
  );
  const rows: ReadonlyArray<Row> = registrationsOf()
    .map(registration => ({
      registration,
      path: commandPathOf(registration.identity),
      source: sourceOf(definitions, registration),
    }))
    .toSorted(
      // `composio` first, then by command path in code-point order.
      Order.combine(
        Order.mapInput(Order.Boolean, (row: Row) => row.path !== 'composio'),
        Order.mapInput(Order.String, (row: Row) => row.path)
      )
    );

  /** Other registrations of the same definition: a root shortcut and its place in a group. */
  const alsoAt = (row: Row) =>
    rows
      .flatMap(other =>
        other !== row &&
        other.source === row.source &&
        sameDefinition(other.registration.command, row.registration.command)
          ? [`\`${other.path}\``]
          : []
      )
      .join(', ');

  const visibility = ({ registration, path }: Row) => {
    if (registration.unlisted) return 'unlisted';

    return withoutExperiments.has(path) ? 'listed' : 'experimental';
  };

  return [
    '<!-- Generated from the command tree by `pnpm --filter @composio/cli run commands:map`. Do not edit; `pnpm test` fails while it is stale. -->',
    '',
    '# Commands',
    '',
    'Every command registration of the CLI, its help summary, and the file that defines it. The help summaries quote the command definitions.',
    '',
    '- **Help summary**: the command’s short description, or the first line of its description when no short description exists.',
    '- **Tree**: `dev` for commands in the dev tree, `root` otherwise.',
    '- **Also at**: other registrations of the same definition, such as a root shortcut.',
    '- **Login**: the command needs a logged-in user (`requiresLogin`, inherited from its group).',
    '- **Visibility**: `unlisted` commands are left out of help but still run; `experimental` ones exist only while their experimental feature is enabled.',
    '- `composio help <command>` mirrors every row and is not listed.',
    '',
    '| Command | Help summary | Tree | Source | Alias | Also at | Login | Visibility |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
    ...rows.map(row => {
      const { registration, path, source } = row;
      const cells = [
        code(path),
        helpSummary(registration.command),
        registration.identity.path[0] === 'dev' ? 'dev' : 'root',
        code(source),
        code(registration.command.alias),
        alsoAt(row),
        registration.identity.meta.requiresLogin ? 'yes' : 'no',
        visibility(row),
      ];

      return `| ${cells.join(' | ')} |`;
    }),
    '',
  ].join('\n');
};

export const commandsMapPath = path.join(commandsDir, 'COMMANDS.md');

/** COMMANDS.md as the command tree describes it, formatted the way the repository formats it. */
export const formatCommandsMap = Effect.gen(function* () {
  const definitions = yield* loadDefinitions;
  const markdown = yield* attempt(() => commandsMarkdown(definitions));

  return yield* fromPromise(async () =>
    prettier.format(markdown, {
      ...(await prettier.resolveConfig(commandsMapPath)),
      filepath: commandsMapPath,
    })
  );
});

const command = Command.make('commands-map', {}, () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;

    yield* fs.writeFileString(commandsMapPath, yield* formatCommandsMap);
  })
).pipe(Command.withDescription('Rewrite src/commands/COMMANDS.md from the command tree.'));

if (import.meta.main) runCommand(command);
