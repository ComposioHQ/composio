import * as BunPath from '@effect/platform-bun/BunPath';
import { Formatter, Cache, Effect, Option, Schema, Layer, Array as Arr } from 'effect';
import * as FileSystem from 'effect/FileSystem';
import * as Path from 'effect/Path';
import * as BunFileSystem from '@effect/platform-bun/BunFileSystem';
import { setupCacheDir } from 'src/effects/setup-cache-dir';
import { DEBUG_CONFIG } from 'src/config';
import { writeFileAtomic } from 'src/effects/write-file-atomic';
import { ComposioToolkitsRepository, type ToolkitProjectScope } from './composio-clients';
import { InvalidToolkitsError } from './toolkit-version-validation';
import { NodeOs } from './node-os';
import { toolkitsFromJSON, toolkitsToJSON, type Toolkits } from 'src/models/toolkits';
import {
  toolsAsEnumsFromJSON,
  toolsAsEnumsToJSON,
  ToolsFromJSON,
  ToolsToJSON,
  type Tools,
} from 'src/models/tools';
import {
  TriggerTypesAsEnumsFromJSON,
  TriggerTypesAsEnumsToJSON,
  TriggerTypesFromJSON,
  TriggerTypesToJSON,
  type TriggerTypes,
} from 'src/models/trigger-types';
import { LogLevelFromConfigLive } from 'src/effects/with-log-level';

/**
 * Cache file names for different data types
 */
export const CACHE_FILES = {
  toolkits: 'toolkits.json',
  tools: 'tools.json',
  toolsAsEnums: 'tools-as-enums.json',
  triggerTypesAsEnums: 'trigger-types-as-enums.json',
  triggerTypes: 'trigger-types.json',
} as const;

/**
 * Cache filter that keeps only items whose slug starts with one of the
 * requested toolkits' `<TOOLKIT>_` prefixes.
 */
const filterBySlugPrefixes =
  (toolkitSlugs: ReadonlyArray<string>) =>
  <T extends { readonly slug: string }>(data: ReadonlyArray<T>) => {
    const prefixes = toolkitSlugs.map(s => `${s.toUpperCase()}_`);

    return Effect.succeed(data.filter(t => prefixes.some(p => t.slug.toUpperCase().startsWith(p))));
  };

/**
 * Generic cache helper function that handles both cache read/write with graceful error handling.
 */
