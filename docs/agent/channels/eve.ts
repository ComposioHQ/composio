import type { UserContent } from 'ai';
import { none } from 'eve/channels/auth';
import { defaultEveAuth, eveChannel } from 'eve/channels/eve';
import { buildEveSafetyContext, eveMessageToText } from '../lib/safety';
import { createRateLimiter, rateLimitAuth, rateLimitRulesFromEnv } from '../lib/rate-limit';
import { searchDocs, shouldRunEagerDocsSearch, type SearchDocsResult } from '../lib/docs-search';

/**
 * HTTP channel for the docs assistant.
 *
 * The docs are public and any visitor can open the chat, so the session routes
 * are unauthenticated (`none()`). This intentionally exposes the agent endpoint
 * publicly, so every message send is rate limited per client IP and per session
 * before any model work runs (see `../lib/rate-limit.ts` for the limits and the
 * `DOCS_ASSISTANT_RATE_LIMIT_*` environment variables).
 */

const rateLimiter = createRateLimiter({ rules: rateLimitRulesFromEnv() });

const EAGER_SEARCH_LIMIT = 3;
const EAGER_CONTENT_RESULTS = 2;
const EAGER_MAX_CONTENT_CHARS = 6000;
const EAGER_MAX_SECTIONS = 6;
const MAX_CONTEXT_SECTIONS = EAGER_MAX_SECTIONS;

function shouldEagerSearch(text: string): boolean {
  return shouldRunEagerDocsSearch(text);
}

function formatSections(result: SearchDocsResult['results'][number]): string {
  const sections = result.sections?.slice(0, MAX_CONTEXT_SECTIONS) ?? [];
  if (sections.length === 0) return '';

  return sections.map(section => `[${section.title}](${result.url}${section.anchor})`).join(', ');
}

function formatEagerSearchContext(result: SearchDocsResult): string | undefined {
  if (result.results.length === 0) return undefined;

  const docs = result.results
    .map((page, index) => {
      const sections = formatSections(page);
      const content = page.content
        ? `${page.content}${page.contentTruncated ? '\n\n…(content truncated)' : ''}`
        : page.snippet;

      return [
        `### ${index + 1}. ${page.title}`,
        `URL: ${page.url}`,
        page.description ? `Description: ${page.description}` : undefined,
        sections ? `Sections: ${sections}` : undefined,
        'Content:',
        content,
      ]
        .filter(Boolean)
        .join('\n');
    })
    .join('\n\n---\n\n');

  return `Eager Composio docs search context for the user's latest message.

Use this context when it answers the question. You may still call \`search_docs\` or \`read_doc\` if this context is weak, missing, ambiguous, or you need more detail. Cite only the included docs URLs/section anchors.

<docs_search_context retrieval="${result.retrieval}">
${docs}
</docs_search_context>`;
}

function buildEagerSearchContext(message: string | UserContent): string[] | undefined {
  const text = eveMessageToText(message);
  if (!shouldEagerSearch(text)) return undefined;

  try {
    const result = searchDocs(text, {
      limit: EAGER_SEARCH_LIMIT,
      contentResultCount: EAGER_CONTENT_RESULTS,
      maxContentChars: EAGER_MAX_CONTENT_CHARS,
      maxSections: EAGER_MAX_SECTIONS,
      invocation: 'eager_context',
    });
    const context = formatEagerSearchContext(result);
    return context ? [context] : undefined;
  } catch (error) {
    console.warn('[docs-agent:eager_search] failed', {
      error: error instanceof Error ? error.message : String(error),
    });
    return undefined;
  }
}

export default eveChannel({
  auth: [rateLimitAuth(rateLimiter), none()],
  onMessage(ctx, message) {
    const auth = defaultEveAuth(ctx);
    const safety = buildEveSafetyContext(message);
    const context = [safety.context, ...(buildEagerSearchContext(message) ?? [])];
    return { auth, context };
  },
});
