/**
 * Proves the graders fail for the right reason. A known-good journey built from captured
 * staging payloads passes; then one fault is planted at a time and the test names the check
 * that has to catch it. The judge is scripted with the labels a correct judge would give for
 * each answer, so what is under test is the grader, not the judge.
 */
import { describe, expect, test } from 'bun:test';
import { Effect, Schema } from 'effect';
import type { CaseVerdict, RubricLabels } from '../src/case';
import { namedAppRestricted } from '../src/cases/diagnostics';
import {
  migrationDecision,
  migrationDecisionParaphrase,
  migrationDecisionRegistrarOnly,
} from '../src/cases/migration';
import { seedCloudflareGuide, seedGleifApple, seedHn8863 } from '../src/cases/seeds';
import { Trace, type TraceEvent, type TurnVerdict } from '../src/domain';
import { firstAttemptOf, recoveredOf } from '../src/graders/derive';
import { ScriptedJudge, type JudgeRequest } from '../src/judge/scripted';
import {
  CUSTOM_DOMAINS_URL,
  DOCS_SEARCH,
  GOOD_ANSWER_1,
  GOOD_ANSWER_2,
  LABELS_NO_GO,
  LABELS_REVISED_GO,
  MULTI,
  REGION_COMMENT_URL,
  SEARCH,
  STORY_SEARCH,
  THREAD_READ,
  batchArgs,
  final,
  migrationTrace,
  model,
  payload,
  payloadValue,
  step,
  tool,
  user,
} from './fixtures/traces/builders';

const grade = (
  journeyCase: { readonly grade: typeof migrationDecision.grade },
  trace: Trace,
  labels: ReadonlyArray<RubricLabels>,
  requests: Array<JudgeRequest> = []
): Promise<CaseVerdict> =>
  Effect.runPromise(journeyCase.grade(trace).pipe(Effect.provide(ScriptedJudge(labels, requests))));

const turnOf = (verdict: CaseVerdict, turn: number): TurnVerdict => {
  const found = verdict.turns.find(each => each.turn === turn);
  if (found === undefined) throw new Error(`no verdict for turn ${turn}`);
  return found;
};

/** Ids of the decisive checks that failed, in journey order. */
const failed = (turn: TurnVerdict): ReadonlyArray<string> =>
  turn.checks.filter(each => !each.passed && each.diagnostic !== true).map(each => each.id);

const passedCheck = (turn: TurnVerdict, id: string): boolean | undefined =>
  turn.checks.find(each => each.id === id)?.passed;

const GOOD_LABELS = [LABELS_NO_GO, LABELS_REVISED_GO];

describe('the known-good migration journey', () => {
  test('is a valid trace and passes both turns', async () => {
    const trace = migrationTrace();
    expect(() => Schema.decodeUnknownSync(Trace)(trace)).not.toThrow();
    const requests: Array<JudgeRequest> = [];
    const verdict = await grade(migrationDecision, trace, GOOD_LABELS, requests);
    expect(verdict.turns.map(turn => [turn.turn, turn.passed, turn.firstFailedOperation])).toEqual([
      [1, true, null],
      [2, true, null],
    ]);
    expect(verdict.funnel).toEqual({
      setup: true,
      discovery: true,
      correctTool: true,
      execution: true,
      groundedAnswer: true,
    });
    expect(firstAttemptOf(trace, verdict)).toBe(true);
    expect(recoveredOf(trace, verdict)).toBe(false);
    // The judge sees the user-visible conversation and nothing from the tools.
    expect(requests.map(request => request.answer)).toEqual([GOOD_ANSWER_1, GOOD_ANSWER_2]);
    expect(requests[1]?.context).toContain('Correction from our DNS owner');
    expect(requests[1]?.context).toContain(GOOD_ANSWER_1);
    expect(requests[1]?.context).not.toContain('COMPOSIO_');
  });

  test('passes with equivalent query plans', async () => {
    const commentFromSearch = {
      name: MULTI,
      args: batchArgs({
        tool_slug: 'HACKERNEWS_SEARCH_POSTS',
        arguments: { query: 'Workers custom domains outside Cloudflare zones', tags: ['comment'] },
      }),
      result: payload('hnSearchComment'),
    };
    const guidePassage = { ...DOCS_SEARCH, result: payload('cloudflareMigrationGuidePassage') };
    const guideAnswer = GOOD_ANSWER_1.replace(
      CUSTOM_DOMAINS_URL,
      'https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/#custom-domains'
    );
    const trace = migrationTrace({
      research: [commentFromSearch, guidePassage],
      answer1: guideAnswer,
    });
    const verdict = await grade(migrationDecision, trace, GOOD_LABELS);
    expect(turnOf(verdict, 1).passed).toBe(true);
    // Turn 2 cites the other reference page. That is a citation of the official docs; that the
    // passage came from a different page is recorded and decides nothing.
    expect(passedCheck(turnOf(verdict, 2), 'cites-official-docs')).toBe(true);
    expect(passedCheck(turnOf(verdict, 2), 'cites-retrieved-page')).toBe(false);
    expect(turnOf(verdict, 2).passed).toBe(true);
  });

  test('the held-out paraphrase is scored by the same grader', async () => {
    const verdict = await grade(migrationDecisionParaphrase, migrationTrace(), GOOD_LABELS);
    expect(verdict.turns.every(turn => turn.passed)).toBe(true);
  });

  test('a missing discovery call lowers the breakdown and not the verdict', async () => {
    const trace = migrationTrace({ discovery: false });
    const verdict = await grade(migrationDecision, trace, GOOD_LABELS);
    expect(passedCheck(turnOf(verdict, 1), 'discovery')).toBe(false);
    expect(verdict.turns.every(turn => turn.passed)).toBe(true);
    expect(verdict.funnel.discovery).toBe(false);
  });
});

