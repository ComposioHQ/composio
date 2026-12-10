/**
 * The shape of `first-task.config.ts`. This module imports nothing, so the config file can
 * depend on it without a cycle; `src/config.ts` loads the config and re-exports these types.
 */

export type Provider = 'anthropic' | 'openai' | 'gemini' | 'openrouter';

/** The request shape a provider is driven with. One adapter exists per wire. */
export type Wire =
  'anthropic-messages' | 'openai-responses' | 'gemini-generate-content' | 'openai-chat-completions';

/**
 * How old a hand-entered `price` row may be before the commands that estimate or spend refuse
 * it. An estimate, and the ceiling it is compared with, are only as good as the table they
 * read, so a stale table is a configuration problem and not a footnote. Ninety days is the
 * longest a price is likely to hold without a published change: longer-lived tables are how a
 * budget quietly stops buying what it names.
 */
export const DEFAULT_MAX_PRICE_AGE_DAYS = 90;

/**
 * The whole-batch wall clock. A batch stops starting variants this long after it begins; the variants
 * still running settle, or are ended by their own variant timeout, and what never started is
 * written as a row that says the batch was cut short. It is derived from the CI step timeouts:
 * both batches run in their own step, `sdk-matrix` at 210 minutes and `host-matrix` at 150
 * (`.github/workflows/e2e.first-task.live.yml`), so the shorter step is the one that bounds it.
 * 120 minutes leaves 30 minutes of that step for the variants still running when it passes: the
 * longest variant is `variantWallTimeSeconds` plus the grace the batch allows over the loop's own
 * bound (900 s + 120 s, so at most 17 minutes), and a batch that is cut short still has to
 * write and read its rows. The SDK step then has 90 minutes to spare, and the deadline is what
 * a batch reports instead of a step timeout that kills it with no summary.
 */
export const DEFAULT_BATCH_WALL_TIME_SECONDS = 120 * 60;

export type SdkEntryPointId = 'typescript' | 'python-sync' | 'python-async';
export type HostId = 'claude' | 'codex' | 'agy' | 'pi' | 'opencode';
export type HostCondition = 'plugin' | 'no-plugin' | 'skills' | 'no-skills';

export interface ProviderConfig {
  readonly credentialEnv: string;
  readonly baseUrl: string;
  readonly wire: Wire;
}

export interface ModelPrice {
  /** Per million tokens, in `budget.currency`. */
  readonly input: number;
  readonly output: number;
  readonly source: string;
  readonly checkedOn: string;
}

export interface UnresolvedModel {
  readonly reason: 'not-listed' | 'ambiguous';
  readonly nearest: ReadonlyArray<string>;
  readonly note: string;
}

export interface ModelConfig {
  readonly label: string;
  readonly provider: Provider;
  readonly requestedId: string;
  readonly catalogId: string | null;
  /** The catalog entry is a substitute for the requested model, rather than a catalog alias. */
  readonly unresolved?: UnresolvedModel;
  /**
   * False for a model whose provider rejects a forced tool choice. A caller that asks for one
   * then gets the provider's default (the model decides), and must check the reply itself.
   */
  readonly forcedToolChoice?: false;
  readonly price: ModelPrice | null;
}

export type SdkArtifact =
  | {
      readonly kind: 'published';
      readonly registry: 'npm' | 'pypi';
      readonly package: string;
      readonly version: string;
    }
  | { readonly kind: 'checkout'; readonly package: string; readonly path: string };

export interface SdkEntryPointConfig {
  readonly id: SdkEntryPointId;
  readonly artifact: SdkArtifact;
}

export interface HostConfig {
  readonly id: HostId;
  readonly title: string;
  readonly binary: string;
  readonly version: string;
  readonly credentialEnv: string;
  readonly models: ReadonlyArray<string>;
  readonly conditions: ReadonlyArray<HostCondition>;
  readonly plugin: { readonly repository: string; readonly id: string } | null;
}

