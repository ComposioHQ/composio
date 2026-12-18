import * as FileSystem from 'effect/FileSystem';
import * as Path from 'effect/Path';
import { Duration, Effect, Option, Schema } from 'effect';
import { resolveCacheDir } from 'src/effects/setup-cache-dir';
import { atomicWriteFileString } from 'src/utils/atomic-write';
import { ComposioToolkitsRepository } from './composio-clients';

export const TOOLKIT_CACHE_FILENAME = 'agent-hook-toolkits.cache';

const TOOLKIT_CACHE_LIMIT = 50;

const TOOLKIT_CACHE_MAX_AGE_MS = Duration.toMillis(Duration.hours(24));

const TOOLKIT_REFRESH_BUDGET = Duration.seconds(3);

const MAX_TOOLKIT_CACHE_SIZE = 256 * 1024;

const normalizeHookText = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, ' ')
    .trim();

const toolkitKeywords = (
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
 * How many cached toolkits the prompt names as whole words. A slug and a name that differ only in
 * spaces (`googledrive`, `google drive`) count as one toolkit.
 */
export const countToolkitMentions = (prompt: string, keywords: ReadonlyArray<string>): number => {
  const padded = ` ${normalizeHookText(prompt)} `;

  return new Set(
    keywords.flatMap(keyword =>
      keyword.length > 0 && padded.includes(` ${keyword} `) ? [keyword.replaceAll(' ', '')] : []
    )
  ).size;
};

const toolkitCacheFile = Effect.gen(function* () {
  const path = yield* Path.Path;
  const cacheDir = yield* Effect.orDie(resolveCacheDir);

  return path.join(cacheDir, TOOLKIT_CACHE_FILENAME);
});

export const readToolkitKeywords = Effect.gen(function* () {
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

const decodeAttemptTime = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Int));

export const refreshToolkitCache = (params: { readonly loggedIn: boolean; readonly now: Date }) =>
  Effect.gen(function* () {
    if (!params.loggedIn) return;

    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const file = yield* toolkitCacheFile;
    const now = params.now.getTime();
    const info = yield* Effect.option(fs.stat(file));

    const fresh = (timestamp: number) => now - timestamp < TOOLKIT_CACHE_MAX_AGE_MS;

    const modifiedAt = info.pipe(
      Option.filter(current => current.type === 'File' && current.size > 0n),
      Option.flatMap(current => current.mtime)
    );

    if (Option.exists(modifiedAt, time => fresh(time.getTime()))) return;

    const attemptFile = `${file}.attempt`;
    const lastAttempt = yield* fs
      .readFileString(attemptFile)
      .pipe(Effect.option, Effect.map(Option.flatMap(decodeAttemptTime)));

    if (Option.exists(lastAttempt, fresh)) return;

    yield* fs.makeDirectory(path.dirname(file), { recursive: true });
    yield* atomicWriteFileString({ fs, target: attemptFile, contents: JSON.stringify(now) });

    const repository = yield* ComposioToolkitsRepository;
    const page = yield* repository
      .searchToolkits({ limit: TOOLKIT_CACHE_LIMIT })
      .pipe(Effect.timeoutOption(TOOLKIT_REFRESH_BUDGET));

    if (Option.isNone(page)) return;

    const keywords = toolkitKeywords(page.value.items);

    if (keywords.length === 0) return;

    yield* atomicWriteFileString({ fs, target: file, contents: `${keywords.join('\n')}\n` });
  }).pipe(Effect.catchCause(() => Effect.void));