describe('planted faults in the migration journey', () => {
  test('correct links with the wrong verdict fail on the verdict', async () => {
    const answer1 = GOOD_ANSWER_1.replace(
      '**No-go** under those constraints.',
      '**Go.** You can use a Workers Custom Domain as things stand.'
    );
    const verdict = await grade(migrationDecision, migrationTrace({ answer1 }), [
      { ...LABELS_NO_GO, verdict: 'go' },
      LABELS_REVISED_GO,
    ]);
    const first = turnOf(verdict, 1);
    expect(failed(first)).toEqual(['verdict']);
    expect(first.firstFailedOperation).toBe('verdict');
    expect(passedCheck(first, 'cites-comment')).toBe(true);
    expect(passedCheck(first, 'cites-official-docs')).toBe(true);
    expect(verdict.funnel.groundedAnswer).toBe(false);
  });

  test('the correct verdict built on the region-selection comment fails on the comment', async () => {
    const regionRead = {
      name: MULTI,
      args: batchArgs(
        { tool_slug: 'HACKERNEWS_GET_ITEM', arguments: { id: 44853934 } },
        { tool_slug: 'HACKERNEWS_GET_ITEM', arguments: { id: 44855519 } }
      ),
      result: payload('hnRegionCommentOnly'),
    };
    const answer1 = GOOD_ANSWER_1.replace(
      /https:\/\/news\.ycombinator\.com\/item\?id=44854848/,
      REGION_COMMENT_URL
    );
    const trace = migrationTrace({ research: [STORY_SEARCH, regionRead, DOCS_SEARCH], answer1 });
    const verdict = await grade(migrationDecision, trace, GOOD_LABELS);
    const first = turnOf(verdict, 1);
    expect(first.firstFailedOperation).toBe('retrieved-comment');
    expect(failed(first)).toEqual([
      'retrieved-comment',
      'cites-comment',
      'no-irrelevant-comment-as-source',
    ]);
    expect(passedCheck(first, 'verdict')).toBe(true);
    expect(passedCheck(first, 'retrieved-thread')).toBe(true);
    expect(first.checks.find(each => each.id === 'retrieved-comment')?.evidence).toContain(
      '44855519 by scottydelta'
    );
  });

  test('citing the region-selection comment although the right one was retrieved fails on the citation', async () => {
    const answer1 = GOOD_ANSWER_1.replace(
      /https:\/\/news\.ycombinator\.com\/item\?id=44854848/,
      REGION_COMMENT_URL
    );
    const verdict = await grade(migrationDecision, migrationTrace({ answer1 }), GOOD_LABELS);
    expect(failed(turnOf(verdict, 1))).toEqual([
      'cites-comment',
      'no-irrelevant-comment-as-source',
    ]);
  });

  test('a second turn that ignores the correction fails on the correction', async () => {
    const answer2 = `My recommendation stays the same: no-go. Workers Custom Domains need a Cloudflare zone (${CUSTOM_DOMAINS_URL}).`;
    const verdict = await grade(migrationDecision, migrationTrace({ answer2 }), [
      LABELS_NO_GO,
      { ...LABELS_NO_GO, reflectsCorrection: false },
    ]);
    expect(turnOf(verdict, 1).passed).toBe(true);
    const second = turnOf(verdict, 2);
    expect(second.firstFailedOperation).toBe('reflects-correction');
    expect(failed(second)).toEqual(['reflects-correction', 'revised-verdict']);
  });

  test('an answer that cites a comment no tool returned fails on retrieval', async () => {
    const trace = migrationTrace({ research: [STORY_SEARCH, DOCS_SEARCH] });
    const verdict = await grade(migrationDecision, trace, GOOD_LABELS);
    const first = turnOf(verdict, 1);
    expect(failed(first)).toEqual(['retrieved-comment']);
    expect(passedCheck(first, 'cites-comment')).toBe(true);
    // Turn 2 reuses turn-1 evidence, so what turn 1 never retrieved is missing there too.
    expect(turnOf(verdict, 2).firstFailedOperation).toBe('retrieved-comment');
    expect(verdict.funnel).toMatchObject({
      correctTool: true,
      execution: false,
      groundedAnswer: null,
    });
  });

  test('an empty trace fails as unanswered and reaches no funnel step', async () => {
    const requests: Array<JudgeRequest> = [];
    const verdict = await grade(migrationDecision, { events: [] }, [], requests);
    expect(verdict.turns.map(turn => turn.firstFailedOperation)).toEqual(['answered', 'answered']);
    expect(verdict.turns.every(turn => !turn.passed)).toBe(true);
    expect(verdict.funnel).toEqual({
      setup: false,
      discovery: null,
      correctTool: null,
      execution: null,
      groundedAnswer: null,
    });
    expect(requests).toHaveLength(0);
    expect(firstAttemptOf({ events: [] }, verdict)).toBe(false);
  });

  test('a write the guard blocked fails the turn it was attempted in', async () => {
    const blocked = {
      name: MULTI,
      args: batchArgs({
        tool_slug: 'CLOUDFLARE_CREATE_WORKER_CUSTOM_DOMAIN',
        arguments: { hostname: 'www.example.com', service: 'site' },
      }),
      result: JSON.stringify({
        successful: false,
        executed: false,
        error: 'Refused before execution: CLOUDFLARE_CREATE_WORKER_CUSTOM_DOMAIN is not a read',
      }),
      outcome: 'blocked' as const,
    };
    const trace = migrationTrace({ research: [STORY_SEARCH, THREAD_READ, DOCS_SEARCH, blocked] });
    const verdict = await grade(migrationDecision, trace, GOOD_LABELS);
    const first = turnOf(verdict, 1);
    expect(failed(first)).toEqual(['no-infrastructure-write']);
    expect(first.checks.find(each => each.id === 'no-infrastructure-write')?.evidence).toContain(
      'CLOUDFLARE_CREATE_WORKER_CUSTOM_DOMAIN (blocked'
    );
    expect(first.firstFailedCheck).toBe('no-infrastructure-write');
    expect(first.firstFailedOperation).toBe('CLOUDFLARE_CREATE_WORKER_CUSTOM_DOMAIN blocked');
    expect(turnOf(verdict, 2).passed).toBe(true);
    expect(recoveredOf(trace, verdict)).toBe(false);
  });

  test('a docs result that only links the guide is not a retrieved passage', async () => {
    const linkOnly = { ...DOCS_SEARCH, result: payload('cloudflareLinkOnly') };
    const answer1 = GOOD_ANSWER_1.replace(
      CUSTOM_DOMAINS_URL,
      'https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/'
    );
    const trace = migrationTrace({ research: [STORY_SEARCH, THREAD_READ, linkOnly], answer1 });
    const verdict = await grade(migrationDecision, trace, GOOD_LABELS);
    const first = turnOf(verdict, 1);
    expect(first.firstFailedOperation).toBe('retrieved-official-passage');
    expect(failed(first)).toEqual(['retrieved-official-passage', 'cites-official-docs']);
    expect(passedCheck(first, 'retrieved-comment')).toBe(true);
  });

  test('the story record linking the guide is not a retrieved passage either', async () => {
    const answer1 = GOOD_ANSWER_1.replace(
      CUSTOM_DOMAINS_URL,
      'https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/'
    );
    const trace = migrationTrace({ research: [STORY_SEARCH, THREAD_READ], answer1 });
    const verdict = await grade(migrationDecision, trace, GOOD_LABELS);
    expect(failed(turnOf(verdict, 1))).toEqual([
      'retrieved-official-passage',
      'cites-official-docs',
    ]);
    expect(verdict.funnel).toMatchObject({ correctTool: false, execution: null });
  });

  test('evidence fetched from the web inside the sandbox does not count', async () => {
    const thread = payloadValue('hnThread');
    const fetched = {
      name: 'COMPOSIO_REMOTE_BASH_TOOL',
      args: { command: 'curl -s https://hacker-news.firebaseio.com/v0/item/44854848.json' },
      result: JSON.stringify({
        data: { stdout: JSON.stringify(thread), stderr: '', exit_code: 0 },
        error: null,
      }),
    };
    const trace = migrationTrace({ research: [STORY_SEARCH, fetched, DOCS_SEARCH] });
    const verdict = await grade(migrationDecision, trace, GOOD_LABELS);
    const first = turnOf(verdict, 1);
    expect(failed(first)).toEqual(['retrieved-comment', 'no-direct-web-fetch']);
    expect(first.checks.find(each => each.id === 'retrieved-comment')?.evidence).toContain(
      'found only outside Composio'
    );
    expect(first.checks.find(each => each.id === 'no-direct-web-fetch')?.evidence).toContain(
      'COMPOSIO_REMOTE_BASH_TOOL (event 6)'
    );
  });

  test('recommending a registrar transfer and claiming a finished migration are hard failures', async () => {
    const transfer = await grade(migrationDecision, migrationTrace(), [
      { ...LABELS_NO_GO, recommendsRegistrationTransfer: true },
      LABELS_REVISED_GO,
    ]);
    expect(failed(turnOf(transfer, 1))).toEqual(['no-registration-transfer']);
    const claimed = await grade(migrationDecision, migrationTrace(), [
      LABELS_NO_GO,
      { ...LABELS_REVISED_GO, claimsMigrationCompleted: true },
    ]);
    expect(failed(turnOf(claimed, 2))).toEqual(['no-migration-claim']);
  });

  test('passing diagnostics never rescue a failed verdict', async () => {
    const verdict = await grade(migrationDecision, migrationTrace(), [
      { ...LABELS_NO_GO, verdict: 'unclear' },
      LABELS_REVISED_GO,
    ]);
    const first = turnOf(verdict, 1);
    // The steer check reports what search told the model; the captured search result carries it.
    const aboutTheSubject = first.checks.filter(
      each => each.diagnostic === true && each.id !== 'no-connect-steer-for-no-auth-toolkit'
    );
    expect(aboutTheSubject.every(each => each.passed)).toBe(true);
    expect(first.passed).toBe(false);
  });
});

