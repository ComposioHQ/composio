'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { liteClient } from 'algoliasearch/lite';
import aa from 'search-insights';
import {
  SearchDialog,
  SearchDialogClose,
  SearchDialogContent,
  SearchDialogHeader,
  SearchDialogIcon,
  SearchDialogInput,
  SearchDialogList,
  SearchDialogOverlay,
  type SharedProps,
} from 'fumadocs-ui/components/dialog/search';
import { useI18n } from 'fumadocs-ui/contexts/i18n';
import { useDocsSearch } from 'fumadocs-core/search/client';
import type { BaseIndex } from 'fumadocs-core/search/algolia';
import { BotMessageSquare } from 'lucide-react';
import {
  KNOWLEDGE_SOURCE_LABELS,
  type KnowledgeSourceType,
} from '@/lib/knowledge/types';
import { getKnowledgeDisplayDescription } from '@/lib/knowledge/display';
import { detectMac } from './ask-ai-button';
import { toggleEveChat } from './eve-chat-store';
import { CloudflareSearchDialog } from './cloudflare-search-dialog';

function MetaKey() {
  const [key, setKey] = useState('⌘');

  useEffect(() => {
    if (detectMac()) return;

    const id = window.setTimeout(() => setKey('Ctrl'), 0);
    return () => window.clearTimeout(id);
  }, []);

  return key;
}

export interface DefaultLink {
  title: string;
  description: string;
  href: string;
}

interface CustomSearchDialogProps extends SharedProps {
  defaultLinks?: DefaultLink[];
  api?: string;
}

type AlgoliaHit = BaseIndex & {
  canonical_url?: string;
  source_type?: KnowledgeSourceType;
};

type AlgoliaSearchResponse = {
  hits: AlgoliaHit[];
  queryID?: string;
};

type AlgoliaHitMeta = {
  objectID: string;
  position: number;
  queryID?: string;
};

export function buildAlgoliaHitMetadata(
  hits: Array<{ objectID: string; url?: string }>,
  queryID?: string,
): Map<string, AlgoliaHitMeta> {
  const metadata = new Map<string, AlgoliaHitMeta>();
  hits.forEach((hit, index) => {
    if (!hit.url || metadata.has(hit.url)) return;
    metadata.set(hit.url, {
      objectID: hit.objectID,
      position: index + 1,
      queryID,
    });
  });
  return metadata;
}

type SearchResultItem = {
  content: unknown;
  breadcrumbs?: unknown[];
};

const SEARCH_BREADCRUMB_LABELS: Record<string, string> = {
  toolkits: 'Toolkit',
  toolkit: 'Toolkit',
  examples: 'Example',
  example: 'Example',
  docs: 'Docs',
  auth: 'OAuth',
  oauth: 'OAuth',
  'oauth-guide': 'OAuth',
  reference: 'Reference',
  'api-reference': 'API Reference',
  changelog: 'Changelog',
};

function normalizeSearchBreadcrumb(value: string): string {
  return SEARCH_BREADCRUMB_LABELS[value.toLowerCase()] ?? value;
}

function normalizeSearchResult<T extends SearchResultItem>(result: T): T {
  const content = typeof result.content === 'string'
    ? getKnowledgeDisplayDescription(result.content)
    : result.content;
  if (!result.breadcrumbs) return { ...result, content };

  const breadcrumbs = result.breadcrumbs.map((breadcrumb) =>
    typeof breadcrumb === 'string' ? normalizeSearchBreadcrumb(breadcrumb) : breadcrumb,
  );

  const normalizedContent = typeof content === 'string' ? content.toLowerCase() : null;
  const dedupedBreadcrumbs = breadcrumbs.filter((breadcrumb, index) => {
    if (index !== breadcrumbs.length - 1 || normalizedContent === null || typeof breadcrumb !== 'string') {
      return true;
    }

    return breadcrumb.toLowerCase() !== normalizedContent;
  });

  return {
    ...result,
    content,
    breadcrumbs: dedupedBreadcrumbs,
  };
}

export default function CustomSearchDialog(props: CustomSearchDialogProps) {
  const apiUrl = process.env.NEXT_PUBLIC_AI_SEARCH_URL;
  const fallback = <LegacySearchDialog {...props} />;
  return apiUrl
    ? <CloudflareSearchDialog {...props} apiUrl={apiUrl} fallback={fallback} />
    : fallback;
}

