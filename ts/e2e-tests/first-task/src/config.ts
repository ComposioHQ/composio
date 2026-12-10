/**
 * The loaded config and the lookups every runner uses to read it. The values live in
 * `first-task.config.ts` and nowhere else; the types live in `config-schema.ts`.
 */
import config from '../first-task.config';
import type {
  FirstTaskConfig,
  ModelConfig,
  ProviderConfig,
  SdkEntryPointConfig,
  SdkEntryPointId,
} from './config-schema';

export * from './config-schema';

export const firstTaskConfig: FirstTaskConfig = config;

const CHECKOUT_PATHS: Readonly<Record<SdkEntryPointId, string>> = {
  typescript: 'ts/packages/core',
  'python-sync': 'python',
  'python-async': 'python',
};

/**
 * Resolves the SDK artifact to run. Weekly live runs use the configured artifact (published npm
 * and PyPI releases for TypeScript and Python sync). PR replay sets `FIRST_TASK_SDK_SOURCE=checkout`
 * so the replay exercises the branch's own SDK source instead of an older published release.
 */
export const effectiveSdkEntryPoint = (
  entryPoint: SdkEntryPointConfig,
  sourceOverride: string | undefined = process.env.FIRST_TASK_SDK_SOURCE
): SdkEntryPointConfig => {
  if (sourceOverride !== 'checkout' || entryPoint.artifact.kind === 'checkout') {
    return entryPoint;
  }

  return {
    ...entryPoint,
    artifact: {
      kind: 'checkout',
      package: entryPoint.artifact.package,
      path: CHECKOUT_PATHS[entryPoint.id],
    },
  };
};

export const modelByLabel = (label: string): ModelConfig | undefined =>
  firstTaskConfig.models.find(model => model.label === label);

export const providerOf = (model: ModelConfig): ProviderConfig =>
  firstTaskConfig.providers[model.provider];
