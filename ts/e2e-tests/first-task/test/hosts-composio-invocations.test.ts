/**
 * Finding the `composio` invocations in what a host's shell tool ran, and the exit status
 * the suite records for the CLI.
 */
import { describe, expect, test } from 'bun:test';
import type { Trace, TraceEvent } from '../src/domain';
import { parseClaudeStream } from '../src/hosts/claude-stream';
import { parseCodexStream } from '../src/hosts/codex-stream';
import { scrubber } from '../src/hosts/environment';
import {
  composioCommandsIn,
  composioInvocations,
  lastCliExitStatus,
  scrubTrace,
  simpleCommands,
} from '../src/hosts/trace';

type ToolEvent = Extract<TraceEvent, { type: 'tool' }>;

/** How the suite records a shell call: blocked when it has no exit code, else by that code. */
const outcomeOf = (exitCode: number | undefined): ToolEvent['outcome'] => {
  if (exitCode === undefined) return 'blocked';

  return exitCode === 0 ? 'executed' : 'error';
};

const shell = (
  turn: number,
  callId: string,
  command: string,
  exitCode: number | undefined
): ToolEvent => ({
  type: 'tool',
  turn,
  callId,
  name: 'shell',
  arguments: { command },
  outcome: outcomeOf(exitCode),
  ...(exitCode !== undefined && { exitCode }),
  result: '',
  resultBytes: 0,
  ms: 0,
});

describe('composioCommandsIn', () => {
  test.each([
    ['composio search "send an email"', ['composio search "send an email"']],
    ['cd /tmp && composio whoami', ['composio whoami']],
    [
      'composio search x; composio execute FOO -d \'{"a":1}\'',
      ['composio search x', 'composio execute FOO -d \'{"a":1}\''],
    ],
    [
      'composio execute HACKERNEWS_GET_ITEM -d \'{"id":8863}\' | jq .data',
      ['composio execute HACKERNEWS_GET_ITEM -d \'{"id":8863}\''],
    ],
    [
      'COMPOSIO_LOG_LEVEL=debug ~/.local/bin/composio tools list hackernews',
      ['COMPOSIO_LOG_LEVEL=debug ~/.local/bin/composio tools list hackernews'],
    ],
    ['env FOO=1 command composio --version', ['env FOO=1 command composio --version']],
    ['ITEM=$(composio execute FOO --get-schema)', ['composio execute FOO --get-schema']],
    ['echo "run composio login first"', []],
    ["echo 'composio search x; composio whoami'", []],
    ['which composio || echo missing', []],
    ['cat ~/.composio/config.json', []],
    ['composio-old search x', []],
  ])('%s', (commandLine, expected) => {
    expect(composioCommandsIn(commandLine)).toEqual(expected);
  });

  test('operators inside single quotes do not split a command', () => {
    expect(simpleCommands(`composio run 'const a = 1; console.log(a | 2)' && echo done`)).toEqual([
      `composio run 'const a = 1; console.log(a | 2)'`,
      'echo done',
    ]);
  });
});

describe('composioInvocations', () => {
  const trace: Trace = {
    events: [
      { type: 'user', turn: 1, text: 'look it up' },
      shell(1, 'a', 'ls', 0),
      shell(1, 'b', 'composio search "hacker news item"', 0),
      shell(1, 'c', 'composio execute HACKERNEWS_GET_ITEM -d \'{"id":8863}\'', 1),
      {
        type: 'tool',
        turn: 1,
        callId: 'd',
        name: 'WebFetch',
        arguments: { command: 'composio whoami' },
        outcome: 'blocked',
        result: '',
        resultBytes: 0,
        ms: 0,
      },
      { type: 'final', turn: 1, text: 'not logged in', ended: 'answered' },
      shell(2, 'e', 'composio login --help; composio whoami', 75),
      { type: 'final', turn: 2, text: 'done', ended: 'answered' },
    ],
  };

  test('lists every invocation with the exit status of the command line that held it', () => {
    expect(
      composioInvocations(trace).map(found => [
        found.turn,
        found.callId,
        found.command,
        found.exitCode,
      ])
    ).toEqual([
      [1, 'b', 'composio search "hacker news item"', 0],
      [1, 'c', 'composio execute HACKERNEWS_GET_ITEM -d \'{"id":8863}\'', 1],
      [2, 'e', 'composio login --help', 75],
      [2, 'e', 'composio whoami', 75],
    ]);
  });

  test('the CLI exit status of a run is that of its last invocation', () => {
    expect(lastCliExitStatus(trace)).toBe(75);
    expect(lastCliExitStatus({ events: trace.events.slice(0, 4) })).toBe(1);
    expect(lastCliExitStatus({ events: trace.events.slice(0, 3) })).toBe(0);
  });

  test('a run that never called the CLI has no exit status, and a refused command has none either', () => {
    expect(
      lastCliExitStatus({ events: [shell(1, 'a', 'curl -s https://example.com', 0)] })
    ).toBeNull();
    expect(lastCliExitStatus({ events: [shell(1, 'a', 'composio whoami', undefined)] })).toBeNull();
    expect(
      composioInvocations({ events: [shell(1, 'a', 'composio whoami', undefined)] })
    ).toHaveLength(1);
  });
});