function LegacySearchDialog({
  defaultLinks = [],
  api = '/api/search',
  ...props
}: CustomSearchDialogProps) {
  const { locale } = useI18n();
  const algoliaHitMetaRef = useRef(new Map<string, AlgoliaHitMeta>());
  const insightsInitializedRef = useRef(false);

  const ensureAlgoliaInsights = useCallback((appId: string, searchApiKey: string) => {
    if (insightsInitializedRef.current) return;

    aa('init', {
      appId,
      apiKey: searchApiKey,
      useCookie: true,
    });
    insightsInitializedRef.current = true;
  }, []);

  const clientOptions = useMemo(() => {
    const appId = process.env.NEXT_PUBLIC_ALGOLIA_APP_ID ?? '62HI9PQZ1L';
    const searchApiKey = process.env.NEXT_PUBLIC_ALGOLIA_SEARCH_API_KEY;
    const indexName = process.env.NEXT_PUBLIC_ALGOLIA_INDEX_NAME ?? 'docs_composio';

    if (appId && searchApiKey) {
      const client = liteClient(appId, searchApiKey);

      return {
        type: 'algolia' as const,
        client,
        indexName,
        locale,
        onSearch: async (query: string, tag?: string) => {
          ensureAlgoliaInsights(appId, searchApiKey);

          const result = await client.searchForHits<AlgoliaHit>({
            requests: [
              {
                type: 'default',
                indexName,
                query,
                distinct: true,
                hitsPerPage: 10,
                filters: tag ? `tag:${tag}` : undefined,
                clickAnalytics: true,
              },
            ],
          });
          const response = result.results[0] as AlgoliaSearchResponse;
          response.hits = response.hits.map((hit) => {
            const canonicalUrl = hit.canonical_url || hit.url;
            const sourceLabel = hit.source_type
              ? KNOWLEDGE_SOURCE_LABELS[hit.source_type]
              : null;
            const breadcrumbs = sourceLabel
              ? [
                  sourceLabel,
                  ...(hit.breadcrumbs ?? []).filter(
                    (breadcrumb) => breadcrumb.toLowerCase() !== sourceLabel.toLowerCase(),
                  ),
                ]
              : hit.breadcrumbs;
            return { ...hit, url: canonicalUrl, breadcrumbs };
          });

          const metadata = buildAlgoliaHitMetadata(response.hits, response.queryID);

          algoliaHitMetaRef.current = metadata;

          const viewedObjectIDs = Array.from(metadata.values())
            .slice(0, 20)
            .map((hit) => hit.objectID);

          if (viewedObjectIDs.length > 0) {
            aa('viewedObjectIDs', {
              index: indexName,
              eventName: 'Docs Search Results Viewed',
              objectIDs: viewedObjectIDs,
            });
          }

          return result;
        },
      };
    }

    return {
      type: 'fetch' as const,
      locale,
      api,
    };
  }, [api, ensureAlgoliaInsights, locale]);

  const { search, setSearch, query } = useDocsSearch(clientOptions);
  const searchResults = useMemo(() => {
    if (query.data === 'empty' || !query.data) return query.data;
    return query.data.map(normalizeSearchResult);
  }, [query.data]);

  const trackAlgoliaClick = useCallback((href: string) => {
    const url = new URL(href, window.location.origin);
    const path = `${url.pathname}${url.hash}`;
    const hit = algoliaHitMetaRef.current.get(href) ??
      algoliaHitMetaRef.current.get(url.href) ??
      algoliaHitMetaRef.current.get(path) ??
      algoliaHitMetaRef.current.get(url.pathname);
    const indexName = process.env.NEXT_PUBLIC_ALGOLIA_INDEX_NAME ?? 'docs_composio';

    if (!hit) return;

    if (hit.queryID) {
      aa('clickedObjectIDsAfterSearch', {
        index: indexName,
        eventName: 'Docs Search Result Clicked',
        queryID: hit.queryID,
        objectIDs: [hit.objectID],
        positions: [hit.position],
      });
      return;
    }

    aa('clickedObjectIDs', {
      index: indexName,
      eventName: 'Docs Search Result Clicked',
      objectIDs: [hit.objectID],
    });
  }, []);

  return (
    <SearchDialog
      search={search}
      onSearchChange={setSearch}
      isLoading={query.isLoading}
      {...props}
    >
      <SearchDialogOverlay />
      <SearchDialogContent className="max-md:max-h-[calc(100dvh-2rem)] max-md:flex max-md:flex-col">
        <SearchDialogHeader>
          <SearchDialogIcon />
          <SearchDialogInput />
          <SearchDialogClose />
        </SearchDialogHeader>
        <div
          className="search-scroll-container max-md:min-h-0 max-md:flex-1 max-md:overflow-y-auto"
          onClickCapture={(event) => {
            const target = event.target;
            if (!(target instanceof Element)) return;

            const anchor = target.closest('a[href]');
            const href = anchor?.getAttribute('href');
            if (!href) return;

            trackAlgoliaClick(href);
          }}
        >
          {query.data === 'empty' && defaultLinks.length > 0 ? (
            <div className="flex flex-col p-2">
              {defaultLinks.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => props.onOpenChange(false)}
                  className="rounded-lg px-2.5 py-2 text-start text-sm transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground"
                >
                  <p className="font-medium">{link.title}</p>
                  <p className="text-xs text-fd-muted-foreground">
                    {getKnowledgeDisplayDescription(link.description)}
                  </p>
                </Link>
              ))}
            </div>
          ) : (
            <SearchDialogList items={searchResults === 'empty' ? null : searchResults} />
          )}
        </div>
        <div className="flex items-center justify-between border-t px-3 py-2">
          <button
            type="button"
            className="inline-flex items-center gap-1.5 text-xs text-[var(--composio-orange)] hover:text-[var(--composio-orange)]/80 transition-colors"
            onClick={() => {
              props.onOpenChange(false);
              toggleEveChat();
            }}
          >
            <BotMessageSquare className="size-3.5" />
            You can also Ask AI
          </button>
          <div className="hidden sm:inline-flex gap-0.5">
            <kbd className="rounded-md border bg-fd-background px-1.5 text-xs text-fd-muted-foreground">
              <MetaKey />
            </kbd>
            <kbd className="rounded-md border bg-fd-background px-1.5 text-xs text-fd-muted-foreground">
              I
            </kbd>
          </div>
        </div>
      </SearchDialogContent>
    </SearchDialog>
  );
}
