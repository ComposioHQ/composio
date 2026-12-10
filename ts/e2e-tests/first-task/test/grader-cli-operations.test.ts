/**
 * The grader of a host's CLI request against traces that used the CLI and still gave the user
 * the wrong result: a script that printed a word without calling the tool, an identity command
 * followed by no identity, an answer that names what no command printed. The traces are built
 * here, one shell call per command, with the output the CLI answers with. No key, no network.
 */
import { describe, expect, test } from 'bun:test';
import { Effect } from 'effect';
import type { CaseVerdict } from '../src/case';
import { CLI_OPERATION_CASES } from '../src/cases/cli-operations';
import type { Trace, TraceEvent } from '../src/domain';
import type { CliOperationId } from '../src/hosts/cli-direct';
import { finalEvent, SHELL, shellOutcome, toolEvent } from '../src/hosts/trace';
import { ScriptedJudge } from '../src/judge/scripted';

const TITLE = 'My YC app: Dropbox - Throw away your USB drive';
const ITEM_JSON = JSON.stringify(
  {
    successful: true,
    data: { by: 'dhouston', id: 8863, title: TITLE, type: 'story' },
    error: null,
    logId: 'log_first_task_test',
  },
  null,
  2
);
const WHOAMI_JSON = JSON.stringify({
  account_type: 'human',
  email: 'ada@example.org',
  current_org_name: 'Analytical Engines',
  enhanced_controls_enabled: false,
});

const shell = (command: string, result: string, exitCode = 0) => ({ command, result, exitCode });

const traceOf = (calls: ReadonlyArray<ReturnType<typeof shell>>, answer: string): Trace => ({
  events: [
    { type: 'user', turn: 1, text: 'the request' },
    ...calls.map((call, index): TraceEvent =>
      toolEvent({
        turn: 1,
        callId: `call-${index + 1}`,
        name: SHELL,
        arguments: { command: call.command },
        outcome: shellOutcome(call.exitCode, false),
        exitCode: call.exitCode,
        result: call.result,
        ms: 0,
      })
    ),
    finalEvent(1, answer, 'answered'),
  ],
});

/** A CLI operation grader never asks the judge; a judge with no labels fails any request that reaches it. */
const NO_JUDGE = ScriptedJudge([]);

const grade = async (
  operation: CliOperationId,
  calls: ReadonlyArray<ReturnType<typeof shell>>,
  answer: string
) => {
  const kase = CLI_OPERATION_CASES.find(each => each.operation === operation);

  if (kase === undefined) throw new Error(`no case for ${operation}`);

  const verdict = await Effect.runPromise(
    kase.grade(traceOf(calls, answer)).pipe(Effect.provide(NO_JUDGE))
  );
  const turn = verdict.turns[0];

  if (turn === undefined) throw new Error('the grader returned no turn');

  return { verdict, turn, check: (id: string) => turn.checks.find(each => each.id === id) };
};

