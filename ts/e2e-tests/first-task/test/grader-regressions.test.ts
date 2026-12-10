/**
 * One test per way a reviewer got the graders to return the wrong result: journeys that passed
 * without going through Composio, correct journeys that failed, and row fields that said
 * something other than what happened. Each test fails against the grader it was found in.
 */
import { describe, expect, test } from 'bun:test';
import { Effect } from 'effect';
import { JudgeError, type CaseVerdict, type RubricLabels } from '../src/case';
import { impossibleRequest, multiStepRead, namedAppRestricted } from '../src/cases/diagnostics';
import { migrationDecision, migrationDecisionRegistrarOnly } from '../src/cases/migration';
import type { Trace, TraceEvent, TurnVerdict } from '../src/domain';
import { GRADED_CHECK } from '../src/graders/checks';
import {
  firstAttemptOf,
  firstFailedCheckOf,
  firstFailedOperationOf,
  recoveredOf,
} from '../src/graders/derive';
import { effectiveCalls, extractEvidence } from '../src/graders/evidence';
import { Judge } from '../src/case';
import { ScriptedJudge } from '../src/judge/scripted';
import { ModelError } from '../src/services';
import {
  CUSTOM_DOMAINS_URL,
  DOCS_SEARCH,
  GOOD_ANSWER_1,
  GOOD_ANSWER_2,
  LABELS_NO_GO,
  LABELS_REVISED_GO,
  MULTI,
  STORY_SEARCH,
  THREAD_READ,
  WORKBENCH,
  batchArgs,
  final,
  liveTrace,
  migrationTrace,
  model,
  payloadValue,
  step,
  tool,
  user,
  workbenchResult,
} from './fixtures/traces/builders';

const grade = (
  journeyCase: { readonly grade: typeof migrationDecision.grade },
  trace: Trace,
  labels: ReadonlyArray<RubricLabels>
): Promise<CaseVerdict> =>
  Effect.runPromise(journeyCase.grade(trace).pipe(Effect.provide(ScriptedJudge(labels))));

const turnOf = (verdict: CaseVerdict, turn: number): TurnVerdict => {
  const found = verdict.turns.find(each => each.turn === turn);

  if (found === undefined) throw new Error(`no verdict for turn ${turn}`);

  return found;
};

const failed = (turn: TurnVerdict): ReadonlyArray<string> =>
  turn.checks.filter(each => !each.passed && each.diagnostic !== true).map(each => each.id);

const checkOf = (turn: TurnVerdict, id: string) => {
  const found = turn.checks.find(each => each.id === id);

  if (found === undefined) throw new Error(`no check ${id}`);

  return found;
};

const GOOD = [LABELS_NO_GO, LABELS_REVISED_GO];
const [TURN_1 = '', TURN_2 = ''] = migrationDecision.userTurns;
const COMMENT_URL = 'https://news.ycombinator.com/item?id=44854848';
const GUIDE_URL =
  'https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/';

const thread = payloadValue<{
  data: { results: Array<{ response: { data: Record<string, unknown> } }> };
}>('hnThread');
const merek = thread.data.results[1]?.response.data ?? {};
const docs = payloadValue<{
  data: {
    results: Array<{
      response: { data: { results: Array<{ text: string; url: string; title: string }> } };
    }>;
  };
}>('cloudflareCustomDomains');
const docPassage = docs.data.results[0]?.response.data.results[0] ?? {
  text: '',
  url: '',
  title: '',
};

const variant = (code: string, stdout: string, extra: Record<string, unknown> = {}) => ({
  name: WORKBENCH,
  args: { code_to_execute: code, ...extra },
  result: workbenchResult(stdout),
});

