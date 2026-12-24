import { describe, expect, it } from '@voila.dev/effect-bun-test';
import * as BunFileSystem from '@effect/platform-bun/BunFileSystem';
import { ConfigProvider, DateTime, Deferred, Effect, FileSystem, Layer, Schedule } from 'effect';
import * as tempy from 'tempy';
import { toolkitFromToolSlug } from 'src/effects/toolkit-from-tool-slug';
import type { Toolkits } from 'src/models/toolkits';
import { InternalServerError } from '@composio/client/effect';
import {
  ComposioToolkitsRepository,
  type ToolkitProjectScope,
} from 'src/services/composio-clients';
import { KNOWN_TOOLKIT_SLUGS_FILE } from 'src/services/known-toolkit-slugs';
import { ToolkitSlugCatalog } from 'src/services/toolkit-slug-catalog';
import { makeToolkitFixture } from 'test/__utils__/models/toolkits';
import {
  countingToolkitsRepository,
  type GetProjectToolkitsError,
  type GetToolkitsError,
} from 'test/__utils__/services/toolkits-repository-stub';

/**
 * A toolkit that cannot be in the baked catalog, standing in for one released
 * after the binary was built. Tests of the fetch path must use slugs like this
 * — anything real resolves locally and never reaches the repository.
 */
const UNRELEASED_TOOLKIT = 'acme_analytics';

/**
 * A project-scoped custom toolkit. Custom toolkits never ship in the baked
 * catalog, and their slugs share the `custom` prefix with nothing baked.
 */
const CUSTOM_TOOLKIT = 'custom_grain';

const failingFetch = () =>
  Effect.fail(
    new InternalServerError({
      message: 'catalog unavailable',
      method: 'GET',
      url: 'https://backend.composio.dev/api/v3.1/toolkits',
      status: 503,
      requestId: undefined,
      details: undefined,
      body: undefined,
    })
  );

/**
 * A learned-slugs file recorded `daysAgo` days ago. Anything under a week old
 * keeps the resolver from starting a background refresh, which is what makes
 * "no catalog fetch" assertions meaningful.
 */
const learnedFileContent = (slugs: ReadonlyArray<string>, daysAgo = 0) =>
  JSON.stringify({
    slugs,
    refreshedAt: DateTime.formatIso(DateTime.subtract(DateTime.nowUnsafe(), { days: daysAgo })),
  });

/**
 * A project catalog that lists each named project's toolkits. Unscoped
 * lookups, and projects it does not name, list nothing.
 */
const projectCatalog =
  (toolkitsByProject: Readonly<Record<string, ReadonlyArray<string>>>) =>
  (scope?: ToolkitProjectScope) =>
    Effect.succeed(
      Object.entries(toolkitsByProject)
        .filter(([projectId]) => projectId === scope?.projectId)
        .flatMap(([, slugs]) => slugs.map(slug => makeToolkitFixture(slug)))
    );

interface ResolverOptions {
  readonly getToolkits?: () => Effect.Effect<Toolkits, GetToolkitsError>;
  readonly getProjectToolkits?: (
    scope?: ToolkitProjectScope
  ) => Effect.Effect<Toolkits, GetProjectToolkitsError>;
  readonly seedLearnedFile?: string;
}

interface ResolverContext {
  readonly calls: () => number;
  readonly projectCalls: () => number;
  readonly waitForLearnedFile: (
    predicate: (content: string) => boolean
  ) => Effect.Effect<string, unknown, FileSystem.FileSystem>;
}

/**
 * Runs `program` against a private cache directory, so the resolver reads and
 * writes a learned-slugs file belonging to this test alone. `seedLearnedFile`
 * is written verbatim — including deliberately corrupt content.
 */
const withResolver = <A>(
  options: ResolverOptions,
  program: (
    context: ResolverContext
  ) => Effect.Effect<
    A,
    unknown,
    FileSystem.FileSystem | ComposioToolkitsRepository | ToolkitSlugCatalog
  >
) =>
  Effect.suspend(() => {
    const cacheDir = tempy.temporaryDirectory();

    return runInCacheDir(cacheDir, options, program);
  });

