/**
 * What preflight asks a provider before a variant may run: is the model in the live catalog,
 * and does a minimal tool call come back from it. Each answer is reported as it was
 * observed. A model that is not listed is reported as not listed, with look-alikes for a
 * human to read, and is never swapped for one of them.
 */
import { type Duration, Effect, Schema } from 'effect';
import { HttpClient } from 'effect/http';
import { firstTaskConfig, type ModelConfig, type Provider } from '../config';
import type { StopReason, TokenUsage, ToolDefinition } from '../domain';
import { Endpoints, type ModelError } from '../services';
import { openConversation } from './client';
import { makeTransport, policyFromConfig, type Transport } from './transport';

const IdList = Schema.Struct({
  data: Schema.Array(Schema.Struct({ id: Schema.String })),
  has_more: Schema.optional(Schema.NullOr(Schema.Boolean)),
  last_id: Schema.optional(Schema.NullOr(Schema.String)),
});

const GeminiList = Schema.Struct({
  models: Schema.optional(Schema.Array(Schema.Struct({ name: Schema.String }))),
  nextPageToken: Schema.optional(Schema.String),
});

const PAGE_SIZE = 1000;
/** A catalog that is still paging after this many requests is not one worth trusting. */
const MAX_PAGES = 20;

/** Gemini lists `models/<id>`; every other surface of the suite uses the bare ID. */
const bareId = (id: string): string => id.replace(/^models\//, '');

const listWith = (
  transport: Transport,
  provider: Provider
): Effect.Effect<ReadonlyArray<string>, ModelError, Endpoints> =>
  Effect.gen(function* () {
    const endpoints = yield* Endpoints;
    const credential = yield* endpoints.providerCredential(provider);
    const base = endpoints.providerBaseUrl(provider).replace(/\/+$/, '');
    const label = `${provider} catalog`;
    const ids: Array<string> = [];

    if (provider === 'gemini') {
      let token: string | undefined;

      for (let page = 0; page < MAX_PAGES; page++) {
        const url = new URL(`${base}/v1beta/models`);

        url.searchParams.set('pageSize', String(PAGE_SIZE));

        if (token !== undefined) url.searchParams.set('pageToken', token);

        const listed = yield* transport.json(
          { method: 'GET', url: url.toString(), headers: { 'x-goog-api-key': credential } },
          GeminiList,
          label
        );

        ids.push(...(listed.models ?? []).map(model => bareId(model.name)));
        token = listed.nextPageToken;

        if (token === undefined) break;
      }

      return ids;
    }

    if (provider === 'anthropic') {
      let after: string | undefined;

      for (let page = 0; page < MAX_PAGES; page++) {
        const url = new URL(`${base}/v1/models`);

        url.searchParams.set('limit', String(PAGE_SIZE));

        if (after !== undefined) url.searchParams.set('after_id', after);

        const listed = yield* transport.json(
          {
            method: 'GET',
            url: url.toString(),
            headers: { 'x-api-key': credential, 'anthropic-version': '2023-06-01' },
          },
          IdList,
          label
        );

        ids.push(...listed.data.map(model => model.id));
        after = listed.has_more === true ? (listed.last_id ?? undefined) : undefined;

        if (after === undefined) break;
      }

      return ids;
    }

    // OpenAI and OpenRouter answer `GET {base}/v1/models` with the whole catalog.
    const listed = yield* transport.json(
      {
        method: 'GET',
        url: `${base}/v1/models`,
        headers: { authorization: `Bearer ${credential}` },
      },
      IdList,
      label
    );

    return listed.data.map(model => model.id);
  });

/** Every model ID a provider's live catalog advertises. */
export const listCatalog = (
  provider: Provider
): Effect.Effect<ReadonlyArray<string>, ModelError, Endpoints | HttpClient.HttpClient> =>
  Effect.gen(function* () {
    const transport = makeTransport(yield* HttpClient.HttpClient, policyFromConfig());

    return yield* listWith(transport, provider);
  });

export interface ModelResolution {
  readonly label: string;
  readonly provider: Provider;
  /** The ID looked for: the configured catalog ID, or the requested ID when there is none. */
  readonly lookedUp: string;
  readonly advertised: boolean;
  /** `lookedUp` when the catalog lists exactly that ID, otherwise null. */
  readonly advertisedId: string | null;
  /** Listed IDs that resemble `lookedUp`, best first. Empty when it is advertised. */
  readonly nearest: ReadonlyArray<string>;
  readonly catalogSize: number;
}

const tokens = (id: string): ReadonlyArray<string> =>
  id
    .toLowerCase()
    .split(/[^a-z0-9.]+/)
    .filter(token => token !== '');

/** Shared name parts weigh more than shared version numbers. */
const resemblance = (wanted: ReadonlyArray<string>, candidate: string): number => {
  const have = tokens(candidate);

  return wanted.reduce((score, token) => {
    const numeric = /^[0-9.]+$/.test(token);

    if (have.includes(token)) return score + (numeric ? 1 : 2);

    return numeric && have.some(other => other.includes(token)) ? score + 1 : score;
  }, 0);
};

const NEAREST_LIMIT = 5;
/** One shared word (a vendor or family name) is not a resemblance. */
const MIN_RESEMBLANCE = 3;

/** Resolves a model against catalog IDs already fetched. */
export const resolveAgainst = (
  model: ModelConfig,
  catalog: ReadonlyArray<string>
): ModelResolution => {
  const lookedUp = bareId(model.catalogId ?? model.requestedId);
  const advertised = catalog.includes(lookedUp);
  const wanted = tokens(lookedUp);
  const nearest = advertised
    ? []
    : catalog
        .flatMap(id => {
          const score = resemblance(wanted, id);

          return score >= MIN_RESEMBLANCE ? [{ id, score }] : [];
        })
        .sort((left, right) => right.score - left.score || left.id.localeCompare(right.id))
        .slice(0, NEAREST_LIMIT)
        .map(candidate => candidate.id);

  return {
    label: model.label,
    provider: model.provider,
    lookedUp,
    advertised,
    advertisedId: advertised ? lookedUp : null,
    nearest,
    catalogSize: catalog.length,
  };
};

/**
 * Looks the model up in its provider's live catalog. A missing key fails as
 * `missing-credential`; an unlisted model succeeds with `advertised: false`.
 */
export const resolveModel = (
  model: ModelConfig
): Effect.Effect<ModelResolution, ModelError, Endpoints | HttpClient.HttpClient> =>
  Effect.map(listCatalog(model.provider), catalog => resolveAgainst(model, catalog));

export interface ToolCallProbe {
  /** HTTP status of the inference request. A failed request is a `ModelError` instead. */
  readonly status: number;
  /** True when the model called the probe tool. */
  readonly toolCall: boolean;
  /** The ID sent to the provider. */
  readonly requestedModelId: string;
  /** The ID the provider echoed; empty when it echoed none. */
  readonly observedModelId: string;
  /**
   * False when the provider answered as a different model (a silent fallback); null when it
   * echoed no ID. A dated snapshot of the requested ID counts as the same model.
   */
  readonly matchesRequested: boolean | null;
  readonly stop: StopReason;
  readonly usage: TokenUsage;
}

/** True when the provider answered as the requested model or as a dated snapshot of it. */
export const sameModel = (requested: string, observed: string): boolean => {
  const want = bareId(requested);
  const got = bareId(observed);

  return got === want || (got.startsWith(want) && /^-\d/.test(got.slice(want.length)));
};

const PROBE_TOOL: ToolDefinition = {
  name: 'get_item',
  description: 'Fetch a Hacker News item by id.',
  inputSchema: { type: 'object', properties: { id: { type: 'integer' } }, required: ['id'] },
};
const PROBE_PROMPT = 'What is the HN item 8863? Use the tool.';
/** Room for a reasoning model to think before a one-line tool call. */
const PROBE_MAX_OUTPUT_TOKENS = Math.min(1024, firstTaskConfig.budget.maxOutputTokensPerCall);

export interface ProbeOptions {
  /** Send this literal ID instead of the catalog ID, to see how the provider answers it. */
  readonly modelId?: string;
  /** How long to wait before the probe fails as `timeout`. Defaults to the request budget. */
  readonly timeout?: Duration.Input;
}

/**
 * One minimal tool-call request. A listed model that fails at inference surfaces here as
 * `model-not-found`, a hung provider as `timeout`, a missing or refused key as
 * `missing-credential`, and a silent fallback as `matchesRequested: false`.
 */
export const probeToolCalling = (
  model: ModelConfig,
  options: ProbeOptions = {}
): Effect.Effect<ToolCallProbe, ModelError, Endpoints | HttpClient.HttpClient> =>
  Effect.gen(function* () {
    const transport = makeTransport(yield* HttpClient.HttpClient, {
      ...policyFromConfig(),
      ...(options.timeout !== undefined && { requestTimeout: options.timeout }),
    });
    const modelId = options.modelId ?? model.catalogId;
    const conversation = yield* openConversation(
      transport,
      { model, system: null, tools: [PROBE_TOOL], maxOutputTokens: PROBE_MAX_OUTPUT_TOKENS },
      modelId
    );
    const turn = yield* conversation.user(PROBE_PROMPT);

    return {
      status: 200,
      toolCall: turn.toolCalls.some(call => call.name === PROBE_TOOL.name),
      requestedModelId: modelId ?? model.requestedId,
      observedModelId: turn.observedModelId,
      matchesRequested:
        turn.observedModelId === '' || modelId === null
          ? null
          : sameModel(modelId, turn.observedModelId),
      stop: turn.stop,
      usage: turn.usage,
    };
  });
