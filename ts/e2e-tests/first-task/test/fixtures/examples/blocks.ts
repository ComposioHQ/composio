/**
 * Fixture blocks for the examples tests: one published snippet per classification rule worth
 * pinning, and one in a language no rule claims.
 */
import type { ClassifyContext } from '../../../src/examples/classify';
import type { Block, Classification } from '../../../src/examples/model';

export const context: ClassifyContext = {
  projectKeyEnv: 'COMPOSIO_API_KEY',
  suppliedEnv: ['COMPOSIO_API_KEY', 'ANTHROPIC_API_KEY', 'OPENAI_API_KEY'],
};

export const block = (fields: Partial<Block> & Pick<Block, 'language' | 'code'>): Block => ({
  group: 'docs-guides',
  path: 'docs/content/docs/fixture.mdx',
  index: 0,
  line: 1,
  heading: null,
  tab: null,
  info: fields.language,
  kind: 'fence',
  docsValidation: null,
  manifest: null,
  importedBy: null,
  ...fields,
});

export interface ClassifiedFixture {
  readonly name: string;
  readonly classification: Classification;
  readonly rule: string;
  readonly block: Block;
}

const lines = (...text: ReadonlyArray<string>): string => text.join('\n');

export const FIXTURES: ReadonlyArray<ClassifiedFixture> = [
  {
    name: 'complete TypeScript program calling a no-auth tool',
    classification: 'runnable-no-auth',
    rule: 'no-auth',
    block: block({
      language: 'typescript',
      code: lines(
        "import { Composio } from '@composio/core';",
        '',
        'const composio = new Composio();',
        "const result = await composio.tools.execute('HACKERNEWS_GET_USER', {",
        "  arguments: { username: 'pg' },",
        '});',
        'console.log(result);'
      ),
    }),
  },
  {
    name: 'complete Python program that never builds a client',
    classification: 'runnable-offline-fixture',
    rule: 'offline',
    block: block({
      language: 'python',
      code: lines('import json', '', 'print(json.dumps({"answer": 42}))'),
    }),
  },
  {
    name: 'program that starts an OAuth flow',
    classification: 'static-only',
    rule: 'auth-flow',
    block: block({
      language: 'python',
      code: lines(
        'from composio import Composio',
        '',
        'composio = Composio()',
        'session = composio.create(user_id="user_123")',
        'request = session.authorize("github")',
        'print(request.redirect_url)'
      ),
    }),
  },
  {
    name: 'program naming a tool that needs a connected account',
    classification: 'static-only',
    rule: 'connected-account',
    block: block({
      language: 'typescript',
      code: lines(
        "import { Composio } from '@composio/core';",
        '',
        'const composio = new Composio();',
        "await composio.tools.execute('GMAIL_SEND_EMAIL', {",
        "  userId: 'user_123',",
        "  arguments: { recipient_email: 'a@b.com' },",
        '});'
      ),
    }),
  },
  {
    name: 'program with a credential literal the reader must replace',
    classification: 'static-only',
    rule: 'placeholder-credential',
    block: block({
      language: 'typescript',
      code: lines(
        "import { Composio } from '@composio/core';",
        '',
        "const composio = new Composio({ apiKey: 'your_api_key' });",
        "console.log(await composio.tools.get('default', 'HACKERNEWS_GET_USER'));"
      ),
    }),
  },
  {
    name: 'program reading a key the suite does not hold',
    classification: 'static-only',
    rule: 'third-party-key',
    block: block({
      language: 'typescript',
      code: lines(
        "import { Composio } from '@composio/core';",
        '',
        'const composio = new Composio();',
        'const search = process.env.BRAVE_SEARCH_API_KEY;',
        "console.log(search, await composio.tools.get('default', 'HACKERNEWS_GET_USER'));"
      ),
    }),
  },
  {
    name: 'statement that relies on an earlier block',
    classification: 'fragment',
    rule: 'code-fragment',
    block: block({
      language: 'typescript',
      code: 'const session = await composio.use(sessionId);',
    }),
  },
  {
    name: 'block that imports a file the page has the reader create',
    classification: 'fragment',
    rule: 'relative-import',
    block: block({
      language: 'typescript',
      code: lines("import { composio } from './composio';", '', 'console.log(composio);'),
    }),
  },
  {
    name: 'block whose visible part follows a twoslash prelude',
    classification: 'fragment',
    rule: 'twoslash-cut',
    block: block({
      language: 'typescript',
      code: lines(
        "import { Composio } from '@composio/core';",
        'const composio = new Composio();',
        '// ---cut---',
        "const session = await composio.create('user_123');"
      ),
    }),
  },
  {
    name: 'program output shown to the reader',
    classification: 'output-block',
    rule: 'text',
    block: block({ language: 'text', code: 'Connected: gmail (ca_abc123)' }),
  },
  {
    name: 'package installation',
    classification: 'shell-install',
    rule: 'shell-install',
    block: block({ language: 'bash', code: 'npm install @composio/core' }),
  },
  {
    name: 'the usage text of the installer',
    classification: 'shell-install',
    rule: 'installer-usage',
    block: block({
      group: 'install-script',
      path: 'install.sh',
      kind: 'usage-text',
      language: 'text',
      code: lines('Usage: install.sh [version]', '', '  install.sh 0.6.5'),
    }),
  },
  {
    name: 'documented CLI command',
    classification: 'shell-cli',
    rule: 'composio-cli',
    block: block({
      group: 'docs-cli-setup',
      language: 'bash',
      code: lines('# connect an account', 'composio link gmail --no-wait'),
    }),
  },
  {
    name: 'shell that is neither an install nor the CLI',
    classification: 'shell-other',
    rule: 'shell-other',
    block: block({
      language: 'bash',
      code: lines('git clone https://github.com/ComposioHQ/composio.git', 'cd composio'),
    }),
  },
  {
    name: 'curl against the REST API',
    classification: 'api-curl',
    rule: 'curl-api',
    block: block({
      group: 'docs-reference',
      language: 'bash',
      code: lines(
        'curl https://backend.composio.dev/api/v3/tools \\',
        '  -H "x-api-key: $COMPOSIO_API_KEY"'
      ),
    }),
  },
  {
    name: 'JSON configuration',
    classification: 'config-data',
    rule: 'data',
    block: block({
      language: 'json',
      code: '{ "mcpServers": { "composio": { "url": "https://example.test" } } }',
    }),
  },
  {
    name: 'the body of an env file in a shell fence',
    classification: 'config-data',
    rule: 'env-file',
    block: block({
      language: 'bash',
      code: lines('COMPOSIO_API_KEY=your_key', 'OPENAI_API_KEY=sk-...'),
    }),
  },
  {
    name: "quickstart whose request needs the reader's own mailbox",
    classification: 'static-only',
    rule: 'account-task',
    block: block({
      language: 'python',
      code: lines(
        'from composio import Composio',
        'from agents import Agent, Runner',
        '',
        'composio = Composio()',
        'session = composio.create(user_id="user_123")',
        'agent = Agent(name="Assistant", tools=session.tools())',
        'print(Runner.run_sync(agent, "Summarize my emails from today").final_output)'
      ),
    }),
  },
  {
    name: 'Mermaid diagram',
    classification: 'diagram',
    rule: 'diagram',
    block: block({ language: 'mermaid', code: lines('graph TD', '  agent --> composio') }),
  },
  {
    name: 'code in release notes',
    classification: 'historical',
    rule: 'changelog',
    block: block({
      group: 'docs-changelog',
      path: 'docs/content/changelog/2026-01-01.mdx',
      language: 'typescript',
      code: "const tools = await composio.getTools({ apps: ['github'] });",
    }),
  },
  {
    name: 'the retired half of a migration pair',
    classification: 'historical',
    rule: 'previous-version-tab',
    block: block({
      tab: 'sdk=Python (previous)',
      language: 'python',
      code: lines('from composio import ComposioToolSet', '', 'toolset = ComposioToolSet()'),
    }),
  },
  {
    name: 'a language no rule claims',
    classification: 'unclassified',
    rule: 'none',
    block: block({ language: 'rust', code: 'fn main() { println!("hello"); }' }),
  },
];

/** The fixtures at distinct positions of one file per source group, as an extraction would yield them. */
export const published = (fixtures: ReadonlyArray<ClassifiedFixture>): ReadonlyArray<Block> => {
  const next = new Map<string, number>();
  return fixtures.map(fixture => {
    const index = next.get(fixture.block.path) ?? 0;
    next.set(fixture.block.path, index + 1);
    return { ...fixture.block, index, line: 10 * (index + 1) };
  });
};
