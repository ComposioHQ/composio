import type { BaseLayoutProps } from 'fumadocs-ui/layouts/shared';
import { Play } from 'lucide-react';
import { SearchAndAskAI, SearchAndAskAIMobile } from '@/components/ask-ai-button';
import { NavVersionSelector } from '@/components/version-selector';
import { ProductNavTitle } from '@/components/product-switcher';
import { ThemeToggle } from '@/components/theme-toggle';

export function baseOptions(): BaseLayoutProps {
  return {
    nav: {
      title: null,
      transparentMode: 'top',
    },
    slots: { navTitle: ProductNavTitle },
    themeSwitch: { component: <ThemeToggle /> },
    searchToggle: {
      components: {
        lg: <SearchAndAskAI />,
        sm: <SearchAndAskAIMobile />,
      },
    },
    links: [
      {
        text: 'Get Started',
        url: '/docs',
      },
      {
        text: 'Build',
        url: '/docs/quickstart',
      },
      {
        type: 'menu',
        text: 'Learn',
        items: [
          { text: 'Tools & toolkits', url: '/docs/toolkits' },
          { text: 'Authentication', url: '/docs/authentication' },
          { text: 'Sessions', url: '/docs/sessions' },
          { text: 'Triggers', url: '/docs/triggers' },
          { text: 'Instant', url: '/docs/instant-tools' },
          { text: 'Governance', url: '/docs/governance/action-permissions' },
        ],
      },
      {
        text: 'Ship & Scale',
        url: '/docs/production-readiness',
      },
      {
        type: 'menu',
        text: 'Reference',
        url: '/reference',
        active: 'nested-url',
        items: [
          { text: 'API reference (v3.1)', url: '/reference' },
          { text: 'TypeScript SDK', url: '/reference/sdk-reference/typescript/composio' },
          { text: 'Python SDK', url: '/reference/sdk-reference/python/composio' },
          { text: 'API reference (v3)', url: '/reference/v3' },
          { text: 'Migration and legacy', url: '/docs/migration-guide' },
        ],
      },
      {
        type: 'menu',
        text: 'Resources',
        items: [
          { text: 'Examples', url: '/examples' },
          { text: 'Changelog', url: '/docs/changelog' },
        ],
      },
      {
        type: 'custom',
        children: <NavVersionSelector />,
        secondary: true,
      },
      {
        type: 'icon',
        label: 'GitHub',
        icon: (
          <svg fill="currentColor" viewBox="0 0 24 24" className="size-5">
            <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
          </svg>
        ),
        text: 'GitHub',
        url: 'https://github.com/composiohq/composio',
        external: true,
        secondary: true,
      },
      {
        type: 'icon',
        label: 'X (formerly Twitter)',
        icon: (
          <svg fill="currentColor" viewBox="0 0 24 24" className="size-4">
            <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
          </svg>
        ),
        text: 'X',
        url: 'https://x.com/composiodevs',
        external: true,
        secondary: true,
      },
      {
        type: 'button',
        text: (
          <span className="inline-flex items-center gap-1.5">
            <Play className="size-4" style={{ color: 'var(--composio-orange)' }} />
            {/* Icon-only in the crowded lg-to-1360px desktop header; labelled in the mobile menu. */}
            <span className="lg:max-[1360px]:sr-only">Playground</span>
          </span>
        ),
        url: 'https://dashboard.composio.dev/~/project/playground?utm_source=docs&utm_medium=navbar&utm_campaign=playground',
        external: true,
        secondary: true,
      },
    ],
  };
}
