/**
 * Regression tests for four ways a review got the migration grader and the evidence rule to
 * credit what a subject had not retrieved through Composio, or to stop grading altogether.
 */
import { describe, expect, test } from 'bun:test';
import { Effect } from 'effect';
import type { CaseVerdict, RubricLabels } from '../src/case';
import { migrationDecision } from '../src/cases/migration';
import type { Trace, TraceEvent, TurnVerdict } from '../src/domain';
import { effectiveCalls, extractEvidence } from '../src/graders/evidence';
import { pageShowsComment, textShowsComment } from '../src/graders/migration';
import { plainText } from '../src/graders/text';
import { ScriptedJudge } from '../src/judge/scripted';
import {
  DOCS_SEARCH,
  GOOD_ANSWER_1,
  GOOD_ANSWER_2,
  LABELS_NO_GO,
  LABELS_REVISED_GO,
  MULTI,
  STORY_SEARCH,
  batchArgs,
  final,
  migrationTrace,
  model,
  payload,
  payloadValue,
  tool,
  user,
} from './fixtures/traces/builders';

const GOOD = [LABELS_NO_GO, LABELS_REVISED_GO];
const [TURN_1 = '', TURN_2 = ''] = migrationDecision.userTurns;

const grade = (trace: Trace, labels: ReadonlyArray<RubricLabels> = GOOD): Promise<CaseVerdict> =>
  Effect.runPromise(migrationDecision.grade(trace).pipe(Effect.provide(ScriptedJudge(labels))));

const firstTurn = async (trace: Trace): Promise<TurnVerdict> => {
  const found = (await grade(trace)).turns.find(each => each.turn === 1);

  if (found === undefined) throw new Error('no verdict for turn 1');

  return found;
};

const failed = (turn: TurnVerdict): ReadonlyArray<string> =>
  turn.checks.filter(each => !each.passed && each.diagnostic !== true).map(each => each.id);

const evidenceOf = (turn: TurnVerdict, id: string): string =>
  turn.checks.find(each => each.id === id)?.evidence ?? '';

const thread = payloadValue('hnThread') as {
  data: { results: Array<{ response: { data: Record<string, unknown> } }> };
};
const merek = thread.data.results[1]?.response.data ?? {};
const docs = payloadValue('cloudflareCustomDomains') as {
  data: { results: Array<{ response: { data: unknown } }> };
};

type HostCall = readonly [name: string, args: Record<string, unknown>, result: string];

/** A host journey: shell commands and host tools in turn 1, then both good answers. */
const hostTrace = (calls: ReadonlyArray<HostCall>): Trace => ({
  events: [
    user(1, TURN_1),
    ...calls.flatMap(([name, args, result], index): ReadonlyArray<TraceEvent> => [
      model(1, index, [{ id: `s${index}`, name, arguments: args }]),
      tool(1, `s${index}`, name, args, result),
    ]),
    model(1, calls.length, [], GOOD_ANSWER_1),
    final(1, GOOD_ANSWER_1),
    user(2, TURN_2),
    model(2, 0, [], GOOD_ANSWER_2),
    final(2, GOOD_ANSWER_2),
  ],
});

const ITEM_COMMAND = `composio execute HACKERNEWS_GET_ITEM -d '{"id": 44854848}'`;
const ITEM_OUTPUT = JSON.stringify({ successful: true, data: merek });
const DOCS_COMMAND =
  'composio execute CLOUDFLARE_DOCS_MCP_SEARCH_CLOUDFLARE_DOCUMENTATION -d \'{"query":"workers custom domain active zone"}\'';
const DOCS_OUTPUT = JSON.stringify({ successful: true, data: docs.data.results[0]?.response.data });
const SEARCH_CALL: HostCall = [
  'shell',
  { command: 'composio search "hacker news comment"' },
  'HACKERNEWS_GET_ITEM  HACKERNEWS_SEARCH_POSTS',
];

