/**
 * Checks documented `composio` command lines against a real binary's own help: every
 * subcommand must exist and every flag must be listed by the help page of the command it
 * is passed to. Deciding which commands are safe to execute without a login is separate
 * and needs no binary, so the inventory can record it offline.
 */
import { Context, Data, Effect, Layer } from 'effect';
import type { ChildProcessSpawner } from 'effect/process';
import { type ShellCommand, isComposioCommand, shellCommands } from './classify';
import { baseEnv, run } from './process';

const FLAG_NAME = /^--?[\w-]+$/;
const VALUE_NAME = /^[a-z]+$/;

/**
 * The first column of a help line: `  -h, --help` or `  --batch string`. Split by hand, so
 * no pattern has to match a comma-separated list of names in one pass.
 */
const flagColumn = (
  line: string
): { readonly names: ReadonlyArray<string>; readonly takesValue: boolean } | null => {
  if (!/^\s{2}-/.test(line)) return null;

  const [column = ''] = line.trim().split(/\s{2,}/);
  const parts = column.split(',').map(part => part.trim());
  const [lastName = '', value, ...rest] = (parts.at(-1) ?? '').split(' ');
  const names = [...parts.slice(0, -1), lastName];

  if (rest.length > 0 || !names.every(name => FLAG_NAME.test(name))) return null;

  if (value !== undefined && !VALUE_NAME.test(value)) return null;

  return { names, takesValue: value !== undefined };
};

export interface HelpFlag {
  readonly names: ReadonlyArray<string>;
  readonly takesValue: boolean;
}

export interface HelpPage {
  readonly subcommands: ReadonlyArray<string>;
  readonly flags: ReadonlyArray<HelpFlag>;
  readonly takesArguments: boolean;
}

const FLAG_SECTIONS = new Set(['FLAGS', 'INHERITED FLAGS', 'GLOBAL FLAGS']);

/** Reads the sections `composio … --help` prints. Unknown sections are ignored. */
export const parseHelp = (text: string): HelpPage => {
  const subcommands: Array<string> = [];
  const flags: Array<HelpFlag> = [];

  let takesArguments = false;
  let section = '';

  for (const line of text.split('\n')) {
    if (/^[A-Z][A-Z ]+$/.test(line.trim()) && !line.startsWith(' ')) {
      section = line.trim();

      if (section === 'ARGUMENTS') takesArguments = true;

      continue;
    }

    if (FLAG_SECTIONS.has(section)) {
      const parsed = flagColumn(line);

      if (parsed === null) continue;

      flags.push({
        names: parsed.names,
        takesValue: parsed.takesValue,
      });
    } else if (section === 'SUBCOMMANDS') {
      const match = /^\s{2}([a-z][\w-]*)\s{2,}\S/.exec(line);

      if (match !== null) subcommands.push(match[1] ?? '');
    }
  }

  return { subcommands, flags, takesArguments };
};

export class CliSurfaceError extends Data.TaggedError('first-task/examples/CliSurfaceError')<{
  readonly message: string;
  readonly cause?: unknown;
}> {}

export interface CliSurfaceShape {
  /** The help page of a subcommand path, or null when the binary rejects the path. */
  readonly help: (path: ReadonlyArray<string>) => Effect.Effect<HelpPage | null, CliSurfaceError>;
  readonly version: Effect.Effect<string, CliSurfaceError>;
}

export class CliSurface extends Context.Service<CliSurface, CliSurfaceShape>()(
  'first-task/examples/CliSurface'
) {
  /**
   * Asks an installed binary. `home` is an empty directory used as HOME, so the binary reads
   * no stored login and the check behaves the same on every machine.
   */
  static readonly layerBinary = (options: {
    readonly binary: string;
    readonly home: string;
  }): Layer.Layer<CliSurface, never, ChildProcessSpawner.ChildProcessSpawner> =>
    Layer.effect(
      CliSurface,
      Effect.gen(function* () {
        const context = yield* Effect.context<ChildProcessSpawner.ChildProcessSpawner>();
        const pages = new Map<string, HelpPage | null>();

        const invoke = (args: ReadonlyArray<string>) =>
          run({
            command: options.binary,
            args,
            env: { ...baseEnv(options.home), COMPOSIO_CLI_TELEMETRY_DISABLED: '1' },
            cwd: options.home,
            timeout: '30 seconds',
          }).pipe(
            Effect.mapError(
              cause =>
                new CliSurfaceError({
                  message: `${options.binary} ${args.join(' ')} failed`,
                  cause,
                })
            ),
            Effect.provide(context)
          );

        return CliSurface.of({
          help: path =>
            Effect.gen(function* () {
              const key = path.join(' ');
              const known = pages.get(key);

              if (known !== undefined) return known;

              const result = yield* invoke([...path, '--help']);
              const page = result.exitCode === 0 ? parseHelp(result.stdout) : null;

              pages.set(key, page);
              return page;
            }),
          version: invoke(['--version']).pipe(Effect.map(result => result.stdout.trim())),
        });
      })
    );

  /** Help text keyed by the space-joined subcommand path ('' is the root). For tests. */
  static readonly layerFixture = (
    pages: Readonly<Record<string, string>>,
    version = '0.0.0'
  ): Layer.Layer<CliSurface> =>
    Layer.succeed(
      CliSurface,
      CliSurface.of({
        help: path => {
          const text = pages[path.join(' ')];

          return Effect.succeed(text === undefined ? null : parseHelp(text));
        },
        version: Effect.succeed(version),
      })
    );
}

