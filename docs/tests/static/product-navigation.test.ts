import { describe, expect, test } from 'bun:test';
import { runInNewContext } from 'node:vm';

import {
  classifyDocsProduct,
  DEFAULT_DOCS_PRODUCT,
  DOCS_PRODUCTS,
  docsProductDestination,
  parseDocsProduct,
  resolveDocsProduct,
  serializeDocsProductCookie,
  shouldAnimateDocsProductSwitch,
} from '../../lib/home-navigation';
import { buildProductPageTree, pageTreeUrls } from '../../lib/product-page-tree';
import { referenceSource, source } from '../../lib/source';

describe('Docs product navigation', () => {
  test('defines the product labels, descriptions, and landings once', () => {
    expect(DEFAULT_DOCS_PRODUCT).toBe('platform');
    expect(DOCS_PRODUCTS['for-you']).toMatchObject({
      product: 'For You',
      switcherDescription: 'Connect your apps to AI clients.',
      landingRoute: '/docs/agent-plugins',
    });
    expect(DOCS_PRODUCTS.platform).toMatchObject({
      product: 'Platform',
      switcherDescription: 'Build agents with the Composio SDK.',
      landingRoute: '/docs/quickstart',
    });
  });

  test('classifies audience routes while leaving shared routes unclassified', () => {
    expect(classifyDocsProduct('/docs/agent-setup')).toBe('platform');
    expect(classifyDocsProduct('/docs/agent-plugins')).toBe('for-you');
    expect(classifyDocsProduct('/docs/composio-connect')).toBe('for-you');
    expect(classifyDocsProduct('/docs/providers/openai')).toBe('platform');
    expect(classifyDocsProduct('/docs/authentication/controlling-scopes')).toBe('platform');
    expect(classifyDocsProduct('/docs/consumer-agents')).toBe('platform');
    expect(classifyDocsProduct('/docs/b2b-agents')).toBe('platform');
    expect(classifyDocsProduct('/docs/production-readiness')).toBe('platform');
    expect(classifyDocsProduct('/docs')).toBeNull();
    expect(classifyDocsProduct('/docs/using-composio-skill')).toBeNull();
    expect(classifyDocsProduct('/docs/oauth-mcp-troubleshooting')).toBeNull();
    expect(classifyDocsProduct('/docs/security/overview')).toBe('platform');
    expect(classifyDocsProduct('/docs/security/token-custody')).toBe('platform');
    expect(classifyDocsProduct('/docs/deployment')).toBe('platform');
    expect(classifyDocsProduct('/docs/deployment/byoc')).toBe('platform');
    expect(classifyDocsProduct('/docs/security/data-retention')).toBe('platform');
    expect(classifyDocsProduct('/docs/security/zero-data-retention')).toBe('platform');
  });

  test('uses route inference before persistence and the documented default last', () => {
    expect(resolveDocsProduct('/docs/quickstart', 'for-you')).toBe('platform');
    expect(resolveDocsProduct('/docs/using-composio-skill', 'for-you')).toBe('for-you');
    expect(resolveDocsProduct('/docs/using-composio-skill', 'platform')).toBe('platform');
    expect(resolveDocsProduct('/docs/security/overview', 'for-you')).toBe('platform');
    expect(resolveDocsProduct('/docs', 'invalid')).toBe('platform');
    expect(parseDocsProduct('for-you')).toBe('for-you');
    expect(parseDocsProduct('anything-else')).toBeNull();
    expect(serializeDocsProductCookie('for-you')).toContain(
      'composio-docs-product=for-you',
    );
    expect(serializeDocsProductCookie('for-you')).toContain('SameSite=Lax');
  });

  test('uses meaningful counterparts and otherwise falls back to product landings', () => {
    expect(docsProductDestination('/docs/quickstart', 'for-you')).toBe(
      '/docs/agent-plugins',
    );
    expect(docsProductDestination('/docs/agent-plugins', 'platform')).toBe(
      '/docs/quickstart',
    );
    expect(docsProductDestination('/docs/sessions-via-mcp', 'for-you')).toBe(
      '/docs/composio-connect',
    );
    expect(docsProductDestination('/docs/composio-connect', 'platform')).toBe(
      '/docs/sessions-via-mcp',
    );
    expect(docsProductDestination('/docs/authentication', 'for-you')).toBe(
      '/docs/agent-plugins',
    );
    expect(docsProductDestination('/docs/cli', 'platform')).toBe('/docs/quickstart');
    expect(docsProductDestination('/docs/using-composio-skill', 'for-you')).toBe(
      '/docs/using-composio-skill',
    );
    for (const product of ['for-you', 'platform'] as const) {
      expect(docsProductDestination('/docs/oauth-mcp-troubleshooting', product)).toBe(
        '/docs/oauth-mcp-troubleshooting',
      );
    }
    expect(docsProductDestination('/docs/security/overview', 'for-you')).toBe(
      '/docs/agent-plugins',
    );
    expect(docsProductDestination('/docs/security/data-retention', 'for-you')).toBe(
      '/docs/agent-plugins',
    );
    expect(docsProductDestination('/docs/security/zero-data-retention', 'for-you')).toBe(
      '/docs/agent-plugins',
    );
  });

  test('animates only when view transitions are available and motion is allowed', () => {
    expect(shouldAnimateDocsProductSwitch(true, false)).toBe(true);
    expect(shouldAnimateDocsProductSwitch(false, false)).toBe(false);
    expect(shouldAnimateDocsProductSwitch(true, true)).toBe(false);
  });

  test('nests the connection guide in a collapsed Troubleshooting folder for both products', () => {
    for (const product of ['for-you', 'platform'] as const) {
      const tree = buildProductPageTree(source.pageTree, product);
      const folder = tree.children.find(node =>
        node.type === 'folder' && node.$ref?.folder === 'troubleshooting'
      );
      expect(folder).toMatchObject({
        type: 'folder',
        name: 'Troubleshooting',
        defaultOpen: false,
      });
      if (folder?.type !== 'folder') throw new Error('Troubleshooting folder is missing');
      expect(folder.children.map(node => node.type === 'page' ? node.url : null)).toEqual(
        ['/docs/oauth-mcp-troubleshooting'],
      );
      expect(tree.children.some(node =>
        node.type === 'page' && node.url === '/docs/oauth-mcp-troubleshooting'
      )).toBe(false);
      expect(pageTreeUrls(tree).filter(url =>
        url === '/docs/oauth-mcp-troubleshooting'
      )).toHaveLength(1);
    }
  });

  test('fades the outgoing product snapshot while revealing the incoming product', async () => {
    const globalCss = await Bun.file(
      new URL('../../app/global.css', import.meta.url),
    ).text();
    const outgoingSnapshotRule = globalCss.match(
      /::view-transition-old\(docs-product-shell\)\s*\{(?<rule>[^}]*)\}/,
    );

    expect(outgoingSnapshotRule?.groups?.rule).toContain('docs-product-fade-out');
    expect(outgoingSnapshotRule?.groups?.rule).not.toContain('animation: none');
    expect(globalCss).toContain('@keyframes docs-product-fade-out');
  });

  test('builds audience-specific trees and keeps shared resources in both', () => {
    const forYouTree = buildProductPageTree(source.pageTree, 'for-you');
    const platformTree = buildProductPageTree(source.pageTree, 'platform');
    const forYouUrls = pageTreeUrls(forYouTree);
    const platformUrls = pageTreeUrls(platformTree);

    expect(forYouTree.$id).not.toBe(platformTree.$id);

    expect(forYouUrls).toContain('/docs/agent-plugins');
    expect(forYouUrls).toContain('/docs/cli');
    expect(forYouUrls).toContain('/docs/composio-connect');
    expect(forYouUrls).not.toContain('/docs/quickstart');

    for (const url of [
      '/docs/quickstart',
      '/docs/providers',
      '/docs/sessions',
      '/docs/authentication',
      '/docs/authentication/session-cant-find-account',
      '/docs/skills',
      '/docs/triggers',
      '/docs/consumer-agents',
      '/docs/b2b-agents',
      '/docs/production-readiness',
    ]) {
      expect(platformUrls).toContain(url);
    }
    expect(platformUrls).not.toContain('/docs/agent-plugins');
    expect(platformUrls).toContain('/docs/agent-setup');

    const agentGuides = platformTree.children.find(
      node => node.type === 'folder' && node.name === 'Guides & Examples',
    );
    expect(agentGuides?.type).toBe('folder');
    if (agentGuides?.type !== 'folder') throw new Error('Guides & Examples group is missing');
    expect(agentGuides.index?.url).toBe('/docs/consumer-agents');
    expect(agentGuides.children.map(node => node.type === 'page' ? node.url : null)).toEqual(
      ['/docs/consumer-agents', '/docs/b2b-agents', '/examples'],
    );
    expect(platformUrls.filter(url => url === '/docs/consumer-agents')).toHaveLength(1);

    const agentSetup = platformTree.children.find(
      node => node.type === 'folder' && node.$ref?.folder === 'agent-setup',
    );
    expect(agentSetup?.type).toBe('folder');
    if (agentSetup?.type !== 'folder') throw new Error('Agent setup folder is missing');
    expect(agentSetup.children).toContainEqual(
      expect.objectContaining({
        type: 'page',
        name: 'llms.txt',
        url: '/llms.txt',
        external: true,
      }),
    );

    expect(forYouUrls).not.toContain('/docs');
    expect(platformUrls).not.toContain('/docs');

    expect(forYouUrls).toContain('/docs/using-composio-skill');
    expect(platformUrls).toContain('/docs/using-composio-skill');
    expect(forYouUrls).toContain('/docs/oauth-mcp-troubleshooting');
    expect(platformUrls).toContain('/docs/oauth-mcp-troubleshooting');

    const securityUrls = [
      '/docs/security/overview',
      '/docs/security/vendor-security-review',
      'https://trust.composio.dev',
      '/docs/security/data-retention',
      '/docs/security/zero-data-retention',
      '/docs/security/byob',
      '/docs/security/token-custody',
      '/docs/deployment/byoc',
      '/docs/security/audit-logs',
      '/docs/security/outbound-ips',
    ];
    const securityStart = platformTree.children.findIndex(
      node => node.type === 'separator' && node.name === 'Security and Compliance',
    );
    expect(securityStart).toBeGreaterThan(-1);
    const shipStart = platformTree.children.findIndex(
      node => node.type === 'separator' && node.name === 'Ship',
    );
    expect(shipStart).toBeGreaterThan(-1);
    expect(platformTree.children.slice(shipStart + 1, securityStart)).toMatchObject([
      { type: 'page', url: '/docs/production-readiness' },
      { type: 'page', url: '/docs/authentication/white-labeling-authentication' },
      { type: 'folder', $ref: { folder: 'deployment' } },
      { type: 'folder', $ref: { folder: 'poc-to-prod' } },
    ]);
    const securityPages = platformTree.children.slice(
      securityStart + 1,
      platformTree.children.findIndex(
        (node, index) => index > securityStart && node.type === 'separator',
      ),
    );
    expect(securityPages).toMatchObject([
      { type: 'page', url: '/docs/security/overview' },
      { type: 'folder', name: 'Compliance' },
      { type: 'folder', name: 'Data privacy' },
      { type: 'folder', name: 'Security controls' },
    ]);
    expect(pageTreeUrls({ children: securityPages })).toEqual(securityUrls);
    expect(securityPages.slice(1).map(node => node.type)).toEqual(['folder', 'folder', 'folder']);
    const compliance = securityPages[1];
    if (compliance.type !== 'folder') throw new Error('Compliance group missing');
    expect(compliance.index?.url).toBe('/docs/security/vendor-security-review');
    expect(compliance.children).toContainEqual(expect.objectContaining({
      type: 'page', url: 'https://trust.composio.dev', external: true,
    }));
    for (const url of securityUrls) {
      expect(platformUrls.filter(candidate => candidate === url)).toHaveLength(
        url === '/docs/deployment/byoc' ? 2 : 1,
      );
      expect(forYouUrls).not.toContain(url);
    }
    expect(source.getPage(['security', 'vendor-security-review'])?.url).toBe(
      '/docs/security/vendor-security-review',
    );
    const governance = platformTree.children.find(
      node => node.type === 'folder' && node.name === 'Governance',
    );
    expect(governance?.type).toBe('folder');
    expect(securityPages).not.toContain(governance);

    const readiness = platformTree.children.flatMap(node =>
      node.type === 'folder' ? [node, ...node.children] : [node],
    ).find(node => node.type === 'folder' && node.name === 'Production readiness');
    expect(readiness?.type).toBe('folder');
    if (readiness?.type !== 'folder') throw new Error('Production readiness folder missing');
    const readinessUrls = readiness.children.flatMap(node => node.type === 'page' ? [node.url] : []);
    expect(readinessUrls).toEqual([
      '/docs/authentication/custom-app-vs-managed-app',
      '/reference/rate-limits',
      '/docs/poc-to-prod/avoid-rate-limits',
      '/docs/poc-to-prod/stream-logs-to-a-siem',
    ]);
    for (const url of readinessUrls) {
      expect(platformUrls.filter(candidate => candidate === url)).toHaveLength(1);
      expect(forYouUrls).not.toContain(url);
    }
    expect(pageTreeUrls(referenceSource.pageTree)).not.toContain('/reference/rate-limits');
    expect(referenceSource.getPage(['rate-limits'])?.url).toBe('/reference/rate-limits');

    const coveredUrls = new Set([...forYouUrls, ...platformUrls]);
    const excludedUrls = new Set(['/docs']);
    const omittedUrls = pageTreeUrls(source.pageTree).filter(
      url => !coveredUrls.has(url) && !excludedUrls.has(url),
    );
    expect(omittedUrls).toEqual([]);
  });

  test('keeps accessibility-critical switcher semantics and visible focus styles', async () => {
    const switcherSource = await Bun.file(
      new URL('../../components/product-switcher.tsx', import.meta.url),
    ).text();
    const sharedLayoutSource = await Bun.file(
      new URL('../../lib/layout.shared.tsx', import.meta.url),
    ).text();
    const headerSource = await Bun.file(
      new URL('../../components/docs-header.tsx', import.meta.url),
    ).text();
    const contextSource = await Bun.file(
      new URL('../../components/docs-product-context.tsx', import.meta.url),
    ).text();
    const rootLayoutSource = await Bun.file(
      new URL('../../app/layout.tsx', import.meta.url),
    ).text();

    expect(switcherSource).toContain('aria-label={`Switch Composio product. Current product:');
    expect(switcherSource).toContain('ProductSelectionLink');
    expect(switcherSource).not.toContain('role="radiogroup"');
    expect(switcherSource).not.toContain('role="radio"');
    expect(switcherSource).not.toContain('aria-checked={isCurrent}');
    expect(switcherSource).toContain("aria-current={isCurrent ? 'page' : undefined}");
    expect(switcherSource).toContain('focus-visible:outline-2');
    expect(switcherSource).toContain('aria-label="Composio home"');
    expect(switcherSource).toContain('href="/"');
    expect(sharedLayoutSource).toContain('slots: { header: DocsHeader }');
    expect(headerSource).toContain('<ProductNavTitle />');
    expect(headerSource).toContain('<ThemeToggle />');
    expect(sharedLayoutSource).toContain('themeSwitch: { enabled: false }');
    expect(contextSource).not.toContain('applyProductTheme');
    expect(contextSource).toContain('window.setTimeout(finish, 1500)');
    expect(rootLayoutSource).not.toContain('forcedTheme');
    expect(rootLayoutSource).toContain("defaultTheme: 'system'");
    expect(rootLayoutSource).toContain('enableSystem: true');
    expect(rootLayoutSource).toContain("storageKey: 'composio-docs-theme'");
    expect(rootLayoutSource).toContain('<ThemeColorSync />');
    expect(contextSource).not.toContain("localStorage.setItem('theme'");
    expect(rootLayoutSource).not.toContain("localStorage.setItem('theme'");
    expect(rootLayoutSource).toContain('hotKey: false');
  });

  test('sets browser chrome before first paint from the saved choice or OS preference', async () => {
    const rootLayoutSource = await Bun.file(
      new URL('../../app/layout.tsx', import.meta.url),
    ).text();
    const script = rootLayoutSource.match(/__html: `([^`]+)`/)?.[1];
    expect(script).toBeDefined();

    for (const savedTheme of [null, 'system', 'light', 'dark']) {
      for (const osDark of [false, true]) {
        let color = '#ffffff';
        runInNewContext(script!, {
          localStorage: { getItem: () => savedTheme },
          matchMedia: () => ({ matches: osDark }),
          document: {
            querySelector: () => ({
              setAttribute: (_name: string, value: string) => { color = value; },
            }),
          },
        });
        const dark = savedTheme === 'dark' ||
          ((savedTheme === null || savedTheme === 'system') && osDark);
        expect(color).toBe(dark ? '#131211' : '#ffffff');
      }
    }
  });
});
