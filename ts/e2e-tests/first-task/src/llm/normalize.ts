/**
 * What two runs of one host variant send a model differently, taken out of the turn keys AIMock
 * matches on (`./aimock`), and out of what a host bundle stores.
 *
 * A host builds its own requests. Running the same variant twice in clean homes, the system text,
 * the first user message and the tool results differ in the following (tool results are then
 * left out of a host turn key altogether: see `toolResultKey` below):
 *
 *   - the variant's paths: its run directory (home, config, logs) and its working directory, both
 *     under a new `/tmp/first-task-*` directory, written as they are and, by Claude Code, as a slug with
 *     every other character than a letter or digit turned into `-` (`-private-tmp-…-work`);
 *   - where the host is installed (Pi names its own README), this package, and the user's home;
 *   - the date (Claude Code, Codex) and the local time (Antigravity CLI);
 *   - Antigravity CLI's conversation ID.
 *
 * Request fields that are not text (Claude Code's `metadata.user_id`, Codex's item IDs,
 * `prompt_cache_key` and `client_metadata`) are not part of a turn key to begin with.
 *
 * Two functions take the paths out, at record and at replay alike:
 *
 *   - `key` is what a turn key hashes: every path replaced with its placeholder, then every
 *     date, ISO timestamp and conversation ID. It is not reversible, and nothing stored is
 *     put through it.
 *   - `portable` replaces the paths only. A bundle stores the model's answers, the trace and
 *     the verdict this way, so it holds no local path, and `local` puts this run's own paths
 *     back into an answer before a replay serves it: a command the model ran in the recorded
 *     working directory then runs in the replay's.
 *
 * Normalization is opt-in: a recorder or replayer given none matches and stores exactly as it
 * always did, so every SDK bundle keeps its keys byte for byte. A fixture file records the
 * `id` of the normalization it was keyed with, and a replay refuses a file keyed another way.
 */
import { digestOf, sha256 } from '../fixtures/digest';
import type { HostLayout } from '../hosts/environment';

export interface RequestNormalizer {
  /** Stored in the fixture file. A replay with another normalization refuses the file. */
  readonly id: string;
  /** The text as a turn key hashes it. */
  readonly key: (text: string) => string;
  /** This run's paths as placeholders: the form a bundle stores. */
  readonly portable: (text: string) => string;
  /** Placeholders as this run's paths: the form a replay serves. */
  readonly local: (text: string) => string;
  /** A tool result as a turn key hashes it, when that differs from `key`. */
  readonly toolResultKey?: (text: string) => string;
}

/** Told the paths of one host variant as the runner creates them. */
export interface VariantPathsListener {
  readonly layout: (layout: Pick<HostLayout, 'root' | 'work'>) => void;
  /** The host executable the variant runs. Its directory is where the host is installed. */
  readonly hostBinary: (path: string) => void;
}

export interface HostNormalizer extends RequestNormalizer, VariantPathsListener {
  /**
   * What the turn keys dropped: the tool results whose text `toolResultKey` replaced with
   * nothing. A replay serves the recorded answer whatever the tool returned, so this count and
   * digest are the only visible record of what the tool did return (`host-recording.ts` puts
   * them on the replayed row).
   */
  readonly unkeyedToolResults: () => ToolResultTally;
}

/** The tool results a host turn key does not cover, as the row reports them. */
export interface ToolResultTally {
  /** Distinct results, by their portable text. */
  readonly count: number;
  /** Digest of those texts, sorted, so the same run reports the same value. */
  readonly digest: string;
}

/** The `id` of the host normalization. Change it when `key` or the placeholders change. */
export const HOST_NORMALIZATION = 'host-cell-v2';

/**
 * Recorded host bundles hold these exact strings, and so does `HOST_NORMALIZATION`. They keep
 * the suite's old name for a variant, "cell": renaming them makes every host bundle stale.
 */
export const PLACEHOLDERS = {
  variantRoot: '<cell:root>',
  variantOutside: '<cell:outside>',
  hostInstall: '<cell:host-install>',
  packageRoot: '<cell:package>',
  home: '<cell:home>',
  date: '<cell:date>',
  timestamp: '<cell:timestamp>',
  conversationId: '<cell:conversation-id>',
} as const;

/** Claude Code's name for a directory: every character but a letter or digit becomes `-`. */
export const pathSlug = (path: string): string => path.replace(/[^A-Za-z0-9]/g, '-');

const slugPlaceholder = (placeholder: string): string => placeholder.replace(/>$/, '-slug>');

/** A path this short ("/", "/tmp", "/root") would match half of every text. */
const MIN_ROOT_LENGTH = 7;