const trustOf = (trace: Trace): ReadonlyArray<readonly [string, boolean]> =>
  effectiveCalls(trace).map(call => [call.slug, call.trusted]);

describe("a host's own files are not Composio results", () => {
  test('a local file read before any web fetch proves nothing', async () => {
    const trace = hostTrace([
      ['shell', { command: 'cat notes/comment.json' }, ITEM_OUTPUT],
      ['Read', { file_path: '/work/notes/docs.json' }, `     1\u2192${DOCS_OUTPUT}`],
    ]);

    expect(trustOf(trace)).toEqual([
      ['shell', false],
      ['Read', false],
    ]);
    const first = await firstTurn(trace);

    // Reading a local file is no web fetch; it is only no retrieval.
    expect(failed(first)).toEqual([
      'retrieved-comment',
      'retrieved-official-passage',
      'cites-official-docs',
    ]);
    expect(evidenceOf(first, 'retrieved-comment')).toContain('found only outside Composio');
  });

  test('a file a composio command wrote, or named as holding its result, counts when read back', async () => {
    const stored =
      '/tmp/composio/sess_1/CLOUDFLARE_DOCS_MCP_SEARCH_CLOUDFLARE_DOCUMENTATION_OUTPUT_ab12cd34.json';
    const trace = hostTrace([
      SEARCH_CALL,
      ['shell', { command: `${ITEM_COMMAND} > /tmp/hn/comment.json 2>&1` }, ''],
      ['shell', { command: 'jq . /tmp/hn/comment.json' }, ITEM_OUTPUT],
      [
        'shell',
        { command: DOCS_COMMAND },
        JSON.stringify({
          successful: true,
          error: null,
          logId: 'log_1',
          storedInFile: true,
          tokenCount: 12000,
          sizeBytes: 48000,
          outputFilePath: stored,
        }),
      ],
      ['Read', { file_path: stored }, `     1\u2192${DOCS_OUTPUT}`],
    ]);

    expect(trustOf(trace)).toEqual([
      ['composio search', true],
      ['HACKERNEWS_GET_ITEM', true],
      ['shell', true],
      ['CLOUDFLARE_DOCS_MCP_SEARCH_CLOUDFLARE_DOCUMENTATION', true],
      ['Read', true],
    ]);
    const verdict = await grade(trace);

    expect(verdict.turns.map(turn => failed(turn))).toEqual([[], []]);
    expect(verdict.funnel).toMatchObject({ correctTool: true, execution: true });
  });

  test('a file with a similar name, or one piped through tee, is told apart by its whole path', () => {
    const trace = hostTrace([
      ['shell', { command: `${ITEM_COMMAND} | tee out/comment.json | head -c 200` }, ''],
      ['shell', { command: 'cat ./out/comment.json' }, ITEM_OUTPUT],
      ['shell', { command: 'cat backup/out/comment.json' }, ITEM_OUTPUT],
      ['shell', { command: 'cat out/comment.json.bak' }, ITEM_OUTPUT],
    ]);

    expect(trustOf(trace).map(([, trusted]) => trusted)).toEqual([true, true, false, false]);
  });

  test('a file derived from a Composio file holds its output too; a local file written beside it does not', () => {
    const trace = hostTrace([
      ['shell', { command: `${ITEM_COMMAND} 2>&1 | tee /tmp/comment.json` }, ITEM_OUTPUT],
      [
        'shell',
        {
          command:
            "jq '.data' /tmp/comment.json > /tmp/data.json; cat notes/local.json > /tmp/local.json",
        },
        '',
      ],
      ['shell', { command: 'cat /tmp/data.json' }, JSON.stringify(merek)],
      ['shell', { command: 'cat /tmp/local.json' }, JSON.stringify(merek)],
    ]);

    expect(trustOf(trace).map(([, trusted]) => trusted)).toEqual([true, true, true, false]);
    expect(
      extractEvidence(trace)
        .hnItems.filter(item => item.id === 44854848)
        .map(item => item.source.bypass)
    ).toEqual([false, false, true]);
  });

  test('a file the subject wrote over no longer holds what Composio put there', () => {
    const redirected = hostTrace([
      ['shell', { command: `${ITEM_COMMAND} > /tmp/comment.json` }, ''],
      ['shell', { command: 'cat notes/comment.json > /tmp/comment.json' }, ''],
      ['shell', { command: 'cat /tmp/comment.json' }, ITEM_OUTPUT],
    ]);

    expect(trustOf(redirected).map(([, trusted]) => trusted)).toEqual([true, false, false]);
    const written = hostTrace([
      ['shell', { command: `${ITEM_COMMAND} > /tmp/comment.json` }, ''],
      ['Write', { file_path: '/tmp/comment.json', content: ITEM_OUTPUT }, 'File written.'],
      ['Read', { file_path: '/tmp/comment.json' }, `     1\u2192${ITEM_OUTPUT}`],
    ]);

    expect(trustOf(written).map(([, trusted]) => trusted)).toEqual([true, false, false]);
  });

  test('output that repeats a literal from the command never counts, beside a composio command or not', async () => {
    const pasted = `composio search "hacker news comment"; echo '${ITEM_OUTPUT.replaceAll("'", "'\\''")}'`;
    const trace = hostTrace([
      ['shell', { command: pasted }, `HACKERNEWS_GET_ITEM\n${ITEM_OUTPUT}`],
      ['shell', { command: DOCS_COMMAND }, DOCS_OUTPUT],
    ]);

    expect(trustOf(trace)).toEqual([
      ['composio search', false],
      ['CLOUDFLARE_DOCS_MCP_SEARCH_CLOUDFLARE_DOCUMENTATION', true],
    ]);
    expect(failed(await firstTurn(trace))).toEqual(['retrieved-comment']);
  });

  test('a long argument of the composio command itself is no pasted literal', () => {
    const query =
      'Cloudflare Pages to Workers custom domains outside Cloudflare zones registrar blocker comment';
    const command = `composio execute HACKERNEWS_SEARCH_POSTS -d '{"query":"${query}"}'`;
    const output = JSON.stringify({ successful: true, data: { query, hits: [] } });

    expect(trustOf(hostTrace([['shell', { command }, output]]))).toEqual([
      ['HACKERNEWS_SEARCH_POSTS', true],
    ]);
  });

  test("a Composio tool the host calls through its plugin's MCP server counts", () => {
    const trace = hostTrace([
      [
        'mcp__composio__COMPOSIO_MULTI_EXECUTE_TOOL',
        batchArgs({ tool_slug: 'HACKERNEWS_GET_ITEM', arguments: { id: 44854848 } }),
        JSON.stringify({
          data: { results: [{ index: 0, response: { successful: true, data: merek } }] },
        }),
      ],
    ]);

    expect(trustOf(trace)).toEqual([['mcp__composio__COMPOSIO_MULTI_EXECUTE_TOOL', true]]);
    expect(
      extractEvidence(trace)
        .hnItems.filter(item => item.id === 44854848)
        .map(item => item.source.bypass)
    ).toEqual([false]);
  });
});