describe('from a host stream to the CLI exit status', () => {
  test('codex: a logged-out CLI call inside the login-shell wrapper', () => {
    const item = (id: string, script: string, exitCode: number, output: string) =>
      JSON.stringify({
        type: 'item.completed',
        item: {
          id,
          type: 'command_execution',
          command: `/bin/zsh -lc '${script}'`,
          aggregated_output: output,
          exit_code: exitCode,
          status: exitCode === 0 ? 'completed' : 'failed',
        },
      });

    const turn = parseCodexStream(
      [
        JSON.stringify({ type: 'thread.started', thread_id: 't-1' }),
        item('item_1', 'composio --version', 0, '0.6.5\n'),
        item(
          'item_2',
          'composio search "hacker news" --limit 3',
          1,
          'You are not logged in yet. Please run `composio login`.\n'
        ),
        JSON.stringify({
          type: 'item.completed',
          item: { id: 'item_3', type: 'agent_message', text: 'The CLI is logged out.' },
        }),
        JSON.stringify({ type: 'turn.completed', usage: { input_tokens: 10, output_tokens: 2 } }),
      ],
      1
    );
    const trace = { events: turn.events };

    expect(composioInvocations(trace).map(found => [found.command, found.exitCode])).toEqual([
      ['composio --version', 0],
      ['composio search "hacker news" --limit 3', 1],
    ]);
    expect(lastCliExitStatus(trace)).toBe(1);
  });

  test('claude: the exit status is read from the Bash tool error text', () => {
    const assistant = JSON.stringify({
      type: 'assistant',
      message: {
        id: 'msg_1',
        model: 'claude-haiku-5-5',
        content: [
          { type: 'tool_use', id: 'toolu_1', name: 'Bash', input: { command: 'composio whoami' } },
        ],
        stop_reason: 'tool_use',
        usage: { input_tokens: 5, output_tokens: 1 },
      },
    });
    const result = JSON.stringify({
      type: 'user',
      message: {
        role: 'user',
        content: [
          {
            type: 'tool_result',
            tool_use_id: 'toolu_1',
            is_error: true,
            content: 'Exit code 1\nYou are not logged in yet. Please run `composio login`.',
          },
        ],
      },
    });
    const turn = parseClaudeStream([assistant, result], 1);

    expect(composioInvocations({ events: turn.events })).toMatchObject([
      { command: 'composio whoami', exitCode: 1 },
    ]);
    expect(lastCliExitStatus({ events: turn.events })).toBe(1);
  });
});

test('a credential an agent printed is replaced by its variable name everywhere in the trace', () => {
  const scrub = scrubber([{ name: 'COMPOSIO_USER_API_KEY', value: 'uak_not-a-real-key-123456' }]);
  const events: ReadonlyArray<TraceEvent> = [
    {
      type: 'model',
      turn: 1,
      index: 0,
      text: 'the key is uak_not-a-real-key-123456',
      toolCalls: [
        { id: 'a', name: 'shell', arguments: { command: 'echo uak_not-a-real-key-123456' } },
      ],
      stop: 'tool_use',
      observedModelId: 'm',
      inputTokens: 1,
      outputTokens: 1,
      ms: 0,
    },
    { ...shell(1, 'a', 'composio whoami', 0), result: 'key: uak_not-a-real-key-123456\n' },
    { type: 'final', turn: 1, text: 'uak_not-a-real-key-123456', ended: 'answered' },
  ];
  const scrubbed = JSON.stringify(scrubTrace(events, scrub));

  expect(scrubbed).not.toContain('uak_not-a-real-key-123456');
  expect(scrubbed.match(/<COMPOSIO_USER_API_KEY>/g)).toHaveLength(4);
  expect(composioInvocations({ events: scrubTrace(events, scrub) })).toHaveLength(1);
});