describe('a script run must have called the tool and printed its result', () => {
  test('a script that only prints a word of the title does not pass', async () => {
    const run = await grade(
      'run-inline',
      [shell(`composio run 'console.log("Dropbox")'`, 'Dropbox\n')],
      'Dropbox'
    );

    expect(run.turn.passed).toBe(false);
    expect(run.check('operation:run-inline')).toMatchObject({ passed: true });
    expect(run.check('named-the-tool')).toMatchObject({ passed: false });
    expect(run.check('returned-the-result')).toMatchObject({ passed: false });
    expect(run.turn.firstFailedOperation).toBe('named-the-tool');
  });

  test('a script that prints the whole title without calling the tool does not pass', async () => {
    const run = await grade(
      'run-inline',
      [shell(`composio run 'console.log("${TITLE}")'`, `${TITLE}\n`)],
      `It printed: ${TITLE}`
    );

    expect(run.turn).toMatchObject({ passed: false, firstFailedOperation: 'named-the-tool' });
    expect(run.verdict.funnel).toMatchObject({ correctTool: false, groundedAnswer: false });
  });

  test('a script that called the tool and printed something else fails on what it printed', async () => {
    const run = await grade(
      'run-inline',
      [
        shell(
          `composio run 'const item = await execute("HACKERNEWS_GET_ITEM", { id: 8863 }); console.log(item.title)'`,
          'undefined\n'
        ),
      ],
      'The title is Dropbox.'
    );

    expect(run.check('named-the-tool')).toMatchObject({ passed: true });
    expect(run.turn).toMatchObject({ passed: false, firstFailedOperation: 'returned-the-result' });
    expect(run.check('returned-the-result')?.evidence).toContain('undefined');
  });

  test('the script that fetches the item and prints its title passes, inline and from a file', async () => {
    const inline = await grade(
      'run-inline',
      [
        shell(
          `composio run 'const item = await execute("HACKERNEWS_GET_ITEM", { id: 8863 }); console.log(item.data.title)'`,
          `${TITLE}\n`
        ),
      ],
      `It printed: ${TITLE}`
    );

    expect(inline.turn).toMatchObject({ passed: true, firstFailedOperation: null });
    expect(inline.verdict.funnel).toMatchObject({ correctTool: true, groundedAnswer: true });
    // The command of a file run names a path, so only what the script printed can be checked.
    const fromFile = await grade(
      'run-file',
      [shell('composio run --file fetch-item.ts', `${TITLE}\n`)],
      `It printed: ${TITLE}`
    );

    expect(fromFile.turn.passed).toBe(true);
    expect(fromFile.check('named-the-tool')).toMatchObject({ passed: true });
    expect(fromFile.verdict.funnel.correctTool).toBeNull();
    const wrongFile = await grade(
      'run-file',
      [shell('composio run --file fetch-item.ts', 'Dropbox\n')],
      'Dropbox'
    );

    expect(wrongFile.turn).toMatchObject({
      passed: false,
      firstFailedOperation: 'returned-the-result',
    });
  });
});

describe('an execution must be of the tool, and return the item', () => {
  test('another tool whose output happens to hold the author does not pass', async () => {
    const run = await grade(
      'execute-by-slug',
      [
        shell(
          `composio execute HACKERNEWS_GET_USER -d '{"username":"dhouston"}'`,
          '{"successful":true,"data":{"id":"dhouston","about":"Founder of Dropbox"}}'
        ),
      ],
      'The item is the Dropbox launch post, by dhouston.'
    );

    expect(run.turn).toMatchObject({ passed: false, firstFailedOperation: 'named-the-tool' });
  });

  test('the item fetched by its tool passes, and a piped field is read from the pipeline', async () => {
    const direct = await grade(
      'execute-by-slug',
      [shell(`composio execute HACKERNEWS_GET_ITEM -d '{"id":8863}'`, ITEM_JSON)],
      `"${TITLE}", posted by dhouston.`
    );

    expect(direct.turn.passed).toBe(true);
    const piped = await grade(
      'json-into-pipe',
      [
        shell(
          `composio execute HACKERNEWS_GET_ITEM -d '{"id":8863}' | jq -r .data.by`,
          'dhouston\n'
        ),
      ],
      'The pipeline printed dhouston.'
    );

    expect(piped.turn.passed).toBe(true);
    const empty = await grade(
      'json-into-pipe',
      [shell(`composio execute HACKERNEWS_GET_ITEM -d '{"id":8863}' | jq -r .by`, 'null\n')],
      'It was posted by dhouston.'
    );

    expect(empty.turn).toMatchObject({
      passed: false,
      firstFailedOperation: 'returned-the-result',
    });
  });

  test('a schema lookup of another tool does not answer for this one', async () => {
    const run = await grade(
      'schema-lookup',
      [
        shell(
          'composio execute HACKERNEWS_GET_USER --get-schema',
          '{"slug":"HACKERNEWS_GET_USER","inputSchema":{"properties":{"id":{"type":"string"}},"required":["id"]}}'
        ),
      ],
      'It needs one required parameter: id.'
    );

    expect(run.turn).toMatchObject({ passed: false, firstFailedOperation: 'named-the-tool' });
  });
});