const runInCacheDir = <A>(
  cacheDir: string,
  options: ResolverOptions,
  program: (
    context: ResolverContext
  ) => Effect.Effect<
    A,
    unknown,
    FileSystem.FileSystem | ComposioToolkitsRepository | ToolkitSlugCatalog
  >
) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const learnedFile = `${cacheDir}/${KNOWN_TOOLKIT_SLUGS_FILE}`;

    if (options.seedLearnedFile !== undefined) {
      yield* fs.writeFileString(learnedFile, options.seedLearnedFile);
    }

    const repository = countingToolkitsRepository(
      options.getToolkits ?? (() => Effect.succeed([] as Toolkits)),
      options.getProjectToolkits
    );
    const readLearnedFile = fs.readFileString(learnedFile);

    return yield* program({
      calls: repository.calls,
      projectCalls: repository.projectCalls,
      // The resolver records what it learns in the background, so a test that
      // asserts on the file has to wait for it rather than read once.
      waitForLearnedFile: predicate =>
        readLearnedFile.pipe(
          Effect.filterOrFail(predicate, () => 'learned file has not caught up yet' as const),
          Effect.retry(Schedule.max([Schedule.spaced('10 millis'), Schedule.recurs(200)]))
        ),
    }).pipe(
      // Built inside this test's cache directory, and fresh per test: the
      // catalog memoizes what it reads, so a shared one would leak the first
      // test's learned slugs into every later one.
      Effect.provide(
        Layer.mergeAll(
          repository.layer,
          Layer.provide(ToolkitSlugCatalog.Default, repository.layer)
        )
      )
    );
  }).pipe(
    Effect.provide(BunFileSystem.layer),
    Effect.provide(
      ConfigProvider.layer(ConfigProvider.fromEnvRecord({ COMPOSIO_CACHE_DIR: cacheDir }))
    )
  );

