/**
 * The classification table over a fixture set (one snippet per rule worth pinning, and one no
 * rule claims), the Markdown scanner the README groups go through, and deduplication.
 */
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { RULES, classify, inferEnvironment, shellCommands } from '../src/classify';
import { PUBLISHED_TYPECHECK, buildInventory } from '../src/inventory';
import { installerUsage, literalFences, scanMarkdown } from '../src/markdown';
import { CLASSIFICATIONS, normalizeLanguage, sha256Hex } from '../src/model';
import { FIXTURES, block, context, published } from './fixtures/examples/blocks';

const fixture = (name: string): string =>
  readFileSync(join(import.meta.dirname, 'fixtures', 'examples', name), 'utf8');

describe('classification table', () => {
  for (const item of FIXTURES) {
    test(`${item.name} is ${item.classification} by rule ${item.rule}`, () => {
      const verdict = classify(item.block, context);

      expect({ classification: verdict.classification, rule: verdict.rule }).toEqual({
        classification: item.classification,
        rule: item.rule,
      });
    });
  }

  test('the fixture set holds every classification', () => {
    const covered = new Set(FIXTURES.map(item => item.classification));

    expect(CLASSIFICATIONS.filter(name => !covered.has(name))).toEqual([]);
  });

  test('every rule names a known classification and no rule produces unclassified', () => {
    const known = new Set<string>(CLASSIFICATIONS);

    expect(RULES.filter(rule => !known.has(rule.classification)).map(rule => rule.id)).toEqual([]);
    expect(RULES.filter(rule => rule.classification === 'unclassified')).toEqual([]);
    expect(new Set(RULES.map(rule => rule.id)).size).toBe(RULES.length);
  });

  test('a static-only verdict says which credential or flow keeps it from running', () => {
    const reasons = FIXTURES.filter(item => item.classification === 'static-only').map(
      item => classify(item.block, context).reason
    );

    expect(reasons).toEqual([
      'oauth: creates or waits for a connected account, which needs a human in a browser',
      'connected-account: gmail',
      "placeholder-credential: the code hard-codes 'your_api_key'",
      'third-party-key: BRAVE_SEARCH_API_KEY',
      'connected-account: the request "Summarize my emails from today" is fulfilled only by a ' +
        'connected account; with none, the session answers with a link to connect one',
    ]);
  });

  test('a fragment names the context it needs', () => {
    const inReadme = block({
      group: 'readme-ts-packages',
      path: 'ts/packages/core/README.md',
      heading: 'Quickstart',
      language: 'typescript',
      code: 'const session = await composio.use(sessionId);',
    });

    expect(classify(inReadme, context).reason).toBe(
      'needs the earlier blocks under "Quickstart" in ts/packages/core/README.md'
    );
  });

  test('the same bytes are historical in release notes and runnable in a guide', () => {
    const code = FIXTURES[0]?.block.code ?? '';

    expect(classify(block({ language: 'typescript', code }), context).classification).toBe(
      'runnable-no-auth'
    );
    expect(
      classify(block({ group: 'docs-changelog', language: 'typescript', code }), context)
        .classification
    ).toBe('historical');
  });
});

describe('required environment', () => {
  test('reads variables, toolkits and the accounts they need off the code', () => {
    const environment = inferEnvironment(
      {
        manifest: null,
        code: [
          "import { Composio } from '@composio/core';",
          'const composio = new Composio({ apiKey: process.env.COMPOSIO_API_KEY });',
          'const exa = process.env.EXA_API_KEY;',
          "await composio.tools.execute('HACKERNEWS_GET_USER', { arguments: { username: 'pg' } });",
          "await composio.tools.execute('GITHUB_CREATE_ISSUE', { arguments: {} });",
        ].join('\n'),
      },
      context
    );

    expect(environment).toEqual({
      env: ['COMPOSIO_API_KEY', 'EXA_API_KEY'],
      toolkits: ['github', 'hackernews'],
      connectedAccounts: ['github'],
      thirdPartyKeys: ['EXA_API_KEY'],
    });
  });
});

describe('toolkit catalog', () => {
  const code = [
    "import { Composio } from '@composio/core';",
    'const composio = new Composio();',
    "const custom = { slug: 'GET_WEATHER' };",
    "await composio.tools.execute('HACKERNEWS_GET_USER', { arguments: { username: 'pg' } });",
  ].join('\n');

  test('without it, anything shaped like a tool slug names a toolkit', () => {
    expect(inferEnvironment({ code, manifest: null }, context).connectedAccounts).toEqual(['get']);
    expect(classify(block({ language: 'typescript', code }), context).rule).toBe(
      'connected-account'
    );
  });

  test('with it, a custom tool is not a toolkit and no-auth toolkits stay known', () => {
    const catalog = { ...context, knownToolkits: new Set(['github', 'gmail']) };

    expect(inferEnvironment({ code, manifest: null }, catalog)).toMatchObject({
      toolkits: ['hackernews'],
      connectedAccounts: [],
    });
    expect(classify(block({ language: 'typescript', code }), catalog).classification).toBe(
      'runnable-no-auth'
    );
  });
});