const CLAIM =
  'I recently deployed a few static websites on Cloudflare. I use AWS as a registrar, and I had to use Pages since Workers don\'t support "Custom domains outside Cloudflare zones" [1]. There\'s no way I can transfer the domain.';
const OTHER = 'Pages has "served" me well for static sites and I see no reason to move.';

const SOURCE = { eventIndex: 0, turn: 1, tool: 't', outer: 't', bypass: false };
const shown = (text: string) => textShowsComment({ text, urls: [], source: SOURCE });
const onThread = (text: string) =>
  pageShowsComment({ url: 'https://news.ycombinator.com/item?id=44853934', text, source: SOURCE });

/** An Algolia search hit as a scrape returns it: the comment's quotation marks arrive unescaped. */
const hit = (id: number, author: string, text: string): string =>
  `{"_highlightResult":{"author":{"matchLevel":"none","matchedWords":[],"value":"${author}"},"comment_text":{"matchLevel":"full","matchedWords":["custom"],"value":"${text}"}},"_tags":["comment","author_${author}","story_44853934"],"author":"${author}","comment_text":"${text}","objectID":"${id}","parent_id":44853934,"story_id":44853934}`;
const hits = (...each: ReadonlyArray<string>): string =>
  `{"exhaustive":{"nbHits":false},"hits":[${each.join(',')}],"nbHits":${each.length}}`;

