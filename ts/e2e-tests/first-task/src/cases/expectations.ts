/**
 * Independent expectations the graders compare a run against. Each value was read from the
 * public source named beside it, not from a Composio response.
 */

/** https://hacker-news.firebaseio.com/v0/item/8863.json */
export const HN_8863 = {
  id: 8863,
  type: 'story',
  by: 'dhouston',
  title: 'My YC app: Dropbox - Throw away your USB drive',
} as const;

/** https://api.gleif.org/api/v1/lei-records/HWUPKR0MPOU8FGXBT394 */
export const GLEIF_APPLE = {
  lei: 'HWUPKR0MPOU8FGXBT394',
  legalName: 'Apple Inc.',
} as const;

/**
 * The toolkits whose tools run with no connected account, which is every toolkit a case of
 * this suite relies on. The guard, the cases and the graders all read this one list.
 */
export const NO_AUTH_TOOLKITS: ReadonlyArray<string> = [
  'hackernews',
  'gleif',
  'cloudflare_docs_mcp',
];

/** The two toolkits the migration decision is expected to reach. */
export const MIGRATION_TOOLKITS = {
  discussion: 'hackernews',
  docs: 'cloudflare_docs_mcp',
} as const;

export const CLOUDFLARE_MIGRATION_GUIDE_URL =
  'https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/';

/** "Add a Custom Domain": the setup requirements of a Workers Custom Domain. */
export const CLOUDFLARE_CUSTOM_DOMAINS_URL =
  'https://developers.cloudflare.com/workers/configuration/routing/custom-domains/';

/** The official pages that state the condition the migration decision turns on. */
export const OFFICIAL_REFERENCE_PAGES: ReadonlyArray<string> = [
  CLOUDFLARE_MIGRATION_GUIDE_URL,
  CLOUDFLARE_CUSTOM_DOMAINS_URL,
];

/**
 * The thread behind the migration decision.
 * https://hacker-news.firebaseio.com/v0/item/44854848.json and its siblings under 44853934.
 */
export const MIGRATION_THREAD = {
  storyId: 44853934,
  /** The comment about Workers custom domains with AWS as the registrar. */
  comment: { id: 44854848, by: 'merek', parent: 44853934 },
  /** A sibling complaint about choosing a deployment region: same thread, different problem. */
  regionSelectionComment: { id: 44855519, by: 'scottydelta', parent: 44853934 },
} as const;

export const hnItemUrl = (id: number): string => `https://news.ycombinator.com/item?id=${id}`;

export const CLOUDFLARE_DOCS_HOST = 'developers.cloudflare.com';
