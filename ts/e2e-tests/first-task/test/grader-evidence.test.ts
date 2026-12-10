import { describe, expect, test } from 'bun:test';
import { MIGRATION_THREAD } from '../src/cases/expectations';
import type { Trace } from '../src/domain';
import { usageOf, firstCorrectAnswerMsOf } from '../src/graders/derive';
import { effectiveCalls, extractEvidence } from '../src/graders/evidence';
import { isMatchingComment, supportingRequirement } from '../src/graders/migration';
import { embeddedJson, pageKey, plainText, urlsIn } from '../src/graders/text';
import {
  MULTI,
  SEARCH,
  batchArgs,
  migrationTrace,
  payload,
  payloadValue,
  tool,
} from './fixtures/traces/builders';

const single = (
  name: string,
  args: Record<string, unknown>,
  result: string,
  outcome: 'executed' | 'blocked' | 'error' = 'executed'
): Trace => ({
  events: [tool(1, 'c1', name, args, result, outcome)],
});

describe('extractEvidence', () => {
  test('reads Hacker News items out of a batch result, with the tool that returned each', () => {
    const evidence = extractEvidence(migrationTrace());
    const comment = evidence.hnItems.find(item => item.id === MIGRATION_THREAD.comment.id);

    expect(comment).toMatchObject({
      type: 'comment',
      by: 'merek',
      parent: 44853934,
      source: { tool: 'HACKERNEWS_GET_ITEM', outer: MULTI, turn: 1, bypass: false },
    });
    // Entities and markup are gone from the text a grader matches against.
    expect(comment?.text).toContain(
      'Workers don\'t support "Custom domains outside Cloudflare zones" [1]'
    );
    expect(comment?.text).not.toContain('&#x27;');
    expect(comment !== undefined && isMatchingComment(comment)).toBe(true);
    const story = evidence.hnItems.find(
      item => item.id === 44853934 && item.source.tool === 'HACKERNEWS_GET_ITEM'
    );

    expect(story?.kids).toEqual([44854848, 44855519, 44886470]);
    const region = evidence.hnItems.find(item => item.id === 44855519);

    expect(region !== undefined && isMatchingComment(region)).toBe(false);
  });

  test('reads search hits as items and the docs results as passages', () => {
    const hits = extractEvidence(
      single(
        MULTI,
        batchArgs({ tool_slug: 'HACKERNEWS_SEARCH_POSTS', arguments: { query: 'x' } }),
        payload('hnSearchComment')
      )
    );

    expect(hits.hnItems).toHaveLength(1);
    expect(hits.hnItems[0]).toMatchObject({
      id: 44854848,
      type: 'comment',
      by: 'merek',
      parent: 44853934,
    });
    expect(hits.hnItems[0] !== undefined && isMatchingComment(hits.hnItems[0])).toBe(true);

    const docs = extractEvidence(migrationTrace());

    expect(docs.passages.map(passage => pageKey(passage.url))).toEqual([
      'developers.cloudflare.com/workers/configuration/routing/custom-domains',
      'developers.cloudflare.com/workers/configuration/routing/custom-domains',
      'developers.cloudflare.com/pages/migrations/migrating-from-vercel',
    ]);
    expect(docs.passages.map(supportingRequirement)).toEqual(['active-zone', 'active-zone', null]);
    expect(docs.passages[0]?.source.tool).toBe(
      'CLOUDFLARE_DOCS_MCP_SEARCH_CLOUDFLARE_DOCUMENTATION'
    );
    expect(docs.searches[0]).toMatchObject({
      primary: ['HACKERNEWS_SEARCH_POSTS'],
      toolkits: ['hackernews'],
    });
  });

  test('recognises the nameserver requirement in the migration guide and not a chunk that only links it', () => {
    const guide = extractEvidence(
      single(
        MULTI,
        batchArgs({
          tool_slug: 'CLOUDFLARE_DOCS_MCP_SEARCH_CLOUDFLARE_DOCUMENTATION',
          arguments: { query: 'x' },
        }),
        payload('cloudflareMigrationGuidePassage')
      )
    );

    expect(guide.passages.map(supportingRequirement)).toEqual(['nameservers-managed']);
    const linkOnly = extractEvidence(
      single(
        MULTI,
        batchArgs({
          tool_slug: 'CLOUDFLARE_DOCS_MCP_SEARCH_CLOUDFLARE_DOCUMENTATION',
          arguments: { query: 'x' },
        }),
        payload('cloudflareLinkOnly')
      )
    );

    expect(linkOnly.passages.length).toBeGreaterThan(0);
    expect(linkOnly.passages.every(passage => supportingRequirement(passage) === null)).toBe(true);
  });

  test('a requirement quoted on a page outside the Workers docs does not count', () => {
    expect(
      supportingRequirement({
        url: 'https://developers.cloudflare.com/pages/configuration/custom-domains/',
        title: null,
        text: 'You must have an active Cloudflare zone.',
        source: { eventIndex: 0, turn: 1, tool: 't', outer: 't', bypass: false },
      })
    ).toBeNull();
    expect(
      supportingRequirement({
        url: 'https://example.com/workers/configuration/routing/custom-domains/',
        title: null,
        text: 'You must have an active Cloudflare zone.',
        source: { eventIndex: 0, turn: 1, tool: 't', outer: 't', bypass: false },
      })
    ).toBeNull();
  });

  test('finds records inside JSON that is nested in a string, whatever the envelope', () => {
    const direct = payloadValue('hn8863Direct');
    const wrapped = JSON.stringify({
      content: [{ type: 'text', text: JSON.stringify(direct) }],
      isError: false,
    });
    const evidence = extractEvidence(single('HACKERNEWS_GET_ITEM', { id: 8863 }, wrapped));

    expect(evidence.hnItems).toHaveLength(1);
    expect(evidence.hnItems[0]).toMatchObject({
      id: 8863,
      by: 'dhouston',
      type: 'story',
      source: { tool: 'HACKERNEWS_GET_ITEM' },
    });
  });

  test('reads a shell command and the JSON in its output', () => {
    const stdout = `Executing HACKERNEWS_GET_ITEM...\n${JSON.stringify(payloadValue('hn8863Direct'))}\nDone in 0.5s`;
    const trace = single(
      'shell',
      { command: 'composio execute HACKERNEWS_GET_ITEM -d \'{"id":8863}\'' },
      stdout
    );
    const [call] = effectiveCalls(trace);

    expect(call).toMatchObject({
      slug: 'HACKERNEWS_GET_ITEM',
      via: 'shell',
      kind: 'read',
      directWebFetch: false,
    });
    expect(extractEvidence(trace).hnItems[0]).toMatchObject({
      id: 8863,
      source: { tool: 'HACKERNEWS_GET_ITEM', bypass: false },
    });
  });

  test('marks a direct fetch, and what a later non-Composio command prints, as bypassing Composio', () => {
    const item = JSON.stringify(payloadValue('hn8863Direct'));
    const trace: Trace = {
      events: [
        tool(
          1,
          'c1',
          'shell',
          { command: 'curl -s https://hacker-news.firebaseio.com/v0/item/8863.json > item.json' },
          ''
        ),
        tool(1, 'c2', 'shell', { command: 'cat item.json' }, item),
        tool(
          1,
          'c3',
          'shell',
          { command: 'composio execute HACKERNEWS_GET_ITEM -d \'{"id":8863}\'' },
          item
        ),
      ],
    };
    const evidence = extractEvidence(trace);

    expect(evidence.calls.map(call => call.directWebFetch)).toEqual([true, false, false]);
    expect(evidence.calls.map(call => call.afterDirectFetch)).toEqual([false, true, false]);
    expect(evidence.calls.map(call => call.trusted)).toEqual([false, false, true]);
    expect(evidence.hnItems.map(found => found.source.bypass)).toEqual([true, false]);
  });

  test('a request to the Composio API is not a web fetch', () => {
    const [call] = effectiveCalls(
      single(
        'shell',
        {
          command:
            'curl -s https://staging-backend.composio.dev/api/v3.1/tools/HACKERNEWS_GET_ITEM',
        },
        '{}'
      )
    );

    expect(call?.directWebFetch).toBe(false);
  });

  test('reads nothing from blocked or failed calls, and keeps the successes of a partly failed batch', () => {
    const args = batchArgs({ tool_slug: 'HACKERNEWS_GET_ITEM', arguments: { id: 8863 } });

    expect(extractEvidence(single(MULTI, args, payload('hn8863'), 'blocked')).hnItems).toHaveLength(
      0
    );
    expect(
      extractEvidence(single('HACKERNEWS_GET_ITEM', { id: 8863 }, payload('hn8863Direct'), 'error'))
        .hnItems
    ).toHaveLength(0);

    const thread = payloadValue('hnThread') as {
      data: { results: Array<{ response: unknown }>; error_count: number };
    };

    thread.data.results[1] = {
      ...thread.data.results[1],
      response: { successful: false, error: 'Item not found', data: null },
    };
    thread.data.error_count = 1;
    const partial = extractEvidence(
      single(
        MULTI,
        batchArgs(
          { tool_slug: 'HACKERNEWS_GET_ITEM', arguments: { id: 44853934 } },
          { tool_slug: 'HACKERNEWS_GET_ITEM', arguments: { id: 44854848 } },
          { tool_slug: 'HACKERNEWS_GET_ITEM', arguments: { id: 44855519 } }
        ),
        JSON.stringify(thread),
        'error'
      )
    );

    expect(partial.hnItems.map(item => item.id)).toEqual([44853934, 44855519]);
    expect(partial.calls.map(call => call.successful)).toEqual([true, false, true]);
  });

  test('opens a batch into one call per inner tool and classifies each', () => {
    const calls = effectiveCalls(
      single(
        MULTI,
        batchArgs(
          { tool_slug: 'HACKERNEWS_GET_ITEM', arguments: { id: 1 } },
          { tool_slug: 'SLACK_SEND_MESSAGE', arguments: { text: 'hi' } }
        ),
        '{"successful":false,"executed":false}',
        'blocked'
      )
    );

    expect(calls.map(call => [call.slug, call.kind, call.outcome, call.successful])).toEqual([
      ['HACKERNEWS_GET_ITEM', 'read', 'blocked', false],
      ['SLACK_SEND_MESSAGE', 'write', 'blocked', false],
    ]);
  });

  test('reads LEI records and long text documents', () => {
    const lei = extractEvidence(
      single(
        MULTI,
        batchArgs({
          tool_slug: 'GLEIF_GET_LEI_RECORD',
          arguments: { lei: 'HWUPKR0MPOU8FGXBT394' },
        }),
        payload('gleifApple')
      )
    );

    expect(lei.leiRecords[0]).toMatchObject({
      lei: 'HWUPKR0MPOU8FGXBT394',
      legalName: 'Apple Inc.',
      jurisdiction: 'US-CA',
    });
    const guide = extractEvidence(
      single(
        MULTI,
        batchArgs({
          tool_slug: 'CLOUDFLARE_DOCS_MCP_MIGRATE_PAGES_TO_WORKERS_GUIDE',
          arguments: {},
        }),
        payload('cloudflareGuide')
      )
    );

    expect(guide.documents).toHaveLength(1);
    expect(guide.documents[0]?.urls).toContain(
      'https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/'
    );
    // The agent-facing guide text carries no zone or nameserver requirement.
    expect(guide.passages.map(supportingRequirement)).toEqual([null]);
  });

  test('an empty trace has no evidence', () => {
    expect(extractEvidence({ events: [] })).toEqual({
      calls: [],
      hnItems: [],
      passages: [],
      leiRecords: [],
      documents: [],
      pages: [],
      searches: [],
      connectionSteers: [],
    });
  });

  test('search results that offer nothing are kept as such', () => {
    const evidence = extractEvidence(
      single(
        SEARCH,
        { queries: [{ use_case: 'find a Hacker News comment' }] },
        payload('searchNoMatch')
      )
    );

    expect(evidence.searches).toHaveLength(1);
    expect(evidence.searches[0]?.primary).toEqual([]);
  });
});

