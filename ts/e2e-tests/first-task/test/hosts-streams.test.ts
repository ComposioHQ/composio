/**
 * Each host's event-stream parser against a stream that host really printed.
 *
 * The fixtures are two-turn smokes captured through the runner on 2026-12-03 ("run echo hello,
 * ls a missing path, list the environment's variable names", then a follow-up in the same
 * session), with home paths replaced. Claude: 2.1.335, plugin condition. Codex: 0.172.0, plugin
 * condition. Pi: 1.6.1 through OpenRouter. Antigravity: 1.5.23 with gemini-4-carbon-low, a model
 * outside the config, because the configured Gemini 4 Neon never answered in headless mode.
 */
import { describe, expect, test } from 'bun:test';
import type { TraceEvent } from '../src/domain';
import { commandOutput, parseAgyStream } from '../src/hosts/agy-stream';
import { parseClaudeStream } from '../src/hosts/claude-stream';
import { parseCodexStream, unwrapShell } from '../src/hosts/codex-stream';
import { parsePiStream } from '../src/hosts/pi-stream';
import type { ParsedTurn } from '../src/hosts/trace';

type Host = 'claude' | 'codex' | 'pi' | 'agy';

const PARSERS: Record<Host, (lines: ReadonlyArray<string>, turn: number) => ParsedTurn> = {
  claude: parseClaudeStream,
  codex: parseCodexStream,
  pi: parsePiStream,
  agy: parseAgyStream,
};

const linesOf = async (host: Host, turn: number): Promise<Array<string>> =>
  (await Bun.file(`${import.meta.dir}/fixtures/hosts/${host}-turn-${turn}.jsonl`).text()).split(
    '\n'
  );

const parsed = async (host: Host, turn: number): Promise<ParsedTurn> =>
  PARSERS[host](await linesOf(host, turn), turn);

const shellEvents = (turn: ParsedTurn) =>
  turn.events.filter(
    (event): event is Extract<TraceEvent, { type: 'tool' }> => event.type === 'tool'
  );

const finalOf = (turn: ParsedTurn) => turn.events.filter(event => event.type === 'final').at(-1);

describe.each(['claude', 'codex', 'pi', 'agy'] as const)('%s stream', host => {
  test('turn 1 yields the shell commands with their exit status and output', async () => {
    const turn = await parsed(host, 1);
    const tools = shellEvents(turn);
    expect(turn.unreadLines).toBe(0);
    expect(tools.map(tool => tool.name)).toEqual(['shell', 'shell', 'shell']);
    expect(tools.map(tool => String(tool.arguments.command).split(';')[0])).toEqual([
      'echo hello',
      'ls /nonexistent-first-task',
      'env | cut -d= -f1 | sort | tr "\\n" " "',
    ]);
    expect(tools[0]).toMatchObject({ turn: 1, outcome: 'executed', exitCode: 0 });
    expect(tools[0]?.result).toContain('hello');
    expect(tools[1]?.result).toContain('No such file or directory');
    expect(tools[0]?.resultBytes).toBe(new TextEncoder().encode(tools[0]?.result ?? '').length);
  });

  test('each turn ends in exactly one final event carrying the last assistant message', async () => {
    for (const number of [1, 2]) {
      const turn = await parsed(host, number);
      const finals = turn.events.filter(event => event.type === 'final');
      expect(finals).toHaveLength(1);
      expect(turn.events.at(-1)).toBe(finals[0]);
      expect(finals[0]).toMatchObject({ turn: number, ended: 'answered' });
    }
    const second = finalOf(await parsed(host, 2));
    expect(second?.type === 'final' ? second.text : '').toContain('/nonexistent-first-task');
  });

  test('turn 2 resumes the session turn 1 started', async () => {
    const [first, second] = [await parsed(host, 1), await parsed(host, 2)];
    expect(first.sessionId).toMatch(/^[0-9a-f-]{36}$/);
    expect(second.sessionId).toBe(first.sessionId);
    expect(shellEvents(second)).toEqual([]);
  });

  test('a stream cut off before the result is an error, not an answer', async () => {
    const lines = (await linesOf(host, 1)).filter(line => line.trim() !== '');
    const cut = PARSERS[host](lines.slice(0, Math.max(2, Math.floor(lines.length / 3))), 1);
    expect(finalOf(cut)).toMatchObject({ type: 'final', ended: 'error' });
  });

  test("lines that are not the host's JSON are counted, not thrown on", async () => {
    const turn = PARSERS[host](['not json', '{"half":', ...(await linesOf(host, 2))], 2);
    expect(turn.unreadLines).toBe(2);
    expect(finalOf(turn)).toMatchObject({ ended: 'answered' });
  });
});

