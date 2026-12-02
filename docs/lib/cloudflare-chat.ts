import { z } from 'zod';

const chatResponse = z.object({
  choices: z.array(z.object({
    message: z.object({ content: z.string().trim().min(1) }),
  })).min(1),
  chunks: z.array(z.object({
    item: z.object({
      key: z.string().url(),
      metadata: z.object({ title: z.string().optional() }).optional(),
    }),
  })).default([]),
});

export type ChatTurn = { role: 'user' | 'assistant'; content: string };

export async function getCloudflareAnswer(
  apiUrl: string,
  messages: ChatTurn[],
  signal: AbortSignal,
): Promise<string> {
  const response = await fetch(`${apiUrl.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    // ponytail: one JSON response per turn; add streaming if answer latency warrants it.
    body: JSON.stringify({
      messages,
      stream: false,
      ...(messages.length > 1 && {
        ai_search_options: { query_rewrite: { enabled: true } },
      }),
    }),
  });
  if (!response.ok) throw new Error(`Docs chat returned HTTP ${response.status}`);
  const data = chatResponse.parse(await response.json());
  const sources = new Map<string, string>();
  for (const { item } of data.chunks) {
    const url = new URL(item.key);
    if (url.origin !== 'https://docs.composio.dev') continue;
    const href = `${url.pathname}${url.hash}`;
    sources.set(href, item.metadata?.title || url.pathname);
    if (sources.size === 3) break;
  }
  const citations = [...sources].map(([href, title]) =>
    `[${title.replace(/[\[\]\\]/g, '')}](${href.replace(/[()]/g, encodeURIComponent)})`,
  );
  return data.choices[0].message.content +
    (citations.length ? `\n\nSources: ${citations.join(' · ')}` : '');
}
