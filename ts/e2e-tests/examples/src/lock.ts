/**
 * examples/inventory.lock.json: the reconciled inventory, committed. `checkLock` compares it
 * with the inventory extracted from the working tree and names every difference.
 */
import { Schema } from 'effect';
import type { Inventory, ManifestReconciliation, ProjectionScan } from './inventory';
import {
  Classification,
  Coverage,
  Location,
  RequiredEnvironment,
  SOURCE_GROUPS,
  type SourceGroup,
} from './model';

/** 2: entries carry `environment` and `expected`; coverage may be `uncovered`. */
export const LOCK_FORMAT = 2;

/**
 * The fewest blocks each source group may yield before extraction counts as broken. Set to
 * roughly half of what the group held when the lock was first written: far enough below to
 * survive ordinary edits, far enough above zero to catch a renamed directory or a parser
 * that stopped matching.
 */
export const GROUP_MINIMUMS: Readonly<Record<SourceGroup, number>> = {
  'readme-root': 16,
  'readme-ts-packages': 40,
  'readme-python-providers': 20,
  'readme-examples': 36,
  'install-script': 1,
  'program-typescript': 45,
  'program-python': 20,
  'docs-guides': 580,
  'docs-cli-setup': 33,
  'docs-reference': 260,
  'docs-changelog': 118,
  'docs-llm-text': 5,
  'docs-framework-source': 30,
};

export const LockEntry = Schema.Struct({
  language: Schema.String,
  sha256: Schema.String,
  classification: Classification,
  reason: Schema.NullOr(Schema.String),
  /** What the snippet needs before it can run. */
  environment: RequiredEnvironment,
  /** What a reader should observe after running it. */
  expected: Schema.String,
  coverage: Coverage,
  locations: Schema.Array(Location),
});
export type LockEntry = typeof LockEntry.Type;

const Counts = Schema.Record(Schema.String, Schema.Number);

export const Lock = Schema.Struct({
  format: Schema.Number,
  totals: Schema.Struct({
    /** Published locations, before identical bytes are merged. */
    blocks: Schema.Number,
    /** Distinct snippets. */
    entries: Schema.Number,
    blocksByGroup: Counts,
    blocksByLanguage: Counts,
    entriesByClassification: Counts,
  }),
  /** How the example programs relate to examples-manifest.json. */
  manifest: Schema.Struct({
    entries: Schema.Number,
    byTier: Counts,
    programFiles: Schema.Number,
    importedModules: Schema.Number,
    missingFiles: Schema.Array(Schema.String),
    entrypointsWithoutEntry: Schema.Array(Schema.String),
  }),
  /** Text generated for LLM readers at request time, and what it is a projection of. */
  projections: Schema.Array(
    Schema.Struct({
      surface: Schema.String,
      generator: Schema.String,
      literalFences: Schema.Number,
      computedFences: Schema.Number,
    })
  ),
  /** Examples the docs render from another source and this inventory does not hold as bytes. */
  generated: Schema.Struct({
    apiOperations: Schema.Number,
    components: Schema.Number,
  }),
  entries: Schema.Record(Schema.String, LockEntry),
});
export type Lock = typeof Lock.Type;

export interface LockInput {
  readonly inventory: Inventory;
  readonly projections: ReadonlyArray<ProjectionScan>;
  readonly generated: { readonly apiOperations: number; readonly components: number };
}

const manifestOf = (manifest: ManifestReconciliation): Lock['manifest'] => ({
  entries: manifest.entries,
  byTier: manifest.byTier,
  programFiles: manifest.programFiles,
  importedModules: manifest.importedModules,
  missingFiles: manifest.missingFiles,
  entrypointsWithoutEntry: manifest.entrypointsWithoutEntry,
});

