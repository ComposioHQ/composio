import { expect, test } from 'bun:test';
import { GET } from '../../app/llms.txt/route';
import { source, referenceSource, examplesSource, getLLMText } from '../../lib/source';

test('routing map is bounded and covers the current developer decisions', async () => {
  const text = await GET().text();
  // Allow room for the three DEVREL-333 guardrails links.
  expect(text.length).toBeLessThan(6400);
  const primary = text.split('## Optional')[0];
  for (const path of ['docs', 'docs/agent-setup', 'docs/quickstart', 'docs/agent-plugins',
    'docs/authentication', 'docs/sessions/tool-access', 'reference/errors',
    'docs/guardrails/action-permissions', 'docs/guardrails/approvals', 'docs/guardrails']) {
    expect(primary).toContain(`https://docs.composio.dev/${path}.md`);
  }
  expect(primary).toMatch(/\[Guardrails\].*Experimental:.*prompt-injection checks on tool results.*natural-language block rules on calls and results/);
  expect(text).toContain('[Complete documentation index](https://docs.composio.dev/llms-index.txt)');
  expect(text).not.toMatch(/^- https?:/m);
  expect(text).toContain('REST v3.0 is legacy');
  const pages = new Set([source, referenceSource, examplesSource]
    .flatMap(collection => collection.getPages().map(page => page.url)));
  pages.add('/docs/changelog');
  for (const match of text.matchAll(/\]\(https:\/\/docs\.composio\.dev([^)]*)\.md\)/g)) {
    expect(pages.has(match[1]), `unresolved route: ${match[1]}`).toBe(true);
  }
});

test('Guardrails availability and coverage survive agent Markdown rendering', async () => {
  const page = source.getPage(['guardrails']);
  if (!page) throw new Error('Guardrails guide is missing');
  const text = await getLLMText({
    ...page,
    data: { ...page.data, getText: () => page.data.getText('raw') },
  }, { includeGuardrails: false });
  expect(text).toContain('Custom prompt checks and prompt injection detection are experimental');
  expect(text).toContain('available on paid plans');
  expect(text).toContain('They do not redact or mask PII');
  expect(text).toContain('natural-language classification is not deterministic DLP');
  expect(text).toContain('It does not screen LLM input or output');
  expect(text).toContain('](/docs/sessions/hooks#which-tool-calls-hooks-run-on)');
  expect(text).toContain('](/docs/sessions/hooks/prompt-injection-detection#combine-pii-blocking-and-injection-detection)');
});