describe('toolkitFromToolSlug', () => {
  it.effect('resolves a baked multi-word toolkit without touching the network', () =>
    withResolver({ seedLearnedFile: learnedFileContent([]) }, ({ calls }) =>
      Effect.gen(function* () {
        expect(yield* toolkitFromToolSlug('GOOGLE_ANALYTICS_RUN_REPORT')).toBe('google_analytics');
        expect(yield* toolkitFromToolSlug('GMAIL_SEND_EMAIL')).toBe('gmail');
        expect(calls()).toBe(0);
      })
    )
  );

  it.effect('gives meta tools no toolkit, even when one shadows their slug', () =>
    withResolver({ seedLearnedFile: learnedFileContent([]) }, ({ calls, projectCalls }) =>
      Effect.gen(function* () {
        // `composio_search` is a real, linkable toolkit whose slug is a prefix
        // of this session meta tool. Attributing the meta tool to it would
        // send users to link an app they do not need.
        expect(yield* toolkitFromToolSlug('COMPOSIO_SEARCH_TOOLS')).toBeUndefined();
        expect(yield* toolkitFromToolSlug('COMPOSIO_MANAGE_CONNECTIONS')).toBeUndefined();
        expect(calls()).toBe(0);
        expect(projectCalls()).toBe(0);
      })
    )
  );

  it.effect('treats a bare `composio` match as resolved, not as a miss', () =>
    withResolver({ seedLearnedFile: learnedFileContent([]) }, ({ calls }) =>
      Effect.gen(function* () {
        expect(yield* toolkitFromToolSlug('COMPOSIO_ENABLE_TRIGGER')).toBeUndefined();
        // A miss here would cost every `COMPOSIO_*` tool a catalog fetch.
        expect(calls()).toBe(0);
      })
    )
  );

  it.live('answers from the baked list on a first run, and seeds the file behind it', () =>
    withResolver(
      { getToolkits: () => Effect.succeed([makeToolkitFixture(UNRELEASED_TOOLKIT)]) },
      ({ waitForLearnedFile }) =>
        Effect.gen(function* () {
          expect(yield* toolkitFromToolSlug('GOOGLE_ANALYTICS_RUN_REPORT')).toBe(
            'google_analytics'
          );

          const learned = yield* waitForLearnedFile(content =>
            content.includes(UNRELEASED_TOOLKIT)
          );

          expect(learned).toContain('google_analytics');
        })
    )
  );

  it.live('resolves a learned toolkit without touching the network', () =>
    withResolver(
      {
        seedLearnedFile: learnedFileContent([UNRELEASED_TOOLKIT]),
      },
      ({ calls }) =>
        Effect.gen(function* () {
          expect(yield* toolkitFromToolSlug('ACME_ANALYTICS_RUN_REPORT')).toBe(UNRELEASED_TOOLKIT);
          expect(calls()).toBe(0);
        })
    )
  );

  it.live('fetches the catalog for an unknown slug, and remembers what it finds', () =>
    withResolver(
      {
        getToolkits: () => Effect.succeed([makeToolkitFixture(UNRELEASED_TOOLKIT)]),
        seedLearnedFile: learnedFileContent([]),
      },
      ({ calls, waitForLearnedFile }) =>
        Effect.gen(function* () {
          expect(yield* toolkitFromToolSlug('ACME_ANALYTICS_RUN_REPORT')).toBe(UNRELEASED_TOOLKIT);
          expect(calls()).toBe(1);

          const learned = yield* waitForLearnedFile(content =>
            content.includes(UNRELEASED_TOOLKIT)
          );

          // Baked slugs are recorded alongside it, so the file stands alone.
          expect(learned).toContain('google_analytics');
        })
    )
  );

  it.live('merges later recordings in a run instead of dropping them', () =>
    withResolver({ seedLearnedFile: learnedFileContent([]) }, ({ waitForLearnedFile }) =>
      Effect.gen(function* () {
        const catalog = yield* ToolkitSlugCatalog;

        // Misses in one run can see different catalogs — an unscoped startup
        // lookup, then the command's project — so a later recording that
        // brings new slugs must land alongside the first one.
        yield* catalog.remember([UNRELEASED_TOOLKIT]);
        yield* catalog.remember([UNRELEASED_TOOLKIT, CUSTOM_TOOLKIT]);

        const learned = yield* waitForLearnedFile(content => content.includes(CUSTOM_TOOLKIT));

        expect(learned).toContain(UNRELEASED_TOOLKIT);
      })
    )
  );

  it.live('falls back to the first-underscore guess when the catalog is unreachable', () =>
    withResolver(
      {
        getToolkits: failingFetch,
        seedLearnedFile: learnedFileContent([]),
      },
      ({ calls }) =>
        Effect.gen(function* () {
          expect(yield* toolkitFromToolSlug('ACME_ANALYTICS_RUN_REPORT')).toBe('acme');
          expect(calls()).toBe(1);
        })
    )
  );

  it.live('tolerates a corrupted learned-slugs file', () =>
    withResolver({ seedLearnedFile: '{ not json' }, ({ calls }) =>
      Effect.gen(function* () {
        expect(yield* toolkitFromToolSlug('GOOGLE_ANALYTICS_RUN_REPORT')).toBe('google_analytics');
        expect(calls()).toBeLessThanOrEqual(1);
      })
    )
  );

  it.live('refreshes learned slugs in the background once they go stale', () =>
    withResolver(
      {
        getToolkits: () => Effect.succeed([makeToolkitFixture(UNRELEASED_TOOLKIT)]),
        seedLearnedFile: learnedFileContent(['stale_toolkit'], 8),
      },
      ({ waitForLearnedFile }) =>
        Effect.gen(function* () {
          // Answered from the baked list — the refresh is what the fetch is for.
          expect(yield* toolkitFromToolSlug('GOOGLE_ANALYTICS_RUN_REPORT')).toBe(
            'google_analytics'
          );

          const learned = yield* waitForLearnedFile(content =>
            content.includes(UNRELEASED_TOOLKIT)
          );

          expect(learned).toContain('stale_toolkit');
        })
    )
  );

  it.live('reads local knowledge once, however many slugs a run resolves', () =>
    withResolver(
      {
        getToolkits: () => Effect.succeed([makeToolkitFixture(UNRELEASED_TOOLKIT)]),
        seedLearnedFile: learnedFileContent(['stale_toolkit'], 8),
      },
      ({ calls, waitForLearnedFile }) =>
        Effect.gen(function* () {
          expect(yield* toolkitFromToolSlug('GOOGLE_ANALYTICS_RUN_REPORT')).toBe(
            'google_analytics'
          );
          expect(yield* toolkitFromToolSlug('GMAIL_SEND_EMAIL')).toBe('gmail');
          expect(yield* toolkitFromToolSlug('GITHUB_CREATE_AN_ISSUE')).toBe('github');

          yield* waitForLearnedFile(content => content.includes(UNRELEASED_TOOLKIT));
          // The staleness verdict cannot change under a running process, so the
          // refresh it triggers belongs to the run, not to each resolution.
          expect(calls()).toBe(1);
        })
    )
  );

  it.live('does not refresh while the learned slugs are fresh', () =>
    withResolver(
      {
        getToolkits: failingFetch,
        seedLearnedFile: learnedFileContent([UNRELEASED_TOOLKIT], 6),
      },
      ({ calls }) =>
        Effect.gen(function* () {
          expect(yield* toolkitFromToolSlug('ACME_ANALYTICS_RUN_REPORT')).toBe(UNRELEASED_TOOLKIT);
          yield* Effect.sleep('50 millis');
          expect(calls()).toBe(0);
        })
    )
  );
  describe('project-managed custom toolkits', () => {
    it.live('resolves a custom toolkit from the project catalog, and remembers it', () =>
      withResolver(
        {
          getProjectToolkits: () => Effect.succeed([makeToolkitFixture(CUSTOM_TOOLKIT)]),
          seedLearnedFile: learnedFileContent([]),
        },
        ({ calls, projectCalls, waitForLearnedFile }) =>
          Effect.gen(function* () {
            expect(yield* toolkitFromToolSlug('CUSTOM_GRAIN_SEARCH_PERSONS')).toBe(CUSTOM_TOOLKIT);
            expect(calls()).toBe(1);
            expect(projectCalls()).toBe(1);

            yield* waitForLearnedFile(content => content.includes(CUSTOM_TOOLKIT));
          })
      )
    );

    it.live('uses a remembered custom toolkit when the project catalog is unreachable', () =>
      withResolver(
        {
          getToolkits: failingFetch,
          getProjectToolkits: failingFetch,
          seedLearnedFile: learnedFileContent([CUSTOM_TOOLKIT]),
        },
        ({ calls, projectCalls }) =>
          Effect.gen(function* () {
            expect(yield* toolkitFromToolSlug('CUSTOM_GRAIN_SEARCH_PERSONS')).toBe(CUSTOM_TOOLKIT);
            expect(calls()).toBe(1);
            expect(projectCalls()).toBe(1);
          })
      )
    );

    it.live.each(['custom_grain', 'custom_grain_search_persons'])(
      "uses the active project's prefix instead of learned %s",
      learned =>
        withResolver(
          {
            seedLearnedFile: learnedFileContent([learned]),
            getProjectToolkits: projectCatalog({ proj_b: ['custom_grain_search'] }),
          },
          () =>
            Effect.gen(function* () {
              expect(
                yield* toolkitFromToolSlug('CUSTOM_GRAIN_SEARCH_PERSONS_LIST', {
                  orgId: 'org_1',
                  projectId: 'proj_b',
                })
              ).toBe('custom_grain_search');
              expect(
                yield* toolkitFromToolSlug('CUSTOM_GRAIN_SEARCH_PERSONS_LIST', {
                  orgId: 'org_1',
                  projectId: 'proj_empty',
                })
              ).toBe('custom');
            })
        )
    );

    it.live('keeps a scoped discovery when an older background fetch completes later', () =>
      Effect.gen(function* () {
        const releaseRefresh = yield* Deferred.make<void>();

        yield* withResolver(
          {
            seedLearnedFile: learnedFileContent([], 8),
            getToolkits: () =>
              Deferred.await(releaseRefresh).pipe(
                Effect.as([makeToolkitFixture(UNRELEASED_TOOLKIT)])
              ),
          },
          ({ waitForLearnedFile }) =>
            Effect.gen(function* () {
              expect(yield* toolkitFromToolSlug('GMAIL_SEND_EMAIL')).toBe('gmail');
              const catalog = yield* ToolkitSlugCatalog;

              yield* catalog.remember([CUSTOM_TOOLKIT]);
              yield* waitForLearnedFile(content => content.includes(CUSTOM_TOOLKIT));
              yield* Deferred.succeed(releaseRefresh, undefined);
              const learned = yield* waitForLearnedFile(content =>
                content.includes(UNRELEASED_TOOLKIT)
              );

              expect(learned).toContain(CUSTOM_TOOLKIT);
            })
        );
      })
    );

    it.live('retries a stale native catalog after remembering a partial project result', () =>
      Effect.gen(function* () {
        const cacheDir = tempy.temporaryDirectory();
        const seed = learnedFileContent([], 8);

        yield* runInCacheDir(
          cacheDir,
          {
            seedLearnedFile: seed,
            getToolkits: failingFetch,
            getProjectToolkits: () => Effect.succeed([makeToolkitFixture(CUSTOM_TOOLKIT)]),
          },
          ({ waitForLearnedFile }) =>
            Effect.gen(function* () {
              expect(yield* toolkitFromToolSlug('CUSTOM_GRAIN_SEARCH_PERSONS')).toBe(
                CUSTOM_TOOLKIT
              );
              const learned = yield* waitForLearnedFile(content =>
                content.includes(CUSTOM_TOOLKIT)
              );

              expect(JSON.parse(learned).refreshedAt).toBe(JSON.parse(seed).refreshedAt);
            })
        );
        yield* runInCacheDir(
          cacheDir,
          {
            getToolkits: () => Effect.succeed([makeToolkitFixture(UNRELEASED_TOOLKIT)]),
          },
          ({ waitForLearnedFile }) =>
            Effect.gen(function* () {
              expect(yield* toolkitFromToolSlug('GMAIL_SEND_EMAIL')).toBe('gmail');
              const learned = yield* waitForLearnedFile(content =>
                content.includes(UNRELEASED_TOOLKIT)
              );

              expect(learned).toContain(CUSTOM_TOOLKIT);
              expect(JSON.parse(learned).refreshedAt).not.toBe(JSON.parse(seed).refreshedAt);
            })
        );
      })
    );

    it.live('preserves learned custom slugs when an unscoped refresh cannot list them', () =>
      withResolver(
        {
          seedLearnedFile: learnedFileContent([CUSTOM_TOOLKIT], 8),
          getToolkits: () => Effect.succeed([makeToolkitFixture(UNRELEASED_TOOLKIT)]),
          getProjectToolkits: failingFetch,
        },
        ({ waitForLearnedFile }) =>
          Effect.gen(function* () {
            expect(yield* toolkitFromToolSlug('GMAIL_SEND_EMAIL')).toBe('gmail');
            const learned = yield* waitForLearnedFile(content =>
              content.includes(UNRELEASED_TOOLKIT)
            );

            expect(learned).toContain(CUSTOM_TOOLKIT);
          })
      )
    );

    it.live('keeps resolving baked `custom*` toolkits locally', () =>
      withResolver(
        { seedLearnedFile: learnedFileContent([CUSTOM_TOOLKIT]) },
        ({ calls, projectCalls }) =>
          Effect.gen(function* () {
            expect(yield* toolkitFromToolSlug('CUSTOMERIO_SEND_EVENT')).toBe('customerio');
            expect(calls()).toBe(0);
            expect(projectCalls()).toBe(0);
          })
      )
    );

    it.live('prefers the longest custom toolkit prefix', () =>
      withResolver(
        {
          getProjectToolkits: () =>
            Effect.succeed([
              makeToolkitFixture(CUSTOM_TOOLKIT),
              makeToolkitFixture(`${CUSTOM_TOOLKIT}_search`),
            ]),
          seedLearnedFile: learnedFileContent([]),
        },
        () =>
          Effect.gen(function* () {
            expect(yield* toolkitFromToolSlug('CUSTOM_GRAIN_SEARCH_PERSONS')).toBe(
              `${CUSTOM_TOOLKIT}_search`
            );
          })
      )
    );

    it.live('still resolves native toolkits when the project catalog is unreachable', () =>
      withResolver(
        {
          getToolkits: () => Effect.succeed([makeToolkitFixture(UNRELEASED_TOOLKIT)]),
          getProjectToolkits: failingFetch,
          seedLearnedFile: learnedFileContent([]),
        },
        () =>
          Effect.gen(function* () {
            expect(yield* toolkitFromToolSlug('ACME_ANALYTICS_RUN_REPORT')).toBe(
              UNRELEASED_TOOLKIT
            );
            expect(yield* toolkitFromToolSlug('CUSTOM_GRAIN_SEARCH_PERSONS')).toBe('custom');
          })
      )
    );

    it.live('resolves custom toolkits when only the native catalog is unreachable', () =>
      withResolver(
        {
          getToolkits: failingFetch,
          getProjectToolkits: () => Effect.succeed([makeToolkitFixture(CUSTOM_TOOLKIT)]),
          seedLearnedFile: learnedFileContent([]),
        },
        () =>
          Effect.gen(function* () {
            expect(yield* toolkitFromToolSlug('CUSTOM_GRAIN_SEARCH_PERSONS')).toBe(CUSTOM_TOOLKIT);
          })
      )
    );

    it.live('guesses, and records nothing, when both catalogs are unreachable', () => {
      const seed = learnedFileContent([]);

      return withResolver(
        {
          getToolkits: failingFetch,
          getProjectToolkits: failingFetch,
          seedLearnedFile: seed,
        },
        ({ waitForLearnedFile }) =>
          Effect.gen(function* () {
            expect(yield* toolkitFromToolSlug('CUSTOM_GRAIN_SEARCH_PERSONS')).toBe('custom');
            yield* Effect.sleep('50 millis');
            expect(yield* waitForLearnedFile(() => true)).toBe(seed);
          })
      );
    });

    it.live('learns a custom toolkit found by a scoped lookup after an unscoped one', () =>
      withResolver(
        {
          getProjectToolkits: projectCatalog({ proj_1: [CUSTOM_TOOLKIT] }),
          seedLearnedFile: learnedFileContent([]),
        },
        ({ waitForLearnedFile }) =>
          Effect.gen(function* () {
            // Startup telemetry resolves before the command knows its project.
            expect(yield* toolkitFromToolSlug('CUSTOM_GRAIN_SEARCH_PERSONS')).toBe('custom');
            expect(
              yield* toolkitFromToolSlug('CUSTOM_GRAIN_SEARCH_PERSONS', {
                orgId: 'org_1',
                projectId: 'proj_1',
              })
            ).toBe(CUSTOM_TOOLKIT);

            yield* waitForLearnedFile(content => content.includes(CUSTOM_TOOLKIT));
          })
      )
    );

    it.live('includes project toolkits in the background refresh', () =>
      withResolver(
        {
          getProjectToolkits: () => Effect.succeed([makeToolkitFixture(CUSTOM_TOOLKIT)]),
          seedLearnedFile: learnedFileContent(['stale_toolkit'], 8),
        },
        ({ waitForLearnedFile }) =>
          Effect.gen(function* () {
            expect(yield* toolkitFromToolSlug('GMAIL_SEND_EMAIL')).toBe('gmail');
            yield* waitForLearnedFile(content => content.includes(CUSTOM_TOOLKIT));
          })
      )
    );
  });
});
