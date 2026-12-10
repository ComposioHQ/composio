/**
 * Models the config cannot resolve, for the tests of the unresolved and unpriced paths. The
 * live config maps every label to a catalog ID with a price, so these are built here: the
 * configured models with a test-only requested ID, and without a catalog ID or price.
 */
import {
  firstTaskConfig,
  type FirstTaskConfig,
  type ModelConfig,
  modelByLabel,
} from '../src/config';

const TERRA = 'gpt-6.1-terra';
const KIMI = 'kimi-k3.1-pro';

const unresolved = (
  configuredLabel: string,
  label: string,
  why: NonNullable<ModelConfig['unresolved']>
): ModelConfig => {
  const model = modelByLabel(configuredLabel);

  if (model === undefined) throw new Error(`no model labelled ${configuredLabel} in the config`);

  return { ...model, label, requestedId: label, catalogId: null, unresolved: why, price: null };
};

/** Not in the catalog at all: the literal ID returns 404. */
export const UNLISTED_TERRA = unresolved(TERRA, 'gpt-6.2-terra', {
  reason: 'not-listed',
  nearest: ['gpt-6.1-terra', 'gpt-5.6-terra'],
  note: 'GET /v1/models has no gpt-6.2-terra; the literal ID returns 404 model_not_found.',
});

/** In the catalog only under a name that may or may not be the requested model. */
export const AMBIGUOUS_KIMI = unresolved(KIMI, 'kimi-3.1', {
  reason: 'ambiguous',
  nearest: ['moonshotai/kimi-k3.1-pro', 'moonshotai/kimi-k3'],
  note: 'No exact Kimi 3.1 entry; whether K3.1 Pro is the requested model is unconfirmed.',
});

/** Each configured label replaced here, and the unresolved model that replaces it. */
const REPLACEMENTS = new Map<string, ModelConfig>([
  [TERRA, UNLISTED_TERRA],
  [KIMI, AMBIGUOUS_KIMI],
]);

/** The live config with those two models unresolved and unpriced: 9 variants of the shared task. */
export const UNRESOLVED_CONFIG: FirstTaskConfig = {
  ...firstTaskConfig,
  models: firstTaskConfig.models.map(model => REPLACEMENTS.get(model.label) ?? model),
  hosts: firstTaskConfig.hosts.map(host => ({
    ...host,
    models: host.models.map(label => REPLACEMENTS.get(label)?.label ?? label),
  })),
};
