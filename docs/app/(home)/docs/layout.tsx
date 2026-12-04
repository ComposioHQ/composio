import { getReferenceSource, source } from '@/lib/source';
import { ProductDocsLayout } from '@/components/product-docs-layout';
import { buildProductPageTree } from '@/lib/product-page-tree';
import { buildReferencePageTree, buildSectionPageTree } from '@/lib/section-page-tree';
import { prepareTree } from '@/lib/filter-api-version';

interface BadgeFrontmatter {
  experimental?: boolean;
  isNew?: boolean;
}

const pages = source.getPages();
const experimentalUrls = new Set(
  pages.filter((page) => (page.data as BadgeFrontmatter).experimental).map((page) => page.url),
);
const newUrls = new Set(
  pages.filter((page) => (page.data as BadgeFrontmatter).isNew).map((page) => page.url),
);

export default async function Layout({ children }: LayoutProps<'/docs'>) {
  const platform = buildProductPageTree(source.pageTree, 'platform');
  const reference = buildReferencePageTree(
    prepareTree((await getReferenceSource()).pageTree, '3.1'),
    platform,
  );
  const trees = {
    'for-you': buildSectionPageTree(buildProductPageTree(source.pageTree, 'for-you'), reference),
    platform: buildSectionPageTree(platform, reference),
  };
  return (
    <ProductDocsLayout
      experimentalUrls={[...experimentalUrls]}
      newUrls={[...newUrls]}
      trees={trees}
    >
      {children}
    </ProductDocsLayout>
  );
}