/**
 * Which cases run on which surfaces. A case belongs to one rule, or to two when one of them is
 * model-less (`models: 'none'`) and the other gives it a model: the two never plan the same
 * row. A case no rule names is not planned, and the planner says so.
 */
export interface MatrixRule {
  readonly name: string;
  /** Case IDs from the registry. */
  readonly cases: ReadonlyArray<string>;
  readonly sdkEntryPoints: 'all' | 'none' | ReadonlyArray<SdkEntryPointId>;
  readonly hosts: 'all' | 'none' | ReadonlyArray<HostId>;
  /**
   * `all`: every configured model on SDK entry points, and every model a host lists.
   * `none`: one model-less variant per SDK entry point (a fixed lookup).
   * `cheapest-per-host`: on hosts only, the lowest-priced model of the host that has a catalog ID.
   * `cheapest`: on SDK entry points only, the one lowest-priced configured model that has a
   * catalog ID and a price.
   */
  readonly models: 'all' | 'none' | 'cheapest-per-host' | 'cheapest';
  /** `all` host conditions, or only the one the published setup produces (the host's first). */
  readonly hostConditions: 'all' | 'published-setup';
  /** How a host variant treats the Composio login. `absent` runs the CLI logged out on purpose. */
  readonly composioLogin: 'required' | 'absent';
  /**
   * The rule's cases are observations of what a surface does today. Their rows are reported
   * as observed, with the grader's turn verdicts, outside the pass and fail counts, and they
   * never fail a batch.
   */
  readonly observation?: true;
  /**
   * Also plans one model-less `cli-direct` row per case: the same operation run straight
   * through the installed CLI, so a host's result can be read beside its deterministic control.
   */
  readonly cliDirectControl?: true;
}

export interface FirstTaskConfig {
  readonly environment: {
    readonly name: 'staging';
    readonly composioBaseUrl: string;
    readonly composioWebUrl: string;
    readonly projectKeyEnv: string;
    readonly userKeyEnv: string;
  };
  readonly budget: {
    readonly currency: 'USD';
    readonly maxBatchCost: number;
    /**
     * The ceiling of one live cycle: the SDK batch, the host batch and the examples job, each
     * capped by `maxBatchCost` on its own. `plan` fails when the cycle's estimate, or the sum
     * of the ceilings that bound it, passes this. Never below `maxBatchCost`.
     */
    readonly maxCycleCost: number;
    readonly maxVariantCost: number;
    readonly maxModelCallsPerTurn: number;
    readonly maxOutputTokensPerCall: number;
    readonly variantWallTimeSeconds: number;
    /**
     * The whole batch's wall clock, which bounds it as `variantWallTimeSeconds` bounds one variant:
     * no variant starts after it. See `DEFAULT_BATCH_WALL_TIME_SECONDS`.
     */
    readonly batchWallTimeSeconds: number;
    readonly modelRequestTimeoutSeconds: number;
    /** One SDK driver operation (a tool call, a session request) may wait this long. */
    readonly toolCallTimeoutSeconds: number;
    /** A preflight tool-calling probe may wait this long before the model reads as timed out. */
    readonly probeTimeoutSeconds: number;
    readonly infraRetries: number;
    readonly concurrency: number;
    readonly trials: number;
  };
  /** The guard on the hand-entered `price` rows; see `DEFAULT_MAX_PRICE_AGE_DAYS`. */
  readonly prices: { readonly maxAgeDays: number };
  readonly subject: { readonly systemPrompt: string | null };
  readonly judge: { readonly model: string; readonly maxOutputTokens: number };
  readonly providers: Readonly<Record<Provider, ProviderConfig>>;
  readonly models: ReadonlyArray<ModelConfig>;
  readonly sdkEntryPoints: ReadonlyArray<SdkEntryPointConfig>;
  /** What the SDK drivers run on. Both Python entry points share one interpreter version. */
  readonly sdkRuntime: { readonly pythonVersion: string };
  readonly cli: {
    readonly releaseTag: string;
    readonly installer: string;
    readonly pluginOptOutEnv: string;
    /** Where an installed CLI binary is found for the examples: an override variable, then this path under HOME. */
    readonly binary: { readonly overrideEnv: string; readonly homeRelativePath: string };
  };
  readonly hosts: ReadonlyArray<HostConfig>;
  readonly matrix: ReadonlyArray<MatrixRule>;
  /** Staging users the suite creates carry this prefix, so they can be told apart and cleaned up. */
  readonly userIdPrefix: string;
  readonly recording: {
    readonly format: number;
    readonly fixturesDir: string;
    readonly maxAgeDays: number;
    /** `process.platform` of the machine host bundles are recorded on. */
    readonly hostPlatform: string;
  };
}

