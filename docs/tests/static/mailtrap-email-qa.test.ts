import { expect, test } from 'bun:test';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';

// Run the published script with mocked services. No accounts or network required.
const page = readFileSync(new URL('../../content/examples/mailtrap-email-qa.mdx', import.meta.url), 'utf8');
const source = page.match(/```typescript title="email_qa.ts"\n([\s\S]*?)\n```/)?.[1];
if (!source) throw new Error('Missing Mailtrap TypeScript example');
const compiled = new Bun.Transpiler({ loader: 'ts' }).transformSync(source.replace(/^import .*;\n/gm, ''));
const runExample = new Function(
  'Composio', 'SessionPreset', 'OpenAIAgentsProvider', 'Agent', 'run', 'tool', 'z',
  'process', 'console', 'fetch', 'randomUUID', 'sleep', 'existsSync',
  `return (async () => { ${compiled} })();`,
);
const names = ['Subject', 'CTA text', 'Image src', 'Link status'];
const passing = () => ({ passed: true, summary: 'mock verdict', checks: names.map((name) => ({ name, passed: true, detail: '' })) });

test('both TypeScript scripts accept CI environment variables without .env and load a local file when present', () => {
  const directory = mkdtempSync(join(tmpdir(), 'mailtrap-env-'));
  try {
    for (const filename of ['setup.ts', 'email_qa.ts']) {
      const snippet = page.match(new RegExp('```typescript title="' + filename.replace('.', '\\.') + '"\\n([\\s\\S]*?)\\n```'))?.[1];
      if (!snippet) throw new Error(`Missing ${filename}`);
      const initialization = snippet.slice(0, snippet.indexOf('const USER_ID')).replace(/^import .*;\n/gm, '');
      const code = `import { existsSync } from 'node:fs';\n${initialization}\nconsole.log(process.env.MAILTRAP_ENV_TEST);`;
      for (const filePresent of [false, true]) {
        const envFile = join(directory, '.env');
        if (filePresent) writeFileSync(envFile, 'MAILTRAP_ENV_TEST=local-file\n');
        else rmSync(envFile, { force: true });
        const result = spawnSync('node', ['--input-type=module', '-e', code], {
          cwd: directory,
          env: { ...process.env, MAILTRAP_ENV_TEST: filePresent ? undefined : 'ci-secret' },
          encoding: 'utf8',
        });
        expect(result.stderr).toBe('');
        expect(result.status).toBe(0);
        expect(result.stdout.trim()).toBe(filePresent ? 'local-file' : 'ci-secret');
      }
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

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

test('link statuses and redirects survive a rejected response-body cancellation', async () => {
  expect((await exercise(passing(), { cancelFailure: true })).exit).toBe(0);
});

test('verdict text cannot add log lines or terminal control sequences', async () => {
  const verdict = passing();
  verdict.summary = 'summary\nforged line\x1b[2K';
  verdict.checks[0].name = 'Subject\rhidden';
  verdict.checks[0].detail = 'detail\x9b2K\u2028extra line';
  const result = await exercise(verdict);
  expect(result.exit).toBe(1);
  expect(result.logs.some((line) => line.includes('summary\\nforged line'))).toBe(true);
  for (const line of result.logs) expect(line).not.toMatch(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/);
});

async function exercise(verdict: ReturnType<typeof passing>, options: { broken?: boolean; cancelFailure?: boolean; failure?: 'send' | 'agent' | 'slack' } = {}) {
  const events: string[] = [];
  const logs: string[] = [];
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
    let openedBodies = 0;
    let cancelledBodies = 0;
    const linkFetch = async (url: string, init: RequestInit) => {
      expect(cancelledBodies).toBe(openedBodies);
      requests.push(url);
      expect(init.redirect).toBe('manual');
      expect(new URL(url).hostname).toBe('docs.composio.dev');
      const response = (status: number, location?: string) => {
        openedBodies++;
        const body = new ReadableStream({ async cancel() {
          await Promise.resolve();
          cancelledBodies++;
          if (options.cancelFailure) throw new Error('Body already errored');
        } });
        return new Response(body, { status, headers: location ? { location } : undefined });
      };
      if (url.endsWith('/redirect')) return response(302, 'https://127.0.0.1/');
      if (url.endsWith('/relative')) return response(302, '/ok');
      if (url.endsWith('/loop')) return response(302, '/loop');
      if (url.endsWith('/invalid-location')) return response(302, 'http://[');
      if (url.endsWith('/fallback') && init.method === 'HEAD') return response(405);
      return response(url.endsWith('/missing') ? 404 : 200);
    };
    network = linkFetch;
    const blocked = ['http://docs.composio.dev/', 'https://127.0.0.1/', 'https://docs.composio.dev.evil.test/', 'https://docs.composio.dev:8443/', 'not a URL'];
    const urls = [...blocked, ...['ok', 'missing', 'redirect', 'relative', 'loop', 'fallback', 'invalid-location'].map((p) => `https://docs.composio.dev/${p}`)];
    const links = agent.tools.find((t) => t.name === 'check_links')!;
    expect(await links.execute!({ urls })).toEqual(Object.fromEntries([
      ...blocked.map((url) => [url, 'host not allowed']),
      ...[['ok', 200], ['missing', 404], ['redirect', 'host not allowed'], ['relative', 200], ['loop', 0], ['fallback', 200], ['invalid-location', 0]].map(([path, code]) => [`https://docs.composio.dev/${path}`, code]),
    ]));
    expect(cancelledBodies).toBe(openedBodies);
    expect(requests.filter((url) => url.endsWith('/loop'))).toHaveLength(6);
    const requestCount = requests.length;
    await expect(links.execute!({ urls: Array(51).fill('https://docs.composio.dev/ok') })).rejects.toThrow('at most 50');
    expect(requests).toHaveLength(requestCount);
    return { finalOutput: verdict };
  };
  let network = fetchMock;
  let error: unknown;
  try {
    await runExample(
      Composio, { DIRECT_TOOLS: 'direct-tools' }, class {},
      class { constructor(config: object) { Object.assign(this, config); } }, agentRun, (t: unknown) => t, z,
      { loadEnvFile() {}, argv: options.broken ? ['--broken'] : [], env: { MAILTRAP_INBOX_ID: '123', SLACK_CHANNEL: 'C_EMAIL_QA' }, exit: (code: number) => { exit = code; } },
      { log: (line: string) => { logs.push(line); } }, (url: string, init: RequestInit) => network(url, init), () => '12345678-0000', async () => {}, existsSync,
    );
  } catch (caught) { error = caught; }
  if (!options.failure && error) throw error;
  return { exit, report, events, error, logs };
}
