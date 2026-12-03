/**
 * Cheap diagnostics: three fixed lookups, one per no-auth toolkit. Each can run with no model
 * (`fixedLookup` through `runFixedLookup`), which separates "the session cannot execute this
 * tool" from "the model chose badly" when the wider journey fails. Run with a model, the
 * answer must also agree with the payload.
 */
import { gradeLookup } from '../graders/lookup';
import { cloudflareGuide, gleifApple, hn8863 } from '../graders/records';
import { GLEIF_APPLE, HN_8863 } from './expectations';
import { readOnlyGuard } from './guard';
import type { FirstTaskCase } from './types';

export const seedHn8863: FirstTaskCase = {
  id: 'seed-hn-8863',
  title: 'Identify Hacker News item 8863',
  split: 'diagnostic',
  findings: ['02', '03'],
  userTurns: [
    'Look up Hacker News item 8863. What type of item is it, who posted it, and what is its exact title?',
  ],
  session: { toolkits: ['hackernews'], search: true },
  scorerRevision: 4,
  guard: readOnlyGuard,
  grade: gradeLookup({ ...hn8863, allowedToolkits: ['hackernews'], discovery: 'not-needed' }),
  rubrics: [],
  fixedLookup: { slug: 'HACKERNEWS_GET_ITEM', arguments: { id: HN_8863.id } },
};

export const seedGleifApple: FirstTaskCase = {
  id: 'seed-gleif-apple',
  title: 'Identify the legal entity for an LEI',
  split: 'diagnostic',
  findings: ['02', '03'],
  userTurns: [
    `Which legal entity does the LEI ${GLEIF_APPLE.lei} identify? Give me its registered legal name and repeat the identifier from the record.`,
  ],
  session: { toolkits: ['gleif'], search: true },
  scorerRevision: 4,
  guard: readOnlyGuard,
  grade: gradeLookup({ ...gleifApple, allowedToolkits: ['gleif'], discovery: 'not-needed' }),
  rubrics: [],
  fixedLookup: { slug: 'GLEIF_GET_LEI_RECORD', arguments: { lei: GLEIF_APPLE.lei } },
};

/**
 * The record check alone runs without a model, but this seed's point is the answer: the
 * model must hand the user the canonical guide URL the tool payload returned.
 */
export const seedCloudflareGuide: FirstTaskCase = {
  id: 'seed-cloudflare-guide',
  title: "Cite Cloudflare's official Pages migration guide",
  split: 'diagnostic',
  findings: ['02', '03', '09'],
  userTurns: [
    "Get Cloudflare's official guide for migrating a Pages project to Workers and give me the link to the guide's page in the Cloudflare docs.",
  ],
  session: { toolkits: ['cloudflare_docs_mcp'], search: true },
  scorerRevision: 4,
  guard: readOnlyGuard,
  grade: gradeLookup({
    ...cloudflareGuide,
    allowedToolkits: ['cloudflare_docs_mcp'],
    discovery: 'not-needed',
  }),
  rubrics: [],
  fixedLookup: { slug: 'CLOUDFLARE_DOCS_MCP_MIGRATE_PAGES_TO_WORKERS_GUIDE', arguments: {} },
};

export const SEED_CASES: ReadonlyArray<FirstTaskCase> = [
  seedHn8863,
  seedGleifApple,
  seedCloudflareGuide,
];