describe('shell command lines', () => {
  test('a quoted argument may span lines, and pipelines, prompts and assignments are split off', () => {
    const commands = shellCommands(
      [
        "composio run '",
        'const me = await execute("GITHUB_GET_THE_AUTHENTICATED_USER");',
        'console.log(me);',
        "'",
        '# a comment',
        '$ composio link gmail --no-wait && FOO=1 composio execute X -d \'{"a": 1}\' | jq .',
        'curl -fsSL https://composio.dev/install \\',
        '  | bash',
      ].join('\n')
    );

    expect(commands.map(command => ({ line: command.line, words: command.words }))).toEqual([
      {
        line: 1,
        words: [
          'composio',
          'run',
          '\nconst me = await execute("GITHUB_GET_THE_AUTHENTICATED_USER");\nconsole.log(me);\n',
        ],
      },
      { line: 6, words: ['composio', 'link', 'gmail', '--no-wait'] },
      { line: 6, words: ['composio', 'execute', 'X', '-d', '{"a": 1}'] },
      { line: 6, words: ['jq', '.'] },
      { line: 7, words: ['curl', '-fsSL', 'https://composio.dev/install'] },
      { line: 8, words: ['bash'] },
    ]);
  });
});

describe('Markdown scanner', () => {
  const scan = scanMarkdown(fixture('readme.md'));

  test('finds every fence with its line, language, bytes and heading', () => {
    expect(
      scan.fences.map(fence => [fence.index, fence.line, fence.language, fence.heading, fence.code])
    ).toEqual([
      [0, 5, 'bash', 'Install', 'npm install @composio/core'],
      [
        1,
        11,
        'ts',
        'Quickstart',
        "import { Composio } from '@composio/core';\n\n# not a heading: this line is inside a fence\nconst composio = new Composio();",
      ],
      [2, 20, 'python', 'Quickstart', 'print("indented")'],
      [3, 24, 'text', 'Quickstart', 'quoted output'],
      [4, 30, 'md', 'Install again', '```bash\nnpm install @composio/core\n```'],
      [5, 36, 'bash', 'Install again', 'npm install @composio/core'],
    ]);
  });

  test('keeps the fence info string and normalizes the language separately', () => {
    expect(scan.fences[1]?.info).toBe('ts title="index.ts"');
    expect(normalizeLanguage(scan.fences[1]?.language ?? '')).toBe('typescript');
  });

  test('a comment line inside a fence is not a heading', () => {
    expect(scan.headings.map(heading => heading.text)).toEqual([
      'Fixture package',
      'Install',
      'Quickstart',
      'Install again',
    ]);
  });

  test('reads the installer usage text from print_usage and nothing else', () => {
    expect(installerUsage(fixture('install.sh'))).toEqual({
      line: 4,
      text: 'Usage: install.sh [version]\n\n  install.sh "0.6.5"\n  COMPOSIO_INSTALL_DIR=/opt install.sh',
    });
    expect(installerUsage('main() {\n  echo hi\n}\n')).toBeNull();
  });

  test('extracts fences a generator writes as string literals and counts computed ones', () => {
    const source = [
      'const lines = [',
      "  '```bash',",
      "  'curl https://example.test/api/v3/tools',",
      "  '```',",
      "  '```json',",
      '  JSON.stringify(body, null, 2),',
      "  '```',",
      '];',
    ].join('\n');

    expect(literalFences(source)).toEqual({
      literal: [{ line: 2, language: 'bash', code: 'curl https://example.test/api/v3/tools' }],
      computed: 1,
    });
  });
});