const ISO_TIMESTAMP =
  /\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?/g;
const DATE = /\b\d{4}-\d{2}-\d{2}\b/g;
const CONVERSATION_ID =
  /(Conversation ID:\s*)[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}/g;

interface Root {
  readonly path: string;
  readonly placeholder: string;
}

/** Each root as written and as a slug, longest first, so a nested root goes before its parent. */
const replacementsOf = (
  roots: ReadonlyArray<Root>
): ReadonlyArray<{ readonly from: string; readonly to: string }> =>
  roots
    .filter(root => root.path.length >= MIN_ROOT_LENGTH)
    .flatMap(root => [
      { from: root.path, to: root.placeholder },
      { from: pathSlug(root.path), to: slugPlaceholder(root.placeholder) },
    ])
    .sort((left, right) => right.from.length - left.from.length);

const replaceAll = (
  text: string,
  replacements: ReadonlyArray<{ readonly from: string; readonly to: string }>
): string => replacements.reduce((current, { from, to }) => current.split(from).join(to), text);

const parentOf = (path: string): string => path.replace(/\/+[^/]*\/*$/, '');

/**
 * The normalization of a host variant. `machine` holds what is fixed for the process; the
 * runner adds the variant's own paths through the `VariantPathsListener` half before the host
 * sends its first request.
 */
export const hostNormalizer = (machine: {
  readonly packageRoot: string;
  readonly home: string | null;
}): HostNormalizer => {
  const variant = new Map<string, string>();
  // Digests of the tool results the turn keys drop, portable so two runs of one variant compare.
  const unkeyed = new Set<string>();

  const roots = (): ReadonlyArray<Root> => {
    return [
      ...[...variant].flatMap(([placeholder, path]) => [
        { path, placeholder },
        // macOS resolves `/tmp` to `/private/tmp`; a host may still print the short form.
        ...(path.startsWith('/private/tmp/')
          ? [{ path: path.slice('/private'.length), placeholder }]
          : []),
      ]),
      { path: machine.packageRoot, placeholder: PLACEHOLDERS.packageRoot },
      ...(machine.home === null ? [] : [{ path: machine.home, placeholder: PLACEHOLDERS.home }]),
    ];
  };

  const portable = (text: string): string => replaceAll(text, replacementsOf(roots()));

  const local = (text: string): string => {
    // A placeholder stands for the longest path it replaced: `/private/tmp/…`, not `/tmp/…`.
    const restoring = new Map<string, string>();

    for (const { from, to } of replacementsOf(roots())) {
      if (!restoring.has(to)) restoring.set(to, from);
    }

    return replaceAll(
      text,
      [...restoring].map(([placeholder, path]) => ({ from: placeholder, to: path }))
    );
  };

  return {
    id: HOST_NORMALIZATION,
    // What a host's own shell prints carries clock times, sizes and listings that differ on
    // every run (`ls -la`, `date`), so a host turn is keyed on the tool call it answers, not on
    // the output: the call's ID is still part of the key, and the model's answers are served
    // as recorded. A replay therefore reproduces the verdict from the recorded answers and
    // backend traffic; it does not show the agent would have read the same output again.
    toolResultKey: text => {
      unkeyed.add(sha256(portable(text)));
      return '';
    },
    unkeyedToolResults: () => ({ count: unkeyed.size, digest: digestOf([...unkeyed].sort()) }),
    portable,
    local,
    key: text =>
      portable(text)
        .replace(ISO_TIMESTAMP, PLACEHOLDERS.timestamp)
        .replace(DATE, PLACEHOLDERS.date)
        .replace(CONVERSATION_ID, `$1${PLACEHOLDERS.conversationId}`)
        // Antigravity CLI names its artifact directory after the conversation, so the ID it
        // announces appears again in that path.
        .replace(
          /(\/brain\/)[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g,
          `$1${PLACEHOLDERS.conversationId}`
        ),
    layout: layout => {
      variant.set(PLACEHOLDERS.variantRoot, layout.root);
      variant.set(PLACEHOLDERS.variantOutside, parentOf(layout.work));
    },
    hostBinary: path => {
      variant.set(PLACEHOLDERS.hostInstall, parentOf(path));
    },
  };
};

/**
 * `value` with `f` applied to every string in it, keys excepted. Other values are kept.
 * Strings are replaced with strings and every other shape is kept, so the type holds.
 */
export function mapStrings<A>(value: A, f: (text: string) => string): A;

export function mapStrings(value: unknown, f: (text: string) => string) {
  if (typeof value === 'string') return f(value);

  if (Array.isArray(value)) return value.map(item => mapStrings(item, f));

  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, mapStrings(item, f)])
    );
  }

  return value;
}