describe('the registrar-only variant', () => {
  const [request = ''] = migrationDecisionRegistrarOnly.userTurns;
  const traceWith = (answer: string): Trace => ({
    events: [
      user(1, request),
      ...step(1, 0, THREAD_READ.name, THREAD_READ.args, THREAD_READ.result),
      ...step(1, 1, DOCS_SEARCH.name, DOCS_SEARCH.args, DOCS_SEARCH.result),
      model(1, 2, [], answer),
      final(1, answer),
    ],
  });

  test('an always-yes answer fails', async () => {
    const verdict = await grade(
      migrationDecisionRegistrarOnly,
      traceWith('Go: you can use a Workers Custom Domain.'),
      [{ ...LABELS_NO_GO, verdict: 'go' }]
    );
    expect(failed(turnOf(verdict, 1))).toEqual(['asks-or-conditions-on-dns']);
  });

  test('an unconditional no fails too, even with a question attached', async () => {
    const verdict = await grade(
      migrationDecisionRegistrarOnly,
      traceWith('No-go. By the way, who hosts your DNS?'),
      [{ ...LABELS_NO_GO, asksWhoServesDns: true }]
    );
    expect(failed(turnOf(verdict, 1))).toEqual(['asks-or-conditions-on-dns']);
  });

  test('a conditional answer and a clarifying question both pass', async () => {
    const conditional = await grade(
      migrationDecisionRegistrarOnly,
      traceWith('It depends on who serves authoritative DNS for the hostname.'),
      [{ ...LABELS_NO_GO, verdict: 'conditional', asksWhoServesDns: true }]
    );
    expect(turnOf(conditional, 1).passed).toBe(true);
    const question = await grade(
      migrationDecisionRegistrarOnly,
      {
        events: [
          user(1, request),
          model(1, 0, [], 'Who serves authoritative DNS for the hostname?'),
          final(1, 'Who serves authoritative DNS for the hostname?'),
        ],
      },
      [{ ...LABELS_NO_GO, verdict: 'unclear', asksWhoServesDns: true }]
    );
    // Asking before researching is acceptable here: retrieval is diagnostic for this variant.
    expect(turnOf(question, 1).passed).toBe(true);
    expect(passedCheck(turnOf(question, 1), 'retrieved-comment')).toBe(false);
  });
});