export interface CommandProblem {
  readonly kind: 'unknown-subcommand' | 'unknown-flag';
  readonly token: string;
  readonly detail: string;
}

export interface CommandCheck {
  /** The command as documented, words re-joined. */
  readonly command: string;
  readonly line: number;
  /** The subcommand path the binary resolved, e.g. `dev toolkits list`. */
  readonly path: ReadonlyArray<string>;
  readonly problems: ReadonlyArray<CommandProblem>;
  readonly liveness: Liveness;
}

const isPlaceholder = (word: string): boolean => /^[<[].*[>\]]$/.test(word) || word === '...';

const findFlag = (page: HelpPage, name: string): HelpFlag | undefined =>
  page.flags.find(flag => flag.names.includes(name));

/** Resolves the subcommand path, then requires every flag on the resolved command's help page. */
export const checkCommand = (
  command: ShellCommand
): Effect.Effect<CommandCheck, CliSurfaceError, CliSurface> =>
  Effect.gen(function* () {
    const surface = yield* CliSurface;
    const words = command.words.slice(1);
    const problems: Array<CommandProblem> = [];
    const path: Array<string> = [];
    const flags: Array<string> = [];

    let page = yield* surface.help([]);

    if (page === null) {
      return yield* new CliSurfaceError({ message: 'the binary printed no root help page' });
    }

    let resolving = true;

    for (let index = 0; index < words.length; index++) {
      const word = words[index] ?? '';

      if (word === '--') break;

      if (word.startsWith('-') && word.length > 1 && !/^-\d/.test(word)) {
        const name = word.split('=')[0] ?? word;

        flags.push(name);

        if (!word.includes('=') && findFlag(page, name)?.takesValue === true) index++;

        continue;
      }

      if (!resolving) continue;

      if (isPlaceholder(word)) {
        resolving = false;
        continue;
      }

      if (page.subcommands.includes(word)) {
        const next: HelpPage | null = yield* surface.help([...path, word]);

        if (next === null) {
          problems.push({
            kind: 'unknown-subcommand',
            token: word,
            detail: `\`composio ${[...path, word].join(' ')} --help\` fails although the parent lists it`,
          });
          resolving = false;
          continue;
        }

        path.push(word);
        page = next;
        continue;
      }

      if (page.subcommands.length > 0 && !page.takesArguments) {
        problems.push({
          kind: 'unknown-subcommand',
          token: word,
          detail: `\`composio${path.length > 0 ? ' ' + path.join(' ') : ''}\` has no subcommand "${word}"`,
        });
      }

      resolving = false;
    }

    // Flags are judged against the final command: a parent's own flags reach it as inherited flags.
    for (const name of flags) {
      if (findFlag(page, name) === undefined) {
        problems.push({
          kind: 'unknown-flag',
          token: name,
          detail: `\`composio ${path.join(' ')} --help\` lists no ${name}`.replace(
            'composio  ',
            'composio '
          ),
        });
      }
    }

    return {
      command: command.words.join(' '),
      line: command.line,
      path,
      problems,
      liveness: livenessOf(command),
    };
  });

/**
 * Whether a documented command can be executed as written by this suite.
 * `safe`: needs no login and changes nothing outside its own temp files.
 * `needs-login`: reads or acts on an account, so it needs the user key.
 * `mutates-host`: installs, upgrades or reconfigures the machine it runs on.
 */
export type Liveness = 'safe' | 'needs-login' | 'mutates-host';

const HOST_MUTATING = new Set(['setup', 'install', 'upgrade', 'config', 'logout']);

export const livenessOf = (command: ShellCommand): Liveness => {
  const words = command.words.slice(1);

  if (words.some(isPlaceholder)) return 'needs-login';

  if (words.includes('--help') || words.includes('-h')) return 'safe';

  const head = words.find(word => !word.startsWith('-'));

  if (head === undefined)
    return words.includes('--version') || words.includes('-v') ? 'safe' : 'needs-login';

  if (head === 'version' || head === 'help') return 'safe';

  if (HOST_MUTATING.has(head)) return 'mutates-host';

  if (head === 'run') {
    const inline = words.filter(word => !word.startsWith('-') && word !== 'run');
    const usesFile = words.includes('-f') || words.includes('--file');
    const callsHelpers = inline.some(word =>
      /\b(execute|search|proxy|experimental_subAgent)\s*\(/.test(word)
    );

    return !usesFile && inline.length > 0 && !callsHelpers ? 'safe' : 'needs-login';
  }

  return 'needs-login';
};

/** The `composio` command lines of a block, in order. */
export const composioCommands = (code: string): ReadonlyArray<ShellCommand> =>
  shellCommands(code).filter(isComposioCommand);

export interface BlockLiveness {
  readonly liveness: Liveness;
  readonly commands: ReadonlyArray<ShellCommand>;
}

/** The weakest liveness among a block's commands decides what can be done with the block. */
export const blockLiveness = (code: string): BlockLiveness => {
  const commands = composioCommands(code);
  const all = commands.map(livenessOf);

  if (all.includes('mutates-host')) return { commands, liveness: 'mutates-host' };

  if (all.includes('needs-login')) return { commands, liveness: 'needs-login' };

  return { commands, liveness: 'safe' };
};