describe('what only some hosts report', () => {
  test('claude: a failed command keeps its exit status, and the session lists its plugins', async () => {
    const turn = await parsed('claude', 1);
    expect(shellEvents(turn)[1]).toMatchObject({ outcome: 'error', exitCode: 1 });
    expect(turn.observedModelId).toBe('claude-haiku-5-5');
    expect(JSON.parse(turn.facts.sessionPlugins ?? '[]')).toContain('composio@composio#0.2.4');
    expect(JSON.parse(turn.facts.sessionSkills ?? '[]')).toContain('composio-cli');
    expect(JSON.parse(turn.facts.sessionHookEvents ?? '[]')).toContain(
      'SessionStart:SessionStart:startup'
    );
    expect(turn.facts.sessionPermissionMode).toBe('dontAsk');
    // The value of the variable is never in the stream; its name is how the session says where the key came from.
    expect(turn.facts.sessionApiKeySource).toBe('ANTHROPIC_API_KEY');
  });

  test('claude: one model event per request, and a session cost that accumulates across turns', async () => {
    const [first, second] = [await parsed('claude', 1), await parsed('claude', 2)];
    const models = first.events.filter(event => event.type === 'model');
    expect(models.map(event => (event.type === 'model' ? event.stop : ''))).toEqual([
      'tool_use',
      'tool_use',
      'tool_use',
      'end',
    ]);
    expect(first.cost).toMatchObject({ scope: 'session' });
    expect(second.cost?.amount ?? 0).toBeGreaterThan(first.cost?.amount ?? Infinity);
  });

  test('codex: commands are unwrapped from the login shell and the turn is one model event', async () => {
    const turn = await parsed('codex', 1);
    const tools = shellEvents(turn);
    expect(tools[1]).toMatchObject({ outcome: 'error', exitCode: 1 });
    expect(tools[0]?.arguments).toEqual({
      command: 'echo hello',
      raw: "/bin/zsh -lc 'echo hello'",
    });
    const models = turn.events.filter(event => event.type === 'model');
    expect(models).toHaveLength(1);
    expect(models[0]).toMatchObject({ inputTokens: 60124, outputTokens: 186 });
    // The stream never names the model; the runner reads it from the session's rollout file.
    expect(turn.observedModelId).toBeNull();
    expect(turn.cost).toBeNull();
  });

  test('codex: a turn that completes without whole usage carries no tokens', async () => {
    const lines = await linesOf('codex', 1);
    const withUsage = (usage: Record<string, number> | undefined) =>
      lines.map(line => {
        if (!line.includes('"turn.completed"')) return line;
        const { usage: _removed, ...event } = JSON.parse(line);
        return JSON.stringify(usage === undefined ? event : { ...event, usage });
      });
    const partial: ReadonlyArray<Record<string, number> | undefined> = [
      undefined,
      {},
      { output_tokens: 186 },
      { input_tokens: 60124 },
    ];
    for (const usage of partial) {
      const turn = parseCodexStream(withUsage(usage), 1);
      expect(finalOf(turn)).toMatchObject({ ended: 'answered' });
      // Zero tokens on a model event is how a trace says the host reported no usage.
      expect(turn.events.filter(event => event.type === 'model')).toMatchObject([
        { inputTokens: 0, outputTokens: 0 },
      ]);
      expect(turn.cost).toBeNull();
    }
  });

  test('pi: the served model, the route and a per-turn cost from the provider', async () => {
    const turn = await parsed('pi', 1);
    expect(turn.observedModelId).toBe('deepseek/deepseek-v4.1-flash');
    expect(JSON.parse(turn.facts.sessionModelRoutes ?? '[]')).toEqual([
      'openrouter/deepseek/deepseek-v4.1-flash via openai-completions',
    ]);
    expect(turn.facts.sessionCostSource).toBe('["provider"]');
    expect(turn.cost).toMatchObject({ scope: 'turn' });
    const perCall = turn.events.flatMap(event =>
      event.type === 'model' ? [event.reportedCost ?? 0] : []
    );
    expect(perCall.reduce((sum, cost) => sum + cost, 0)).toBeCloseTo(turn.cost?.amount ?? -1, 10);
  });

  test('pi: a model the provider substituted is the observed one', () => {
    const message = {
      role: 'assistant',
      content: [{ type: 'text', text: 'ok' }],
      provider: 'openrouter',
      model: 'z-ai/glm-5.4',
      responseModel: 'another/model',
      api: 'openai-completions',
      stopReason: 'stop',
      usage: { input: 3, output: 1, cost: { total: 0, totalFromProvider: false } },
    };
    const turn = parsePiStream(
      [
        JSON.stringify({ type: 'session', id: 's-1' }),
        JSON.stringify({ type: 'message_end', message }),
      ],
      1
    );
    expect(turn.observedModelId).toBe('another/model');
    expect(turn.facts.sessionModelRoutes).toBe(
      '["openrouter/z-ai/glm-5.4 via openai-completions"]'
    );
    expect(turn.facts.sessionCostSource).toBe('["pi-estimate"]');
  });

  test('agy: exit status and output come out of the command result text', async () => {
    const turn = await parsed('agy', 1);
    expect(shellEvents(turn)[1]).toMatchObject({ outcome: 'error', exitCode: 1 });
    expect(turn.facts.sessionPermissionMode).toBe('always-proceed');
    expect(turn.cost).toBeNull();
    expect(commandOutput('Command exited with code 2.\nCommand output:\nboom\r\n')).toEqual({
      exitCode: 2,
      text: 'boom\n',
    });
  });

  test('agy: a print timeout ends the turn as a timeout', () => {
    const result = {
      conversation_id: 'c-1',
      status: 'ERROR',
      finished_reason: 'print_timeout',
      response: '',
    };
    const turn = parseAgyStream(
      [
        JSON.stringify({
          event: 'init',
          conversation_id: 'c-1',
          init: { model: 'gemini-4-neon', tools: [] },
        }),
        JSON.stringify({ event: 'result', result }),
      ],
      1
    );
    expect(finalOf(turn)).toMatchObject({ ended: 'timeout' });
    expect(turn.events.filter(event => event.type === 'model')).toEqual([]);
  });
});

test('unwrapShell undoes the quoting Codex adds and leaves other commands alone', () => {
  expect(unwrapShell("/bin/zsh -lc 'echo hello'")).toBe('echo hello');
  expect(unwrapShell('/bin/zsh -lc "env | tr \\"\\\\n\\" \\" \\""')).toBe('env | tr "\\n" " "');
  expect(unwrapShell(`bash -c 'echo '\\''quoted'\\'''`)).toBe("echo 'quoted'");
  expect(unwrapShell('composio whoami')).toBe('composio whoami');
});