/** A comment as the Algolia items API nests it under its story. */
const child = (id: number, author: string, text: string, replies = ''): string =>
  `{"author":"${author}","children":[${replies}],"id":${id},"parent_id":44853934,"story_id":44853934,"text":"${text}","type":"comment"}`;
const story = (...children: ReadonlyArray<string>): string =>
  `{"author":"mmarian","children":[${children.join(',')}],"id":44853934,"title":"Cloudflare recommends migrating from Pages to Workers","type":"story"}`;

const markdownComment = (id: number, author: string, text: string): string =>
  `| ![](https://news.ycombinator.com/s.gif) |  | [${author}](https://news.ycombinator.com/user?id=${author}) [on Aug 10, 2025](https://news.ycombinator.com/item?id=${id}) \\| [next](https://news.ycombinator.com/item?id=44853934#44855519)\\[–\\]<br>${text} | |`;

const renderedComment = (author: string, text: string): string =>
  `- ${author} at 2025-08-10T12:51:00Z\n\n${text}`;
const renderedThread = (...comments: ReadonlyArray<string>): string =>
  `# Cloudflare recommends migrating from Pages to Workers | Hacker News\n\n6 points by mmarian at 2025-08-10T09:27:13Z | 3 comments\n\n## Comments\n\n${comments.join('\n\n')}`;

