import { afterEach, expect, mock, test } from 'bun:test';
import { getCloudflareAnswer } from '@/lib/cloudflare-chat';

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

test('Cloudflare chat sends conversation history and renders validated docs citations', async () => {
  const requests: Array<{ url: string; body: string; signal: AbortSignal | null | undefined }> = [];
  globalThis.fetch = mock(async (url, options) => {
    requests.push({ url: String(url), body: String(options?.body), signal: options?.signal });
    return Response.json({
      choices: [{ message: { content: 'Create a session with composio.create().' } }],
      chunks: [
        { item: { key: 'https://docs.composio.dev/docs/sessions/create-and-reuse', metadata: { title: 'Create and reuse' } } },
        { item: { key: 'https://docs.composio.dev/docs/sessions/create-and-reuse', metadata: { title: 'Create and reuse' } } },
        { item: { key: 'https://other.example/ignore', metadata: { title: 'Untrusted' } } },
      ],
    });
  });
  const messages = [
    { role: 'user' as const, content: 'How do I create a session?' },
    { role: 'assistant' as const, content: 'Use composio.create().' },
    { role: 'user' as const, content: 'Can I reuse it?' },
  ];
  const signal = new AbortController().signal;
  const answer = await getCloudflareAnswer('https://mcp.docs.composio.dev/', messages, signal);
  expect(requests).toEqual([{
    url: 'https://mcp.docs.composio.dev/chat/completions',
    body: JSON.stringify({ messages, stream: false, ai_search_options: { query_rewrite: { enabled: true } } }),
    signal,
  }]);
  expect(answer).toBe('Create a session with composio.create().\n\nSources: [Create and reuse](/docs/sessions/create-and-reuse)');
});

test('Cloudflare chat reports HTTP and malformed-answer failures', async () => {
  const signal = new AbortController().signal;
  globalThis.fetch = mock(async () => new Response('Rate limited', { status: 429 }));
  await expect(getCloudflareAnswer('https://mcp.docs.composio.dev', [], signal)).rejects.toThrow('HTTP 429');
  globalThis.fetch = mock(async () => Response.json({ choices: [] }));
  await expect(getCloudflareAnswer('https://mcp.docs.composio.dev', [], signal)).rejects.toThrow();
});
