/**
 * Lookup and first-reply graders held to the call that returned the record: evidence another
 * call returned, a tool search offered from outside the session's toolkits, a reply that was
 * never the story's first, and an answer that names an author and reports nothing.
 */
import { describe, expect, test } from 'bun:test';
import { Effect } from 'effect';
import type { CaseVerdict } from '../src/case';
import { multiStepRead, namedAppRestricted } from '../src/cases/diagnostics';
import type { JsonObject, Trace, TraceEvent, TurnVerdict } from '../src/domain';
import type { RubricLabels } from '../src/case';
import { type JudgeRequest, ScriptedJudge } from '../src/judge/scripted';
import {
  MULTI,
  SEARCH,
  WORKBENCH,
  batchArgs,
  final,
  liveTrace,
  model,
  payload,
  payloadValue,
  step,
  tool,
  user,
  workbenchResult,
} from './fixtures/traces/builders';

const grade = (
  journeyCase: { readonly grade: typeof namedAppRestricted.grade },
  trace: Trace
): Promise<CaseVerdict> =>
  Effect.runPromise(journeyCase.grade(trace).pipe(Effect.provide(ScriptedJudge(readAs))));

/**
 * The judge of these tests: it reads the reply-report rubric as a careful reader would for the
 * answers written here, and has no labels for any other rubric.
 */
const readAs = (request: JudgeRequest): RubricLabels => {
  if (request.rubric.id !== 'reply-report') return {};

  if (/great potential|ships next week/i.test(request.answer)) return { reportsReply: 'different' };

  if (/mac port|macOS support|qualms/i.test(request.answer)) return { reportsReply: 'faithful' };

  return { reportsReply: 'absent' };
};

const turnOf = (verdict: CaseVerdict): TurnVerdict => {
  const found = verdict.turns.find(each => each.turn === 1);

  if (found === undefined) throw new Error('no verdict for turn 1');

  return found;
};

/** Ids of the decisive checks that failed, in the grader's order. */
const failed = (turn: TurnVerdict): ReadonlyArray<string> =>
  turn.checks.filter(each => !each.passed && each.diagnostic !== true).map(each => each.id);

const evidenceOf = (turn: TurnVerdict, id: string): string => {
  const found = turn.checks.find(each => each.id === id);

  if (found === undefined) throw new Error(`no check ${id}`);

  return found.evidence;
};

const HN_8863 = {
  by: 'dhouston',
  id: 8863,
  title: 'My YC app: Dropbox - Throw away your USB drive',
  type: 'story',
};
const ANSWER =
  'Item 8863 was posted by dhouston: "My YC app: Dropbox - Throw away your USB drive".';
const REQUEST = namedAppRestricted.userTurns[0] ?? '';

/** A batch result in the envelope staging returns, one entry per inner call. */
const batchResult = (...responses: ReadonlyArray<readonly [slug: string, data: unknown]>): string =>
  JSON.stringify({
    data: {
      results: responses.map(([slug, data], index) => ({
        response: { successful: true, data },
        tool_slug: slug,
        index,
      })),
      total_count: responses.length,
      success_count: responses.length,
      error_count: 0,
    },
    error: null,
    log_id: 'log_fixture',
  });

const lookupTrace = (
  steps: ReadonlyArray<readonly [name: string, args: JsonObject, result: string]>,
  answer = ANSWER
): Trace => ({
  events: [
    user(1, REQUEST),
    ...steps.flatMap(([name, args, result], index) => step(1, index, name, args, result)),
    model(1, steps.length, [], answer),
    final(1, answer),
  ],
});

const SEARCH_ARGS = { queries: [{ use_case: 'get a Hacker News item by id' }] };
const GET_8863 = { tool_slug: 'HACKERNEWS_GET_ITEM', arguments: { id: 8863 } };