export const toLock = (input: LockInput): Lock => {
  const { inventory } = input;
  const entries: Record<string, LockEntry> = {};

  for (const entry of [...inventory.entries].sort((a, b) => a.id.localeCompare(b.id))) {
    entries[entry.id] = {
      language: entry.language,
      sha256: entry.sha256,
      classification: entry.classification,
      reason: entry.reason,
      environment: entry.environment,
      expected: entry.expected,
      coverage: entry.coverage,
      locations: entry.locations,
    };
  }

  return {
    format: LOCK_FORMAT,
    totals: {
      blocks: inventory.blocks.length,
      entries: inventory.entries.length,
      blocksByGroup: inventory.counts.byGroup,
      blocksByLanguage: inventory.counts.byLanguage,
      entriesByClassification: inventory.counts.byClassification,
    },
    manifest: manifestOf(inventory.manifest),
    projections: input.projections.map(scan => ({ ...scan })),
    generated: input.generated,
    entries,
  };
};

const sorted = (record: Readonly<Record<string, number>>): Record<string, number> =>
  Object.fromEntries(Object.entries(record).sort(([a], [b]) => a.localeCompare(b)));

/** One entry per line, so a changed snippet is a one-line diff. */
export const serializeLock = (lock: Lock): string => {
  const head = {
    format: lock.format,
    totals: {
      ...lock.totals,
      blocksByGroup: sorted(lock.totals.blocksByGroup),
      blocksByLanguage: sorted(lock.totals.blocksByLanguage),
      entriesByClassification: sorted(lock.totals.entriesByClassification),
    },
    manifest: { ...lock.manifest, byTier: sorted(lock.manifest.byTier) },
    projections: lock.projections,
    generated: lock.generated,
  };
  const lines = Object.entries(lock.entries)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([id, entry]) => `    ${JSON.stringify(id)}: ${JSON.stringify(entry)}`);
  const body = JSON.stringify(head, null, 2).replace(/\n\}$/, '');

  return `${body},\n  "entries": {\n${lines.join(',\n')}\n  }\n}\n`;
};

export const decodeLock = Schema.decodeUnknownEffect(Schema.fromJsonString(Lock));

export type LockProblem =
  | { readonly kind: 'unclassified'; readonly location: string; readonly language: string }
  | { readonly kind: 'disappeared'; readonly id: string; readonly location: string }
  | {
      readonly kind: 'hash-changed';
      readonly id: string;
      readonly location: string;
      readonly locked: string;
      readonly current: string;
    }
  | {
      readonly kind: 'classification-changed';
      readonly id: string;
      readonly locked: string;
      readonly current: string;
    }
  | { readonly kind: 'zero-match-group'; readonly group: string }
  | {
      readonly kind: 'below-minimum';
      readonly group: string;
      readonly count: number;
      readonly minimum: number;
    }
  /** A classified block the lock does not hold yet. Reported, and not a failure by itself. */
  | { readonly kind: 'added'; readonly location: string; readonly classification: string }
  /** A runnable snippet no plan executes. Reported; a failure only under `--strict`. */
  | {
      readonly kind: 'not-covered';
      readonly id: string;
      readonly location: string;
      readonly detail: string;
    };

/** What fails an ordinary check. `--strict` fails on every problem. */
export const isFailure = (problem: LockProblem): boolean =>
  problem.kind !== 'added' && problem.kind !== 'not-covered';

interface Positioned {
  readonly index: number;
  readonly sha256: string;
}

/**
 * Differences between the lock and the working tree.
 *
 * Blocks are matched within a file by content first, so inserting a block above others moves
 * them without reporting anything. A locked block whose bytes are gone is `hash-changed` when
 * the same position now holds unknown bytes, and `disappeared` otherwise.
 */