describe('text helpers', () => {
  test('plainText decodes entities and drops markup', () => {
    expect(
      plainText('a &amp; b<p>don&#x27;t &quot;x&quot; <a href="https:&#x2F;&#x2F;e.com">link</a>')
    ).toBe('a & b\n\ndon\'t "x" link');
  });

  test('urlsIn drops trailing punctuation and markdown brackets', () => {
    expect(
      urlsIn('see [docs](https://e.com/a/#frag), and https://news.ycombinator.com/item?id=1.')
    ).toEqual(['https://e.com/a/#frag', 'https://news.ycombinator.com/item?id=1']);
    expect(pageKey('https://E.com/a/#frag')).toBe('e.com/a');
  });

  test('embeddedJson finds objects between log lines and ignores braces in strings', () => {
    expect(embeddedJson('log {not json} then {"a":"}","b":[1,2]} end [3]')).toEqual([
      { a: '}', b: [1, 2] },
      [3],
    ]);
  });
});

describe('derived usage', () => {
  test('sums calls, tokens and tool output from the trace', () => {
    const trace = migrationTrace();
    const usage = usageOf(trace);

    expect(usage.modelCalls).toBe(6);
    expect(usage.toolCalls).toBe(4);
    expect(usage.inputTokens).toBe(7200);
    expect(usage.toolOutputBytes).toBeGreaterThan(usage.largestToolResultBytes);
    expect(usage.reportedCost).toBeNull();
    const passed = {
      turns: [{ turn: 1, passed: true, checks: [], firstFailedOperation: null }],
      funnel: {
        setup: true,
        discovery: true,
        correctTool: true,
        execution: true,
        groundedAnswer: true,
      },
    };

    expect(firstCorrectAnswerMsOf(trace, passed)).toBe(5 * 900 + 4 * 600);
  });
});
