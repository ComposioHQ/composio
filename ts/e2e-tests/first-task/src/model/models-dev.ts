/**
 * Model token pricing sourced from AnomalyCo's `https://models.dev/api.json` snapshot
 * (`models.dev.prices.json`). Keeps `first-task.config.ts` free of hand-maintained price
 * tables while keeping keyless replay and planning completely offline.
 */
import modelsDevSnapshot from '../../models.dev.prices.json';
import type { ModelPrice } from '../config-schema';

interface ModelsDevSnapshot {
  readonly source: string;
  readonly checkedOn: string;
  readonly models: Readonly<Record<string, { readonly input: number; readonly output: number }>>;
}

const snapshot: ModelsDevSnapshot = modelsDevSnapshot;

export const priceFromModelsDev = (catalogId: string): ModelPrice | null => {
  const entry = snapshot.models[catalogId];
  if (entry === undefined) return null;
  return {
    input: entry.input,
    output: entry.output,
    source: snapshot.source,
    checkedOn: snapshot.checkedOn,
  };
};
