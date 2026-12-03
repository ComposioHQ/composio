/**
 * The loaded config and the lookups every runner uses to read it. The values live in
 * `first-task.config.ts` and nowhere else; the types live in `config-schema.ts`.
 */
import config from '../first-task.config';
import type { FirstTaskConfig, ModelConfig, ProviderConfig } from './config-schema';

export * from './config-schema';

export const firstTaskConfig: FirstTaskConfig = config;

export const modelByLabel = (label: string): ModelConfig | undefined =>
  firstTaskConfig.models.find(model => model.label === label);

export const providerOf = (model: ModelConfig): ProviderConfig =>
  firstTaskConfig.providers[model.provider];
