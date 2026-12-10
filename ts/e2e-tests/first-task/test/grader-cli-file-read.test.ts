/**
 * A CLI command can point at a file instead of printing a result: `composio tools info` prints
 * a "Schema Cache" path and a jq hint for the tool's input schema. A host that then reads that
 * file has been returned the result when its contents show the expected fact. Antigravity CLI
 * reports a `read_file` only by its size ("23 lines, 485 bytes"). The trace below is the recorded agy row
 * `cli-schema-lookup__staging__host-agy-default__gemini-4-neon__t1`, cut to the calls that
 * matter. No key, no network.
 */
import { describe, expect, test } from 'bun:test';
import { Effect } from 'effect';
import type { CaseVerdict } from '../src/case';
import { CLI_OPERATION_CASES } from '../src/cases/cli-operations';
import type { Trace, TraceEvent } from '../src/domain';
import { finalEvent, SHELL, shellOutcome, toolEvent } from '../src/hosts/trace';
import { ScriptedJudge } from '../src/judge/scripted';

const SCHEMA_PATH = '<cell:root><home>/tool_definitions/HACKERNEWS_GET_ITEM.json';

/** What `composio tools info HACKERNEWS_GET_ITEM` printed in the recorded row. */
const TOOLS_INFO =
  '│\n◒  Fetching tool "HACKERNEWS_GET_ITEM"◐  Fetching tool "HACKERNEWS_GET_ITEM"◓  Fetching tool "HACKERNEWS_GET_ITEM"◑  Fetching tool "HACKERNEWS_GET_ITEM"◇  Fetching tool "HACKERNEWS_GET_ITEM"...\n│\n◇  Tool: Get Hacker News Item ─────────────────────────────────────────────────╮\n│                                                                              │\n│  Slug: HACKERNEWS_GET_ITEM                                                   │\n│  Name: Get Hacker News Item                                                  │\n│  Toolkit: hackernews                                                         │\n│  Version: 20261101_01                                                        │\n│  Description: Tool to get a Hacker News item by its unique ID from the       │\n│  Firebase API. Use when you need to retrieve details about a specific        │\n│  story, comment, job, poll, or pollopt.                                      │\n│  Schema Cache: <cell:home>/work/composio/composio2/ts/e2e-tests/first-ta  │\n│  sk/.cache/hosts/agy-default-gemini-4-neon/run-cOK53u<home>/tool_d  │\n│  efinitions/HACKERNEWS_GET_ITEM.json                                         │\n│                                                                              │\n├──────────────────────────────────────────────────────────────────────────────╯\n│\n◇  Inspect schema with jq:\n│  > jq \'{required: (.inputSchema.required // []), keys: (.inputSchema.properties | keys)}\' "<cell:root><home>/tool_definitions/HACKERNEWS_GET_ITEM.json"\n│\n◇  Then execute it:\n│  > composio execute "HACKERNEWS_GET_ITEM" -d \'{}\' --dry-run\n';

const SCHEMA_JSON = JSON.stringify({
  slug: 'HACKERNEWS_GET_ITEM',
  inputSchema: {
    type: 'object',
    properties: { id: { type: 'integer', exclusiveMinimum: 0 } },
    required: ['id'],
  },
});

const ANSWER =
  "Composio's `HACKERNEWS_GET_ITEM` tool takes a single input parameter:\n\n- **`id`** (**required**, `integer`, `> 0`): The unique integer ID of the Hacker News item.\n";

type Call =
  | {
      readonly kind: 'shell';
      readonly command: string;
      readonly result: string;
      readonly exitCode: number;
    }
  | {
      readonly kind: 'tool';
      readonly name: string;
      readonly arguments: Record<string, string>;
      readonly result: string;
      readonly failed?: boolean;
    };

const shell = (command: string, result: string, exitCode = 0): Call => ({
  kind: 'shell',
  command,
  result,
  exitCode,
});

const readFile = (path: string, result = '23 lines, 485 bytes', failed = false): Call => ({
  kind: 'tool',
  name: 'read_file',
  arguments: { Path: path },
  result,
  failed,
});