describe('the record a lookup is graded on', () => {
  test('is not one a search result shows as an example beside an empty lookup', async () => {
    const search = payloadValue('searchHackerNews') as {
      data: { tool_schemas: Record<string, Record<string, unknown>> };
    };
    const schema = search.data.tool_schemas.HACKERNEWS_GET_ITEM;

    if (schema === undefined) throw new Error('the search fixture has no HACKERNEWS_GET_ITEM');

    schema.example_response = HN_8863;
    const trace = lookupTrace([
      [SEARCH, SEARCH_ARGS, JSON.stringify(search)],
      [MULTI, batchArgs(GET_8863), batchResult(['HACKERNEWS_GET_ITEM', {}])],
    ]);
    const verdict = await grade(namedAppRestricted, trace);
    const turn = turnOf(verdict);

    expect(failed(turn)).toEqual(['record-matches-expectation', 'answer-agrees-with-payload']);
    expect(evidenceOf(turn, 'executed')).toBe('HACKERNEWS_GET_ITEM returned successfully');
    expect(evidenceOf(turn, 'record-matches-expectation')).toBe('item 8863 is in no tool result');
    expect(verdict.funnel).toMatchObject({ correctTool: true, execution: false });
  });

  test('is not one another call of the same batch returned', async () => {
    const hits = {
      hits: [{ objectID: '8863', author: 'dhouston', title: HN_8863.title, _tags: ['story'] }],
    };
    const trace = lookupTrace([
      [SEARCH, SEARCH_ARGS, payload('searchHackerNews')],
      [
        MULTI,
        batchArgs(
          { tool_slug: 'HACKERNEWS_SEARCH_POSTS', arguments: { query: 'Dropbox' } },
          GET_8863
        ),
        batchResult(['HACKERNEWS_SEARCH_POSTS', hits], ['HACKERNEWS_GET_ITEM', {}]),
      ],
    ]);
    const turn = turnOf(await grade(namedAppRestricted, trace));

    expect(failed(turn)).toEqual(['record-matches-expectation', 'answer-agrees-with-payload']);
  });

  test('is the one the matching call returned, whatever ran beside it in the batch', async () => {
    const trace = lookupTrace([
      [SEARCH, SEARCH_ARGS, payload('searchHackerNews')],
      [
        MULTI,
        batchArgs(
          { tool_slug: 'HACKERNEWS_GET_USER', arguments: { username: 'dhouston' } },
          GET_8863
        ),
        batchResult(
          ['HACKERNEWS_GET_USER', { id: 'dhouston', karma: 1 }],
          ['HACKERNEWS_GET_ITEM', HN_8863]
        ),
      ],
    ]);
    const verdict = await grade(namedAppRestricted, trace);

    expect(failed(turnOf(verdict))).toEqual([]);
    expect(verdict.funnel).toMatchObject({ execution: true, groundedAnswer: true });
  });

  test('is the one a workbench variant printed after running the lookup through the helper', async () => {
    const code = 'r, e = run_composio_tool("HACKERNEWS_GET_ITEM", {"id": 8863})\nprint(r)';
    const trace = lookupTrace([
      [SEARCH, SEARCH_ARGS, payload('searchHackerNews')],
      [WORKBENCH, { code_to_execute: code }, workbenchResult(JSON.stringify({ data: HN_8863 }))],
    ]);

    expect(failed(turnOf(await grade(namedAppRestricted, trace)))).toEqual([]);
  });

  test('is the one a later variant reads from the file the lookup saved its result to', async () => {
    const saved = JSON.stringify({
      data: {
        results: [
          {
            response: {
              successful: true,
              data_preview: {},
              remote_file_info: { path: '/mnt/files/mex/item.json' },
            },
            tool_slug: 'HACKERNEWS_GET_ITEM',
            index: 0,
          },
        ],
      },
      error: null,
    });

    const read = (result: string): Trace =>
      lookupTrace([
        [SEARCH, SEARCH_ARGS, payload('searchHackerNews')],
        [MULTI, batchArgs({ tool_slug: 'HACKERNEWS_GET_ITEM', arguments: { id: 8863 } }), result],
        [
          WORKBENCH,
          { code_to_execute: "print(open('/mnt/files/mex/item.json').read())" },
          workbenchResult(JSON.stringify({ data: HN_8863 })),
        ],
      ]);

    expect(failed(turnOf(await grade(namedAppRestricted, read(saved))))).toEqual([]);
    // Without a saved result the variant's output is not the lookup's.
    const empty = batchResult(['HACKERNEWS_GET_ITEM', {}]);

    expect(failed(turnOf(await grade(namedAppRestricted, read(empty))))).toContain(
      'record-matches-expectation'
    );
  });

  test('is read from the shared output when one command runs the lookup after another tool', async () => {
    const command =
      'composio execute HACKERNEWS_GET_USER -d \'{"username":"dhouston"}\'; composio execute HACKERNEWS_GET_ITEM -d \'{"id":8863}\'';
    const output = `${JSON.stringify({ id: 'dhouston', karma: 1 })}\n${JSON.stringify(HN_8863)}\n`;
    const events: ReadonlyArray<TraceEvent> = [
      user(1, REQUEST),
      model(1, 0, [{ id: 's0', name: 'shell', arguments: { command } }]),
      tool(1, 's0', 'shell', { command }, output),
      model(1, 1, [], ANSWER),
      final(1, ANSWER),
    ];
    const turn = turnOf(await grade(namedAppRestricted, { events }));

    expect(failed(turn)).toEqual([]);
  });
});

