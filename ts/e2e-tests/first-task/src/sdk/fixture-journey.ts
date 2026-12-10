/**
 * The fixed journey behind the SDK driver fixtures: one session, the meta tools a first task
 * goes through, and the record a correct run must come back with. The recording script and
 * the replay tests both run exactly this, so a cassette and its test cannot drift apart.
 */
import { Effect, Layer, Schema, type Scope } from 'effect';
import {
  firstTaskConfig,
  type Provider,
  type SdkEntryPointConfig,
  type SdkEntryPointId,
} from '../config';
import type { ToolDefinition } from '../domain';
import {
  Endpoints,
  HostError,
  ModelError,
  SdkDriver,
  type SdkDriverError,
  type SdkSessionInfo,
  type SdkSessionOptions,
  type SdkToolOutcome,
} from '../services';

/**
 * Replay matches request bodies, and the user id is in them: a fixture is recorded and
 * replayed with this one id.
 */
export const FIXTURE_USER_ID = 'first-task-fixture-sdk-journey';

export const FIXTURE_SESSION: SdkSessionOptions = {
  userId: FIXTURE_USER_ID,
  toolkits: ['hackernews'],
  search: true,
};

export const FIXTURE_SEARCH_ARGUMENTS = {
  queries: [{ use_case: 'get a Hacker News item by its id' }],
};

export const FIXTURE_ITEM_ID = 8863;

export const FIXTURE_MULTI_EXECUTE_ARGUMENTS = {
  tools: [{ tool_slug: 'HACKERNEWS_GET_ITEM', arguments: { id: FIXTURE_ITEM_ID } }],
};

export const fixtureCassettePath = (fixturesDir: string, entryPoint: SdkEntryPointId): string =>
  `${fixturesDir}/sdk-journey.${entryPoint}.json`;

export interface FixtureJourneyResult {
  readonly info: SdkSessionInfo;
  readonly tools: ReadonlyArray<ToolDefinition>;
  readonly search: SdkToolOutcome;
  readonly multiExecute: SdkToolOutcome;
}

/** open, tools, search, multi-execute. The caller's scope closes the session. */
export const runFixtureJourney = (
  entryPoint: SdkEntryPointConfig
): Effect.Effect<FixtureJourneyResult, SdkDriverError, SdkDriver | Scope.Scope> =>
  Effect.gen(function* () {
    const driver = yield* SdkDriver;
    const session = yield* driver.open(entryPoint, FIXTURE_SESSION);
    const tools = yield* session.tools;
    const search = yield* session.execute('COMPOSIO_SEARCH_TOOLS', FIXTURE_SEARCH_ARGUMENTS);
    const multiExecute = yield* session.execute(
      'COMPOSIO_MULTI_EXECUTE_TOOL',
      FIXTURE_MULTI_EXECUTE_ARGUMENTS
    );

    return { info: session.info, tools, search, multiExecute };
  });

const HackerNewsItem = Schema.Struct({
  id: Schema.Number,
  type: Schema.String,
  by: Schema.String,
  title: Schema.optional(Schema.String),
});
export type HackerNewsItem = typeof HackerNewsItem.Type;

const isItem = Schema.is(HackerNewsItem);

const findItem = (value: unknown, id: number, depth: number): HackerNewsItem | null => {
  if (depth > 12 || value === null || typeof value !== 'object') return null;

  if (isItem(value) && value.id === id) return value;

  for (const child of Array.isArray(value) ? value : Object.values(value)) {
    const found = findItem(child, id, depth + 1);

    if (found !== null) return found;
  }

  return null;
};

const JsonText = Schema.fromJsonString(Schema.Unknown);

/**
 * The Hacker News item inside a tool outcome, wherever the SDK and the meta tool nested it.
 * The three SDKs wrap the same record differently; the record itself is what is compared.
 */
export const hackerNewsItemIn = (
  outcome: SdkToolOutcome,
  id: number
): Effect.Effect<HackerNewsItem | null, Schema.SchemaError> =>
  Effect.map(Schema.decodeUnknownEffect(JsonText)(outcome.content), value =>
    findItem(value, id, 0)
  );

/**
 * `Endpoints` for runs that involve the backend only: SDK drivers pointed at `composioBaseUrl`
 * with `projectKey`. Model providers and the CLI user key are not configured here.
 */
export const backendOnlyEndpoints = (params: {
  readonly mode: 'live' | 'record' | 'replay';
  readonly composioBaseUrl: string;
  readonly projectKey: string;
}): Layer.Layer<Endpoints> =>
  Layer.succeed(
    Endpoints,
    Endpoints.of({
      mode: params.mode,
      composioBaseUrl: params.composioBaseUrl,
      composioWebUrl: firstTaskConfig.environment.composioWebUrl,
      providerBaseUrl: (provider: Provider) => firstTaskConfig.providers[provider].baseUrl,
      providerCredential: (provider: Provider) =>
        Effect.fail(
          new ModelError({
            kind: 'missing-credential',
            model: provider,
            status: null,
            message: 'no model provider is configured for a backend-only run',
          })
        ),
      composioProjectKey: Effect.succeed(params.projectKey),
      composioUserKey: Effect.fail(
        new HostError({
          host: 'composio-cli',
          kind: 'missing-credential',
          message: 'no user key is configured for a backend-only run',
        })
      ),
    })
  );

/** What a replayed driver sends as its key. It never leaves the loopback interface. */
export const REPLAY_PROJECT_KEY = 'first-task-replay-placeholder';
