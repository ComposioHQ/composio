import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { z } from 'zod';

// Run the published script with mocked services. No accounts or network required.
const page = readFileSync(new URL('../../content/examples/mailtrap-email-qa.mdx', import.meta.url), 'utf8');
const source = page.match(/```typescript title="email_qa.ts"\n([\s\S]*?)\n```/)?.[1];
if (!source) throw new Error('Missing Mailtrap TypeScript example');
const compiled = new Bun.Transpiler({ loader: 'ts' }).transformSync(source.replace(/^import .*;\n/gm, ''));
const runExample = new Function(
  'Composio', 'SessionPreset', 'OpenAIAgentsProvider', 'Agent', 'run', 'tool', 'z',
  'process', 'console', 'fetch', 'randomUUID', 'sleep',
  `return (async () => { ${compiled} })();`,
);
const names = ['Subject', 'CTA text', 'Image src', 'Link status'];
const passing = () => ({ passed: true, summary: 'mock verdict', checks: names.map((name) => ({ name, passed: true, detail: '' })) });

const scenarios = [
  { name: 'complete verdict', verdict: passing(), exit: 0 },
  { name: 'empty verdict', verdict: { ...passing(), checks: [] }, exit: 1 },
  { name: 'missing check', verdict: { ...passing(), checks: passing().checks.slice(1) }, exit: 1 },
  { name: 'duplicate check', verdict: { ...passing(), checks: [...passing().checks.slice(1), passing().checks[1]] }, exit: 1 },
  { name: 'extra check', verdict: { ...passing(), checks: [...passing().checks, passing().checks[0]] }, exit: 1 },
  { name: 'failed check', verdict: { ...passing(), checks: passing().checks.map((c, i) => ({ ...c, passed: i !== 1 })) }, exit: 1 },
  { name: 'overall failure', verdict: { ...passing(), passed: false }, exit: 1 },
];

for (const scenario of scenarios) {
  test(`Mailtrap example: ${scenario.name} gates Slack and exit together`, async () => {
    const result = await exercise(scenario.verdict);
    expect(result.exit).toBe(scenario.exit);
    expect(result.report.startsWith(scenario.exit === 0 ? 'PASS ' : 'FAIL ')).toBe(true);
    expect(result.events).toEqual(['send', 'agent', 'report', 'delete']);
  });
}

test('Mailtrap example checks the broken template and rejects unsafe URLs and redirects', async () => {
  const verdict = passing();
  verdict.checks[1].passed = false;
  verdict.checks[1].detail = '<img> & <!channel>';
  const result = await exercise(verdict, { broken: true });
  expect(result.exit).toBe(1);
  expect(result.report).toContain('&lt;img&gt; &amp; &lt;!channel&gt;');
});

test('Mailtrap example fails on send, agent, or Slack errors and cleans up sessions', async () => {
  for (const failure of ['send', 'agent', 'slack'] as const) {
    const result = await exercise(passing(), { failure });
    expect(result.error).toBeDefined();
    expect(result.exit).toBeUndefined();
    if (failure !== 'send') expect(result.events.at(-1)).toBe('delete');
    if (failure !== 'slack') expect(result.report).toBe('');
  }
});

