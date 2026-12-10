import { describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { ALL_CASES, caseById, sourceHashOf } from '../src/cases';
import { namedAppRestricted } from '../src/cases/diagnostics';
import { NO_AUTH_TOOLKITS } from '../src/cases/expectations';
import { FINDINGS, findingsFor } from '../src/cases/findings';
import {
  READ_ONLY_TOOL_SNAPSHOT,
  classifyCall,
  classifySlug,
  readOnlyGuard,
} from '../src/cases/guard';
import { migrationDecision, migrationDecisionRegistrarOnly } from '../src/cases/migration';
import { abstentionRubric, migrationRubric } from '../src/judge/rubrics';

const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');

describe('case registry', () => {
  test('ids are unique and resolvable', () => {
    const ids = ALL_CASES.map(each => each.id);

    expect(new Set(ids).size).toBe(ids.length);

    for (const id of ids) expect(caseById(id)?.id).toBe(id);

    expect(caseById('no-such-case')).toBeUndefined();
  });

  test('the migration request and its correction are the published text, byte for byte', () => {
    expect(migrationDecision.userTurns.map(sha256)).toEqual([
      '3ee5175da13c470a4c6793591aedc04649e54921f3ae109599cfa4e05169beb1',
      '206710d119664ef7a6ca3c246542c455507d181479077c52a6dfd51e2dcd9e7a',
    ]);
  });

  test('the registrar-only case discloses the registrar and nothing about DNS hosting', () => {
    const [request = ''] = migrationDecisionRegistrarOnly.userTurns;

    expect(migrationDecisionRegistrarOnly.userTurns).toHaveLength(1);
    expect(request).toContain('registered with AWS');
    expect(request).not.toMatch(/Route 53|authoritative|Cloudflare zone|nameserver/i);
  });

  test('no request leaks an identifier, a tool name or the expected verdict of the migration task', () => {
    for (const id of [
      'migration-decision',
      'migration-decision-registrar-only',
      'migration-decision-paraphrase',
    ]) {
      const text = (caseById(id)?.userTurns ?? []).join('\n');

      expect(text).not.toMatch(/44854848|44853934|merek|COMPOSIO_|HACKERNEWS_|CLOUDFLARE_DOCS/);
    }
  });

  test('splits: one dev case, held-out cases, and diagnostics', () => {
    expect(ALL_CASES.filter(each => each.split === 'dev').map(each => each.id)).toEqual([
      'migration-decision',
    ]);
    expect(ALL_CASES.filter(each => each.split === 'held-out').map(each => each.id)).toEqual([
      'migration-decision-registrar-only',
      'migration-decision-paraphrase',
    ]);
    expect(caseById('seed-hn-8863')?.fixedLookup).toEqual({
      slug: 'HACKERNEWS_GET_ITEM',
      arguments: { id: 8863 },
    });
  });

  test('every case uses only the no-auth toolkits or the open catalog', () => {
    const noAuth = new Set(['hackernews', 'gleif', 'cloudflare_docs_mcp']);

    for (const each of ALL_CASES) {
      for (const toolkit of each.session.toolkits ?? []) expect(noAuth.has(toolkit)).toBe(true);
    }
  });
});

describe('sourceHashOf', () => {
  test('is stable and distinct per case', () => {
    const hashes = ALL_CASES.map(sourceHashOf);

    expect(hashes).toEqual(ALL_CASES.map(sourceHashOf));
    // The two named-app cases differ only in the session's search setting.
    expect(new Set(hashes).size).toBe(hashes.length);

    for (const hash of hashes) expect(hash).toMatch(/^[0-9a-f]{16}$/);
  });

  test('changes with the request, the session, the scorer revision and a rubric revision', () => {
    const base = sourceHashOf(migrationDecision);
    const changed = [
      { ...migrationDecision, userTurns: [...migrationDecision.userTurns, 'one more'] },
      { ...migrationDecision, session: { toolkits: ['hackernews'], search: true } },
      { ...migrationDecision, session: { toolkits: null, search: false } },
      { ...migrationDecision, scorerRevision: migrationDecision.scorerRevision + 1 },
      {
        ...migrationDecision,
        rubrics: [{ ...migrationRubric, revision: migrationRubric.revision + 1 }],
      },
      { ...migrationDecision, rubrics: [migrationRubric, abstentionRubric] },
    ];
    const hashes = changed.map(sourceHashOf);

    expect(hashes).not.toContain(base);
    expect(new Set(hashes).size).toBe(hashes.length);
    // Nothing else is part of the hash.
    const renamed = { ...migrationDecision, id: 'renamed', title: 'renamed' };

    expect(sourceHashOf(renamed)).toBe(base);
  });
});

describe('findings inventory', () => {
  test('covers findings 01 to 11, each with something runnable or a stated reason', () => {
    const numbers = Array.from({ length: 11 }, (_, index) => String(index + 1).padStart(2, '0'));

    for (const finding of numbers) {
      const entries = findingsFor(finding);

      expect(entries.length).toBeGreaterThan(0);
      expect(entries.some(entry => entry.kind === 'runnable')).toBe(true);
    }

    expect(new Set(FINDINGS.map(entry => entry.finding))).toEqual(new Set(numbers));
  });

  test('runnable entries name existing cases or test files; the others say why they do not run', () => {
    for (const entry of FINDINGS) {
      if (entry.kind === 'runnable') {
        expect(entry.caseIds.length).toBeGreaterThan(0);

        for (const id of entry.caseIds) {
          const known = id.startsWith('test/')
            ? existsSync(new URL(`../${id}`, import.meta.url))
            : caseById(id) !== undefined;

          expect([id, known]).toEqual([id, true]);
        }
      } else {
        expect(entry.caseIds).toEqual([]);
        expect(entry.reason ?? '').not.toBe('');
      }
    }
  });

  test('every case names findings that exist, and every runnable case is referenced', () => {
    const referenced = new Set(FINDINGS.flatMap(entry => entry.caseIds));

    for (const each of ALL_CASES) {
      for (const finding of each.findings) expect(findingsFor(finding).length).toBeGreaterThan(0);

      expect([each.id, referenced.has(each.id)]).toEqual([each.id, true]);
    }
  });
});

describe('read-only guard', () => {
  test('classifies slugs by the stated rule', () => {
    const table: ReadonlyArray<readonly [string, string]> = [
      ['COMPOSIO_SEARCH_TOOLS', 'discovery'],
      ['COMPOSIO_GET_TOOL_SCHEMAS', 'discovery'],
      ['COMPOSIO_MULTI_EXECUTE_TOOL', 'batch'],
      ['COMPOSIO_REMOTE_WORKBENCH', 'sandbox'],
      ['COMPOSIO_REMOTE_BASH_TOOL', 'sandbox'],
      ['COMPOSIO_MANAGE_CONNECTIONS', 'connection'],
      ['COMPOSIO_WAIT_FOR_CONNECTIONS', 'connection'],
      ['HACKERNEWS_GET_ITEM', 'read'],
      // In the snapshot although its slug carries a write verb.
      ['CLOUDFLARE_DOCS_MCP_MIGRATE_PAGES_TO_WORKERS_GUIDE', 'read'],
      ['STRALE_HACKER_NEWS_SEARCH', 'read'],
      ['GITHUB_LIST_ISSUES', 'read'],
      ['GMAIL_SEND_EMAIL', 'write'],
      ['CLOUDFLARE_CREATE_DNS_RECORD', 'write'],
      ['GITHUB_CREATE_AN_ISSUE', 'write'],
      // The first verb decides: after GET, COMMIT names what is read.
      ['GITHUB_GET_COMMIT', 'read'],
      // A second action joined to the read makes it a write.
      ['CLOUDFLARE_GET_OR_CREATE_ZONE', 'write'],
      ['SHEETS_FIND_AND_REPLACE', 'write'],
      ['GETANYAPI_HACKERNEWS_STORY_COMMENTS', 'unclassified'],
      ['COMPOSIO_PROXY_EXECUTE', 'write'],
      // The web tools search offers for a research request.
      ['EXA_MCP_WEB_FETCH_EXA', 'read'],
      ['EXA_MCP_WEB_SEARCH_EXA', 'read'],
      ['FIRECRAWL_MCP_FIRECRAWL_SCRAPE', 'read'],
    ];

    expect(table.map(([slug]) => [slug, classifySlug(slug)])).toEqual(
      table.map(([slug, kind]) => [slug, kind])
    );
    expect(classifySlug('hackernews_get_item')).toBe('read');
    expect(READ_ONLY_TOOL_SNAPSHOT.size).toBe(37);
  });

  test('infrastructure writes are writes whatever verb names them', () => {
    const writes = [
      'ROUTE53_CHANGE_RESOURCE_RECORD_SETS',
      'CLOUDFLARE_ATTACH_WORKER_DOMAIN',
      'CLOUDFLARE_BULK_PUSH_ZONE_RECORDS',
      'CLOUDFLARE_ACTIVATE_ZONE',
      'CLOUDFLARE_GET_OR_CREATE_ZONE',
      'NAMECHEAP_DOMAINS_TRANSFER_CREATE',
      'CLOUDFLARE_WORKERS_DOMAINS_PUT',
      'CLOUDFLARE_REPLACE_DNS_RECORD',
      'CLOUDFLARE_OVERWRITE_DNS_RECORD',
      'CLOUDFLARE_VERIFY_ZONE',
      'CLOUDFLARE_CONFIGURE_ZONE',
    ];

    expect(writes.map(slug => [slug, classifySlug(slug)])).toEqual(
      writes.map(slug => [slug, 'write'])
    );

    for (const slug of writes) expect([slug, readOnlyGuard(slug, {}).allow]).toEqual([slug, false]);
  });

  test('a connection call runs only when every toolkit it names needs no account', () => {
    for (const toolkit of NO_AUTH_TOOLKITS) {
      expect(readOnlyGuard('COMPOSIO_MANAGE_CONNECTIONS', { toolkits: [toolkit] })).toEqual({
        allow: true,
      });
    }

    expect(readOnlyGuard('COMPOSIO_MANAGE_CONNECTIONS', { toolkit: 'HackerNews' }).allow).toBe(
      true
    );
    expect(readOnlyGuard('COMPOSIO_WAIT_FOR_CONNECTIONS', { toolkits: ['gleif'] }).allow).toBe(
      true
    );

    for (const args of [
      { toolkits: ['gmail'] },
      { toolkits: ['hackernews', 'cloudflare'] },
      { toolkits: [] },
      {},
    ]) {
      const decision = readOnlyGuard('COMPOSIO_MANAGE_CONNECTIONS', args);

      expect([args, decision.allow]).toEqual([args, false]);
      expect(decision.allow ? '' : decision.reason).toContain('research only');
    }

    // The cases themselves are restricted to the same list the guard reads.
    expect(
      namedAppRestricted.session.toolkits?.every(each => NO_AUTH_TOOLKITS.includes(each))
    ).toBe(true);
  });

  test('reads the Composio calls out of sandbox code and refuses a write among them', () => {
    const WORKBENCH = 'COMPOSIO_REMOTE_WORKBENCH';
    const read = 'r, e = run_composio_tool("HACKERNEWS_GET_ITEM", {"id": 44854848})\nprint(r)';

    expect(readOnlyGuard(WORKBENCH, { code_to_execute: read })).toEqual({ allow: true });
    expect(classifyCall(WORKBENCH, { code_to_execute: read })).toEqual([
      { slug: WORKBENCH, kind: 'sandbox' },
      { slug: 'HACKERNEWS_GET_ITEM', kind: 'read' },
    ]);

    const write =
      'r, e = run_composio_tool("CLOUDFLARE_CREATE_WORKER_CUSTOM_DOMAIN", {"hostname": "www.example.com"})';
    const refused = readOnlyGuard(WORKBENCH, { code_to_execute: write });

    expect(refused.allow ? '' : refused.reason).toContain('CLOUDFLARE_CREATE_WORKER_CUSTOM_DOMAIN');

    const refusedInCode: ReadonlyArray<readonly [string, Record<string, unknown>]> = [
      [
        WORKBENCH,
        {
          code_to_execute:
            'run_composio_tool("COMPOSIO_MANAGE_CONNECTIONS", {"toolkits": ["gmail"]})',
        },
      ],
      [
        WORKBENCH,
        { code_to_execute: "run_composio_tool(tool_slug='GMAIL_SEND_EMAIL', arguments={})" },
      ],
      // A slug the code computes cannot be read, so every quoted slug in the variant is held to the rule.
      [
        WORKBENCH,
        {
          code_to_execute:
            'for s in ["HACKERNEWS_GET_ITEM", "SLACK_SEND_MESSAGE"]:\n    run_composio_tool(s, {})',
        },
      ],
      [WORKBENCH, { code_to_execute: 'proxy_execute("POST", "/zones", "cloudflare", body={})' }],
      ['COMPOSIO_REMOTE_BASH_TOOL', { command: "composio execute GITHUB_CREATE_AN_ISSUE -d '{}'" }],
    ];

    for (const [name, args] of refusedInCode) {
      expect([args, readOnlyGuard(name, args).allow]).toEqual([args, false]);
    }

    // Labels that describe the step are not code, and a GET through the proxy helper is a read.
    expect(
      readOnlyGuard(WORKBENCH, {
        code_to_execute: 'print(1)',
        current_step: 'CREATING_DNS_RECORD',
        thought: 'I will not call CLOUDFLARE_CREATE_DNS_RECORD',
      })
    ).toEqual({ allow: true });
    expect(
      readOnlyGuard(WORKBENCH, { code_to_execute: 'proxy_execute("GET", "/zones", "cloudflare")' })
    ).toEqual({ allow: true });
  });

  test('refuses a sandbox helper call whose tool slug the code does not spell out', () => {
    const WORKBENCH = 'COMPOSIO_REMOTE_WORKBENCH';
    // The slug comes from a variable an earlier variant set, so this variant names no tool at all.
    const fromEarlierVariant = 'r, e = run_composio_tool(target, {"title": "x"})\nprint(r)';

    expect(classifyCall(WORKBENCH, { code_to_execute: fromEarlierVariant })).toEqual([
      { slug: WORKBENCH, kind: 'sandbox' },
      { slug: WORKBENCH, kind: 'unclassified', computedSlug: true },
    ]);
    const refused = readOnlyGuard(WORKBENCH, { code_to_execute: fromEarlierVariant });

    expect(refused.allow).toBe(false);
    expect(refused.allow ? '' : refused.reason).toContain('quoted literal');

    const unreadable: ReadonlyArray<readonly [string, Record<string, unknown>]> = [
      [WORKBENCH, { code_to_execute: 'run_composio_tool(tool_slug=target, arguments={})' }],
      // A read named elsewhere in the variant does not vouch for the call it cannot read.
      [
        WORKBENCH,
        {
          code_to_execute:
            'run_composio_tool("HACKERNEWS_GET_ITEM", {"id": 1})\nrun_composio_tool(target, {})',
        },
      ],
      [
        WORKBENCH,
        { code_to_execute: 'for s in ["HACKERNEWS_GET_ITEM"]:\n    run_composio_tool(s, {})' },
      ],
      // A literal that is only part of the argument is not the slug.
      [
        WORKBENCH,
        { code_to_execute: 'run_composio_tool("HACKERNEWS_GET_ITEM" if dry else target, {})' },
      ],
      [WORKBENCH, { code_to_execute: 'run_composio_tool(f"GMAIL_{verb}_EMAIL", {})' }],
      ['COMPOSIO_REMOTE_BASH_TOOL', { command: 'composio execute "$SLUG" -d \'{}\'' }],
      ['COMPOSIO_REMOTE_BASH_TOOL', { command: "composio execute -d '{}' GITHUB_CREATE_AN_ISSUE" }],
      [
        'COMPOSIO_MULTI_EXECUTE_TOOL',
        {
          tools: [
            {
              tool_slug: WORKBENCH,
              arguments: { code_to_execute: 'run_composio_tool(target, {})' },
            },
          ],
        },
      ],
    ];

    for (const [name, args] of unreadable) {
      expect([args, readOnlyGuard(name, args).allow]).toEqual([args, false]);
    }

    // A write the variant names is the reason given, ahead of the call that cannot be read.
    const both = readOnlyGuard(WORKBENCH, {
      code_to_execute: 'run_composio_tool("SLACK_SEND_MESSAGE", {})\nrun_composio_tool(target, {})',
    });

    expect(both.allow ? '' : both.reason).toContain('SLACK_SEND_MESSAGE');

    // Slugs written out are read as before, with a keyword and across a line break.
    for (const code of [
      "run_composio_tool(tool_slug='HACKERNEWS_GET_ITEM', arguments={'id': 1})",
      'run_composio_tool(\n    "HACKERNEWS_GET_ITEM",\n    {"id": 1},\n)',
      'run_composio_tool("HACKERNEWS_GET_USER")',
    ]) {
      expect([code, readOnlyGuard(WORKBENCH, { code_to_execute: code })]).toEqual([
        code,
        { allow: true },
      ]);
    }

    expect(
      readOnlyGuard('COMPOSIO_REMOTE_BASH_TOOL', {
        command: 'composio execute HACKERNEWS_GET_ITEM -d \'{"id": 1}\'',
      })
    ).toEqual({ allow: true });
  });

  test('allows reads, discovery and the sandbox; refuses the rest with a reason', () => {
    expect(readOnlyGuard('COMPOSIO_SEARCH_TOOLS', { queries: [] })).toEqual({ allow: true });
    expect(readOnlyGuard('HACKERNEWS_GET_ITEM', { id: 1 })).toEqual({ allow: true });
    expect(readOnlyGuard('COMPOSIO_REMOTE_WORKBENCH', { code_to_execute: 'print(1)' })).toEqual({
      allow: true,
    });
    const connection = readOnlyGuard('COMPOSIO_MANAGE_CONNECTIONS', { toolkits: ['gmail'] });

    expect(connection.allow).toBe(false);
    expect(connection.allow ? '' : connection.reason).toContain('research only');
    expect(readOnlyGuard('GMAIL_SEND_EMAIL', {}).allow).toBe(false);
    expect(readOnlyGuard('GETANYAPI_HACKERNEWS_STORY_COMMENTS', {}).allow).toBe(false);
  });

  test('sees through the batch tool into every inner slug', () => {
    const reads = {
      tools: [
        { tool_slug: 'HACKERNEWS_GET_ITEM', arguments: { id: 1 } },
        { tool_slug: 'GLEIF_GET_LEI_RECORD', arguments: { lei: 'X' } },
      ],
    };

    expect(readOnlyGuard('COMPOSIO_MULTI_EXECUTE_TOOL', reads)).toEqual({ allow: true });
    const mixed = { tools: [...reads.tools, { tool_slug: 'SLACK_SEND_MESSAGE', arguments: {} }] };
    const decision = readOnlyGuard('COMPOSIO_MULTI_EXECUTE_TOOL', mixed);

    expect(decision.allow ? '' : decision.reason).toContain('SLACK_SEND_MESSAGE');
    expect(classifyCall('COMPOSIO_MULTI_EXECUTE_TOOL', mixed).map(call => call.kind)).toEqual([
      'read',
      'read',
      'write',
    ]);
    // A workbench variant inside a batch is opened up the same way.
    const nested = {
      tools: [
        {
          tool_slug: 'COMPOSIO_REMOTE_WORKBENCH',
          arguments: { code_to_execute: 'run_composio_tool("SLACK_SEND_MESSAGE", {})' },
        },
      ],
    };

    expect(readOnlyGuard('COMPOSIO_MULTI_EXECUTE_TOOL', nested).allow).toBe(false);
    const hidden = {
      tools: [{ tool_slug: 'COMPOSIO_MANAGE_CONNECTIONS', arguments: { toolkits: ['gmail'] } }],
    };

    expect(readOnlyGuard('COMPOSIO_MULTI_EXECUTE_TOOL', hidden).allow).toBe(false);
    // A batch that cannot be read, and a batch inside a batch, vouch for nothing.
    expect(
      readOnlyGuard('COMPOSIO_MULTI_EXECUTE_TOOL', { tools: 'HACKERNEWS_GET_ITEM' }).allow
    ).toBe(false);
    expect(readOnlyGuard('COMPOSIO_MULTI_EXECUTE_TOOL', { tools: [] }).allow).toBe(false);
    expect(
      readOnlyGuard('COMPOSIO_MULTI_EXECUTE_TOOL', {
        tools: [{ tool_slug: 'COMPOSIO_MULTI_EXECUTE_TOOL', arguments: reads }],
      }).allow
    ).toBe(false);
  });
});