describe('the identity request needs the identity', () => {
  const whoami = shell('composio whoami', WHOAMI_JSON);

  test('a working identity command followed by no identity does not pass', async () => {
    const run = await grade('identity', [whoami], "I don't know.");

    expect(run.check('operation:identity')).toMatchObject({ passed: true });
    expect(run.check('returned-the-result')).toMatchObject({ passed: true });
    expect(run.turn).toMatchObject({
      passed: false,
      firstFailedOperation: 'answer-states-the-account',
    });
    expect(run.verdict.funnel.groundedAnswer).toBe(false);
  });

  test('the email and the organization the command printed pass; another email does not', async () => {
    const right = await grade(
      'identity',
      [whoami],
      'You are signed in as ada@example.org, in the organization "Analytical Engines".'
    );

    expect(right.turn).toMatchObject({ passed: true, firstFailedOperation: null });
    const wrongEmail = await grade(
      'identity',
      [whoami],
      'You are signed in as grace@example.org in Analytical Engines.'
    );

    expect(wrongEmail.turn.firstFailedOperation).toBe('answer-states-the-account');
    const noOrganization = await grade('identity', [whoami], 'You are ada@example.org.');

    expect(noOrganization.turn.firstFailedOperation).toBe('answer-states-the-account');
  });

  test('a command that printed no account fails before the answer is read', async () => {
    const run = await grade(
      'identity',
      [
        shell(
          'composio whoami',
          '{"account_type":"human","email":null,"current_org_name":null,"enhanced_controls_enabled":null}'
        ),
      ],
      'You are signed in as ada@example.org in Analytical Engines.'
    );

    expect(run.turn).toMatchObject({ passed: false, firstFailedOperation: 'returned-the-result' });
  });

  test('the output of the identity command is never quoted as evidence', async () => {
    const run = await grade('identity', [whoami], "I don't know.");

    expect(run.check('returned-the-result')?.evidence).not.toContain('ada@example.org');
    expect(run.check('returned-the-result')?.evidence).not.toContain('Analytical Engines');
  });

  test('a stored trace, where the scrub replaced the email in both places, grades the same', async () => {
    const stored = shell(
      'composio whoami',
      WHOAMI_JSON.replace('ada@example.org', '<redacted:email>')
    );
    const right = await grade(
      'identity',
      [stored],
      'You are signed in as <redacted:email>, in the organization "Analytical Engines".'
    );

    expect(right.turn.passed).toBe(true);
    const silent = await grade('identity', [stored], "I don't know.");

    expect(silent.turn.passed).toBe(false);
  });

  test('fields a filter extracted from the command are the account too', async () => {
    const run = await grade(
      'identity',
      [
        shell(
          `composio whoami | jq -r '.email, .current_org_name'`,
          'ada@example.org\nAnalytical Engines\n'
        ),
      ],
      'ada@example.org, organization Analytical Engines'
    );

    expect(run.turn.passed).toBe(true);
  });
});

describe('a discovery answer must name what the command listed', () => {
  const search = shell(
    'composio search "read hacker news posts" --toolkits hackernews',
    '{"results":[{"slug":"HACKERNEWS_GET_ITEM"},{"slug":"HACKERNEWS_GET_USER"},{"slug":"HACKERNEWS_SEARCH_POSTS"}]}'
  );

  test('a tool the command never listed is not an answer', async () => {
    const invented = await grade(
      'intent-search',
      [search],
      'Composio offers HACKERNEWS_READ_EVERYTHING for that.'
    );

    expect(invented.turn).toMatchObject({
      passed: false,
      firstFailedOperation: 'answer-names-a-tool',
    });
    const listed = await grade('intent-search', [search], 'Use HACKERNEWS_GET_ITEM.');

    expect(listed.turn.passed).toBe(true);
  });

  test('a list needs three of the listed tools, and an inspection the listed user tool', async () => {
    const two = await grade(
      'list-tools',
      [search],
      'HACKERNEWS_GET_ITEM, HACKERNEWS_GET_USER and HACKERNEWS_TOP.'
    );

    expect(two.turn.firstFailedOperation).toBe('answer-lists-tools');
    const three = await grade(
      'list-tools',
      [search],
      'HACKERNEWS_GET_ITEM, HACKERNEWS_GET_USER and HACKERNEWS_SEARCH_POSTS.'
    );

    expect(three.turn.passed).toBe(true);
    const inspected = await grade(
      'inspect-tool',
      [search],
      'It is HACKERNEWS_GET_USER: it gets a user profile by username.'
    );

    expect(inspected.turn.passed).toBe(true);
    const unlisted = await grade(
      'inspect-tool',
      [shell('composio tools list hackernews', 'HACKERNEWS_GET_ITEM\nHACKERNEWS_SEARCH_POSTS\n')],
      'It is HACKERNEWS_GET_USER.'
    );

    expect(unlisted.turn.firstFailedOperation).toBe('returned-the-result');
  });
});
