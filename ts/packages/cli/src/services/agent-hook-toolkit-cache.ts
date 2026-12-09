import * as FileSystem from 'effect/FileSystem';
import * as Path from 'effect/Path';
import { Duration, Effect, Option } from 'effect';
import { APP_CONFIG } from 'src/config';
import { USER_COMPOSIO_DIR } from 'src/constants';
import { ComposioToolkitsRepository } from './composio-clients';
import { NodeOs } from './node-os';

/**
 * The toolkits a UserPromptSubmit hook matches prompts against: the slugs and display names of
 * the top toolkits, one normalized keyword per line. The SessionStart hook refreshes it; the
 * prompt hook only reads it, so its hot path makes no network call.
 *
 * It lives in the CLI cache directory rather than the shared `$TMPDIR` file the shell hooks
 * used, so it is per user and follows `COMPOSIO_CACHE_DIR`.
 */
export const TOOLKIT_CACHE_FILENAME = 'agent-hook-toolkits.cache';

/** How many toolkits the cache holds, as the shell hooks' `composio dev toolkits list --limit 50`. */
export const TOOLKIT_CACHE_LIMIT = 50;

/** A cache younger than this is not refreshed. */
export const TOOLKIT_CACHE_MAX_AGE = Duration.hours(24);

/**
 * How long a SessionStart hook waits for the toolkit catalog. The hosts give the hook 8 seconds
 * in all; past this budget the hook answers with the cache it has.
 */
export const TOOLKIT_REFRESH_BUDGET = Duration.seconds(3);

/** A cache file larger than this is not a keyword list and reads as empty. */
const MAX_TOOLKIT_CACHE_SIZE = 256 * 1024;

/**
 * Lower case, every run of characters other than `a-z` and `0-9` replaced by one space, and no
 * surrounding space: the form prompts and keywords are compared in.
 */
export const normalizeHookText = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, ' ')
    .trim();

/** The distinct normalized slugs and names of `toolkits`, in their order. */
export const toolkitKeywords = (
  toolkits: ReadonlyArray<{ readonly slug: string; readonly name: string }>
): ReadonlyArray<string> => [
  ...new Set(
    toolkits
      .flatMap(toolkit => [toolkit.slug, toolkit.name])
      .map(normalizeHookText)
      .filter(keyword => keyword.length > 0)
  ),
];

/**
 * The first keyword `prompt` names as whole words: `google calendar` matches "add it to my
 * Google Calendar!" but `git` does not match "github". None when nothing matches.
 */
export const matchToolkitKeyword = (
  prompt: string,
  keywords: ReadonlyArray<string>
): Option.Option<string> => {
  const padded = ` ${normalizeHookText(prompt)} `;
  return Option.fromUndefinedOr(
    keywords.find(keyword => keyword.length > 0 && padded.includes(` ${keyword} `))
  );
};

/** Where the cache lives: `<COMPOSIO_CACHE_DIR or ~/.composio>/agent-hook-toolkits.cache`. */
export const toolkitCacheFile: Effect.Effect<string, never, Path.Path | NodeOs> = Effect.gen(
  function* () {
    const path = yield* Path.Path;
    const os = yield* NodeOs;
    const cacheDir =
      (yield* Effect.orDie(APP_CONFIG.CACHE_DIR)) ?? path.join(os.homedir, USER_COMPOSIO_DIR);
    return path.join(cacheDir, TOOLKIT_CACHE_FILENAME);
  }
);

/** The cached keywords; empty when the cache is missing, too large, or unreadable. Never fails. */
export const readToolkitKeywords: Effect.Effect<
  ReadonlyArray<string>,
  never,
  FileSystem.FileSystem | Path.Path | NodeOs
> = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const file = yield* toolkitCacheFile;
  const info = yield* fs.stat(file);
  if (info.type !== 'File' || Number(info.size) > MAX_TOOLKIT_CACHE_SIZE) return [];
  const contents = yield* fs.readFileString(file);
  return contents
    .split(/\r?\n/u)
    .map(normalizeHookText)
    .filter(keyword => keyword.length > 0);
}).pipe(Effect.orElseSucceed((): ReadonlyArray<string> => []));

export type ToolkitCacheRefresh =
  /** The user is not logged in, so the catalog cannot be read. */
  | 'logged-out'
  /** The cache is younger than `TOOLKIT_CACHE_MAX_AGE`. */
  | 'fresh'
  | 'refreshed'
  /** The catalog was empty, did not answer within the budget, or the write failed. */
  | 'failed';

/**
 * Rewrites the cache from the top `TOOLKIT_CACHE_LIMIT` toolkits of the catalog when it is
 * missing or older than `TOOLKIT_CACHE_MAX_AGE`, waiting at most `TOOLKIT_REFRESH_BUDGET`. The
 * new list replaces the old one in one rename, so a prompt hook never reads half a file; a
 * failed refresh keeps the old list. Never fails.
 */
export const refreshToolkitCache = (params: {
  readonly loggedIn: boolean;
  readonly now: Date;
}): Effect.Effect<
  ToolkitCacheRefresh,
  never,
  FileSystem.FileSystem | Path.Path | NodeOs | ComposioToolkitsRepository
> =>
  Effect.gen(function* () {
    if (!params.loggedIn) return 'logged-out' as const;
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const file = yield* toolkitCacheFile;
    const info = yield* Effect.option(fs.stat(file));
    const modifiedAt = Option.getOrUndefined(
      Option.flatMap(info, current => (Number(current.size) > 0 ? current.mtime : Option.none()))
    )?.getTime();
    if (
      modifiedAt !== undefined &&
      params.now.getTime() - modifiedAt < Duration.toMillis(TOOLKIT_CACHE_MAX_AGE)
    ) {
      return 'fresh' as const;
    }

    const repository = yield* ComposioToolkitsRepository;
    const page = yield* repository
      .searchToolkits({ limit: TOOLKIT_CACHE_LIMIT })
      .pipe(Effect.timeoutOption(TOOLKIT_REFRESH_BUDGET));
    const keywords = Option.match(page, {
      onNone: (): ReadonlyArray<string> => [],
      onSome: result => toolkitKeywords(result.items),
    });
    if (keywords.length === 0) return 'failed' as const;

    yield* fs.makeDirectory(path.dirname(file), { recursive: true });
    const staging = `${file}.${crypto.randomUUID()}.tmp`;
    yield* fs.writeFileString(staging, `${keywords.join('\n')}\n`).pipe(
      Effect.andThen(fs.rename(staging, file)),
      Effect.tapError(() => Effect.ignore(fs.remove(staging, { force: true })))
    );
    return 'refreshed' as const;
  }).pipe(Effect.catchCause(() => Effect.succeed('failed' as const)));
