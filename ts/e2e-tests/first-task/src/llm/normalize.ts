/**
 * What two runs of one host cell send a model differently, taken out of the turn keys AIMock
 * matches on (`./aimock`), and out of what a host bundle stores.
 *
 * A host builds its own requests. Running the same cell twice in clean homes, the system text,
 * the first user message and the tool results differ in the following (tool results are then
 * left out of a host turn key altogether: see `toolResultKey` below):
 *
 *   - the cell's paths: its run directory under `.cache/hosts` (home, config, logs) and its
 *     working directory under `/tmp`, written as they are and, by Claude Code, as a slug with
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

/** Told the paths of one host cell as the runner creates them. */
export interface CellPathsListener {
  readonly layout: (layout: Pick<HostLayout, 'root' | 'work'>) => void;
  /** The host executable the cell runs. Its directory is where the host is installed. */
  readonly hostBinary: (path: string) => void;
}

export interface HostNormalizer extends RequestNormalizer, CellPathsListener {}

/** The `id` of the host normalization. Change it when `key` or the placeholders change. */
export const HOST_NORMALIZATION = 'host-cell-v2';

export const PLACEHOLDERS = {
  cellRoot: '<cell:root>',
  cellOutside: '<cell:outside>',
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
 * The normalization of a host cell. `machine` holds what is fixed for the process; the
 * runner adds the cell's own paths through the `CellPathsListener` half before the host
 * sends its first request.
 */
export const hostNormalizer = (machine: {
  readonly packageRoot: string;
  readonly home: string | null;
}): HostNormalizer => {
  const cell = new Map<string, string>();
  const roots = (): ReadonlyArray<Root> => {
    const outside = cell.get(PLACEHOLDERS.cellOutside);
    return [
      ...[...cell].map(([placeholder, path]) => ({ path, placeholder })),
      // macOS resolves `/tmp` to `/private/tmp`; a host may still print the short form.
      ...(outside?.startsWith('/private/tmp/') === true
        ? [{ path: outside.slice('/private'.length), placeholder: PLACEHOLDERS.cellOutside }]
        : []),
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
    toolResultKey: () => '',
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
      cell.set(PLACEHOLDERS.cellRoot, layout.root);
      cell.set(PLACEHOLDERS.cellOutside, parentOf(layout.work));
    },
    hostBinary: path => {
      cell.set(PLACEHOLDERS.hostInstall, parentOf(path));
    },
  };
};

/** `value` with `f` applied to every string in it, keys excepted. Other values are kept. */
export const mapStrings = <A>(value: A, f: (text: string) => string): A => {
  const map = (inner: unknown): unknown => {
    if (typeof inner === 'string') return f(inner);
    if (Array.isArray(inner)) return inner.map(map);
    if (inner !== null && typeof inner === 'object') {
      return Object.fromEntries(Object.entries(inner).map(([key, item]) => [key, map(item)]));
    }
    return inner;
  };
  // Strings are replaced with strings and every other shape is kept.
  return map(value) as A;
};
