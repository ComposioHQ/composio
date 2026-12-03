/**
 * Live smoke of the three SDK entry points against staging. Skipped without the project key:
 *
 *   keyshroud run --only COMPOSIO_API_KEY -- bun test test/sdk-drivers.live.test.ts
 *
 * Every lookup is a read-only, no-auth tool, run once without a session (`tools.execute`)
 * and once through a session, for a user that did not exist before the test.
 */
import { describe, expect, test } from 'bun:test';
import { Effect, Schema } from 'effect';
import { firstTaskConfig, type SdkEntryPointConfig } from '../src/config';
import { SdkDriverLive, SdkRuntime } from '../src/sdk/driver';
import { backendOnlyEndpoints, hackerNewsItemIn } from '../src/sdk/fixture-journey';
import type { SdkToolOutcome } from '../src/services';

const projectKey = process.env[firstTaskConfig.environment.projectKeyEnv] ?? '';
const TIMEOUT_MS = 300_000;

const SEED_TOOLKITS = ['hackernews', 'gleif', 'cloudflare_docs_mcp'];
const HN_ITEM = { slug: 'HACKERNEWS_GET_ITEM', arguments: { id: 8863 } };
const GLEIF_RECORD = { slug: 'GLEIF_GET_LEI_RECORD', arguments: { lei: 'HWUPKR0MPOU8FGXBT394' } };
const CLOUDFLARE_GUIDE = {
  slug: 'CLOUDFLARE_DOCS_MCP_MIGRATE_PAGES_TO_WORKERS_GUIDE',
  arguments: {},
};
const MIGRATION_GUIDE_URL =
  'https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/';

interface Lookups {
  readonly hackerNews: SdkToolOutcome;
  readonly gleif: SdkToolOutcome;
  readonly cloudflare: SdkToolOutcome;
}

const JsonObjectText = Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown));

const topLevelKeys = (outcome: SdkToolOutcome) =>
  Effect.map(Schema.decodeUnknownEffect(JsonObjectText)(outcome.content), value =>
    Object.keys(value).sort().join(',')
  );

const expectSeedRecords = async (lookups: Lookups) => {
  expect(lookups.hackerNews.successful).toBe(true);
  expect(await Effect.runPromise(hackerNewsItemIn(lookups.hackerNews, 8863))).toMatchObject({
    id: 8863,
    type: 'story',
    by: 'dhouston',
    title: 'My YC app: Dropbox - Throw away your USB drive',
  });
  expect(lookups.gleif.successful).toBe(true);
  expect(lookups.gleif.content).toContain('"HWUPKR0MPOU8FGXBT394"');
  expect(lookups.gleif.content).toContain('"Apple Inc."');
  expect(lookups.cloudflare.successful).toBe(true);
  expect(lookups.cloudflare.content).toContain(MIGRATION_GUIDE_URL);
};

const smoke = (entryPoint: SdkEntryPointConfig) =>
  Effect.gen(function* () {
    const userId = `first-task-smoke-${entryPoint.id}-${Date.now().toString(36)}`;
    const runtime = yield* SdkRuntime;
    const sdk = yield* runtime.start(entryPoint);
    const accountsBefore = yield* sdk.connectedAccountCount(userId);

    const direct: Lookups = {
      hackerNews: yield* sdk.executeDirect(userId, HN_ITEM.slug, HN_ITEM.arguments),
      gleif: yield* sdk.executeDirect(userId, GLEIF_RECORD.slug, GLEIF_RECORD.arguments),
      cloudflare: yield* sdk.executeDirect(
        userId,
        CLOUDFLARE_GUIDE.slug,
        CLOUDFLARE_GUIDE.arguments
      ),
    };

    // search: false also exercises the documented session update that turns search off.
    const session = yield* sdk.openSession({ userId, toolkits: SEED_TOOLKITS, search: false });
    const toolNames = (yield* session.tools).map(tool => tool.name);
    const viaSession: Lookups = {
      hackerNews: yield* session.execute(HN_ITEM.slug, HN_ITEM.arguments),
      gleif: yield* session.execute(GLEIF_RECORD.slug, GLEIF_RECORD.arguments),
      cloudflare: yield* session.execute(CLOUDFLARE_GUIDE.slug, CLOUDFLARE_GUIDE.arguments),
    };
    const accountsAfter = yield* sdk.connectedAccountCount(userId);

    return {
      identity: sdk.identity,
      info: session.info,
      accountsBefore,
      accountsAfter,
      toolNames,
      direct,
      viaSession,
      shapes: {
        direct: yield* topLevelKeys(direct.hackerNews),
        session: yield* topLevelKeys(viaSession.hackerNews),
      },
    };
  }).pipe(
    Effect.scoped,
    Effect.provide(SdkDriverLive),
    Effect.provide(
      backendOnlyEndpoints({
        mode: 'live',
        composioBaseUrl: firstTaskConfig.environment.composioBaseUrl,
        projectKey,
      })
    )
  );

describe.skipIf(projectKey === '')('SDK entry points against staging', () => {
  for (const entryPoint of firstTaskConfig.sdkEntryPoints) {
    test(
      `${entryPoint.id}: seed lookups, direct and through a session, for a fresh user`,
      async () => {
        const result = await Effect.runPromise(smoke(entryPoint));
        console.log(
          `[live] ${entryPoint.id}: ${result.identity.sdkName}@${result.identity.sdkVersion} ` +
            `(${result.identity.artifact}, ${result.identity.runtime}) ` +
            `direct keys {${result.shapes.direct}} session keys {${result.shapes.session}} ` +
            `tools with search off [${result.toolNames.join(' ')}]`
        );

        expect(result.identity.artifact).toBe(entryPoint.artifact.kind);
        expect(new URL(result.identity.effectiveBaseUrl).origin).toBe(
          firstTaskConfig.environment.composioBaseUrl
        );
        expect(result.info.sessionId).toMatch(/^trs_/);
        expect(result.accountsBefore).toBe(0);
        expect(result.accountsAfter).toBe(0);
        expect(result.toolNames).toContain('COMPOSIO_MULTI_EXECUTE_TOOL');
        expect(result.toolNames).not.toContain('COMPOSIO_SEARCH_TOOLS');
        await expectSeedRecords(result.direct);
        await expectSeedRecords(result.viaSession);
      },
      TIMEOUT_MS
    );
  }
});