async function exercise(verdict: ReturnType<typeof passing>, options: { broken?: boolean; failure?: 'send' | 'agent' | 'slack' } = {}) {
  const events: string[] = [];
  let exit: number | undefined;
  let report = '';
  const session = {
    tools: async () => ['MAILTRAP_LIST_MESSAGES', 'MAILTRAP_GET_MESSAGE_HTML', 'SLACK_SEND_MESSAGE'].map((name) => ({ name })),
    execute: async (slug: string, args: { channel: string; markdown_text: string }) => {
      expect(slug).toBe('SLACK_SEND_MESSAGE');
      expect(args.channel).toBe('C_EMAIL_QA');
      events.push('report');
      report = args.markdown_text;
      return { resultType: options.failure === 'slack' ? 'failed' : 'completed', error: null };
    },
    delete: async () => { events.push('delete'); },
  };
  class Composio {
    connectedAccounts = { list: async () => ({ items: [{ id: 'ca_mailtrap' }] }) };
    async create(userId: string, config: Record<string, unknown>) {
      expect(userId).toBe('email-qa-agent');
      expect(config.sessionPreset).toBe('direct-tools');
      expect(config.connectedAccounts).toEqual({ mailtrap: 'ca_mailtrap' });
      expect(config.tools).toEqual({
        mailtrap: { enable: ['MAILTRAP_LIST_MESSAGES', 'MAILTRAP_GET_MESSAGE_HTML'] },
        slack: { enable: ['SLACK_SEND_MESSAGE'] },
      });
      return session;
    }
  }
  const fetchMock = async (url: string, init: RequestInit) => {
    expect(url).toBe('https://sandbox.api.mailtrap.io/api/send/123');
    expect(init.method).toBe('POST');
    const body = z.object({ to: z.array(z.object({ email: z.string() })), html: z.string() }).parse(JSON.parse(String(init.body)));
    expect(body.to).toEqual([{ email: 'qa+12345678@example.com' }]);
    expect(body.html).toContain(options.broken ? 'Click here' : 'Confirm my email');
    events.push('send');
    return new Response('', { status: options.failure === 'send' ? 500 : 200 });
  };
  const agentRun = async (agent: { tools: { name: string; execute?: (args: { urls: string[] }) => Promise<unknown> }[] }) => {
    events.push('agent');
    expect(agent.tools.map((t) => t.name)).toEqual(['MAILTRAP_LIST_MESSAGES', 'MAILTRAP_GET_MESSAGE_HTML', 'check_links']);
    if (options.failure === 'agent') throw new Error('Agent failed');
    // Exercise the real local tool with a network mock that rejects any unexpected request.
    const requests: string[] = [];
    const linkFetch = async (url: string, init: RequestInit) => {
      requests.push(url);
      expect(init.redirect).toBe('manual');
      expect(new URL(url).hostname).toBe('docs.composio.dev');
      if (url.endsWith('/redirect')) return new Response(null, { status: 302, headers: { location: 'https://127.0.0.1/' } });
      if (url.endsWith('/relative')) return new Response(null, { status: 302, headers: { location: '/ok' } });
      if (url.endsWith('/loop')) return new Response(null, { status: 302, headers: { location: '/loop' } });
      if (url.endsWith('/fallback') && init.method === 'HEAD') return new Response(null, { status: 405 });
      return new Response(null, { status: url.endsWith('/missing') ? 404 : 200 });
    };
    network = linkFetch;
    const blocked = ['http://docs.composio.dev/', 'https://127.0.0.1/', 'https://docs.composio.dev.evil.test/', 'https://docs.composio.dev:8443/', 'not a URL'];
    const urls = [...blocked, ...['ok', 'missing', 'redirect', 'relative', 'loop', 'fallback'].map((p) => `https://docs.composio.dev/${p}`)];
    const links = agent.tools.find((t) => t.name === 'check_links')!;
    expect(await links.execute!({ urls })).toEqual(Object.fromEntries([
      ...blocked.map((url) => [url, 'host not allowed']),
      ...[['ok', 200], ['missing', 404], ['redirect', 'host not allowed'], ['relative', 200], ['loop', 0], ['fallback', 200]].map(([path, code]) => [`https://docs.composio.dev/${path}`, code]),
    ]));
    expect(requests.filter((url) => url.endsWith('/loop'))).toHaveLength(6);
    return { finalOutput: verdict };
  };
  let network = fetchMock;
  let error: unknown;
  try {
    await runExample(
      Composio, { DIRECT_TOOLS: 'direct-tools' }, class {},
      class { constructor(config: object) { Object.assign(this, config); } }, agentRun, (t: unknown) => t, z,
      { loadEnvFile() {}, argv: options.broken ? ['--broken'] : [], env: { MAILTRAP_INBOX_ID: '123', SLACK_CHANNEL: 'C_EMAIL_QA' }, exit: (code: number) => { exit = code; } },
      { log() {} }, (url: string, init: RequestInit) => network(url, init), () => '12345678-0000', async () => {},
    );
  } catch (caught) { error = caught; }
  if (!options.failure && error) throw error;
  return { exit, report, events, error };
}