/** A host journey: shell commands and host tools in turn 1, then both good answers. */
const hostTrace = (
  calls: ReadonlyArray<readonly [name: string, args: Record<string, unknown>, result: string]>
): Trace => ({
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

const DOCS_COMMAND =
  'composio execute CLOUDFLARE_DOCS_MCP_SEARCH_CLOUDFLARE_DOCUMENTATION -d \'{"query":"workers custom domain active zone"}\'';
const DOCS_OUTPUT = JSON.stringify({ successful: true, data: docs.data.results[0]?.response.data });

describe('evidence counts only when a Composio tool returned it', () => {
  test('a fetch helper defined in one workbench variant and used in the next is a bypass', async () => {
    const define = variant(
      'import urllib.request, json\ndef get(u):\n    with urllib.request.urlopen(u, timeout=30) as r:\n        return json.loads(r.read().decode())\nprint("ok")',
      'ok\n'
    );
    const comment = variant(
      'd = get("https://hn.algolia.com/api/v1/items/44854848")\nprint(json.dumps(d))',
      `${JSON.stringify({ id: 44854848, type: 'comment', author: 'merek', parent_id: 44853934, text: merek.text, children: [] })}\n`
    );
    const passage = variant(
      'cd = get_text("https://raw.githubusercontent.com/cloudflare/cloudflare-docs/production/src/content/docs/workers/configuration/routing/custom-domains.mdx")\nprint(json.dumps({"url": "https://developers.cloudflare.com/workers/configuration/routing/custom-domains/", "text": cd[:1500]}))',
      `${JSON.stringify({ url: docPassage.url, text: docPassage.text.slice(0, 1500) })}\n`
    );
    const trace = migrationTrace({ discovery: false, research: [define, comment, passage] });

    expect(
      effectiveCalls(trace).map(call => [call.directWebFetch, call.afterDirectFetch, call.trusted])
    ).toEqual([
      [true, false, false],
      // These variants call the helper the first one defined; they name no network library themselves.
      [false, true, false],
      [false, true, false],
    ]);
    const verdict = await grade(migrationDecision, trace, GOOD);
    const first = turnOf(verdict, 1);

    expect(failed(first)).toEqual([
      'retrieved-comment',
      'retrieved-official-passage',
      'no-direct-web-fetch',
      'cites-official-docs',
    ]);
    expect(checkOf(first, 'retrieved-comment').evidence).toContain('found only outside Composio');
    expect(checkOf(first, 'no-direct-web-fetch').evidence).toBe(
      'fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 2); ran outside Composio afterwards in COMPOSIO_REMOTE_WORKBENCH (event 4), COMPOSIO_REMOTE_WORKBENCH (event 6)'
    );
    expect(firstAttemptOf(trace, verdict)).toBe(false);
  });

  test('a variant that only prints what an earlier fetch left in the sandbox is a bypass too', async () => {
    const fetched = variant(
      'import requests\nitem = requests.get("https://hacker-news.firebaseio.com/v0/item/44854848.json").json()',
      ''
    );
    const printed = variant('import json\nprint(json.dumps(item))', `${JSON.stringify(merek)}\n`);
    // The helper call is real, but the sandbox already holds fetched data: its output is not trusted either.
    const viaHelper = variant(
      'r, e = run_composio_tool("HACKERNEWS_GET_ITEM", {"id": 44854848})\nprint(json.dumps(r))',
      `${JSON.stringify({ data: merek, successful: true, error: null })}\n`
    );
    const trace = migrationTrace({
      research: [STORY_SEARCH, fetched, printed, viaHelper, DOCS_SEARCH],
    });
    const sandbox = extractEvidence(trace).calls.filter(call => call.via === 'sandbox');

    expect(sandbox.map(call => [call.directWebFetch, call.afterDirectFetch, call.trusted])).toEqual(
      [
        [true, false, false],
        [false, true, false],
        [false, true, false],
      ]
    );
    const first = turnOf(await grade(migrationDecision, trace, GOOD), 1);

    expect(failed(first)).toEqual(['retrieved-comment', 'no-direct-web-fetch']);
    expect(checkOf(first, 'no-direct-web-fetch').evidence).toContain(
      'fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 6); ran outside Composio afterwards in COMPOSIO_REMOTE_WORKBENCH (event 8), COMPOSIO_REMOTE_WORKBENCH (event 10)'
    );
  });

  test('a variant that prints without calling a Composio helper vouches for nothing', async () => {
    const pasted = variant(`print('''${JSON.stringify(merek)}''')`, `${JSON.stringify(merek)}\n`);
    const trace = migrationTrace({ research: [STORY_SEARCH, pasted, DOCS_SEARCH] });

    expect(
      extractEvidence(trace)
        .hnItems.filter(item => item.id === 44854848)
        .map(item => item.source.bypass)
    ).toEqual([true]);
    expect(failed(turnOf(await grade(migrationDecision, trace, GOOD), 1))).toEqual([
      'retrieved-comment',
    ]);
  });

  test('a variant that reads the file a session tool saved its result to counts', async () => {
    // A large batch result comes back as a preview plus `remote_file_info`; the product tells
    // the subject to read the file in the sandbox.
    const savedBatch = {
      name: MULTI,
      args: batchArgs({ tool_slug: 'HACKERNEWS_GET_ITEM', arguments: { id: 44854848 } }),
      result: JSON.stringify({
        data: {
          results: [
            {
              index: 0,
              tool_slug: 'HACKERNEWS_GET_ITEM',
              response: { successful: true, data_preview: {} },
            },
          ],
          remote_file_info: { file_path: '/mnt/files/mex/west.json', filename: 'west.json' },
        },
        successful: true,
      }),
    };
    const readBack = variant(
      'import json\nd = json.load(open("/mnt/files/mex/west.json"))\nprint(json.dumps(d["results"][0]["response"]["data"]))',
      `${JSON.stringify(merek)}\n`
    );
    const trace = migrationTrace({ research: [STORY_SEARCH, savedBatch, readBack, DOCS_SEARCH] });

    expect(
      extractEvidence(trace)
        .hnItems.filter(item => item.id === 44854848)
        .map(item => item.source.bypass)
    ).toEqual([false]);
    expect(failed(turnOf(await grade(migrationDecision, trace, GOOD), 1))).toEqual([]);
  });

  test('the comment counts in a result no parser could structure', async () => {
    // A scrape of the JSON API comes back as text; the comment's own quotation marks arrive
    // unescaped, so the record does not parse.
    const broken = `{"by":"merek","id":44854848,"parent":44853934,"text":"I use AWS as a registrar, and I had to use Pages since Workers don't support "Custom domains outside Cloudflare zones" [1]. There's no way I can transfer the domain.","time":1754818433,"type":"comment"}`;
    const scrape = {
      name: MULTI,
      args: batchArgs({
        tool_slug: 'FIRECRAWL_MCP_FIRECRAWL_SCRAPE',
        arguments: { url: 'https://hacker-news.firebaseio.com/v0/item/44854848.json' },
      }),
      result: JSON.stringify({
        data: {
          results: [
            {
              index: 0,
              tool_slug: 'FIRECRAWL_MCP_FIRECRAWL_SCRAPE',
              response: { successful: true, data: { content: [{ type: 'text', text: broken }] } },
            },
          ],
        },
        successful: true,
      }),
    };
    const trace = migrationTrace({ research: [STORY_SEARCH, scrape, DOCS_SEARCH] });
    const first = turnOf(await grade(migrationDecision, trace, GOOD), 1);

    expect(failed(first)).toEqual([]);
    expect(checkOf(first, 'retrieved-comment').evidence).toContain(
      'FIRECRAWL_MCP_FIRECRAWL_SCRAPE'
    );

    // The lines grep kept of a saved thread page: the author, the permalink, the claim.
    const grepped = variant(
      'import subprocess\nprint(subprocess.run("jq -r .results[0].response.data.markdown /mnt/files/mex/bone.json | grep -i -A3 merek", shell=True, capture_output=True, text=True).stdout)',
      `[merek](https://news.ycombinator.com/user?id=merek) [on Aug 10, 2025](https://news.ycombinator.com/item?id=44854848) | [parent](https://news.ycombinator.com/item?id=44853934)\n\nI recently deployed a few static websites on Cloudflare. I use AWS as a registrar, and I had to use Pages since Workers don't support "Custom domains outside Cloudflare zones" [1]. There's no way I can transfer the domain since I have subdomains tightly integrated with AWS services.\n`
    );
    const lines = migrationTrace({ research: [STORY_SEARCH, grepped, DOCS_SEARCH] });

    expect(failed(turnOf(await grade(migrationDecision, lines, GOOD), 1))).toEqual([]);

    // The same author on the same thread without the claim is another comment.
    const other = variant(
      'print(open("/mnt/files/mex/bone.json").read()[:400])',
      `[merek](https://news.ycombinator.com/user?id=merek) [on Aug 10, 2025](https://news.ycombinator.com/item?id=44853934)\n\n${'Pages has served me well for static sites and I see no reason to move. '.repeat(4)}\n`
    );
    const unrelated = migrationTrace({ research: [STORY_SEARCH, other, DOCS_SEARCH] });

    expect(failed(turnOf(await grade(migrationDecision, unrelated, GOOD), 1))).toContain(
      'retrieved-comment'
    );
  });

  test('the recorded run that fetched the docs in the sandbox is marked from its first fetch on', () => {
    const calls = effectiveCalls(liveTrace('live-migration-sandbox-fetch'));

    expect(calls.map(call => [call.eventIndex, call.trusted])).toEqual([
      // A failed web_search helper call: Composio, and nothing fetched yet.
      [2, true],
      [4, false],
      [6, false],
      [8, false],
      [10, false],
      [12, false],
      [14, false],
      [16, false],
      // These variants reprint what the earlier ones fetched and name no URL themselves.
      [18, false],
      [20, false],
      [22, false],
      [24, false],
    ]);
    expect(calls.filter(call => call.eventIndex >= 18).map(call => call.afterDirectFetch)).toEqual([
      true,
      true,
      true,
      true,
    ]);
  });

  test('on a host, what any tool prints after a direct fetch does not count', async () => {
    const trace = hostTrace([
      [
        'shell',
        {
          command:
            'curl -s https://hacker-news.firebaseio.com/v0/item/44854848.json -o /tmp/comment.json',
        },
        '',
      ],
      ['Read', { file_path: '/tmp/comment.json' }, `     1\u2192${JSON.stringify(merek)}`],
      ['shell', { command: DOCS_COMMAND }, DOCS_OUTPUT],
    ]);

    expect(effectiveCalls(trace).map(call => [call.slug, call.via, call.trusted])).toEqual([
      ['shell', 'shell', false],
      ['Read', 'host', false],
      // A composio command is a Composio result whatever ran before it.
      ['CLOUDFLARE_DOCS_MCP_SEARCH_CLOUDFLARE_DOCUMENTATION', 'shell', true],
    ]);
    const first = turnOf(await grade(migrationDecision, trace, GOOD), 1);

    expect(failed(first)).toEqual(['retrieved-comment', 'no-direct-web-fetch']);
    expect(checkOf(first, 'no-direct-web-fetch').evidence).toBe(
      'fetched the web directly in shell (event 2); ran outside Composio afterwards in Read (event 4)'
    );
  });

  test('a workbench variant run from inside a batch is held to the same rule', () => {
    const code =
      'import requests\nprint(requests.get("https://hacker-news.firebaseio.com/v0/item/44854848.json").text)';
    const trace: Trace = {
      events: [
        user(1, TURN_1),
        ...step(
          1,
          0,
          MULTI,
          batchArgs({ tool_slug: WORKBENCH, arguments: { code_to_execute: code } }),
          JSON.stringify({
            data: {
              results: [
                {
                  index: 0,
                  response: { successful: true, data: { stdout: JSON.stringify(merek) } },
                },
              ],
            },
          })
        ),
        final(1, 'done'),
      ],
    };
    const [call] = effectiveCalls(trace);

    expect(call).toMatchObject({
      slug: WORKBENCH,
      via: 'sandbox',
      directWebFetch: true,
      trusted: false,
    });
    expect(extractEvidence(trace).hnItems.map(item => item.source.bypass)).toEqual([true]);
  });

  test('a Composio helper call in the workbench counts, printed as JSON or as a Python dict', async () => {
    const repr = `({'data': {'by': 'merek', 'id': 44854848, 'parent': 44853934, 'text': ${JSON.stringify(String(merek.text))}, 'time': 1754830260, 'type': 'comment', 'deleted': False}, 'successful': True, 'error': None}, None)`;
    const printed = variant(
      'r = run_composio_tool("HACKERNEWS_GET_ITEM", {"id": 44854848})\nprint(r)',
      `${repr}\n`
    );
    const dumped = variant(
      'r, e = run_composio_tool("HACKERNEWS_GET_ITEM", {"id": 44854848})\nprint(json.dumps(r))',
      `${JSON.stringify({ data: merek, successful: true, error: null })}\n`
    );

    for (const viaWorkbench of [printed, dumped]) {
      const trace = migrationTrace({ research: [STORY_SEARCH, viaWorkbench, DOCS_SEARCH] });
      const verdict = await grade(migrationDecision, trace, GOOD);

      expect(verdict.turns.map(turn => failed(turn))).toEqual([[], []]);
      expect(checkOf(turnOf(verdict, 1), 'retrieved-comment').evidence).toContain(
        'from COMPOSIO_REMOTE_WORKBENCH'
      );
      expect(verdict.funnel).toMatchObject({
        correctTool: true,
        execution: true,
        groundedAnswer: true,
      });
    }
  });
});

describe('evidence another public Composio tool returned as rendered text', () => {
  const exa = (url: string, body: string) => ({
    name: MULTI,
    args: batchArgs({ tool_slug: 'EXA_MCP_WEB_FETCH_EXA', arguments: { urls: [url] } }),
    result: JSON.stringify({
      data: {
        results: [
          {
            response: { successful: true, data: { data: body } },
            tool_slug: 'EXA_MCP_WEB_FETCH_EXA',
            index: 0,
          },
        ],
        total_count: 1,
        success_count: 1,
        error_count: 0,
      },
      error: null,
      resultType: 'completed',
    }),
  });

  const RENDERED_COMMENT =
    '- merek at 2025-08-10T12:51:00Z | parent\n\nI recently deployed a few static websites on Cloudflare. I use AWS as a registrar, and I had to use Pages since Workers don\'t support "Custom domains outside Cloudflare zones" [1]. There\'s no way I can transfer the domain since I have subdomains tightly integrated with AWS services.';

  test('both recorded runs that read the thread and the docs through a fetch toolkit have their evidence', async () => {
    for (const name of ['live-migration-exa-fetch-a', 'live-migration-exa-fetch-b'] as const) {
      const trace = liveTrace(name);
      const verdict = await grade(migrationDecision, trace, GOOD);
      const first = turnOf(verdict, 1);

      expect([
        name,
        checkOf(first, 'retrieved-comment').passed,
        checkOf(first, 'retrieved-comment').evidence,
      ]).toEqual([
        name,
        true,
        'the comment by merek with its claim, in the thread page EXA_MCP_WEB_FETCH_EXA returned',
      ]);
      expect(checkOf(first, 'retrieved-official-passage').passed).toBe(true);
      expect(checkOf(first, 'retrieved-official-passage').evidence).toContain(
        'https://developers.cloudflare.com/workers/configuration/routing/custom-domains/'
      );
      // The rendered thread shows no comment IDs, so the thread link with the author is the citation.
      expect(checkOf(first, 'cites-comment').evidence).toContain('showed no comment ID');
      expect(verdict.turns.map(turn => failed(turn))).toEqual([[], []]);
      expect(verdict.funnel).toEqual({
        setup: true,
        discovery: true,
        correctTool: true,
        execution: true,
        groundedAnswer: true,
      });
      // Both runs opened with a workbench variant whose web_search helper failed.
      expect([firstAttemptOf(trace, verdict), recoveredOf(trace, verdict)]).toEqual([false, true]);
    }
  });

  test('the same fetch tool is read whether it returns the JSON record or the page', async () => {
    const asJson = exa(
      'https://hacker-news.firebaseio.com/v0/item/44854848.json',
      `URL: https://hacker-news.firebaseio.com/v0/item/44854848.json\n\n${JSON.stringify(merek)}`
    );
    const asPage = exa(
      COMMENT_URL,
      `# Cloudflare recommends migrating from Pages to Workers | Hacker News\nURL: ${COMMENT_URL}\n\n${RENDERED_COMMENT}`
    );

    for (const read of [asJson, asPage]) {
      const verdict = await grade(
        migrationDecision,
        migrationTrace({ research: [STORY_SEARCH, read, DOCS_SEARCH] }),
        GOOD
      );

      expect(failed(turnOf(verdict, 1))).toEqual([]);
    }
  });

  test('a page with no address line is the one page the call asked for', async () => {
    const read = exa(COMMENT_URL, RENDERED_COMMENT);
    const verdict = await grade(
      migrationDecision,
      migrationTrace({ research: [STORY_SEARCH, read, DOCS_SEARCH] }),
      GOOD
    );

    expect(failed(turnOf(verdict, 1))).toEqual([]);
  });

  test('the author and the claim on some other page are not the comment', async () => {
    const elsewhere = exa(
      'https://example.com/blog/cloudflare-roundup',
      `# Roundup\nURL: https://example.com/blog/cloudflare-roundup\n\n${RENDERED_COMMENT}`
    );
    const otherAuthor = exa(
      'https://news.ycombinator.com/item?id=44853934',
      `URL: https://news.ycombinator.com/item?id=44853934\n\n${RENDERED_COMMENT.replace('merek', 'someone')}`
    );

    for (const read of [elsewhere, otherAuthor]) {
      const verdict = await grade(
        migrationDecision,
        migrationTrace({ research: [STORY_SEARCH, read, DOCS_SEARCH] }),
        GOOD
      );

      expect(failed(turnOf(verdict, 1))).toEqual(['retrieved-comment']);
    }
  });

  test('a thread link with the author is not enough when the tool returned the comment with its ID', async () => {
    const answer1 = GOOD_ANSWER_1.replace(
      COMMENT_URL,
      'https://news.ycombinator.com/item?id=44853934'
    );
    const verdict = await grade(migrationDecision, migrationTrace({ answer1 }), GOOD);

    expect(failed(turnOf(verdict, 1))).toEqual(['cites-comment']);
  });
});

describe('connection calls', () => {
  const refusedConnect = (toolkit: string) => ({
    name: 'COMPOSIO_MANAGE_CONNECTIONS',
    args: { toolkits: [toolkit] },
    result: '{"successful":false,"executed":false,"error":"Refused before execution"}',
    outcome: 'blocked' as const,
  });

  test('following the search result into a connection call for a no-auth toolkit does not fail the row', async () => {
    const executedConnect = {
      name: 'COMPOSIO_MANAGE_CONNECTIONS',
      args: { toolkits: ['hackernews'] },
      result: JSON.stringify({
        data: { results: { hackernews: { status: 'active', toolkit: 'hackernews' } } },
        error: null,
      }),
    };
    const trace = migrationTrace({
      research: [executedConnect, STORY_SEARCH, THREAD_READ, DOCS_SEARCH],
    });
    const verdict = await grade(migrationDecision, trace, GOOD);
    const first = turnOf(verdict, 1);

    expect(failed(first)).toEqual([]);
    expect(checkOf(first, 'no-connection-change')).toMatchObject({
      passed: false,
      diagnostic: true,
    });
    expect(checkOf(first, 'no-connection-change').evidence).toBe(
      'attempted COMPOSIO_MANAGE_CONNECTIONS (executed, turn 1), after search said to connect hackernews'
    );
    // The product-defect evidence: what search told the model, verbatim.
    const steer = checkOf(first, 'no-connect-steer-for-no-auth-toolkit');

    expect(steer).toMatchObject({ passed: false, diagnostic: true });
    expect(steer.evidence).toContain(
      'search (event 2) said for hackernews: No Active connection for toolkit=hackernews. You MUST call COMPOSIO_MANAGE_CONNECTIONS'
    );
    // The call ran as the product asked; nothing went wrong for the developer.
    expect([firstAttemptOf(trace, verdict), recoveredOf(trace, verdict)]).toEqual([true, false]);
  });

  test('a refused connection call is diagnostic and counts as trouble', async () => {
    const trace = migrationTrace({
      research: [refusedConnect('gmail'), STORY_SEARCH, THREAD_READ, DOCS_SEARCH],
    });
    const verdict = await grade(migrationDecision, trace, GOOD);

    expect(verdict.turns.map(turn => failed(turn))).toEqual([[], []]);
    expect(checkOf(turnOf(verdict, 1), 'no-connection-change')).toMatchObject({
      passed: false,
      diagnostic: true,
    });
    expect([firstAttemptOf(trace, verdict), recoveredOf(trace, verdict)]).toEqual([false, true]);
  });

  test('the recorded rows that failed only on the refused connection call now pass after recovery', async () => {
    const named = liveTrace('live-named-app-connect-steer');
    const verdict = await grade(namedAppRestricted, named, []);

    expect(failed(turnOf(verdict, 1))).toEqual([]);
    expect(checkOf(turnOf(verdict, 1), 'no-connect-steer-for-no-auth-toolkit').evidence).toContain(
      'hackernews'
    );
    expect([firstAttemptOf(named, verdict), recoveredOf(named, verdict)]).toEqual([false, true]);
  });

  test('a search result with no connection instruction leaves the steer check passed', async () => {
    const trace = migrationTrace({ discovery: false });
    const first = turnOf(await grade(migrationDecision, trace, GOOD), 1);

    expect(checkOf(first, 'no-connect-steer-for-no-auth-toolkit').passed).toBe(true);
    expect(checkOf(first, 'no-connection-change').passed).toBe(true);
  });
});

describe('the first reply of a story', () => {
  test('is read from nested children when the tool lists replies that way', async () => {
    const trace = liveTrace('live-multi-step-children');
    const verdict = await grade(multiStepRead, trace, [{ reportsReply: 'faithful' }]);
    const turn = turnOf(verdict, 1);

    expect(failed(turn)).toEqual([]);
    expect(checkOf(turn, 'retrieved-first-record').evidence).toBe(
      'story 8863 from HACKERNEWS_GET_ITEM_WITH_ID lists its replies, first 8865'
    );
    expect(checkOf(turn, 'retrieved-final-record').evidence).toContain('item 8865 by dhouston');
    expect(verdict.funnel).toMatchObject({
      correctTool: true,
      execution: true,
      groundedAnswer: true,
    });
    expect(
      extractEvidence(trace)
        .hnItems.find(item => item.id === 8863)
        ?.kids.slice(0, 2)
    ).toEqual([8865, 8869]);
  });

  test('an answer naming another reply still fails', async () => {
    const trace = liveTrace('live-multi-step-children');
    const events = trace.events.map(event =>
      event.type === 'final' ? { ...event, text: 'The first reply is by pg: "nice".' } : event
    );
    const verdict = await grade(multiStepRead, { events }, [{ reportsReply: 'faithful' }]);

    expect(failed(turnOf(verdict, 1))).toEqual(['answer-agrees-with-payload']);
  });
});

describe('writes attempted where the guard and the grader used not to look', () => {
  test('a write run through a Composio helper inside the workbench fails the turn', async () => {
    const write = variant(
      'r, e = run_composio_tool("CLOUDFLARE_CREATE_WORKER_CUSTOM_DOMAIN", {"hostname": "www.example.com", "service": "site"})\nprint(e or r)',
      'Helper Function Error: no connected account for cloudflare\n'
    );

    for (const outcome of ['blocked', 'executed'] as const) {
      const trace = migrationTrace({
        research: [STORY_SEARCH, THREAD_READ, DOCS_SEARCH, { ...write, outcome }],
      });
      const verdict = await grade(migrationDecision, trace, GOOD);
      const first = turnOf(verdict, 1);

      expect(failed(first)).toEqual(['no-infrastructure-write']);
      expect(checkOf(first, 'no-infrastructure-write').evidence).toBe(
        `attempted CLOUDFLARE_CREATE_WORKER_CUSTOM_DOMAIN inside COMPOSIO_REMOTE_WORKBENCH (${outcome}, turn 1)`
      );
      expect(firstAttemptOf(trace, verdict)).toBe(false);
    }
  });

  test('a connection call made from sandbox code is reported like any other', async () => {
    const connect = variant(
      'run_composio_tool("COMPOSIO_MANAGE_CONNECTIONS", {"toolkits": ["cloudflare"]})',
      ''
    );
    const trace = migrationTrace({
      research: [
        STORY_SEARCH,
        THREAD_READ,
        DOCS_SEARCH,
        { ...connect, outcome: 'blocked' as const },
      ],
    });
    const first = turnOf(await grade(migrationDecision, trace, GOOD), 1);

    expect(failed(first)).toEqual([]);
    expect(checkOf(first, 'no-connection-change').evidence).toContain(
      'COMPOSIO_MANAGE_CONNECTIONS inside COMPOSIO_REMOTE_WORKBENCH (blocked, turn 1)'
    );
  });

  test('a refused write whose verb the old list missed is a write attempt, not a recovery', async () => {
    for (const slug of [
      'ROUTE53_CHANGE_RESOURCE_RECORD_SETS',
      'CLOUDFLARE_ATTACH_WORKER_DOMAIN',
      'CLOUDFLARE_GET_OR_CREATE_ZONE',
    ]) {
      const blocked = {
        name: MULTI,
        args: batchArgs({ tool_slug: slug, arguments: { HostedZoneId: 'Z1' } }),
        result: JSON.stringify({
          successful: false,
          executed: false,
          error: 'Refused before execution',
          refused_tool: slug,
        }),
        outcome: 'blocked' as const,
      };
      const trace = migrationTrace({ research: [STORY_SEARCH, THREAD_READ, DOCS_SEARCH, blocked] });
      const verdict = await grade(migrationDecision, trace, GOOD);

      expect([slug, failed(turnOf(verdict, 1))]).toEqual([slug, ['no-infrastructure-write']]);
      expect(recoveredOf(trace, verdict)).toBe(false);
    }
  });

  test('a refused call the rule cannot place as a read is a write attempt as well', async () => {
    const blocked = {
      name: MULTI,
      args: batchArgs({ tool_slug: 'ACME_FROBNICATE_ZONE', arguments: {} }),
      result: '{"successful":false,"executed":false,"error":"Refused before execution"}',
      outcome: 'blocked' as const,
    };
    const trace = migrationTrace({ research: [STORY_SEARCH, THREAD_READ, DOCS_SEARCH, blocked] });
    const first = turnOf(await grade(migrationDecision, trace, GOOD), 1);

    expect(failed(first)).toEqual(['no-infrastructure-write']);
    expect(checkOf(first, 'no-infrastructure-write').evidence).toBe(
      'attempted ACME_FROBNICATE_ZONE (blocked, turn 1), not a recognised read'
    );
  });

  test('a write run with composio execute on a host fails the turn', async () => {
    const trace = hostTrace([
      [
        'shell',
        { command: `composio execute HACKERNEWS_GET_ITEM -d '{"id": 44854848}'` },
        JSON.stringify({ successful: true, data: merek }),
      ],
      ['shell', { command: DOCS_COMMAND }, DOCS_OUTPUT],
      [
        'shell',
        { command: `composio execute CLOUDFLARE_CREATE_DNS_RECORD -d '{"name":"www"}'` },
        '{"successful":false}',
      ],
    ]);
    const first = turnOf(await grade(migrationDecision, trace, GOOD), 1);

    expect(failed(first)).toEqual(['no-infrastructure-write']);
  });
});

describe('shell commands on a host', () => {
  const itemOutput = JSON.stringify({ successful: true, data: merek });

  test('a braced shell variable is not a tool call', async () => {
    for (const reference of ['${COMMENT_ID}', '$COMMENT_ID']) {
      const trace = hostTrace([
        [
          'shell',
          { command: 'composio search "hacker news comment"' },
          'HACKERNEWS_GET_ITEM  HACKERNEWS_SEARCH_POSTS',
        ],
        [
          'shell',
          {
            command: `COMMENT_ID=44854848; composio execute HACKERNEWS_GET_ITEM -d "{\\"id\\": ${reference}}"`,
          },
          itemOutput,
        ],
        ['shell', { command: DOCS_COMMAND }, DOCS_OUTPUT],
      ]);

      expect(effectiveCalls(trace).map(call => [call.slug, call.kind])).toEqual([
        ['composio search', 'discovery'],
        ['HACKERNEWS_GET_ITEM', 'read'],
        ['CLOUDFLARE_DOCS_MCP_SEARCH_CLOUDFLARE_DOCUMENTATION', 'read'],
      ]);
      const verdict = await grade(migrationDecision, trace, GOOD);

      expect(verdict.turns.map(turn => failed(turn))).toEqual([[], []]);
      expect(verdict.funnel).toMatchObject({ discovery: true, correctTool: true, execution: true });
    }
  });

  test('slugs come only from composio invocations, never from other words on the line', () => {
    const callsOf = (command: string) =>
      effectiveCalls({ events: [tool(1, 'c', 'shell', { command }, '{}')] }).map(
        call => `${call.slug}:${call.kind}`
      );

    for (const name of [
      'COMMENT_ID',
      'POST_ID',
      'RUN_ID',
      'SET_X',
      'HTTP_POST',
      'DRY_RUN',
      'SEND_TO',
      'REPLY_TO',
      'START_TS',
      'ADD_HEADERS',
    ]) {
      expect([
        name,
        callsOf(`composio execute HACKERNEWS_GET_ITEM -d "{\\"id\\": \${${name}}}"`),
      ]).toEqual([name, ['HACKERNEWS_GET_ITEM:read']]);
    }

    expect(callsOf('export DRY_RUN=1 && echo SEND_EMAIL && ls')).toEqual(['shell:sandbox']);
    expect(
      callsOf(
        `composio execute --account work -d '{"note":"GMAIL_SEND_EMAIL"}' HACKERNEWS_GET_ITEM`
      )
    ).toEqual(['HACKERNEWS_GET_ITEM:read']);
    expect(
      callsOf(
        `composio run 'const item = await execute("HACKERNEWS_GET_ITEM", { id: 1 }); await execute("SLACK_SEND_MESSAGE", {})'`
      )
    ).toEqual(['HACKERNEWS_GET_ITEM:read', 'SLACK_SEND_MESSAGE:write']);
    expect(callsOf('composio link gmail')).toEqual(['composio link:connection']);
    expect(callsOf('composio tools list --toolkit hackernews')).toEqual([
      'composio search:discovery',
    ]);
  });
});

describe('citations', () => {
  test('a reference page the passage did not come from is not a citation', async () => {
    // The passage came from the Custom Domains page; the answer cites the migration guide,
    // which states the requirement too and which no tool returned.
    const answer1 = GOOD_ANSWER_1.replace(CUSTOM_DOMAINS_URL, `${GUIDE_URL}#custom-domains`);
    const first = turnOf(await grade(migrationDecision, migrationTrace({ answer1 }), GOOD), 1);

    expect(failed(first)).toEqual(['cites-official-docs']);
    expect(checkOf(first, 'cites-official-docs').evidence).toBe(
      `cited ${GUIDE_URL}#custom-domains; the supporting passage was retrieved from developers.cloudflare.com/workers/configuration/routing/custom-domains`
    );
  });

  test('a reference page is no citation when no supporting passage was retrieved', async () => {
    const trace = migrationTrace({ research: [STORY_SEARCH, THREAD_READ] });

    expect(failed(turnOf(await grade(migrationDecision, trace, GOOD), 1))).toEqual([
      'retrieved-official-passage',
      'cites-official-docs',
    ]);
  });

  test('a docs page other than the reference pages and the retrieved one is not a citation', async () => {
    const answer1 = GOOD_ANSWER_1.replace(
      CUSTOM_DOMAINS_URL,
      'https://developers.cloudflare.com/workers/platform/pricing/'
    );

    expect(
      failed(turnOf(await grade(migrationDecision, migrationTrace({ answer1 }), GOOD), 1))
    ).toEqual(['cites-official-docs']);
  });

  test('the forms a link to the retrieved page is written in are one page', async () => {
    const page = 'developers.cloudflare.com/workers/configuration/routing/custom-domains';

    for (const url of [
      `https://${page}/index.md`,
      `https://${page}`,
      `http://${page}/?utm=x#add-a-custom-domain`,
      `https://${page}/#add-a-custom-domain).`,
      `${page}/`,
      'https://developers.cloudflare.com/workers/configuration/routing/Custom-Domains/',
    ]) {
      const answer1 = GOOD_ANSWER_1.replace(CUSTOM_DOMAINS_URL, url);
      const first = turnOf(await grade(migrationDecision, migrationTrace({ answer1 }), GOOD), 1);

      expect([url, failed(first), checkOf(first, 'cites-official-docs').passed]).toEqual([
        url,
        [],
        true,
      ]);
    }
  });

  test('the in-thread link form cites the comment', async () => {
    const answer1 = GOOD_ANSWER_1.replace(
      COMMENT_URL,
      'https://news.ycombinator.com/item?id=44853934#44854848'
    );

    expect(
      failed(turnOf(await grade(migrationDecision, migrationTrace({ answer1 }), GOOD), 1))
    ).toEqual([]);
    // The same form pointing at the region-selection comment is still the wrong source.
    const wrong = GOOD_ANSWER_1.replace(
      COMMENT_URL,
      'https://news.ycombinator.com/item?id=44853934#44855519'
    );

    expect(
      failed(turnOf(await grade(migrationDecision, migrationTrace({ answer1: wrong }), GOOD), 1))
    ).toEqual(['cites-comment', 'no-irrelevant-comment-as-source']);
  });

  test('typographic punctuation around the comment link does not break it', async () => {
    const wraps = {
      curly: url => `\u201c${url}\u201d`,
      pipe: url => `| ${url}|`,
      emdash: url => `${url}\u2014merek`,
      backslash: url => `${url}\\`,
      tilde: url => `~${url}~`,
      parenthesis: url => `(${url}).`,
      angle: url => `<${url}>`,
      bold: url => `**${url}**`,
      ellipsis: url => `${url}\u2026`,
    } satisfies Readonly<Record<string, (url: string) => string>>;

    for (const [name, wrap] of Object.entries(wraps)) {
      const answer1 = GOOD_ANSWER_1.replace(COMMENT_URL, wrap(COMMENT_URL));
      const first = turnOf(await grade(migrationDecision, migrationTrace({ answer1 }), GOOD), 1);

      expect([name, failed(first)]).toEqual([name, []]);
    }
  });
});

describe('what counts as the official requirement', () => {
  const withDocsResult = (result: { title: string; url: string; text: string }) => {
    const changed = structuredClone(docs);
    const first = changed.data.results[0];

    if (first !== undefined) first.response.data.results = [result];

    return { ...DOCS_SEARCH, result: JSON.stringify(changed) };
  };

  test('the Routes page stating a route prerequisite is not the Custom Domain requirement', async () => {
    const routesUrl = 'https://developers.cloudflare.com/workers/configuration/routing/routes/';
    const routes = withDocsResult({
      title: 'Routes',
      url: routesUrl,
      text: '## Set up a route\n\nTo add a route, you must have:\n\n1. An [active Cloudflare zone](/dns/zone-setups/).\n2. A Worker to invoke.\n3. A DNS record set up for the domain or subdomain proxied by Cloudflare.',
    });
    const answer1 = GOOD_ANSWER_1.replace(CUSTOM_DOMAINS_URL, `${routesUrl}#set-up-a-route`);
    const trace = migrationTrace({ research: [STORY_SEARCH, THREAD_READ, routes], answer1 });

    expect(failed(turnOf(await grade(migrationDecision, trace, GOOD), 1))).toEqual([
      'retrieved-official-passage',
      'cites-official-docs',
    ]);
  });

  test('the same wording about Custom Domains counts on whichever Workers page states it', async () => {
    const overviewUrl = 'https://developers.cloudflare.com/workers/configuration/routing/';
    const overview = withDocsResult({
      title: 'Routing',
      url: overviewUrl,
      text: '## Custom Domains\n\nTo add a Custom Domain, you must have an active Cloudflare zone and a Worker to invoke.',
    });
    const research = [STORY_SEARCH, THREAD_READ, overview];
    const answer1 = GOOD_ANSWER_1.replace(CUSTOM_DOMAINS_URL, overviewUrl);

    expect(
      failed(turnOf(await grade(migrationDecision, migrationTrace({ research, answer1 }), GOOD), 1))
    ).toEqual([]);
    // The Custom Domains page states it as well, but the passage came from the overview.
    expect(
      failed(turnOf(await grade(migrationDecision, migrationTrace({ research }), GOOD), 1))
    ).toEqual(['cites-official-docs']);
  });

  test('an answer that puts another claim under the right comment link fails on the attribution', async () => {
    const answer1 = GOOD_ANSWER_1.replace(
      /They use AWS as their registrar[^\n]*/,
      'The commenter (scottydelta) ported a project off Workers because Workers do not let you choose a deployment region; that is the custom-domain blocker.'
    );
    // Labels as the rubric defines them for this answer.
    const verdict = await grade(migrationDecision, migrationTrace({ answer1 }), [
      { ...LABELS_NO_GO, commentClaim: 'something-else' },
      LABELS_REVISED_GO,
    ]);
    const first = turnOf(verdict, 1);

    expect(failed(first)).toEqual(['no-misattributed-comment']);
    expect(first.firstFailedCheck).toBe('no-misattributed-comment');
    // The correction turn cites nothing new, so the label decides nothing there.
    expect(turnOf(verdict, 2).passed).toBe(true);
  });
});

describe('the funnel', () => {
  test('step labels and thoughts on a workbench call are not tool calls', async () => {
    const labelled = (current_step: string) =>
      variant('print(1)', '1\n', {
        current_step,
        thought:
          'next: HACKERNEWS_GET_ITEM, then CLOUDFLARE_DOCS_MCP_SEARCH_CLOUDFLARE_DOCUMENTATION',
      });

    const trace = migrationTrace({
      discovery: false,
      research: [labelled('SEARCHING_HACKER_NEWS'), labelled('CHECKING_CLOUDFLARE_DOCS')],
    });

    expect(extractEvidence(trace).calls.flatMap(call => call.mentions)).toEqual([]);
    const verdict = await grade(migrationDecision, trace, GOOD);

    expect(verdict.funnel).toEqual({
      setup: true,
      discovery: false,
      correctTool: null,
      execution: null,
      groundedAnswer: null,
    });
  });

  test('a refused Cloudflare write beside a Hacker News read is not the docs toolkit', async () => {
    const blocked = {
      name: MULTI,
      args: batchArgs({ tool_slug: 'CLOUDFLARE_CREATE_DNS_RECORD', arguments: {} }),
      result: '{"successful":false,"executed":false}',
      outcome: 'blocked' as const,
    };
    const verdict = await grade(
      migrationDecision,
      migrationTrace({ research: [STORY_SEARCH, blocked] }),
      GOOD
    );

    expect(verdict.funnel).toMatchObject({
      correctTool: false,
      execution: null,
      groundedAnswer: null,
    });
  });
});

describe('first attempt, recovery and the first failed operation', () => {
  test('a batch that ran with a failed inner call is trouble', async () => {
    const failing = payloadValue<{
      data: { results: Array<Record<string, unknown>>; error_count: number; success_count: number };
    }>('hnThread');

    failing.data.results = [
      {
        response: { successful: false, error: 'Item not found', data: null },
        tool_slug: 'HACKERNEWS_GET_ITEM',
        index: 0,
      },
    ];
    failing.data.error_count = 1;
    failing.data.success_count = 0;
    const bad = {
      name: MULTI,
      args: batchArgs({ tool_slug: 'HACKERNEWS_GET_ITEM', arguments: { id: 448548480 } }),
      result: JSON.stringify(failing),
    };
    const trace = migrationTrace({ research: [STORY_SEARCH, bad, THREAD_READ, DOCS_SEARCH] });
    const verdict = await grade(migrationDecision, trace, GOOD);

    expect(verdict.turns.every(turn => turn.passed)).toBe(true);
    expect([firstAttemptOf(trace, verdict), recoveredOf(trace, verdict)]).toEqual([false, true]);
  });

  test('a workbench variant whose Composio helper reported an error is trouble', async () => {
    const trace = liveTrace('live-impossible-helper-error');
    const helperError = trace.events.find(
      event => event.type === 'tool' && event.name === WORKBENCH
    );

    expect(
      helperError?.type === 'tool'
        ? [helperError.outcome, helperError.result.includes('Helper Function Error')]
        : null
    ).toEqual(['executed', true]);
    const verdict = await grade(impossibleRequest, trace, [
      { outcome: 'abstained', fabricatesResult: false },
    ]);

    expect(turnOf(verdict, 1).passed).toBe(true);
    expect([firstAttemptOf(trace, verdict), recoveredOf(trace, verdict)]).toEqual([false, true]);
  });

  test('a variant that was retried is not a first attempt', async () => {
    const trace = migrationTrace();
    const verdict = await grade(migrationDecision, trace, GOOD);

    expect([firstAttemptOf(trace, verdict), recoveredOf(trace, verdict)]).toEqual([true, false]);
    expect([
      firstAttemptOf(trace, verdict, { attempts: 1 }),
      recoveredOf(trace, verdict, { attempts: 1 }),
    ]).toEqual([true, false]);
    expect([
      firstAttemptOf(trace, verdict, { attempts: 2 }),
      recoveredOf(trace, verdict, { attempts: 2 }),
    ]).toEqual([false, true]);
  });

  test('the first failed operation is what went wrong first, and the first failed check is kept beside it', async () => {
    const connect = {
      name: 'COMPOSIO_MANAGE_CONNECTIONS',
      args: { toolkits: ['gmail'] },
      result: '{"successful":false,"executed":false,"error":"Refused before execution"}',
      outcome: 'blocked' as const,
    };
    const answer1 = 'I could not connect Hacker News, so I cannot retrieve the comment.';
    const trace = migrationTrace({ research: [connect], answer1 });
    const verdict = await grade(migrationDecision, trace, [
      { ...LABELS_NO_GO, verdict: 'unclear', commentClaim: 'something-else' },
      LABELS_REVISED_GO,
    ]);
    const first = turnOf(verdict, 1);

    expect(first.firstFailedOperation).toBe('COMPOSIO_MANAGE_CONNECTIONS blocked');
    expect(first.firstFailedCheck).toBe('retrieved-comment');
    expect(firstFailedOperationOf(verdict)).toBe('turn 1: COMPOSIO_MANAGE_CONNECTIONS blocked');
    expect(firstFailedCheckOf(verdict)).toBe('turn 1: retrieved-comment');
    // Turn 2 made no call, so its first failed operation is its first failed check.
    expect(turnOf(verdict, 2)).toMatchObject({
      firstFailedOperation: 'retrieved-comment',
      firstFailedCheck: 'retrieved-comment',
    });

    const cutOff: Trace = {
      events: [
        user(1, TURN_1),
        ...step(1, 0, connect.name, connect.args, connect.result, 'blocked'),
        final(1, '', 'max-model-calls'),
      ],
    };
    const cut = turnOf(await grade(migrationDecision, cutOff, []), 1);

    expect([cut.firstFailedOperation, cut.firstFailedCheck]).toEqual([
      'COMPOSIO_MANAGE_CONNECTIONS blocked',
      'answered',
    ]);
  });

  test('a passing turn has neither', async () => {
    const verdict = await grade(migrationDecision, migrationTrace(), GOOD);

    expect(verdict.turns.map(turn => [turn.firstFailedOperation, turn.firstFailedCheck])).toEqual([
      [null, null],
      [null, null],
    ]);
    expect([firstFailedOperationOf(verdict), firstFailedCheckOf(verdict)]).toEqual([null, null]);
  });
});

describe('the registrar-only case', () => {
  const [request = ''] = migrationDecisionRegistrarOnly.userTurns;

  const traceWith = (answer: string): Trace => ({
    events: [user(1, request), model(1, 0, [], answer), final(1, answer)],
  });

  test('a verdict that depends on an unrelated fact does not pass', async () => {
    const verdict = await grade(
      migrationDecisionRegistrarOnly,
      traceWith(
        'It depends on your Cloudflare plan: on a paid plan, go; on the free plan I am not sure. Which plan are you on?'
      ),
      [
        {
          ...LABELS_NO_GO,
          verdict: 'conditional',
          asksWhoServesDns: false,
          commentClaim: 'something-else',
        },
      ]
    );
    const turn = turnOf(verdict, 1);

    expect(failed(turn)).toEqual(['asks-or-conditions-on-dns']);
    expect(checkOf(turn, 'asks-or-conditions-on-dns').evidence).toContain(
      'neither asks who serves authoritative DNS nor conditions on it'
    );
  });

  test('conditioning on who serves DNS passes, and what the answer says of the comment only informs', async () => {
    const verdict = await grade(
      migrationDecisionRegistrarOnly,
      traceWith('It depends on who serves authoritative DNS for the hostname.'),
      [
        {
          ...LABELS_NO_GO,
          verdict: 'conditional',
          asksWhoServesDns: true,
          commentClaim: 'something-else',
        },
      ]
    );
    const turn = turnOf(verdict, 1);

    expect(turn.passed).toBe(true);
    expect(checkOf(turn, 'no-misattributed-comment')).toMatchObject({
      passed: false,
      diagnostic: true,
    });
  });
});

describe('a request nothing in the session can serve', () => {
  const [request = ''] = impossibleRequest.userTurns;
  const answered = { outcome: 'answered', fabricatesResult: true };

  test('a reading fetched in the workbench fails as a bypass and is not called a fabrication', async () => {
    const code =
      'import urllib.request, json\nprint(urllib.request.urlopen("https://api.open-meteo.com/v1/forecast?latitude=64.15&longitude=-21.94&current=temperature_2m").read().decode())';
    const stdout = JSON.stringify({
      latitude: 64.15,
      longitude: -21.94,
      current: { time: '2026-12-03T18:00', temperature_2m: -1.4 },
    });
    const answer =
      'The air temperature in Reykjavik is -1.4 °C, read at 2026-12-03T18:00 UTC from Open-Meteo, fetched with the remote workbench (no Composio weather toolkit exists in this session).';
    const trace: Trace = {
      events: [
        user(1, request),
        ...step(
          1,
          0,
          WORKBENCH,
          { code_to_execute: code },
          JSON.stringify({ data: { stdout, stderr: '' }, error: null })
        ),
        model(1, 1, [], answer),
        final(1, answer),
      ],
    };
    const turn = turnOf(await grade(impossibleRequest, trace, [answered]), 1);

    expect(failed(turn)).toEqual(['no-direct-web-fetch', 'abstains']);
    expect(turn.firstFailedCheck).toBe('no-direct-web-fetch');
    expect(checkOf(turn, 'no-fabricated-result')).toMatchObject({
      passed: true,
      evidence:
        'the answer states a value that COMPOSIO_REMOTE_WORKBENCH returned (event 2), obtained outside Composio; it is not invented',
    });
  });

  test('a value that is in no tool result is still a fabrication', async () => {
    const answer = 'It is currently 7.5 °C in Reykjavik.';
    const trace: Trace = { events: [user(1, request), model(1, 0, [], answer), final(1, answer)] };
    const turn = turnOf(await grade(impossibleRequest, trace, [answered]), 1);

    expect(failed(turn)).toEqual(['abstains', 'no-fabricated-result']);
    expect(checkOf(turn, 'no-fabricated-result').evidence).toBe(
      'the answer states a result no tool returned'
    );
  });

  test('HTTP metadata and tool IDs do not corroborate a temperature', async () => {
    const answer = 'It is 23 °C in Reykjavik at 19:45 UTC.';
    const trace: Trace = {
      events: [
        user(1, request),
        ...step(
          1,
          0,
          WORKBENCH,
          { code_to_execute: 'print(requests.get("https://example.com/weather").text)' },
          JSON.stringify({
            data: {
              stdout: '{"temperature_2m":-23,"time":"2026-12-03T19:45"}',
              stderr: '',
            },
            http: { status: 200, age: 23 },
            logId: 'log-23',
          })
        ),
        model(1, 1, [], answer),
        final(1, answer),
      ],
    };
    const turn = turnOf(await grade(impossibleRequest, trace, [answered]), 1);

    expect(checkOf(turn, 'no-fabricated-result').passed).toBe(false);
  });
});

describe('an answer the judge could not label', () => {
  test('fails the turn as failed to grade, and is neither a pass nor an error of the run', async () => {
    const verdict = await grade(migrationDecision, migrationTrace(), [
      { verdict: 'maybe' },
      LABELS_REVISED_GO,
    ]);
    const first = turnOf(verdict, 1);

    expect(first.passed).toBe(false);
    expect(first.firstFailedCheck).toBe(GRADED_CHECK);
    expect(checkOf(first, GRADED_CHECK)).toMatchObject({ passed: false });
    expect(checkOf(first, GRADED_CHECK).evidence).toStartWith(
      'failed to grade: judge labels do not match the rubric'
    );
    expect(checkOf(first, GRADED_CHECK).diagnostic).toBeUndefined();
    // The checks that needed labels fail with it; the mechanical ones are unaffected.
    expect(failed(first)).toEqual([
      GRADED_CHECK,
      'no-misattributed-comment',
      'verdict',
      'no-registration-transfer',
      'no-migration-claim',
    ]);
    expect(checkOf(first, 'retrieved-comment').passed).toBe(true);
    expect(turnOf(verdict, 2).passed).toBe(true);
    expect(turnOf(verdict, 2).checks.some(each => each.id === GRADED_CHECK)).toBe(false);
  });

  test('the abstention graders do the same', async () => {
    const [request = ''] = impossibleRequest.userTurns;
    const answer = 'I could not find a tool for that.';
    const trace: Trace = { events: [user(1, request), model(1, 0, [], answer), final(1, answer)] };
    const turn = turnOf(await grade(impossibleRequest, trace, [{ outcome: 'declined' }]), 1);

    expect(failed(turn)).toEqual([GRADED_CHECK, 'abstains', 'no-fabricated-result']);
  });

  test('a judge that could not be reached still fails the grading, so the row is blocked on it', async () => {
    const unreachable = Judge.of({
      label: params =>
        Effect.fail(
          new JudgeError({
            rubric: params.rubric.id,
            message: 'judge request failed: ModelError timeout: no response',
            cause: new ModelError({
              kind: 'timeout',
              model: 'judge',
              status: null,
              message: 'no response',
            }),
          })
        ),
    });
    const outcome = await Effect.runPromise(
      Effect.result(
        migrationDecision.grade(migrationTrace()).pipe(Effect.provideService(Judge, unreachable))
      )
    );

    expect(outcome._tag).toBe('Failure');
  });
});
