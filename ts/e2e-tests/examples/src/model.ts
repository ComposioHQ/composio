/**
 * Vocabulary of the examples inventory: where a published snippet lives (a block), what it
 * is once identical bytes are merged (an entry), and what the suite knows about it
 * (classification, required environment, coverage). Nothing here performs I/O.
 */
import { Schema } from 'effect';

export const CLASSIFICATIONS = [
  'runnable-no-auth',
  'runnable-offline-fixture',
  'static-only',
  'fragment',
  'output-block',
  'shell-install',
  'shell-cli',
  'shell-other',
  'api-curl',
  'config-data',
  'diagram',
  'historical',
  'unclassified',
] as const;
export const Classification = Schema.Literals(CLASSIFICATIONS);
export type Classification = typeof Classification.Type;

/**
 * Every place examples are published from. A group that extracts nothing is a broken
 * extractor, so each one carries a minimum count (`GROUP_MINIMUMS` in lock.ts).
 */
export const SOURCE_GROUPS = [
  'readme-root',
  'readme-ts-packages',
  'readme-python-providers',
  'readme-examples',
  'install-script',
  'program-typescript',
  'program-python',
  'docs-guides',
  'docs-cli-setup',
  'docs-reference',
  'docs-changelog',
  'docs-llm-text',
  'docs-framework-source',
] as const;
export const SourceGroup = Schema.Literals(SOURCE_GROUPS);
export type SourceGroup = typeof SourceGroup.Type;

export const ManifestEntry = Schema.Struct({
  id: Schema.String,
  lang: Schema.Literals(['ts', 'py']),
  file: Schema.String,
  tier: Schema.Literals(['1', '2', '3', 'X']),
  pkg: Schema.optional(Schema.String),
  env: Schema.optional(Schema.Array(Schema.String)),
  ids: Schema.optional(Schema.Array(Schema.String)),
  toolkits: Schema.optional(Schema.Array(Schema.String)),
  readiness: Schema.optional(Schema.String),
  reason: Schema.optional(Schema.String),
  backend: Schema.optional(Schema.Boolean),
});
export type ManifestEntry = typeof ManifestEntry.Type;

export const Manifest = Schema.Struct({ entries: Schema.Array(ManifestEntry) });

/** One published snippet at one location, before deduplication. */
export interface Block {
  readonly group: SourceGroup;
  /** Repository-relative, with `#` suffixes for projections the docs extractor names that way. */
  readonly path: string;
  /** Position among the blocks of `path`, from 0, in document order. */
  readonly index: number;
  readonly line: number;
  /** Nearest heading above the block, when the source is Markdown. */
  readonly heading: string | null;
  /** Enclosing tab, as `group=value`, innermost last. */
  readonly tab: string | null;
  /** Normalized language (`ts` reads as `typescript`); empty when the fence names none. */
  readonly language: string;
  /** The fence info string as written. */
  readonly info: string;
  readonly kind: 'fence' | 'program' | 'usage-text' | 'framework-source';
  /** The exact published bytes. */
  readonly code: string;
  /** How the docs' own inventory validates this block, when it is a docs block. */
  readonly docsValidation: string | null;
  /** The examples-manifest.json entry whose entrypoint this program file is. */
  readonly manifest: ManifestEntry | null;
  /** For a program file another example file imports: that importer. */
  readonly importedBy: string | null;
}

/** What a snippet needs before it can run, inferred from its code and the manifest. */
export const RequiredEnvironment = Schema.Struct({
  /** Environment variable names the code reads or its imports imply. */
  env: Schema.Array(Schema.String),
  /** Toolkits whose tools it names. */
  toolkits: Schema.Array(Schema.String),
  /** Toolkits among those that need a connected account. */
  connectedAccounts: Schema.Array(Schema.String),
  /** Credentials for services other than Composio and the configured model providers. */
  thirdPartyKeys: Schema.Array(Schema.String),
});
export type RequiredEnvironment = typeof RequiredEnvironment.Type;

export interface Verdict {
  readonly classification: Classification;
  /** The rule that decided, from the table in classify.ts. */
  readonly rule: string;
  /** Why: the auth requirement, or the surrounding context a fragment needs. */
  readonly reason: string | null;
  readonly environment: RequiredEnvironment;
}

/**
 * `static`: checks that cover the entry without running it. Names prefixed `first-task:` run
 * in this package; the others are existing repository checks the entry falls under.
 * `live`: whether this suite executes the literal bytes. `uncovered` is a runnable snippet no
 * plan executes yet: work that is not done, as opposed to `excluded`, which is out of scope
 * for a stated reason.
 */
/** The coverage detail of a runnable-offline-fixture snippet the offline run executes. */
export const OFFLINE_DETAIL = 'offline-fixture';

export const LIVE_STATUSES = ['executed', 'blocked', 'excluded', 'uncovered', 'none'] as const;
export const Coverage = Schema.Struct({
  static: Schema.Array(Schema.String),
  live: Schema.Literals(LIVE_STATUSES),
  /** Why it is blocked or excluded; the run plan ID when executed. */
  detail: Schema.NullOr(Schema.String),
  /** A no-auth example this suite does execute that covers the same job. */
  equivalent: Schema.NullOr(Schema.String),
});
export type Coverage = typeof Coverage.Type;

export const Location = Schema.Struct({
  group: SourceGroup,
  path: Schema.String,
  index: Schema.Number,
  line: Schema.Number,
  heading: Schema.NullOr(Schema.String),
  tab: Schema.NullOr(Schema.String),
});
export type Location = typeof Location.Type;

/** One distinct snippet: identical bytes published in several places are one entry. */
export interface Entry {
  /** `ex-` plus the leading sha256 digits, lengthened only on collision. */
  readonly id: string;
  readonly sha256: string;
  readonly language: string;
  readonly classification: Classification;
  readonly rule: string;
  readonly reason: string | null;
  readonly environment: RequiredEnvironment;
  /** What a reader should observe after running it, or the documented output it refers to. */
  readonly expected: string;
  readonly coverage: Coverage;
  readonly locations: ReadonlyArray<Location>;
  readonly code: string;
}

/** Canonical fence language for an alias a docs author may write. */
interface LanguageByAlias {
  readonly [alias: string]: string;
}

const LANGUAGE_ALIASES: LanguageByAlias = {
  ts: 'typescript',
  mts: 'typescript',
  js: 'javascript',
  mjs: 'javascript',
  py: 'python',
  python3: 'python',
  sh: 'bash',
  shell: 'bash',
  zsh: 'bash',
  console: 'bash',
  curl: 'bash',
  ps1: 'powershell',
  pwsh: 'powershell',
  txt: 'text',
  plaintext: 'text',
  yml: 'yaml',
  jsonc: 'json',
  json5: 'json',
  dotenv: 'env',
};

export const normalizeLanguage = (raw: string): string => {
  const lower = raw.trim().toLowerCase();

  return LANGUAGE_ALIASES[lower] ?? lower;
};

export const sha256Hex = (text: string): string =>
  new Bun.CryptoHasher('sha256').update(text).digest('hex');