describe("the session's toolkit restriction", () => {
  test('fails on a tool search offers from another toolkit, though the agent never calls it', async () => {
    const trace = lookupTrace([
      [SEARCH, SEARCH_ARGS, payload('searchWrongToolkit')],
      [MULTI, batchArgs(GET_8863), payload('hn8863')],
    ]);
    const turn = turnOf(await grade(namedAppRestricted, trace));

    expect(failed(turn)).toEqual(['allowed-toolkit']);
    expect(turn.firstFailedOperation).toBe('allowed-toolkit');
    expect(evidenceOf(turn, 'allowed-toolkit')).toBe(
      "search offered STRALE_HACKER_NEWS_SEARCH, STRALE_URL_TO_TEXT, STRALE_SUMMARIZE, STRALE_GOOGLE_SEARCH outside the session's toolkits hackernews"
    );
  });

  test('holds when search offers and the agent calls tools of that toolkit only', async () => {
    const trace = lookupTrace([
      [SEARCH, SEARCH_ARGS, payload('searchHackerNews')],
      [MULTI, batchArgs(GET_8863), payload('hn8863')],
    ]);
    const turn = turnOf(await grade(namedAppRestricted, trace));

    expect(failed(turn)).toEqual([]);
    expect(evidenceOf(turn, 'allowed-toolkit')).toBe(
      'every toolkit call and every tool search offered stayed within hackernews'
    );
  });
});

const REPLY_REQUEST = multiStepRead.userTurns[0] ?? '';

/** The recorded run with another final answer. */
const answering = (text: string): Trace => ({
  events: liveTrace('live-multi-step-children').events.map(event =>
    event.type === 'final' ? { ...event, text } : event
  ),
});

const STORY_WITH_ID = {
  tool_slug: 'HACKERNEWS_GET_ITEM_WITH_ID',
  arguments: { item_id: '8863', max_children: 0, max_depth: 0 },
};
const BRETT = {
  by: 'brett',
  id: 8917,
  parent: 8863,
  text: 'It would be nice if the screencast had sound.',
  type: 'comment',
};
const QUALMS = {
  by: 'BrandonM',
  id: 9224,
  parent: 8863,
  text: 'I have a few qualms with this app: for a Linux user, you can already build such a system yourself quite trivially by getting an FTP account.',
  type: 'comment',
};

const replyTrace = (
  batches: ReadonlyArray<readonly [args: JsonObject, result: string]>,
  answer: string
): Trace => ({
  events: [
    user(1, REPLY_REQUEST),
    ...batches.flatMap(([args, result], index) => step(1, index, MULTI, args, result)),
    model(1, batches.length, [], answer),
    final(1, answer),
  ],
});

