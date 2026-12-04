import { getReferenceSource, source as guides } from '@/lib/source';
import { DocsLayout } from 'fumadocs-ui/layouts/docs';
import type { ReactNode } from 'react';
import { prepareTree } from '@/lib/filter-api-version';
import { buildSidebarNavIndex } from '@/lib/sidebar-nav-index';
import { SidebarAnalytics } from '@/components/sidebar-analytics';
import { buildReferencePageTree } from '@/lib/section-page-tree';
import { buildProductPageTree } from '@/lib/product-page-tree';

export default async function Layout({ children }: { children: ReactNode }) {
  const source = await getReferenceSource();
  const pageTree = buildReferencePageTree(
    prepareTree(source.pageTree, '3.1'),
    buildProductPageTree(guides.pageTree, 'platform'),
  );
  const navIndex = buildSidebarNavIndex(pageTree);

  return (
    <DocsLayout
      tree={pageTree}
      nav={{ enabled: true, title: null }}
      searchToggle={{ enabled: false }}
      sidebar={{ collapsible: false, footer: null, tabs: false }}
      themeSwitch={{ enabled: false }}
    >
      <SidebarAnalytics index={navIndex} />
      {children}
    </DocsLayout>
  );
}
