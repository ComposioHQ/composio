/**
 * Model token pricing sourced from AnomalyCo's `https://models.dev/api.json` snapshot
 * (`models.dev.prices.json`). Keeps `first-task.config.ts` free of hand-maintained price
 * tables while keeping keyless replay and planning completely offline.
 */
import { writeFileSync } from 'node:fs';
import { Effect } from 'effect';
import modelsDevSnapshot from '../../models.dev.prices.json';
import type { ModelConfig, ModelPrice, Provider } from '../config-schema';

export const MODELS_DEV_URL = 'https://models.dev/api.json';
export const MODELS_DEV_PRICES_FILE = 'models.dev.prices.json';

interface ModelsDevPriceEntry {
  readonly input: number;
  readonly output: number;
  /** Per-model check date when carried over from an earlier snapshot. */
  readonly checkedOn?: string;
}

interface ModelsDevSnapshot {
  readonly source: string;
  readonly checkedOn: string;
  readonly models: Readonly<Record<string, ModelsDevPriceEntry>>;
}

const MODELS_DEV_PROVIDER: Readonly<Record<Provider, string>> = {
  anthropic: 'anthropic',
  openai: 'openai',
  gemini: 'google',
  openrouter: 'openrouter',
};

const snapshot: ModelsDevSnapshot = modelsDevSnapshot;

export const priceFromModelsDev = (catalogId: string): ModelPrice | null => {
  const entry = snapshot.models[catalogId];

  if (entry === undefined) return null;

  return {
    input: entry.input,
    output: entry.output,
    source: snapshot.source,
    checkedOn: entry.checkedOn ?? snapshot.checkedOn,
  };
};

/**
 * Fetches `https://models.dev/api.json` and writes a fresh `models.dev.prices.json` for all
 * configured models. Called automatically by `e2e.first-task.live.yml` during scheduled runs.
 */
export const syncModelsDevPrices = (
  models: ReadonlyArray<ModelConfig>,
  outPath: string,
  url: string = MODELS_DEV_URL
): Effect.Effect<ModelsDevSnapshot, Error> =>
  Effect.tryPromise({
    try: async () => {
      const response = await fetch(url);

      if (!response.ok) throw new Error(`HTTP ${response.status} fetching ${url}`);

      const catalog = (await response.json()) as Record<
        string,
        { models?: Record<string, { cost?: { input?: number; output?: number } }> }
      >;
      const updated: Record<string, ModelsDevPriceEntry> = {};

      for (const model of models) {
        if (model.catalogId === null) continue;

        const providerKey = MODELS_DEV_PROVIDER[model.provider];
        const cost = catalog[providerKey]?.models?.[model.catalogId]?.cost;

        if (typeof cost?.input === 'number' && typeof cost?.output === 'number') {
          updated[model.catalogId] = { input: cost.input, output: cost.output };
        } else if (snapshot.models[model.catalogId] !== undefined) {
          const carried = snapshot.models[model.catalogId]!;

          updated[model.catalogId] = {
            input: carried.input,
            output: carried.output,
            checkedOn: carried.checkedOn ?? snapshot.checkedOn,
          };
        }
      }

      const next: ModelsDevSnapshot = {
        source: url,
        checkedOn: new Date().toISOString().slice(0, 10),
        models: updated,
      };

      writeFileSync(outPath, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
      return next;
    },
    catch: cause => (cause instanceof Error ? cause : new Error(String(cause))),
  });