export const checkLock = (
  lock: Lock,
  inventory: Inventory,
  minimums: Readonly<Record<string, number>> = GROUP_MINIMUMS
): ReadonlyArray<LockProblem> => {
  const problems: Array<LockProblem> = [];

  for (const group of SOURCE_GROUPS) {
    const count = inventory.counts.byGroup[group] ?? 0;
    const minimum = minimums[group] ?? 1;

    if (count === 0) problems.push({ kind: 'zero-match-group', group });
    else if (count < minimum) problems.push({ kind: 'below-minimum', group, count, minimum });
  }

  const lockedByPath = new Map<string, Array<Positioned & { readonly id: string }>>();

  for (const [id, entry] of Object.entries(lock.entries)) {
    for (const location of entry.locations) {
      const list = lockedByPath.get(location.path) ?? [];

      list.push({ id, index: location.index, sha256: entry.sha256 });
      lockedByPath.set(location.path, list);
    }
  }

  const currentByPath = new Map<
    string,
    Array<Positioned & { readonly classification: string; readonly language: string }>
  >();

  for (const item of inventory.blocks) {
    const list = currentByPath.get(item.block.path) ?? [];

    list.push({
      index: item.block.index,
      sha256: item.sha256,
      classification: item.verdict.classification,
      language: item.block.language,
    });
    currentByPath.set(item.block.path, list);
  }

  for (const item of inventory.blocks) {
    if (item.verdict.classification === 'unclassified') {
      problems.push({
        kind: 'unclassified',
        location: `${item.block.path}#${item.block.index} (line ${item.block.line})`,
        language: item.block.language,
      });
    }
  }

  const paths = [...new Set([...lockedByPath.keys(), ...currentByPath.keys()])].sort();

  for (const path of paths) {
    const current = [...(currentByPath.get(path) ?? [])];
    const unmatched: Array<Positioned & { readonly id: string }> = [];

    for (const locked of (lockedByPath.get(path) ?? []).sort((a, b) => a.index - b.index)) {
      const at = current.findIndex(candidate => candidate.sha256 === locked.sha256);

      if (at >= 0) current.splice(at, 1);
      else unmatched.push(locked);
    }

    for (const locked of unmatched) {
      const at = current.findIndex(candidate => candidate.index === locked.index);
      const replacement = at >= 0 ? current.splice(at, 1)[0] : undefined;

      if (replacement === undefined) {
        problems.push({ kind: 'disappeared', id: locked.id, location: `${path}#${locked.index}` });
      } else {
        problems.push({
          kind: 'hash-changed',
          id: locked.id,
          location: `${path}#${locked.index}`,
          locked: locked.sha256,
          current: replacement.sha256,
        });
      }
    }

    for (const added of current) {
      if (added.classification === 'unclassified') continue;

      problems.push({
        kind: 'added',
        location: `${path}#${added.index}`,
        classification: added.classification,
      });
    }
  }

  const lockedBySha = new Map(
    Object.entries(lock.entries).map(([id, entry]) => [entry.sha256, { id, entry }])
  );

  for (const entry of inventory.entries) {
    const locked = lockedBySha.get(entry.sha256);

    if (locked !== undefined && locked.entry.classification !== entry.classification) {
      problems.push({
        kind: 'classification-changed',
        id: locked.id,
        locked: locked.entry.classification,
        current: entry.classification,
      });
    }
  }

  for (const entry of inventory.entries) {
    if (entry.coverage.live !== 'uncovered') continue;

    const first = entry.locations[0];

    problems.push({
      kind: 'not-covered',
      id: entry.id,
      location: first === undefined ? entry.id : `${first.path}:${first.line}`,
      detail: entry.coverage.detail ?? 'no behavioral assertion is assigned',
    });
  }

  return problems;
};

export const describeProblem = (problem: LockProblem): string => {
  switch (problem.kind) {
    case 'unclassified':
      return `unclassified: ${problem.location} [${problem.language || 'no language'}] matches no rule in classify.ts`;
    case 'disappeared':
      return `disappeared: ${problem.location} (${problem.id}) is in the lock and no longer published`;
    case 'hash-changed':
      return `hash changed: ${problem.location} (${problem.id}) ${problem.locked.slice(0, 12)} -> ${problem.current.slice(0, 12)}`;
    case 'classification-changed':
      return `classification changed: ${problem.id} locked as ${problem.locked}, now ${problem.current}`;
    case 'zero-match-group':
      return `zero-match extraction: source group ${problem.group} yielded no block`;
    case 'below-minimum':
      return `below minimum: source group ${problem.group} yielded ${problem.count}, expected at least ${problem.minimum}`;
    case 'added':
      return `added: ${problem.location} (${problem.classification}) is published and not in the lock`;
    case 'not-covered':
      return `not covered: ${problem.location} (${problem.id}) is runnable and nothing executes it: ${problem.detail}`;
  }
};
