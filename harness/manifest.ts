import examplesManifest from '../examples-manifest.json' with { type: 'json' };
import { harnessError } from './errors';

/** One runnable example entry point in examples-manifest.json. */
export interface ManifestEntry {
  readonly id: string;
  readonly lang: string;
  readonly file: string;
  readonly tier: string;
  readonly pkg?: string;
  readonly script?: string;
  readonly readiness?: string;
  readonly timeoutSec?: number;
  readonly toolkits?: ReadonlyArray<string>;
  readonly ids?: ReadonlyArray<string>;
  readonly env?: ReadonlyArray<string>;
  readonly backend?: boolean;
  readonly serial?: boolean;
  readonly llmMock?: boolean;
  /** Extra `uv run --with` requirements; a candidate sweep adds the client wheel. */
  pyWith?: ReadonlyArray<string>;
}

export interface Toolkit {
  readonly exportPrefix?: string;
  readonly slug: string;
}

export const BROWSER_GRANT_TOOLKITS: ReadonlyArray<Toolkit> = [
  { exportPrefix: 'GMAIL', slug: 'gmail' },
  { slug: 'googledrive' },
  { exportPrefix: 'GITHUB', slug: 'github' },
  { exportPrefix: 'SLACK', slug: 'slack' },
];

export const DEMO_TOOLKIT = {
  exportPrefix: 'APIKEY',
  slug: 'serpapi',
  demoValue: 'examples-demo-key',
} as const;

const parseCsv = (value: string | undefined) =>
  value
    ? value
        .split(',')
        .map(part => part.trim())
        .filter(Boolean)
    : [];

const toolkitForId = (id: string) => {
  for (const toolkit of [...BROWSER_GRANT_TOOLKITS, DEMO_TOOLKIT]) {
    if (toolkit.exportPrefix && id.startsWith(`COMPOSIO_EXAMPLES_${toolkit.exportPrefix}_`)) {
      return toolkit.slug;
    }
  }

  return undefined;
};

export const entryToolkits = (entry: ManifestEntry) => {
  const toolkits = new Set(entry.toolkits ?? []);

  for (const id of entry.ids ?? []) {
    const toolkit = toolkitForId(id);

    if (toolkit) toolkits.add(toolkit);
  }

  return [...toolkits];
};

const hasRequiredFields = (entry: Partial<ManifestEntry>): entry is ManifestEntry =>
  Boolean(entry.id && entry.lang && entry.file && entry.tier);

/** Checks every entry has the fields the runner needs; throws a `HarnessError` otherwise. */
export const validateManifestEntries = (
  entries: ReadonlyArray<Partial<ManifestEntry>>
): ManifestEntry[] =>
  entries.map(entry => {
    if (!hasRequiredFields(entry)) {
      throw harnessError(`manifest entry missing required fields: ${JSON.stringify(entry)}`);
    }

    if (entry.lang === 'ts' && entry.tier !== 'X' && !entry.pkg) {
      throw harnessError(`ts entry ${entry.id} missing pkg`);
    }

    if (entry.tier === '3' && !entry.readiness) {
      throw harnessError(`tier-3 entry ${entry.id} missing readiness regex`);
    }

    return entry;
  });

const manifestEntries: ReadonlyArray<Partial<ManifestEntry>> = examplesManifest.entries;

/** A fresh copy of the manifest's entries, so a caller can change them without affecting another. */
export const loadManifest = () => validateManifestEntries(structuredClone(manifestEntries));

export interface SelectionOptions {
  readonly lang?: string | undefined;
  readonly ids?: string | undefined;
  readonly tiers?: string | undefined;
  readonly excludeToolkits?: string | undefined;
}

export interface Selection {
  readonly entries: ManifestEntry[];
  readonly excludedEntries: ManifestEntry[];
  readonly excludedToolkits: string[];
}

export const selectManifestEntries = (
  entries: ReadonlyArray<ManifestEntry>,
  { lang, ids, tiers = '1,2,3', excludeToolkits }: SelectionOptions = {}
): Selection => {
  const selectedIds = new Set(parseCsv(ids));
  const selectedTiers = new Set(parseCsv(tiers));
  const excludedToolkitSet = new Set(parseCsv(excludeToolkits));
  const eligibleEntries = entries.filter(
    entry =>
      entry.tier !== 'X' &&
      selectedTiers.has(entry.tier) &&
      (!lang || entry.lang === lang) &&
      (selectedIds.size === 0 || selectedIds.has(entry.id))
  );
  const excludedEntries = eligibleEntries.filter(entry =>
    entryToolkits(entry).some(toolkit => excludedToolkitSet.has(toolkit))
  );
  const excludedIds = new Set(excludedEntries.map(entry => entry.id));

  return {
    entries: eligibleEntries.filter(entry => !excludedIds.has(entry.id)),
    excludedEntries,
    excludedToolkits: [...excludedToolkitSet],
  };
};

// One line per excluded entry, preceded by a summary; empty when nothing was excluded.
export const describeExclusions = (selection: Selection) => {
  if (selection.excludedEntries.length === 0) return [];

  return [
    `excluding ${selection.excludedEntries.length} entries requiring ${selection.excludedToolkits.join(', ')}:`,
    ...selection.excludedEntries.map(entry => `  - ${entry.id}`),
  ];
};

// Names the exclusion as the cause when it emptied the selection, so an
// operator is not left with a bare "no entries selected".
export const emptySelectionMessage = (selection: Selection, subject = 'entries') => {
  const excluded = selection.excludedEntries;

  if (excluded.length === 0) return `no ${subject} selected`;

  return (
    `no ${subject} selected: --exclude-toolkits ${selection.excludedToolkits.join(',')} ` +
    `removed all ${excluded.length} matching ${subject} (${excluded.map(entry => entry.id).join(', ')})`
  );
};

export const requiredBrowserGrantToolkits = (entries: ReadonlyArray<ManifestEntry>) =>
  BROWSER_GRANT_TOOLKITS.filter(toolkit =>
    entries.some(entry => entryToolkits(entry).includes(toolkit.slug))
  );

export const requiresDemoToolkit = (entries: ReadonlyArray<ManifestEntry>) =>
  entries.some(entry => entryToolkits(entry).includes(DEMO_TOOLKIT.slug));