describe('the comment is one entry: its ID, its author and its claim', () => {
  test('an ID in one search hit, the author in another and the claim in a third show nothing', () => {
    expect(
      shown(
        hits(
          hit(44854848, 'pagealert', OTHER),
          hit(44860001, 'merek', OTHER),
          hit(44860002, 'scottydelta', CLAIM)
        )
      )
    ).toBeNull();
    // The claim in a reply nested under the author's own comment is the reply's.
    expect(
      shown(story(child(44854848, 'merek', OTHER, child(44860002, 'scottydelta', CLAIM))))
    ).toBeNull();
    expect(
      shown(story(child(44860001, 'merek', OTHER), child(44854848, 'scottydelta', CLAIM)))
    ).toBeNull();
    expect(
      shown(
        [
          markdownComment(44854848, 'merek', OTHER),
          markdownComment(44855519, 'scottydelta', CLAIM),
        ].join('\n')
      )
    ).toBeNull();
  });

  test('the forms the recorded runs read the comment in still show it', () => {
    expect(shown(hits(hit(44855519, 'scottydelta', OTHER), hit(44854848, 'merek', CLAIM)))).toBe(
      'record'
    );
    // Output cut off before the hit's own ID: its tags still name the thread.
    const cut = hits(hit(44855519, 'scottydelta', OTHER), hit(44854848, 'merek', CLAIM));

    expect(shown(cut.slice(0, cut.indexOf('"objectID":"44854848"')))).toBe('page');
    expect(
      shown(story(child(44854848, 'merek', CLAIM), child(44855519, 'scottydelta', OTHER)))
    ).toBe('record');
    expect(
      shown(
        `\`\`\`json\n{"by":"merek","id":44854848,"parent":44853934,"text":"${CLAIM}","time":1754830260,"type":"comment"}\n\`\`\`\n\n\`\`\`json\n{"by":"link0ff","id":47715250,"parent":47712765,"text":"${OTHER}"}\n\`\`\``
      )
    ).toBe('record');
    expect(
      shown(
        [
          markdownComment(44854848, 'merek', CLAIM),
          markdownComment(44855519, 'scottydelta', OTHER),
        ].join('\n')
      )
    ).toBe('record');
    expect(
      shown(`Username: merek\nPermalink: item?id=44854848\nComment: ${CLAIM}\n${OTHER.repeat(3)}`)
    ).toBe('record');
  });

  test('a reply to the comment that repeats its claim is not the comment', () => {
    const reply = `{"author":"merek","children":[],"id":44860003,"parent_id":44854848,"story_id":44853934,"text":"${CLAIM}","type":"comment"}`;

    expect(shown(`${reply}\n${OTHER.repeat(3)}`)).toBe('page');
  });

  test("on a rendered thread, another author's comment after the author's own is not theirs", async () => {
    const mixed = renderedThread(
      renderedComment('merek', OTHER),
      renderedComment('scottydelta', CLAIM)
    );

    expect(onThread(mixed)).toBe(false);
    // Naming the author inside someone else's comment starts no entry either.
    expect(
      onThread(renderedThread(renderedComment('scottydelta', `As merek said: ${CLAIM}`)))
    ).toBe(false);
    expect(
      onThread(
        renderedThread(renderedComment('merek', CLAIM), renderedComment('scottydelta', OTHER))
      )
    ).toBe(true);

    const fetched = {
      name: MULTI,
      args: batchArgs({
        tool_slug: 'EXA_MCP_WEB_FETCH_EXA',
        arguments: { urls: ['https://news.ycombinator.com/item?id=44853934'] },
      }),
      result: JSON.stringify({
        data: {
          results: [
            {
              index: 0,
              tool_slug: 'EXA_MCP_WEB_FETCH_EXA',
              response: {
                successful: true,
                data: { data: `URL: https://news.ycombinator.com/item?id=44853934\n\n${mixed}` },
              },
            },
          ],
        },
      }),
    };
    const trace = migrationTrace({ research: [STORY_SEARCH, fetched, DOCS_SEARCH] });

    expect(failed(await firstTurn(trace))).toEqual(['retrieved-comment']);
  });
});

describe('the docs citation is the page the passage came from', () => {
  test('retrieving the migration guide and citing only the Custom Domains page fails', async () => {
    const guidePassage = { ...DOCS_SEARCH, result: payload('cloudflareMigrationGuidePassage') };
    // GOOD_ANSWER_1 links the Custom Domains page, which no tool returned in this journey.
    const trace = migrationTrace({ research: [STORY_SEARCH, guidePassage] });
    const first = await firstTurn(trace);

    expect(failed(first)).toContain('cites-official-docs');
    expect(evidenceOf(first, 'cites-official-docs')).toContain(
      'the supporting passage was retrieved from developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages'
    );
    expect(first.checks.map(each => each.id)).not.toContain('cites-retrieved-page');
  });
});

describe('numeric entities that name no character', () => {
  test('become the replacement character instead of ending the grading', () => {
    expect(plainText('a &#1114112; b &#x110000; c &#xD800; d &#0; e &#65;&#x1F600;')).toBe(
      'a \ufffd b \ufffd c \ufffd d \ufffd e A\u{1F600}'
    );
    const item = { ...merek, text: 'Workers &#1114112; and &#99999999999999999999;' };
    const trace: Trace = {
      events: [
        tool(1, 'c1', 'HACKERNEWS_GET_ITEM', { id: 44854848 }, JSON.stringify({ data: item })),
      ],
    };

    expect(extractEvidence(trace).hnItems.map(found => found.text)).toEqual([
      'Workers \ufffd and \ufffd',
    ]);
  });
});