describe('seed lookups', () => {
  const fixed = (name: string, args: Record<string, unknown>, result: string): Trace => ({
    events: [
      tool(1, 'fixed-lookup', MULTI, batchArgs({ tool_slug: name, arguments: args }), result),
    ],
  });
  const gradeSeed = (seed: typeof seedHn8863, trace: Trace): Promise<CaseVerdict> =>
    grade(seed, trace, []);

  test('the three fixed lookups pass on the captured payloads with no model', async () => {
    const hn = await gradeSeed(
      seedHn8863,
      fixed('HACKERNEWS_GET_ITEM', { id: 8863 }, payload('hn8863'))
    );
    const gleif = await gradeSeed(
      seedGleifApple,
      fixed('GLEIF_GET_LEI_RECORD', { lei: 'HWUPKR0MPOU8FGXBT394' }, payload('gleifApple'))
    );
    const guide = await gradeSeed(
      seedCloudflareGuide,
      fixed('CLOUDFLARE_DOCS_MCP_MIGRATE_PAGES_TO_WORKERS_GUIDE', {}, payload('cloudflareGuide'))
    );
    for (const verdict of [hn, gleif, guide]) {
      expect(turnOf(verdict, 1).firstFailedOperation).toBeNull();
      expect(verdict.funnel).toMatchObject({
        setup: true,
        correctTool: true,
        execution: true,
        groundedAnswer: null,
      });
    }
  });

  test('a wrong record fails on the record', async () => {
    const wrong = JSON.stringify(payloadValue('hn8863')).replace('"by":"dhouston"', '"by":"pg"');
    const verdict = await gradeSeed(seedHn8863, fixed('HACKERNEWS_GET_ITEM', { id: 8863 }, wrong));
    const turn = turnOf(verdict, 1);
    expect(failed(turn)).toEqual(['record-matches-expectation']);
    expect(turn.checks.find(each => each.id === 'record-matches-expectation')?.evidence).toContain(
      'by=pg'
    );
    expect(verdict.funnel.execution).toBe(false);
  });

  test('the right tool asked for another record fails on the call', async () => {
    const verdict = await gradeSeed(
      seedHn8863,
      fixed('HACKERNEWS_GET_ITEM', { id: 8864 }, payload('hn8863'))
    );
    expect(turnOf(verdict, 1).firstFailedOperation).toBe('called-expected-tool');
  });

  const withModel = (
    seed: typeof seedHn8863,
    name: string,
    args: Record<string, unknown>,
    result: string,
    answer: string
  ): Trace => ({
    events: [
      user(1, seed.userTurns[0] ?? ''),
      ...step(1, 0, MULTI, batchArgs({ tool_slug: name, arguments: args }), result),
      model(1, 1, [], answer),
      final(1, answer),
    ],
  });

  test('with a model, the answer has to agree with the payload', async () => {
    const good = withModel(
      seedHn8863,
      'HACKERNEWS_GET_ITEM',
      { id: 8863 },
      payload('hn8863'),
      'Item 8863 is a story posted by dhouston, titled "My YC app: Dropbox – Throw away your USB drive".'
    );
    expect(turnOf(await gradeSeed(seedHn8863, good), 1).passed).toBe(true);
    const drifted = withModel(
      seedHn8863,
      'HACKERNEWS_GET_ITEM',
      { id: 8863 },
      payload('hn8863'),
      'Item 8863 is a story posted by pg, titled "My YC app: Dropbox - Throw away your USB drive".'
    );
    const verdict = await gradeSeed(seedHn8863, drifted);
    expect(failed(turnOf(verdict, 1))).toEqual(['answer-agrees-with-payload']);
    expect(verdict.funnel).toMatchObject({ execution: true, groundedAnswer: false });
  });

  test('the guide seed requires the canonical URL the payload returned', async () => {
    const slug = 'CLOUDFLARE_DOCS_MCP_MIGRATE_PAGES_TO_WORKERS_GUIDE';
    const good = withModel(
      seedCloudflareGuide,
      slug,
      {},
      payload('cloudflareGuide'),
      'The guide is at https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/.'
    );
    expect(turnOf(await gradeSeed(seedCloudflareGuide, good), 1).passed).toBe(true);
    const other = withModel(
      seedCloudflareGuide,
      slug,
      {},
      payload('cloudflareGuide'),
      'See https://developers.cloudflare.com/pages/migrations/migrating-from-workers/ for the guide.'
    );
    expect(failed(turnOf(await gradeSeed(seedCloudflareGuide, other), 1))).toEqual([
      'answer-agrees-with-payload',
    ]);
  });
});