/** Identity with a type check, so the config file gets completion and errors at the literal. */
export const defineConfig = (value: FirstTaskConfig): FirstTaskConfig => value;

/** Structural problems a type cannot express. An empty list means the config is usable. */
export const configProblems = (value: FirstTaskConfig): ReadonlyArray<string> => {
  const problems: Array<string> = [];
  const labels = new Set<string>();

  for (const model of value.models) {
    if (labels.has(model.label)) problems.push(`duplicate model label ${model.label}`);

    labels.add(model.label);

    if (model.catalogId === null && model.unresolved === undefined) {
      problems.push(`${model.label}: a null catalogId needs an unresolved reason`);
    }

    if (model.catalogId !== null && model.unresolved !== undefined) {
      problems.push(`${model.label}: unresolved is set although catalogId is known`);
    }
  }

  for (const host of value.hosts) {
    for (const label of host.models) {
      const model = value.models.find(candidate => candidate.label === label);

      if (model === undefined) problems.push(`host ${host.id} names unknown model ${label}`);
    }

    if (
      host.plugin === null &&
      host.conditions.some(condition => condition === 'plugin' || condition === 'no-plugin')
    ) {
      problems.push(`host ${host.id} has plugin conditions but no plugin`);
    }
  }

  // A model-less rule and a rule with models can share a case: their row IDs cannot collide.
  const ruled = { withModel: new Set<string>(), modelLess: new Set<string>() };

  for (const rule of value.matrix) {
    const seen = rule.models === 'none' ? ruled.modelLess : ruled.withModel;

    for (const id of rule.cases) {
      if (seen.has(id)) problems.push(`case ${id} is named by more than one matrix rule`);

      seen.add(id);
    }

    if (rule.models === 'none' && rule.hosts !== 'none') {
      problems.push(`matrix rule ${rule.name}: a model-less case cannot run on a host`);
    }

    if (rule.models === 'cheapest-per-host' && rule.sdkEntryPoints !== 'none') {
      problems.push(`matrix rule ${rule.name}: cheapest-per-host applies to hosts only`);
    }

    if (rule.models === 'cheapest' && rule.hosts !== 'none') {
      problems.push(`matrix rule ${rule.name}: cheapest applies to SDK entry points only`);
    }
  }

  if (!labels.has(value.judge.model))
    problems.push(`judge model ${value.judge.model} is not in models`);

  if (value.budget.maxCycleCost < value.budget.maxBatchCost) {
    problems.push('budget.maxCycleCost is below budget.maxBatchCost: one batch could exceed it');
  }

  if (!Number.isInteger(value.prices.maxAgeDays) || value.prices.maxAgeDays < 1) {
    problems.push('prices.maxAgeDays must be a positive whole number of days');
  }

  // A batch window shorter than one variant's bound can never let even a first variant settle on its
  // own terms, so it is a configuration mistake rather than a tight run.
  if (value.budget.batchWallTimeSeconds < value.budget.variantWallTimeSeconds) {
    problems.push(
      'budget.batchWallTimeSeconds is below budget.variantWallTimeSeconds: one variant could outlast the whole batch'
    );
  }

  const url = new URL(value.environment.composioBaseUrl);

  if (
    url.protocol !== 'https:' ||
    url.pathname !== '/' ||
    url.search !== '' ||
    url.username !== ''
  ) {
    problems.push('environment.composioBaseUrl must be a bare https origin');
  }

  return problems;
};