function createCachedEffect<T, E, R>(
  cacheFileName: string,
  decoder: (input: string) => Effect.Effect<T, Schema.SchemaError>,
  encoder: (input: T) => Effect.Effect<string, Schema.SchemaError>,
  computation: Effect.Effect<T, E, R>,
  cacheFilter?: (data: T) => Effect.Effect<T, E, never>
): Effect.Effect<T, E, R> {
  /**
   * The cached value, or none when there is nothing usable to serve: caching
   * is off, the file is absent, it does not parse, or it does not cover the
   * request. Every one of those is a cache miss, never a failure — the caller
   * falls through to the computation.
   */
  const readFromCache = (fs: FileSystem.FileSystem, cacheFilePath: string) =>
    Effect.gen(function* () {
      const consumeFromCache = yield* DEBUG_CONFIG.FORCE_USE_CACHE;

      if (!consumeFromCache) {
        return Option.none<T>();
      }

      const cacheFileExists = yield* fs
        .exists(cacheFilePath)
        .pipe(Effect.catch(() => Effect.succeed(false)));

      if (!cacheFileExists) {
        return Option.none<T>();
      }

      yield* Effect.logDebug(`Cache HIT for ${cacheFileName}`);

      const cached = yield* fs.readFileString(cacheFilePath).pipe(Effect.flatMap(decoder));

      // A filter that rejects the cached data means the cache does not answer
      // this request — e.g. it predates a toolkit the caller asked for.
      return Option.some(cacheFilter ? yield* cacheFilter(cached) : cached);
    }).pipe(
      Effect.catch(error =>
        Effect.logWarning(`Ignoring cache ${cacheFilePath}: ${Formatter.format(error)}`).pipe(
          Effect.as(Option.none<T>())
        )
      )
    );

  /**
   * Atomic: these files are hundreds of KB, and a run killed mid-write — or
   * two CLI processes writing at once — would otherwise leave behind a
   * truncated file that the next run reads back as a parse failure.
   */
  const writeToCache = (cacheFilePath: string, result: T) =>
    encoder(result).pipe(
      Effect.flatMap(content => writeFileAtomic(cacheFilePath, content)),
      Effect.catch(error =>
        Effect.logWarning(`Failed to write to cache ${cacheFilePath}: ${Formatter.format(error)}`)
      )
    );

  const cacheEffect = Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    // A cache directory we cannot resolve or create means no caching, not a
    // failed command.
    const cacheFilePath = yield* setupCacheDir.pipe(
      Effect.map(cacheDir => Option.some(path.join(cacheDir, cacheFileName))),
      Effect.catch(error =>
        Effect.logWarning(
          `Cache unavailable for ${cacheFileName}: ${Formatter.format(error)}`
        ).pipe(Effect.as(Option.none<string>()))
      )
    );

    if (Option.isSome(cacheFilePath)) {
      const cached = yield* readFromCache(fs, cacheFilePath.value);

      if (Option.isSome(cached)) {
        return cached.value;
      }
    }

    yield* Effect.logDebug(`Cache MISS for ${cacheFileName}`);

    // Fetch from the underlying service. Its failure is the caller's failure:
    // retrying here would double every failed request, and the retry would
    // fail the same way.
    const result = yield* computation;

    // Write to cache only if we're fetching the full dataset (no cacheFilter).
    // Filtered API calls fetch partial data that would corrupt the shared cache file.
    if (!cacheFilter && Option.isSome(cacheFilePath)) {
      yield* writeToCache(cacheFilePath.value, result);
    }

    return result;
  });

  // This ensures the returned effect has the same error type as the original computation
  // by providing all the required cache services
  return cacheEffect.pipe(
    Effect.provide(Layer.mergeAll(BunFileSystem.layer, BunPath.layer, NodeOs.Default))
  ) as Effect.Effect<T, E, R>;
}

/**
 * Cached implementation of ComposioToolkitsRepository using the wrapper layer pattern.
 *
 * Only full-catalog fetches are cached: `getToolkits`, `getToolkitsBySlugs`,
 * `getToolsAsEnums`, `getTriggerTypesAsEnums`, `getTriggerTypes`, and
 * `getTools`. Every other method passes through to the underlying repository,
 * so adding a method there needs no edit here. In particular these stay
 * uncached on purpose:
 * - version-specific tool fetches, which would need per-version cache keys and
 *   must not pollute the `latest` cache;
 * - version validation, because `available_versions` changes as versions ship;
 * - searches and single-item details, which depend on the query or must be fresh;
 * - auth config, connected account, and trigger instance CRUD.
 */