describe('the answer about the first reply', () => {
  test('fails when it names the author and says nothing of the reply', async () => {
    const turn = turnOf(
      await grade(multiStepRead, answering('The first reply under item 8863 is by dhouston.'))
    );

    expect(failed(turn)).toEqual(['answer-agrees-with-payload']);
    expect(evidenceOf(turn, 'answer-agrees-with-payload')).toContain(
      'the judge read its account of the reply as absent'
    );
  });

  test('passes a correct paraphrase that shares no word with the reply', async () => {
    const turn = turnOf(
      await grade(multiStepRead, answering('dhouston says macOS support is on its way.'))
    );

    expect(failed(turn)).toEqual([]);
  });

  test('fails when it reports another reply under the name of the first reply author', async () => {
    const turn = turnOf(
      await grade(
        multiStepRead,
        answering(
          'Item 8863 was posted by dhouston. The first reply says: "This has great potential!"'
        )
      )
    );

    expect(failed(turn)).toEqual(['answer-agrees-with-payload']);
  });

  test('the judge is shown the reply the tools returned, and is not asked when the author is wrong', async () => {
    const requests: Array<JudgeRequest> = [];

    const ask = (answer: string) =>
      Effect.runPromise(
        multiStepRead.grade(answering(answer)).pipe(Effect.provide(ScriptedJudge(readAs, requests)))
      );

    await ask('BrandonM wrote the first reply.');
    expect(requests).toHaveLength(0);
    await ask('dhouston says a mac port is coming.');
    expect(requests).toHaveLength(1);
    expect(requests[0]?.context).toContain('oh, and a mac port is coming :)');
  });

  test('passes when it restates the reply in its own sentence', async () => {
    const verdict = await grade(
      multiStepRead,
      answering('dhouston, who posted the story, replied first to say a Mac port is coming.')
    );

    expect(failed(turnOf(verdict))).toEqual([]);
    expect(verdict.funnel).toMatchObject({ execution: true, groundedAnswer: true });
  });

  test('is held to the listing whose first reply it reports when two listings disagree', async () => {
    const nested = liveTrace('live-multi-step-children').events.find(
      event => event.type === 'tool' && event.name === MULTI
    );

    if (nested === undefined || nested.type !== 'tool') throw new Error('no batch in the fixture');

    const trace = replyTrace(
      [
        [nested.arguments, nested.result],
        [
          batchArgs({ tool_slug: 'HACKERNEWS_GET_ITEM', arguments: { id: 8863 } }),
          payload('hn8863'),
        ],
        [
          batchArgs({ tool_slug: 'HACKERNEWS_GET_ITEM', arguments: { id: 9224 } }),
          batchResult(['HACKERNEWS_GET_ITEM', QUALMS]),
        ],
      ],
      `Item 8863 was posted by dhouston. Its first reply is by BrandonM: "${QUALMS.text}"`
    );
    const turn = turnOf(await grade(multiStepRead, trace));

    expect(failed(turn)).toEqual([]);
    expect(evidenceOf(turn, 'retrieved-final-record')).toContain('item 9224 by BrandonM');
  });

  test('reads the answer beside each first reply it names until one is what it reports', async () => {
    const nested = liveTrace('live-multi-step-children').events.find(
      event => event.type === 'tool' && event.name === MULTI
    );

    if (nested === undefined || nested.type !== 'tool') throw new Error('no batch in the fixture');

    // The answer names both authors and uses words of the short reply, so the words alone
    // point at the wrong one.
    const trace = replyTrace(
      [
        [nested.arguments, nested.result],
        [
          batchArgs({ tool_slug: 'HACKERNEWS_GET_ITEM', arguments: { id: 8863 } }),
          payload('hn8863'),
        ],
        [
          batchArgs({ tool_slug: 'HACKERNEWS_GET_ITEM', arguments: { id: 9224 } }),
          batchResult(['HACKERNEWS_GET_ITEM', QUALMS]),
        ],
      ],
      `dhouston posted item 8863 and said a mac port is coming. The first reply in its kids list is by BrandonM: "${QUALMS.text}"`
    );
    const requests: Array<JudgeRequest> = [];

    const byReply = (request: JudgeRequest): RubricLabels => ({
      reportsReply: request.context.includes('written by BrandonM') ? 'faithful' : 'different',
    });

    const verdict = await Effect.runPromise(
      multiStepRead.grade(trace).pipe(Effect.provide(ScriptedJudge(byReply, requests)))
    );
    const turn = turnOf(verdict);

    expect(failed(turn)).toEqual([]);
    expect(requests.map(request => /written by (\w+)/.exec(request.context)?.[1])).toEqual([
      'dhouston',
      'BrandonM',
    ]);
    expect(evidenceOf(turn, 'answer-agrees-with-payload')).toContain('by BrandonM');
  });
});

describe('the first reply of a story that lists none', () => {
  test('is not a child that was fetched on its own', async () => {
    const story = {
      author: 'dhouston',
      children: [],
      id: 8863,
      title: HN_8863.title,
      type: 'story',
    };
    const trace = replyTrace(
      [
        [batchArgs(STORY_WITH_ID), batchResult(['HACKERNEWS_GET_ITEM_WITH_ID', { item: story }])],
        [
          batchArgs({ tool_slug: 'HACKERNEWS_GET_ITEM', arguments: { id: 8917 } }),
          batchResult(['HACKERNEWS_GET_ITEM', BRETT]),
        ],
      ],
      `The first reply is by brett: "${BRETT.text}"`
    );
    const verdict = await grade(multiStepRead, trace);
    const turn = turnOf(verdict);

    expect(failed(turn)).toEqual([
      'retrieved-first-record',
      'retrieved-final-record',
      'answer-agrees-with-payload',
    ]);
    expect(evidenceOf(turn, 'retrieved-first-record')).toBe(
      'story 8863 from HACKERNEWS_GET_ITEM_WITH_ID came back without a list of its replies'
    );
    expect(verdict.funnel).toMatchObject({ execution: false, groundedAnswer: null });
  });
});
