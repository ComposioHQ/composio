# Composio Docs

Documentation site for Composio, built with [Fumadocs](https://fumadocs.dev/).

For issue triage, review, validation, and publication, follow [Change the Composio docs](CONTRIBUTING.md).

## Getting Started

```bash
bun install
bun run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Project Structure

```
docs/
├── app/                  # Next.js app router
├── content/              # MDX content
│   ├── docs/
│   ├── examples/
│   ├── changelog/
│   └── reference/
├── components/           # React components
├── lib/                  # Utilities
└── public/               # Static assets
```

## Social Preview Images

`app/api/og/route.tsx` renders `/api/og` cards. Titles and descriptions apply `textWrap: 'balance'` only when they contain whitespace: Satori undermeasures balanced text that cannot wrap, which shifts single-word titles right. Preview with `/api/og?title=Firewall&description=Block+tool+calls+and+tool+results+you+don%27t+want+your+agent+to+act+on`; add `theme=light` for the light variant.

## Adding Content

Create an `.mdx` file in `content/`, add frontmatter, then add to `meta.json`:

```mdx
---
title: Page Title
description: Brief description
---

Content here...
```

### Components

```mdx
<Tabs items={['Python', 'TypeScript']}>
  <Tab value="Python">...</Tab>
  <Tab value="TypeScript">...</Tab>
</Tabs>

<Callout type="info">Note</Callout>

<Cards>
  <Card title="Title" href="/path" />
</Cards>
```

### Sidebar

Each folder has `meta.json` for ordering:

```json
{
  "pages": ["page-one", "page-two"]
}
```

## TypeScript Code Blocks

All TypeScript code blocks in MDX files are **type-checked at build time** using Twoslash. This ensures docs stay in sync with the SDK.

- Use `// @noErrors` to skip checking for partial snippets
- Use `// ---cut---` to hide setup code from output
- Run `bun run build` locally to validate before pushing

See the [Twoslash guide](agent-guidance/context/twoslash.md) for complete example patterns and troubleshooting.

## Redirects

Define permanent redirects in `next.config.mjs` and cover legacy entry points in `tests/integration/redirects.test.ts`. `/docs/getting-started` redirects to `/docs/quickstart` so stale links found by agents still reach the current guide.

Keep legacy redirects topic-specific. Requests ending in `.md` and legacy `/llms.mdx/` requests must target a Markdown representation, not an HTML guide. The redirect integration tests cover the seven DEVREL-304 entry points, their response formats, content negotiation, and unknown routes that must remain 404s.

## Search

Set `NEXT_PUBLIC_AI_SEARCH_URL=https://mcp.docs.composio.dev` to replace the docs search modal with Cloudflare AI Search, using the same snippet as landing. The existing search button, mobile icon, and Cmd/Ctrl+K shortcut open it. The browser calls `POST https://mcp.docs.composio.dev/search`. Use the public base URL, **not** `/mcp`. No API token belongs in a `NEXT_PUBLIC_*` variable. Snippet analytics and branding are disabled.

Set `NEXT_PUBLIC_AI_CHAT_ENABLED=true` as well to send Ask AI conversations to `POST https://mcp.docs.composio.dev/chat/completions`. Ask AI keeps the existing sidebar, Markdown and code rendering, Stop, and New chat. Follow-up turns include conversation history and enable query rewriting. Answers appear when the full response arrives and include up to three retrieved docs links. History stays in memory until reload. This mode does not call Eve or its eager-search endpoint.

Configure the flags separately for Development, Preview, and Production. Locally, put them in `.env.local`. On Vercel, add them to the corresponding project environments and redeploy: Next.js embeds public variables at build time. Enable both flags in Preview first, then Production after verification. Use the current Cloudflare limits, as agreed for this rollout.

In the Cloudflare docs AI Search instance, enable the public endpoint for search and chat. Under **Settings > Public Endpoint > Authorized hosts**, allow `https://docs.composio.dev`, the exact preview origin, and the development origin (for example, `http://localhost:3000`). CORS does not prevent direct scripted calls. See [Cloudflare public endpoints](https://developers.cloudflare.com/ai-search/api/search/public-endpoint/).

When the URL is unset, search uses Algolia if `NEXT_PUBLIC_ALGOLIA_SEARCH_API_KEY` is configured, or local Fumadocs `/api/search` otherwise. If the snippet fails to load, the existing search modal remains available. API failures inside the loaded snippet show its error state. When the chat flag is unset, Ask AI uses Eve.

The retired KB's `/kb/search` UI used `/api/knowledge-search` and its keyword/semantic search service. The KB removal left those utilities and Algolia sync scripts in place. Index cleanup and old backend removal are separate work.

Legacy Algolia configuration:

```bash
NEXT_PUBLIC_ALGOLIA_APP_ID=62HI9PQZ1L # optional; default shown
NEXT_PUBLIC_ALGOLIA_SEARCH_API_KEY=...
NEXT_PUBLIC_ALGOLIA_INDEX_NAME=docs_composio # optional; default shown
```

Sync the Algolia index with an admin key:

```bash
ALGOLIA_APP_ID=62HI9PQZ1L
ALGOLIA_ADMIN_API_KEY=...
ALGOLIA_INDEX_NAME=docs_composio bun run sync:search
```

Preview the generated records or test live relevance:

```bash
bun run sync:search --dry-run --samples
ALGOLIA_SEARCH_API_KEY=... bun run test:search "oauth auth config" "gmail send email"
```

## Commands

| Command | Description |
|---------|-------------|
| `bun run dev` | Dev server |
| `bun run build` | Production build (validates TS code blocks) |
| `bun run types:check` | Type check |
| `bun run sync:search` | Sync docs search records to Algolia |
| `bun run test:search` | Query the configured Algolia index from the terminal |

