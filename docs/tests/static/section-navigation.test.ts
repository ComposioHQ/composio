import { describe, expect, test } from 'bun:test';
import { searchPath } from 'fumadocs-core/breadcrumb';
import type { Folder, Root } from 'fumadocs-core/page-tree';
import { activeDocsSection, DOCS_NAVIGATION } from '../../lib/docs-navigation';
import { prepareTree } from '../../lib/filter-api-version';
import { buildProductPageTree, pageTreeUrls } from '../../lib/product-page-tree';
import { buildReferencePageTree, buildSectionPageTree, selectSectionPageTree } from '../../lib/section-page-tree';
import { getReferenceSource, source } from '../../lib/source';

const platform = buildProductPageTree(source.pageTree, 'platform');
const referenceSource = await getReferenceSource();
const reference = buildReferencePageTree(prepareTree(referenceSource.pageTree, '3.1'), platform);
const tree = buildSectionPageTree(platform, reference);

function rootFor(tree: Root, url: string): Folder {
  const root = searchPath(tree.children, url)?.findLast(node => node.type === 'folder' && node.root);
  if (root?.type !== 'folder') throw new Error(`No section root for ${url}`);
  return root;
}

describe('Independent documentation sections', () => {
  test('Fumadocs selects different roots after switching header sections', () => {
    const start = rootFor(tree, '/docs');
    const guides = rootFor(tree, '/docs/quickstart');
    const ship = rootFor(tree, '/docs/production-readiness');
    expect(DOCS_NAVIGATION.map(section => section.text)).toEqual([
      'Get Started', 'Guides', 'Ship & Scale', 'Reference', 'Resources',
    ]);
    expect(new Set([start.$id, guides.$id, ship.$id]).size).toBe(3);
    for (const url of [
      '/docs/quickstart', '/docs/providers/openai', '/docs/providers/anthropic',
      '/docs/sessions-via-mcp', '/docs/consumer-agents', '/docs/b2b-agents',
      '/docs/sessions', '/docs/authentication', '/docs/triggers',
    ]) {
      expect(pageTreeUrls(guides)).toContain(url);
      expect(rootFor(tree, url)).toBe(guides);
      expect(pageTreeUrls(start)).not.toContain(url);
    }
    expect(guides.name).toBe('Guides');
    expect(guides.children.filter(node => node.type === 'separator').map(node => node.name)).toEqual([
      'Getting started', 'Core concepts', 'Frameworks', 'Customize', 'Agent guides',
    ]);
    expect(pageTreeUrls(guides)).not.toContain('/docs/production-readiness');
    expect(pageTreeUrls(guides)).not.toContain('/reference');
    expect(pageTreeUrls(guides)).not.toContain('/examples');
    expect(pageTreeUrls(ship)).toContain('/docs/security/overview');
    expect(pageTreeUrls(ship)).not.toContain('/docs/authentication');
  });

  test('every guide resolves to its header section, including shared and nested routes', () => {
    const forYou = buildSectionPageTree(buildProductPageTree(source.pageTree, 'for-you'), reference);
    for (const url of pageTreeUrls(source.pageTree)) {
      if (!url.startsWith('/docs')) continue;
      const audienceTree = pageTreeUrls(forYou).includes(url) ? forYou : tree;
      const root = rootFor(audienceTree, url);
      expect(root.$id, url).toEndWith(`:${activeDocsSection(url)}`);
    }
    expect(rootFor(tree, '/docs/authentication/white-labeling-authentication').name).toBe('Ship & Scale');
    expect(rootFor(tree, '/docs/authentication/custom-app-vs-managed-app').name).toBe('Ship & Scale');
    expect(rootFor(forYou, '/docs/cli').name).toBe('Get Started');
    expect(rootFor(forYou, '/docs/using-composio-skill').name).toBe('Get Started');
    expect(forYou.$id).not.toBe(tree.$id);
    expect(pageTreeUrls(rootFor(tree, '/docs/security/overview'))).toContain('https://trust.composio.dev');
    expect(pageTreeUrls(rootFor(tree, '/docs'))).toContain('/llms.txt');
  });

  test('bookmark-only routes keep their section sidebar instead of showing every root', () => {
    for (const [pathname, expected] of [
      ['/docs/how-composio-works', '/docs/sessions'],
      ['/docs/configuring-sessions', '/docs/sessions'],
      ['/docs/single-toolkit-mcp', '/docs/sessions'],
    ]) {
      const selected = selectSectionPageTree(tree, pathname);
      expect(pageTreeUrls(selected)).toContain(expected);
      expect(pageTreeUrls(selected)).not.toContain('/docs/production-readiness');
      expect(selected.children.some(node => node.type === 'folder' && node.root)).toBe(false);
    }
  });

  test('Reference has the same sidebar on API, SDK, changelog, and migration pages', () => {
    const guideReference = rootFor(tree, '/docs/migration-guide');
    expect(guideReference.children).toEqual(reference.children);
    for (const url of [
      '/reference', '/reference/changelog', '/reference/rate-limits',
      '/reference/sdk-reference/typescript/composio', '/reference/api-reference/tools',
      '/docs/tools-direct/executing-tools', '/docs/auth-configuration/connected-accounts',
    ]) {
      expect(rootFor(tree, url)).toBe(guideReference);
    }
    expect(pageTreeUrls(reference)).not.toContain('/reference/v3');
    expect(pageTreeUrls(reference)).not.toContain('/docs/production-readiness');
    const legacy = buildReferencePageTree(prepareTree(referenceSource.pageTree, '3.0'), platform);
    expect(legacy.$id).not.toBe(reference.$id);
    expect(pageTreeUrls(legacy)).toContain('/reference/v3/authentication');
    expect(pageTreeUrls(legacy)).toContain('/docs/migration-guide');
    expect(pageTreeUrls(legacy)).not.toContain('/reference/api-reference/tools');
  });
});
