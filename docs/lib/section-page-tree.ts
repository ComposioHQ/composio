import type { Folder, Node, Root } from 'fumadocs-core/page-tree';
import { activeDocsSection, DOCS_NAVIGATION, type DocsNavId } from './docs-navigation';

/** Keep the header's route ownership and both sidebar renderers in agreement. */
function sectionNode(node: Node, section: DocsNavId, parentSection?: DocsNavId): Node | null {
  if (node.type === 'separator') return node;
  if (node.type === 'page') {
    const owner = node.external ? parentSection : activeDocsSection(node.url);
    return owner === section ? node : null;
  }

  const landing = node.index ?? node.children.find(child => child.type === 'page' && !child.external);
  const owner = landing?.type === 'page' ? activeDocsSection(landing.url) : parentSection;
  const children = sectionChildren(node.children, section, owner);
  const index = node.index && sectionNode(node.index, section, owner) ? node.index : undefined;
  return children.length || index ? { ...node, index, children } : null;
}

function sectionChildren(nodes: Node[], section: DocsNavId, parentSection?: DocsNavId): Node[] {
  const children: Node[] = [];
  let separator: Node | undefined;
  for (const node of nodes) {
    if (node.type === 'separator') {
      separator = node;
      continue;
    }
    const child = sectionNode(node, section, parentSection);
    if (!child) continue;
    if (separator) {
      // These sections are short enough to read without another group heading.
      if (section === 'learn' || section === 'ship') children.push(separator);
      separator = undefined;
    }
    children.push(child);
  }
  return children;
}

/** Synthetic root folders scope navigation without moving content or changing URLs. */
export function buildSectionPageTree(tree: Root, referenceTree: Root): Root {
  const children: Folder[] = [];
  for (const section of DOCS_NAVIGATION) {
    const sectionNodes = section.id === 'reference'
      ? referenceTree.children
      : sectionChildren(tree.children, section.id);
    // Show the available implementation guides when readers first open Build.
    const nodes = sectionNodes.map(node => section.id === 'build' && node.type === 'folder'
      ? { ...node, defaultOpen: true }
      : node);
    if (section.id === 'start') {
      nodes.unshift({ type: 'page', name: 'Overview', url: '/docs' });
    }
    if (!nodes.length) continue;
    children.push({
      type: 'folder',
      name: section.text,
      root: true,
      $id: `${tree.$id}:${section.id}`,
      children: nodes,
    });
  }
  return { ...tree, children };
}

/** Bookmark-only pages may be absent from navigation, but still need a scoped sidebar. */
export function selectSectionPageTree(tree: Root, pathname: string): Root {
  const section = activeDocsSection(pathname);
  const root = tree.children.find(node =>
    node.type === 'folder' && node.$id === `${tree.$id}:${section}`,
  );
  return {
    $id: `${tree.$id}:${section}`,
    name: root?.name,
    children: root?.type === 'folder' ? root.children : [],
  };
}

/** Reference uses the same navigation on API, SDK, changelog, and legacy guide routes. */
export function buildReferencePageTree(reference: Root, guides: Root): Root {
  // Reference URLs already belong to the reference source. Only append /docs guides.
  const guideNodes = sectionChildren(guides.children, 'reference');
  function legacyNode(node: Node): Node | null {
    if (node.type === 'page') return node.url.startsWith('/docs/') ? node : null;
    if (node.type === 'separator') return null;
    const children = node.children.map(legacyNode).filter(node => node !== null);
    const index = node.index?.url.startsWith('/docs/') ? node.index : undefined;
    return children.length || index ? { ...node, index, children } : null;
  }
  const migration = guideNodes.map(legacyNode).filter(node => node !== null);
  const overview = reference.children.findIndex(node => node.type === 'page');
  const insertAt = overview === -1 ? 0 : overview + 1;
  const current = !reference.children.some(node =>
    node.type === 'page' && node.url.startsWith('/reference/v3'),
  );
  return {
    ...reference,
    $id: current ? 'docs-reference:3.1' : 'docs-reference:3.0',
    children: [
      ...reference.children.slice(0, insertAt),
      { type: 'page', name: 'Changelog', url: '/reference/changelog' },
      ...(current ? [{ type: 'page' as const, name: 'Rate limits', url: '/reference/rate-limits' }] : []),
      ...reference.children.slice(insertAt),
      ...migration,
    ],
  };
}
