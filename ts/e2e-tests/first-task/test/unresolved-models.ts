/**
 * Models the config cannot resolve, for the tests of the unresolved and unpriced paths. The
 * live config maps every label to a catalog ID with a price, so these are built here: the
 * configured models under their own labels, with the catalog ID and the price taken away.
 */
import {
  firstTaskConfig,
  type FirstTaskConfig,
  type ModelConfig,
  modelByLabel,
} from '../src/config';

const unresolved = (label: string, why: NonNullable<ModelConfig['unresolved']>): ModelConfig => {
  const model = modelByLabel(label);
  if (model === undefined) throw new Error(`no model labelled ${label} in the config`);
  return { ...model, catalogId: null, unresolved: why, price: null };
};

/** Not in the catalog at all: the literal ID returns 404. */
export const UNLISTED_TERRA = unresolved('gpt-6.2-terra', {
  reason: 'not-listed',
  nearest: ['gpt-6.1-terra', 'gpt-5.6-terra'],
  note: 'GET /v1/models has no gpt-6.2-terra; the literal ID returns 404 model_not_found.',
});

/** In the catalog only under a name that may or may not be the requested model. */
export const AMBIGUOUS_KIMI = unresolved('kimi-3.1', {
  reason: 'ambiguous',
  nearest: ['moonshotai/kimi-k3.1-pro', 'moonshotai/kimi-k3'],
  note: 'No exact Kimi 3.1 entry; whether K3.1 Pro is the requested model is unconfirmed.',
});

/** The live config with those two models unresolved and unpriced: 9 cells of the shared task. */
export const UNRESOLVED_CONFIG: FirstTaskConfig = {
  ...firstTaskConfig,
  models: firstTaskConfig.models.map(model =>
    model.label === UNLISTED_TERRA.label
      ? UNLISTED_TERRA
      : model.label === AMBIGUOUS_KIMI.label
        ? AMBIGUOUS_KIMI
        : model
  ),
};