describe('deduplication', () => {
  const install = 'npm install @composio/core';
  const blocks = [
    block({
      group: 'readme-root',
      path: 'README.md',
      index: 0,
      line: 12,
      heading: 'TypeScript',
      language: 'bash',
      code: install,
    }),
    block({
      group: 'readme-ts-packages',
      path: 'ts/packages/core/README.md',
      index: 0,
      line: 8,
      heading: 'Install',
      language: 'bash',
      code: install,
    }),
    block({
      group: 'docs-guides',
      path: 'docs/content/docs/quickstart.mdx',
      index: 3,
      line: 40,
      tab: 'pm=npm',
      language: 'bash',
      code: install,
    }),
    block({
      group: 'docs-guides',
      path: 'docs/content/docs/quickstart.mdx',
      index: 4,
      line: 46,
      tab: 'pm=pnpm',
      language: 'bash',
      code: 'pnpm add @composio/core',
    }),
  ];
  const inventory = buildInventory(blocks, context);

  test('identical bytes are one entry that keeps every location', () => {
    expect(inventory.blocks).toHaveLength(4);
    expect(inventory.entries).toHaveLength(2);
    const entry = inventory.entries.find(candidate => candidate.code === install);

    expect(entry?.sha256).toBe(sha256Hex(install));
    expect(entry?.id).toBe(`ex-${sha256Hex(install).slice(0, 12)}`);
    expect(entry?.locations).toEqual([
      {
        group: 'docs-guides',
        path: 'docs/content/docs/quickstart.mdx',
        index: 3,
        line: 40,
        heading: null,
        tab: 'pm=npm',
      },
      {
        group: 'readme-root',
        path: 'README.md',
        index: 0,
        line: 12,
        heading: 'TypeScript',
        tab: null,
      },
      {
        group: 'readme-ts-packages',
        path: 'ts/packages/core/README.md',
        index: 0,
        line: 8,
        heading: 'Install',
        tab: null,
      },
    ]);
  });

  test('counts say blocks by group and language, and entries by classification', () => {
    expect(inventory.counts.byGroup['docs-guides']).toBe(2);
    expect(inventory.counts.byGroup['readme-root']).toBe(1);
    expect(inventory.counts.byGroup['install-script']).toBe(0);
    expect(inventory.counts.byLanguage).toEqual({ bash: 4 });
    expect(inventory.counts.byClassification['shell-install']).toBe(2);
  });

  test('bytes published both as history and as a live guide stay a live entry', () => {
    const code = FIXTURES[0]?.block.code ?? '';
    const both = buildInventory(
      [
        block({
          group: 'docs-changelog',
          path: 'docs/content/changelog/2026-01-01.mdx',
          language: 'typescript',
          code,
        }),
        block({ language: 'typescript', code }),
      ],
      context
    );

    expect(both.entries).toHaveLength(1);
    expect(both.entries[0]?.classification).toBe('runnable-no-auth');
    expect(both.entries[0]?.locations).toHaveLength(2);
  });

  test('every fixture gets an entry with coverage that matches its classification', () => {
    const all = buildInventory(published(FIXTURES), context);
    const live = Object.fromEntries(
      all.entries.map(entry => [`${entry.classification}/${entry.rule}`, entry.coverage.live])
    );

    expect(live).toEqual({
      // Runnable with nothing assigned is work not done, never an exclusion.
      'runnable-no-auth/no-auth': 'uncovered',
      'runnable-offline-fixture/offline': 'executed',
      'static-only/account-task': 'excluded',
      'static-only/auth-flow': 'excluded',
      'static-only/connected-account': 'excluded',
      'static-only/placeholder-credential': 'excluded',
      'static-only/third-party-key': 'excluded',
      'fragment/code-fragment': 'none',
      'fragment/relative-import': 'none',
      'fragment/twoslash-cut': 'none',
      'output-block/text': 'none',
      'shell-install/shell-install': 'none',
      'shell-install/installer-usage': 'executed',
      'shell-cli/composio-cli': 'blocked',
      'shell-other/shell-other': 'none',
      'api-curl/curl-api': 'excluded',
      'config-data/data': 'none',
      'config-data/env-file': 'none',
      'diagram/diagram': 'none',
      'historical/changelog': 'none',
      'historical/previous-version-tab': 'none',
      'unclassified/none': 'none',
    });
  });

  test('complete code is type-checked against published packages whether or not it runs', () => {
    const all = buildInventory(published(FIXTURES), context);

    const checked = (rule: string) =>
      all.entries.find(entry => entry.rule === rule)?.coverage.static ?? [];

    for (const rule of ['no-auth', 'offline', 'auth-flow', 'connected-account', 'account-task']) {
      expect(checked(rule)).toContain(PUBLISHED_TYPECHECK);
    }

    expect(checked('code-fragment')).not.toContain(PUBLISHED_TYPECHECK);
    expect(checked('shell-install')).not.toContain(PUBLISHED_TYPECHECK);
  });

  test("a quickstart that asks for the reader's mail is static-only and says so", () => {
    const fixture = FIXTURES.find(item => item.rule === 'account-task');

    if (fixture === undefined) throw new Error('no account-task fixture');

    const verdict = classify(fixture.block, context);

    expect(verdict.classification).toBe('static-only');
    expect(verdict.reason).toContain('connected-account');
    expect(verdict.reason).toContain('Summarize my emails from today');
  });

  test('the same code asking for public data stays runnable', () => {
    const block = FIXTURES.find(item => item.rule === 'account-task')?.block;

    if (block === undefined) throw new Error('no account-task fixture');

    const publicData = {
      ...block,
      code: block.code.replace('Summarize my emails from today', 'Who is pg on Hacker News?'),
    };

    expect(classify(publicData, context).classification).toBe('runnable-no-auth');
  });
});
