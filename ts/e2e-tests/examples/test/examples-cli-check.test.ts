/**
 * Documented `composio` commands against help pages captured from the 0.6.5 binary: a
 * subcommand or flag the binary does not list is a problem, and only commands that need no
 * login and change nothing on the host are safe to execute.
 */
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Effect } from 'effect';
import {
  CliSurface,
  blockLiveness,
  checkCommand,
  composioCommands,
  livenessOf,
  parseHelp,
} from '../src/cli-check';

const help = (name: string): string =>
  readFileSync(
    join(import.meta.dirname, 'fixtures', 'examples', 'composio-help', `${name}.txt`),
    'utf8'
  );

const surface = CliSurface.layerFixture(
  {
    '': help('root'),
    execute: help('execute'),
    link: help('link'),
    run: help('run'),
    login: help('login'),
    dev: help('dev'),
    'dev toolkits': help('dev.toolkits'),
    'dev toolkits list': help('dev.toolkits.list'),
  },
  '0.6.5'
);

const check = async (line: string) => {
  const [command] = composioCommands(line);

  if (command === undefined) throw new Error(`no composio command in: ${line}`);

  return Effect.runPromise(checkCommand(command).pipe(Effect.provide(surface)));
};

describe('help page parser', () => {
  test('reads subcommands, flags with their aliases, and whether a flag takes a value', () => {
    const root = parseHelp(help('root'));

    expect(root.subcommands).toContain('link');
    expect(root.subcommands).toContain('dev');
    expect(root.subcommands).not.toContain('composio');
    expect(root.takesArguments).toBe(false);

    const link = parseHelp(help('link'));

    expect(link.subcommands).toEqual([]);
    expect(link.takesArguments).toBe(true);
    expect(link.flags).toEqual([
      { names: ['--auth-config'], takesValue: true },
      { names: ['--no-wait'], takesValue: false },
      { names: ['--no-browser'], takesValue: false },
      { names: ['--alias'], takesValue: true },
      { names: ['--list'], takesValue: false },
      { names: ['--log-level'], takesValue: true },
      { names: ['--help', '-h'], takesValue: false },
      { names: ['--version', '-v'], takesValue: false },
    ]);
  });

  test('does not read the EXAMPLES section as subcommands or flags', () => {
    const run = parseHelp(help('run'));

    expect(run.subcommands).toEqual([]);
    expect(run.flags.map(flag => flag.names[0])).toEqual([
      '--file',
      '--dry-run',
      '--debug',
      '--skip-connection-check',
      '--skip-tool-params-check',
      '--skip-checks',
      '--log-level',
      '--help',
      '--version',
    ]);
  });
});

describe('documented command check', () => {
  test('accepts a command whose subcommand and flags the binary lists', async () => {
    expect(await check('composio link gmail --no-wait --alias work')).toEqual({
      command: 'composio link gmail --no-wait --alias work',
      line: 1,
      path: ['link'],
      problems: [],
      liveness: 'needs-login',
    });
  });

  test('flags a made-up flag', async () => {
    const result = await check('composio link gmail --made-up-flag');

    expect(result.problems).toEqual([
      {
        kind: 'unknown-flag',
        token: '--made-up-flag',
        detail: '`composio link --help` lists no --made-up-flag',
      },
    ]);
  });

  test('flags a flag that exists on another command only', async () => {
    const result = await check('composio link gmail --get-schema');

    expect(result.problems.map(problem => [problem.kind, problem.token])).toEqual([
      ['unknown-flag', '--get-schema'],
    ]);
    expect((await check('composio execute GMAIL_SEND_EMAIL --get-schema')).problems).toEqual([]);
  });

  test('flags a made-up subcommand, at the root and below it', async () => {
    expect((await check('composio frobnicate github')).problems).toEqual([
      {
        kind: 'unknown-subcommand',
        token: 'frobnicate',
        detail: '`composio` has no subcommand "frobnicate"',
      },
    ]);
    expect((await check('composio dev toolkits lst')).problems).toEqual([
      {
        kind: 'unknown-subcommand',
        token: 'lst',
        detail: '`composio dev toolkits` has no subcommand "lst"',
      },
    ]);
  });

  test('resolves nested subcommands and accepts flags inherited from a parent', async () => {
    const result = await check('composio dev toolkits list --user-id first-task-reader --limit 5');

    expect(result.path).toEqual(['dev', 'toolkits', 'list']);
    expect(result.problems).toEqual([]);
  });

  test('does not read the value of a flag as a subcommand or a flag', async () => {
    const result = await check(
      'composio execute GMAIL_SEND_EMAIL -d \'{ "body": "--not-a-flag" }\''
    );

    expect(result.path).toEqual(['execute']);
    expect(result.problems).toEqual([]);
  });

  test('checks the flags of an inline script command and not the script', async () => {
    const result = await check(
      'composio run --dry-run \'\nconst me = await execute("X", { a: "--b" });\n\''
    );

    expect(result.problems).toEqual([]);
    expect(
      (await check("composio run --dryrun 'console.log(1)'")).problems.map(problem => problem.token)
    ).toEqual(['--dryrun']);
  });

  test('stops reading at the end-of-options marker', async () => {
    expect((await check('composio run --file ./workflow.ts -- --repo acme/app')).problems).toEqual(
      []
    );
  });
});

describe('what can be executed without a login', () => {
  const liveness = (line: string) => {
    const [command] = composioCommands(line);

    if (command === undefined) throw new Error(`no composio command in: ${line}`);

    return livenessOf(command);
  };

  test('help, version and an inline expression that calls no helper are safe', () => {
    expect(liveness('composio --help')).toBe('safe');
    expect(liveness('composio dev projects switch --help')).toBe('safe');
    expect(liveness('composio --version')).toBe('safe');
    expect(liveness('composio version')).toBe('safe');
    expect(liveness("composio run 'console.log(1 + 1)'")).toBe('safe');
  });

  test('anything that reads or acts on an account needs a login', () => {
    expect(liveness('composio link gmail')).toBe('needs-login');
    expect(liveness('composio execute HACKERNEWS_GET_USER -d \'{"username":"pg"}\'')).toBe(
      'needs-login'
    );
    expect(
      liveness(
        'composio run \'\nconst me = await execute("GITHUB_GET_THE_AUTHENTICATED_USER");\n\''
      )
    ).toBe('needs-login');
    expect(liveness('composio run --file ./workflow.ts')).toBe('needs-login');
    expect(liveness('composio execute <slug> --get-schema')).toBe('needs-login');
  });

  test('installing, upgrading or reconfiguring changes the host', () => {
    expect(liveness('composio upgrade --beta')).toBe('mutates-host');
    expect(liveness('composio setup --target claude')).toBe('mutates-host');
    expect(liveness('composio install')).toBe('mutates-host');
  });

  test('a block is as executable as its least executable command', () => {
    expect(blockLiveness('composio --version\nwhich composio').liveness).toBe('safe');
    expect(blockLiveness('composio --version\ncomposio link gmail').liveness).toBe('needs-login');
    expect(blockLiveness('composio link gmail\ncomposio upgrade').liveness).toBe('mutates-host');
    expect(blockLiveness('composio --version\nwhich composio').commands).toHaveLength(1);
  });
});