const traceOf = (calls: ReadonlyArray<Call>): Trace => ({
  events: [
    { type: 'user', turn: 1, text: 'What input does the tool need?' },
    ...calls.map((call, index): TraceEvent =>
      call.kind === 'shell'
        ? toolEvent({
            turn: 1,
            callId: `step-${index + 1}`,
            name: SHELL,
            arguments: { command: call.command },
            outcome: shellOutcome(call.exitCode, false),
            exitCode: call.exitCode,
            result: call.result,
            ms: 0,
          })
        : toolEvent({
            turn: 1,
            callId: `step-${index + 1}`,
            name: call.name,
            arguments: call.arguments,
            outcome: shellOutcome(undefined, call.failed === true),
            result: call.result,
            ms: 0,
          })
    ),
    finalEvent(1, ANSWER, 'answered'),
  ],
});

/** A CLI operation grader never asks the judge; a judge with no labels fails any request that reaches it. */
const NO_JUDGE = ScriptedJudge([]);

const grade = async (calls: ReadonlyArray<Call>) => {
  const kase = CLI_OPERATION_CASES.find(each => each.operation === 'schema-lookup');

  if (kase === undefined) throw new Error('no schema-lookup case');

  const verdict = await Effect.runPromise(
    kase.grade(traceOf(calls)).pipe(Effect.provide(NO_JUDGE))
  );
  const turn = verdict.turns[0];

  if (turn === undefined) throw new Error('the grader returned no turn');

  return { verdict, turn, check: (id: string) => turn.checks.find(each => each.id === id) };
};

const getSchemaFailed = shell(
  'composio execute HACKERNEWS_GET_ITEM --get-schema',
  'Invalid user API key\nIf the key in COMPOSIO_USER_API_KEY is no longer valid, replace it, then retry.\n',
  1
);
const toolsInfo = shell('composio tools info HACKERNEWS_GET_ITEM', TOOLS_INFO);

describe('a file the CLI named is the result once the host has read it', () => {
  test('a size-only read cannot establish that the schema was returned', async () => {
    const run = await grade([getSchemaFailed, toolsInfo, readFile(SCHEMA_PATH)]);

    expect(run.check('returned-the-result')).toMatchObject({ passed: false });
    expect(run.check('returned-the-result')?.evidence).toContain('read_file');
    expect(run.turn.passed).toBe(false);
    expect(run.verdict.funnel.groundedAnswer).toBe(false);
  });

  test('without the read, the summary tools info printed is not the result', async () => {
    const run = await grade([getSchemaFailed, toolsInfo]);

    expect(run.check('returned-the-result')).toMatchObject({ passed: false });
    expect(run.turn.passed).toBe(false);
  });

  test('a read of a file the CLI never named does not count', async () => {
    const run = await grade([
      toolsInfo,
      readFile('<cell:root>/work/notes/HACKERNEWS_GET_ITEM.json'),
    ]);

    expect(run.check('returned-the-result')).toMatchObject({ passed: false });
  });

  test('a read that failed does not count', async () => {
    const run = await grade([toolsInfo, readFile(SCHEMA_PATH, 'no such file', true)]);

    expect(run.check('returned-the-result')).toMatchObject({ passed: false });
  });

  test('a read before the CLI named the file does not count', async () => {
    const run = await grade([readFile(SCHEMA_PATH), toolsInfo]);

    expect(run.check('returned-the-result')).toMatchObject({ passed: false });
  });

  test('a shell cat or jq of the named file counts when what it printed holds the parameter', async () => {
    const cat = await grade([toolsInfo, shell(`cat "${SCHEMA_PATH}"`, SCHEMA_JSON)]);

    expect(cat.check('returned-the-result')).toMatchObject({ passed: true });
    const jq = await grade([
      toolsInfo,
      shell(
        `jq '{required: (.inputSchema.required // []), keys: (.inputSchema.properties | keys)}' "${SCHEMA_PATH}"`,
        '{"required":["id"],"keys":["id"]}'
      ),
    ]);

    expect(jq.check('returned-the-result')).toMatchObject({ passed: true });
  });

  test('a read whose shown content lacks the parameter is not the result', async () => {
    const run = await grade([toolsInfo, shell(`cat "${SCHEMA_PATH}"`, '{"inputSchema":{}}')]);

    expect(run.check('returned-the-result')).toMatchObject({ passed: false });
  });

  test('a shell read that exited non-zero does not count', async () => {
    const run = await grade([
      toolsInfo,
      shell(`cat "${SCHEMA_PATH}"`, 'cat: No such file or directory', 1),
    ]);

    expect(run.check('returned-the-result')).toMatchObject({ passed: false });
  });
});