export const ComposioToolkitsRepositoryCached = Layer.effect(
  ComposioToolkitsRepository,
  Effect.gen(function* () {
    const underlyingRepository = yield* ComposioToolkitsRepository;
    // The full toolkit list is ~800 KB over two pages, and a single command can
    // ask for it several times (toolkit resolution, validation, telemetry). The
    // file cache only helps when `FORCE_USE_CACHE` is on, so memoize the whole
    // lookup for the lifetime of the layer: the first caller pays, the rest
    // await the same result.
    //
    // `Effect.cached` memoizes the outcome, not just the success — a failed
    // first fetch stays failed for the rest of the process. That is the right
    // trade for a one-shot CLI, where retrying a broken network per call would
    // only multiply the wait before the same error surfaces.
    const cachedGetToolkits = yield* Effect.cached(
      createCachedEffect(
        CACHE_FILES.toolkits,
        toolkitsFromJSON,
        toolkitsToJSON,
        underlyingRepository.getToolkits()
      )
    );
    // Project toolkits are never written to `toolkits.json`: that file holds
    // the Composio-managed catalog, and its readers assume nothing else is in
    // it. They are still memoized, because every toolkit resolution that
    // misses locally asks for them. Under `FORCE_USE_CACHE` replay the fetch
    // still reaches the API, and a failure only costs toolkit resolution its
    // fallback guess.
    //
    // The list depends on the project it is asked for, so each scope is one
    // cache entry (the unscoped call is one more key), with the same
    // failure-is-final semantics as `cachedGetToolkits`: an entry never
    // expires, whichever way the fetch ended. Concurrent first callers of a
    // scope share its in-flight fetch. The key is a plain record, which
    // `Equal` and `Hash` compare structurally.
    const projectToolkitsByScope = yield* Cache.make({
      capacity: 64,
      lookup: (scope: { readonly orgId?: string; readonly projectId?: string }) =>
        underlyingRepository.getProjectToolkits(
          scope.orgId !== undefined && scope.projectId !== undefined
            ? { orgId: scope.orgId, projectId: scope.projectId }
            : undefined
        ),
    });

    const cachedGetProjectToolkits = (scope?: ToolkitProjectScope) =>
      Cache.get(projectToolkitsByScope, {
        orgId: scope?.orgId,
        projectId: scope?.projectId,
      });

    // Create the cached implementation that wraps the original implementation
    return ComposioToolkitsRepository.of({
      ...underlyingRepository,
      // Memoized per layer instance; `getToolkitsBySlugs` stays unmemoized
      // because its result depends on the requested slugs.
      getToolkits: () => cachedGetToolkits,

      getProjectToolkits: cachedGetProjectToolkits,

      getToolkitsBySlugs: slugs => {
        const cacheFilter = (data: Toolkits) => {
          const slugSet = new Set(slugs.map(s => s.toUpperCase()));
          const filtered = data.filter(t => slugSet.has(t.slug.toUpperCase()));
          // Validate all requested slugs were found in the cache
          const foundSlugs = new Set(filtered.map(t => t.slug.toUpperCase()));
          const missingSlugs = slugs.filter(s => !foundSlugs.has(s.toUpperCase()));

          if (Arr.isReadonlyArrayNonEmpty(missingSlugs)) {
            return Effect.fail(
              new InvalidToolkitsError({
                invalidToolkits: missingSlugs,
                availableToolkits: data.map(t => t.slug),
              })
            );
          }

          return Effect.succeed(filtered);
        };

        return createCachedEffect(
          CACHE_FILES.toolkits,
          toolkitsFromJSON,
          toolkitsToJSON,
          underlyingRepository.getToolkitsBySlugs(slugs),
          cacheFilter
        );
      },

      getToolsAsEnums: () => {
        return createCachedEffect(
          CACHE_FILES.toolsAsEnums,
          toolsAsEnumsFromJSON,
          toolsAsEnumsToJSON,
          underlyingRepository.getToolsAsEnums()
        );
      },

      getTriggerTypesAsEnums: () => {
        return createCachedEffect(
          CACHE_FILES.triggerTypesAsEnums,
          TriggerTypesAsEnumsFromJSON,
          TriggerTypesAsEnumsToJSON,
          underlyingRepository.getTriggerTypesAsEnums()
        );
      },

      getTriggerTypes: (toolkitSlugs?: ReadonlyArray<string>) => {
        const cacheFilter =
          toolkitSlugs && toolkitSlugs.length > 0
            ? (data: TriggerTypes) => filterBySlugPrefixes(toolkitSlugs)(data)
            : undefined;

        return createCachedEffect(
          CACHE_FILES.triggerTypes,
          TriggerTypesFromJSON,
          TriggerTypesToJSON,
          underlyingRepository.getTriggerTypes(toolkitSlugs),
          cacheFilter
        );
      },

      getTools: (toolkitSlugs?: ReadonlyArray<string>) => {
        const cacheFilter =
          toolkitSlugs && toolkitSlugs.length > 0
            ? (data: Tools) => filterBySlugPrefixes(toolkitSlugs)(data)
            : undefined;

        return createCachedEffect(
          CACHE_FILES.tools,
          ToolsFromJSON,
          ToolsToJSON,
          underlyingRepository.getTools(toolkitSlugs),
          cacheFilter
        );
      },
    });
  })
).pipe(
  // Provide the required dependencies for the layer
  Layer.provide(Layer.mergeAll(BunFileSystem.layer, NodeOs.Default, LogLevelFromConfigLive))
);