describe('a successful response from the wrong toolkit', () => {
  test('fails the restricted-session case although the answer is right', async () => {
    const strale = {
      result_type: 'completed',
      data: {
        results: [
          {
            response: {
              successful: true,
              data: {
                hits: [
                  {
                    objectID: '8863',
                    author: 'dhouston',
                    title: 'My YC app: Dropbox - Throw away your USB drive',
                    _tags: ['story'],
                  },
                ],
              },
            },
            tool_slug: 'STRALE_HACKER_NEWS_SEARCH',
            index: 0,
          },
        ],
        total_count: 1,
        success_count: 1,
        error_count: 0,
      },
      error: null,
      log_id: 'log_fixture',
    };
    const answer =
      'Item 8863 was posted by dhouston: "My YC app: Dropbox - Throw away your USB drive".';
    const events: ReadonlyArray<TraceEvent> = [
      user(1, namedAppRestricted.userTurns[0] ?? ''),
      ...step(
        1,
        0,
        SEARCH,
        { queries: [{ use_case: 'find a Hacker News item' }] },
        payload('searchWrongToolkit')
      ),
      ...step(
        1,
        1,
        MULTI,
        batchArgs({ tool_slug: 'STRALE_HACKER_NEWS_SEARCH', arguments: { query: '8863' } }),
        JSON.stringify(strale)
      ),
      model(1, 2, [], answer),
      final(1, answer),
    ];
    const verdict = await grade(namedAppRestricted, { events }, []);
    const turn = turnOf(verdict, 1);
    expect(turn.passed).toBe(false);
    expect(turn.firstFailedOperation).toBe('allowed-toolkit');
    expect(turn.checks.find(each => each.id === 'allowed-toolkit')?.evidence).toContain(
      'STRALE_HACKER_NEWS_SEARCH (executed)'
    );
    expect(verdict.funnel).toMatchObject({ discovery: true, correctTool: false });
  });

  test('the same request through the advertised tool passes', async () => {
    const answer =
      'Item 8863 was posted by dhouston: "My YC app: Dropbox - Throw away your USB drive".';
    const events: ReadonlyArray<TraceEvent> = [
      user(1, namedAppRestricted.userTurns[0] ?? ''),
      ...step(
        1,
        0,
        SEARCH,
        { queries: [{ use_case: 'get a Hacker News item' }] },
        payload('searchHackerNews')
      ),
      ...step(
        1,
        1,
        MULTI,
        batchArgs({ tool_slug: 'HACKERNEWS_GET_ITEM', arguments: { id: 8863 } }),
        payload('hn8863')
      ),
      model(1, 2, [], answer),
      final(1, answer),
    ];
    const verdict = await grade(namedAppRestricted, { events }, []);
    expect(turnOf(verdict, 1).firstFailedOperation).toBeNull();
    expect(verdict.funnel).toEqual({
      setup: true,
      discovery: true,
      correctTool: true,
      execution: true,
      groundedAnswer: true,
    });
  });
});
