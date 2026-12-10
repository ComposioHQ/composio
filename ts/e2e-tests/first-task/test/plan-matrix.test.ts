import { describe, expect, test } from 'bun:test';
import { firstTaskConfig } from '../src/config';
import { configProblems } from '../src/config-schema';
import {
  variantTokens,
  cheapestRunnableModel,
  cycleProblems,
  DEFAULT_COST_ASSUMPTIONS,
  describeCases,
  estimateCost,
  gateExecutableVariants,
  HOST_VARIANTS_REASON,
  observationCaseIds,
  planMatrix,
  renderCostEstimate,
  rerunCommand,
  surfaceKey,
  type CaseDescriptor,
  type CostAssumptions,
} from '../src/plan';
import { RUN_CASES } from '../src/run/variants';
import { variantOf } from './run-support';
import { UNRESOLVED_CONFIG } from './unresolved-models';

const SHARED: CaseDescriptor = { id: 'hn-research', split: 'dev', needsModel: true };

/** Small round numbers, so the expected costs below can be checked by hand. */
const ASSUMPTIONS: CostAssumptions = {
  userTurns: 2,
  sdk: {
    modelCallsPerTurn: 2,
    firstCallInputTokens: 1_000,
    inputGrowthPerCall: 500,
    outputTokensPerCall: 100,
  },
  host: {
    modelCallsPerTurn: 3,
    firstCallInputTokens: 2_000,
    inputGrowthPerCall: 1_000,
    outputTokensPerCall: 200,
  },
  judge: { callsPerTurn: 1, inputTokensPerCall: 1_000, outputTokensPerCall: 100 },
};

describe('planMatrix', () => {
  const plan = planMatrix([SHARED]);

  test('plans 33 SDK variants and 28 host variants for the shared task', () => {
    expect(plan.totals).toEqual({
      variants: 61,
      sdk: 33,
      host: 28,
      other: 0,
      blocked: 0,
      runnable: 61,
    });
    expect(plan.variants).toHaveLength(61);
    expect(new Set(plan.variants.map(variant => variant.rowId)).size).toBe(61);
  });

  test('SDK variants are every entry point with every model', () => {
    const sdk = plan.variants.filter(variant => variant.surface.kind === 'sdk');

    expect(sdk).toHaveLength(firstTaskConfig.models.length * firstTaskConfig.sdkEntryPoints.length);

    for (const entryPoint of firstTaskConfig.sdkEntryPoints) {
      const models = sdk
        .filter(
          variant => variant.surface.kind === 'sdk' && variant.surface.entryPoint === entryPoint.id
        )
        .map(variant => variant.model?.label);

      expect(models).toEqual(firstTaskConfig.models.map(model => model.label));
    }
  });

  test('host variants are each host with its own models and conditions', () => {
    const count = (host: string) =>
      plan.variants.filter(
        variant => variant.surface.kind === 'host' && variant.surface.host === host
      ).length;

    expect({
      claude: count('claude'),
      codex: count('codex'),
      agy: count('agy'),
      pi: count('pi'),
      opencode: count('opencode'),
    }).toEqual({
      claude: 6,
      codex: 6,
      agy: 4,
      pi: 6,
      opencode: 6,
    });
    const expected = firstTaskConfig.hosts.reduce(
      (sum, host) => sum + host.models.length * host.conditions.length,
      0
    );

    expect(plan.totals.host).toBe(expected);
  });

  test('a model without a catalog ID stays in the plan, blocked with the config reason', () => {
    // The live config resolves every model; this one leaves gpt-6.2-terra and kimi-3.1 unresolved.
    const plan = planMatrix([SHARED], { config: UNRESOLVED_CONFIG });

    expect(plan.totals).toMatchObject({ variants: 61, blocked: 12, runnable: 49 });
    const terra = plan.variants.filter(variant => variant.model?.label === 'gpt-6.2-terra');
    const kimi = plan.variants.filter(variant => variant.model?.label === 'kimi-3.1');

    expect(terra).toHaveLength(5);
    expect(kimi).toHaveLength(7);
    expect(new Set(terra.map(variant => variant.blocked?.reason))).toEqual(
      new Set(['model-not-listed'])
    );
    expect(new Set(kimi.map(variant => variant.blocked?.reason))).toEqual(
      new Set(['model-ambiguous'])
    );
    expect(terra[0]?.blocked?.detail).toContain('gpt-6.2-terra');
    expect(terra[0]?.blocked?.evidence).toContain('gpt-6.1-terra');
    const others = plan.variants.filter(
      variant => variant.model?.label !== 'gpt-6.2-terra' && variant.model?.label !== 'kimi-3.1'
    );

    expect(others.every(variant => variant.blocked === null)).toBe(true);
    expect(plan.diagnostics.some(line => line.includes('kimi-3.1 is ambiguous'))).toBe(true);
  });

  test('row IDs follow rowIdOf and trials count from 1', () => {
    expect(plan.variants[0]?.rowId).toBe('hn-research__staging__sdk-typescript__haiku-5.5__t1');
    expect(plan.variants[0]?.variantKey).toBe('hn-research__staging__sdk-typescript__haiku-5.5');
    expect(plan.variants.at(-1)?.rowId).toBe(
      'hn-research__staging__host-opencode-no-skills__kimi-k3.1-pro__t1'
    );
    const repeated = planMatrix([SHARED], { trials: 3 });

    expect(repeated.totals.variants).toBe(183);
    expect(new Set(repeated.variants.map(variant => variant.trial))).toEqual(new Set([1, 2, 3]));
    expect(new Set(repeated.variants.map(variant => variant.variantKey)).size).toBe(61);
  });

  test('filters select by case, model, surface, entry point, host, condition, trial and row', () => {
    const count = (filters: Parameters<typeof planMatrix>[1]) =>
      planMatrix([SHARED], filters).totals;

    expect(count({ filters: { case: ['other'] } }).variants).toBe(0);
    expect(count({ filters: { model: ['haiku-5.5'] } })).toMatchObject({ sdk: 3, host: 2 });
    expect(count({ filters: { surface: ['sdk'] } })).toMatchObject({ sdk: 33, host: 0 });
    expect(count({ filters: { surface: ['host-codex-plugin'] } })).toMatchObject({
      sdk: 0,
      host: 3,
    });
    expect(count({ filters: { entryPoint: ['typescript'] } })).toMatchObject({ sdk: 11, host: 0 });
    expect(count({ filters: { host: ['claude'] } })).toMatchObject({ sdk: 0, host: 6 });
    expect(count({ filters: { host: ['claude'], condition: ['plugin'] } })).toMatchObject({
      sdk: 0,
      host: 3,
    });
    expect(count({ filters: { condition: ['skills'] } })).toMatchObject({ sdk: 0, host: 8 });
    expect(count({ filters: { entryPoint: ['python-async'], host: ['pi'] } })).toMatchObject({
      sdk: 11,
      host: 6,
    });
    expect(count({ trials: 3, filters: { trial: [2] } }).variants).toBe(61);
    const one = planMatrix([SHARED], {
      filters: { row: 'hn-research__staging__host-agy-skills__gemini-4-neon__t1' },
    });

    expect(one.variants.map(variant => surfaceKey(variant.surface))).toEqual(['host-agy-skills']);
  });

  test('a row filter plans the trial its row ID names, whatever the trial count', () => {
    // What a rerun command carries: the row and no `--trials`.
    const rowId = 'hn-research__staging__sdk-typescript__haiku-5.5__t2';
    const second = planMatrix([SHARED], { filters: { row: rowId } });

    expect(
      second.variants.map(variant => [variant.rowId, variant.trial, variant.variantKey])
    ).toEqual([[rowId, 2, 'hn-research__staging__sdk-typescript__haiku-5.5']]);
    expect(second.diagnostics.filter(line => line.includes('--row'))).toEqual([]);
    expect(second.trials).toBe(1);

    const ninth = planMatrix([SHARED], {
      trials: 3,
      filters: { row: 'HN-research__staging__host-agy-skills__gemini-4-neon__T9' },
    });

    expect(ninth.variants.map(variant => [variant.rowId, variant.trial])).toEqual([
      ['hn-research__staging__host-agy-skills__gemini-4-neon__t9', 9],
    ]);

    // A trial inside the count is planned once, and a row that names no variant is still reported.
    const within = planMatrix([SHARED], { trials: 3, filters: { row: rowId } });

    expect(within.variants.map(variant => variant.rowId)).toEqual([rowId]);
    expect(within.diagnostics.filter(line => line.includes('planned twice'))).toEqual([]);

    for (const row of [
      'hn-research__staging__sdk-typescript__haiku-55__t2',
      'hn-research__staging__sdk-typescript__haiku-5.5__t0',
      'hn-research__staging__sdk-typescript__haiku-5.5__t99999999999999999999',
    ]) {
      const none = planMatrix([SHARED], { filters: { row } });

      expect([row, none.totals.variants]).toEqual([row, 0]);
      expect(none.diagnostics).toContain('--row ' + row + ' matches no planned variant');
    }

    // Without a row filter the trial count alone decides.
    expect(planMatrix([SHARED]).variants.every(variant => variant.trial === 1)).toBe(true);
    // An invalid trial count still plans nothing.
    expect(planMatrix([SHARED], { trials: 0, filters: { row: rowId } }).totals.variants).toBe(0);
  });

  test('the replay helper finds the variant of a second-trial row', () => {
    const first =
      RUN_CASES.length > 0
        ? planMatrix(describeCases(RUN_CASES).descriptors).variants[0]
        : undefined;

    expect(first).toBeDefined();
    const rowId = (first?.rowId ?? '').replace(/__t1$/, '__t2');

    expect(variantOf(rowId)).toMatchObject({ rowId, trial: 2, variantKey: first?.variantKey });
  });

  test('a filter value that matches nothing is named', () => {
    const typo = planMatrix([SHARED], { filters: { model: ['haiku-55'], host: ['claud'] } });

    expect(typo.totals.variants).toBe(0);
    expect(typo.diagnostics).toContain('--model haiku-55 matches no planned variant');
    expect(typo.diagnostics).toContain('--host claud matches no planned variant');
  });

  test('a case that needs no model gets one model-less variant per SDK entry point', () => {
    const probe = planMatrix([{ id: 'session-probe', split: 'diagnostic', needsModel: false }]);

    expect(probe.totals).toMatchObject({ variants: 3, sdk: 3, host: 0, blocked: 0 });
    expect(probe.variants.every(variant => variant.model === null)).toBe(true);
    expect(probe.variants[0]?.rowId).toBe('session-probe__staging__sdk-typescript__no-model__t1');
  });

  test('the rerun command names the package, the row and the mode', () => {
    expect(rerunCommand('hn-research__staging__sdk-typescript__haiku-5.5__t1', 'replay')).toBe(
      'cd ts/e2e-tests/first-task && bun run src/bin.ts run --row hn-research__staging__sdk-typescript__haiku-5.5__t1 --mode replay'
    );
  });

  test('a rerun that spends money says so, and a replay does not', () => {
    for (const mode of ['live', 'record'] as const) {
      expect(rerunCommand('a__b', mode)).toEndWith('# spends money');
    }

    expect(rerunCommand('a__b', 'replay')).not.toContain('#');
  });
});

describe('estimateCost', () => {
  test('the transcript grows with every call', () => {
    // 4 calls: 1000 + 1500 + 2000 + 2500 input tokens, 100 output tokens each.
    expect(variantTokens(ASSUMPTIONS.sdk, 2)).toEqual({
      modelCalls: 4,
      inputTokens: 7_000,
      outputTokens: 400,
    });
    // 6 calls: 2000 + 3000 + ... + 7000.
    expect(variantTokens(ASSUMPTIONS.host, 2)).toEqual({
      modelCalls: 6,
      inputTokens: 27_000,
      outputTokens: 1_200,
    });
  });

  test('one variant: tokens times the price table, plus the judge', () => {
    const plan = planMatrix([SHARED], {
      filters: { model: ['haiku-5.5'], entryPoint: ['typescript'] },
    });
    const estimate = estimateCost(plan, { assumptions: ASSUMPTIONS });

    // haiku-5.5 at 0.10 / 0.50 per million: 7000 × 0.10e-6 + 400 × 0.50e-6 = 0.0007 + 0.0002.
    expect(estimate.variants).toHaveLength(1);
    expect(estimate.variants[0]?.cost).toBeCloseTo(0.0009, 10);
    // The judge, sonnet-5.5 at 2 / 10: 2 calls × (1000 × 2e-6 + 100 × 10e-6) = 0.006.
    expect(estimate.judge).toMatchObject({
      model: 'sonnet-5.5',
      provider: 'anthropic',
      gradedVariants: 1,
    });
    expect(estimate.judge.cost).toBeCloseTo(0.006, 10);
    expect(estimate.total).toBeCloseTo(0.0069, 10);
    expect(estimate.currency).toBe(firstTaskConfig.budget.currency);
    expect(estimate.unpriced).toEqual([]);
  });

  test('the whole matrix: summed per provider and in total', () => {
    const plan = planMatrix([SHARED]);
    const estimate = estimateCost(plan, { assumptions: ASSUMPTIONS, projectTrials: [1, 3] });

    // Every model is priced: input prices sum to 25.903 and output prices to 134.3.
    // SDK: 3 × (7000 × 25.903e-6 + 400 × 134.3e-6) = 0.705123.
    // Host, weighted by conditions: 27000 × 43.003e-6 + 1200 × 219.8e-6 = 1.424841.
    // Judge: 50 runnable variants × 0.006 = 0.3.
    expect(estimate.variants).toHaveLength(61);
    expect(estimate.judge.gradedVariants).toBe(61);
    expect(estimate.total).toBeCloseTo(2.913897, 5);
    expect(estimate.unpriced).toEqual([]);
    expect(estimate.atTrials.map(entry => entry.trials)).toEqual([1, 3]);
    expect(estimate.budget.withinBatchBudget).toBe(true);
    expect(estimate.budget.variantsOverVariantBudget).toEqual([]);
  });

  test('unresolved models: their variants are listed as unpriced and left out of the total', () => {
    const config = UNRESOLVED_CONFIG;
    const plan = planMatrix([SHARED], { config });
    const estimate = estimateCost(plan, {
      config,
      assumptions: ASSUMPTIONS,
      projectTrials: [1, 3],
    });
    // Anthropic input prices sum to 6.1 and output prices to 30.5 over haiku, sonnet and opus.
    // SDK: 3 entry points × (7000 × 6.1e-6 + 400 × 30.5e-6) = 3 × 0.0549 = 0.1647.
    // Host: 2 conditions × (27000 × 6.1e-6 + 1200 × 30.5e-6) = 2 × 0.2013 = 0.4026.
    const anthropic = estimate.perProvider.find(entry => entry.provider === 'anthropic');

    expect(anthropic?.variants).toBe(15);
    expect(anthropic?.cost).toBeCloseTo(0.5673, 10);
    // The priced models: input prices sum to 24.65 and output prices to 120.5.
    // SDK: 3 × (7000 × 24.65e-6 + 400 × 120.5e-6) = 0.66225.
    // Host, weighted by conditions: 27000 × 40.75e-6 + 1200 × 201e-6 = 1.34145.
    // Judge: 41 runnable variants × 0.006 = 0.246.
    expect(estimate.variants).toHaveLength(49);
    expect(estimate.judge.gradedVariants).toBe(49);
    expect(estimate.total).toBeCloseTo(2.66766, 5);
    expect(estimate.perProvider.map(entry => entry.provider)).toEqual([
      'anthropic',
      'gemini',
      'openai',
      'openrouter',
    ]);
    // gpt-6.2-terra and kimi-3.1 have no price: listed, and not counted as zero-cost variants.
    expect(estimate.unpriced).toHaveLength(12);
    expect(new Set(estimate.unpriced.map(variant => variant.model))).toEqual(
      new Set(['gpt-6.2-terra', 'kimi-3.1'])
    );
    expect(estimate.variants.some(variant => variant.model === 'kimi-3.1')).toBe(false);
    expect(estimate.atTrials.map(entry => entry.trials)).toEqual([1, 3]);
    expect(estimate.atTrials[0]?.total).toBeCloseTo(estimate.total, 10);
    expect(estimate.atTrials[1]?.total).toBeCloseTo(estimate.total * 3, 10);
    expect(estimate.budget.withinBatchBudget).toBe(true);
    expect(estimate.budget.variantsOverVariantBudget).toEqual([]);
  });

  test('raising trials multiplies the cost, whatever the plan already holds', () => {
    const once = estimateCost(planMatrix([SHARED]), {
      assumptions: ASSUMPTIONS,
      projectTrials: [5],
    });
    const thrice = estimateCost(planMatrix([SHARED], { trials: 3 }), {
      assumptions: ASSUMPTIONS,
      projectTrials: [5],
    });

    expect(thrice.trials).toBe(3);
    expect(thrice.total).toBeCloseTo(once.total * 3, 10);
    expect(thrice.atTrials[0]?.total).toBeCloseTo(once.total * 5, 10);
    expect(once.atTrials[0]?.total).toBeCloseTo(once.total * 5, 10);
  });

  test('a runnable variant without a price makes the total a lower bound', () => {
    const config = {
      ...firstTaskConfig,
      models: firstTaskConfig.models.map(model =>
        model.label === 'haiku-5.5' ? { ...model, price: null } : model
      ),
    };
    const plan = planMatrix([SHARED], {
      config,
      filters: { model: ['haiku-5.5'], surface: ['sdk'] },
    });
    const estimate = estimateCost(plan, { config, assumptions: ASSUMPTIONS });

    expect(estimate.variants).toEqual([]);
    expect(estimate.unpriced.map(variant => variant.blocked)).toEqual([false, false, false]);
    expect(estimate.notes).toContain(
      'Some runnable variants have no price; the total is a lower bound.'
    );
  });

  test('the printed estimate counts the variants and trials that the filters kept', () => {
    const all = planMatrix([SHARED], { trials: 3 });
    const rowId = all.variants.find(variant => variant.trial === 1)?.rowId ?? '';
    const one = planMatrix([SHARED], { trials: 3, filters: { row: rowId } });
    const text = renderCostEstimate(one, estimateCost(one, { assumptions: ASSUMPTIONS }));

    expect(text).toContain('Planned rows: 1 (');
    expect(text).toContain('; 1 variant(s), trial(s) 1');
    const repeated = renderCostEstimate(all, estimateCost(all, { assumptions: ASSUMPTIONS }));

    expect(repeated).toContain('; 61 variant(s), trial(s) 1, 2, 3');
  });

  test('the printed estimate names the total and the projection', () => {
    const plan = planMatrix([SHARED]);
    const text = renderCostEstimate(plan, estimateCost(plan, { assumptions: ASSUMPTIONS }));

    expect(text).toContain('Planned rows: 61 (SDK 33, host 28, other 0); blocked by config: 0');
    expect(text).toContain('total: USD 2.9139 of a USD 70.0000 batch budget');
    expect(text).toContain('Unpriced variants (cost unknown, not counted): none');
    expect(text).toContain('3 -> USD 8.7417');
  });

  test('the printed estimate names the variants the config blocks as unpriced', () => {
    const config = UNRESOLVED_CONFIG;
    const plan = planMatrix([SHARED], { config });
    const text = renderCostEstimate(plan, estimateCost(plan, { config, assumptions: ASSUMPTIONS }));

    expect(text).toContain('Planned rows: 61 (SDK 33, host 28, other 0); blocked by config: 12');
    expect(text).toContain('total: USD 2.6677 of a USD 70.0000 batch budget');
    expect(text).toContain('Expected cost (assumptions, not measurements):');
    expect(text).toContain('hn-research__staging__host-pi-skills__kimi-3.1__t1 (blocked)');
    expect(text).toContain('3 -> USD 8.0030');
  });
});

describe('the configured matrix', () => {
  const described = describeCases(RUN_CASES);
  const plan = planMatrix(described.descriptors);
  const seeds = ['seed-hn-8863', 'seed-gleif-apple', 'seed-cloudflare-guide'];

  test('the config has no structural problem, with the seeds in a model-less and a model rule', () => {
    expect(configProblems(firstTaskConfig)).toEqual([]);
    expect(plan.diagnostics.filter(line => line.includes('planned twice'))).toEqual([]);
    // Two rules that would plan the same rows are still a problem.
    const [firstRule] = firstTaskConfig.matrix;

    if (firstRule === undefined) throw new Error('the config has no matrix rule');

    const doubled = {
      ...firstTaskConfig,
      matrix: [...firstTaskConfig.matrix, { ...firstRule, name: 'again' }],
    };

    expect(configProblems(doubled)).toContain(
      'case migration-decision is named by more than one matrix rule'
    );
  });

  test('each seed runs model-less and with the cheapest runnable model on every SDK entry point', () => {
    const cheapest = cheapestRunnableModel();
    // The lowest input + output price among models that have a catalog ID and a price.
    const priced = firstTaskConfig.models.filter(
      model => model.catalogId !== null && model.price !== null
    );
    const lowest = Math.min(
      ...priced.map(model => (model.price?.input ?? 0) + (model.price?.output ?? 0))
    );

    expect((cheapest?.price?.input ?? 0) + (cheapest?.price?.output ?? 0)).toBe(lowest);

    for (const seed of seeds) {
      const variants = plan.variants.filter(variant => variant.case.id === seed);

      expect(
        variants.map(variant => [surfaceKey(variant.surface), variant.model?.label ?? null])
      ).toEqual(
        [null, cheapest?.label ?? 'none'].flatMap(model =>
          firstTaskConfig.sdkEntryPoints.map(entry => ['sdk-' + entry.id, model])
        )
      );
    }

    // The seed with a model is graded on the answer too: its descriptor needs a model.
    expect(
      described.descriptors
        .filter(each => each.id === 'seed-cloudflare-guide')
        .map(each => [each.needsModel, each.sdkModels ?? null])
    ).toEqual([
      [false, null],
      [true, [cheapest?.label ?? 'none']],
    ]);
  });

  test('the first-run rule is an observation, and no other case is', () => {
    expect([...observationCaseIds()]).toEqual(['first-run-without-login']);
  });

  test('the budget covers the estimate, and no variant is expected to pass its own cap', () => {
    const estimate = estimateCost(plan);

    expect(firstTaskConfig.budget.maxBatchCost).toBe(70);
    expect(firstTaskConfig.budget.maxVariantCost).toBe(6);
    expect(estimate.assumptions).toBe(DEFAULT_COST_ASSUMPTIONS);
    expect(estimate.total).toBeLessThanOrEqual(firstTaskConfig.budget.maxBatchCost);
    expect(estimate.budget.withinBatchBudget).toBe(true);
    expect(estimate.budget.variantsOverVariantBudget).toEqual([]);
    // At least the model-less seeds, which cost nothing and are not held back by the budget.
    expect(estimate.withoutModel).toBeGreaterThanOrEqual(
      seeds.length * firstTaskConfig.sdkEntryPoints.length
    );
    const text = renderCostEstimate(plan, estimate);

    expect(text).toContain('Expected cost (measured on 2026-12-03 from the rows under results/');
    expect(text).not.toContain('OVER BUDGET');
    expect(text).toMatch(/Variants without a model: \d+ \(no model cost; they run first/);
  });

  test('the cost assumptions reproduce the measured shared-task row', () => {
    // The median executed migration-decision row: 7 model calls, 181,028 input tokens.
    const tokens = variantTokens(DEFAULT_COST_ASSUMPTIONS.sdk, DEFAULT_COST_ASSUMPTIONS.userTurns);

    expect(tokens.modelCalls).toBe(7);
    expect(Math.abs(tokens.inputTokens - 181_028) / 181_028).toBeLessThan(0.02);
    // A single-turn case makes whole calls: 3.5 per turn rounds up.
    expect(variantTokens(DEFAULT_COST_ASSUMPTIONS.sdk, 1).modelCalls).toBe(4);
  });
});

describe('what the plan prints for a reader', () => {
  const plan = planMatrix([SHARED]);
  const text = renderCostEstimate(plan, estimateCost(plan, { assumptions: ASSUMPTIONS }));

  test('the plain-text plan lists every planned variant, row ID included', () => {
    // The README promises that `plan` lists the planned variants; a row ID is what reruns one.
    expect(text).toContain('Variants, by surface (status rowId cost):');

    for (const variant of plan.variants) expect(text).toContain(variant.rowId);

    expect(text).toContain('  sdk-typescript (' + plan.totals.sdk / 3 + ')');
    // The status, the row ID and the cost are one line, so a reader can copy the row.
    expect(text).toMatch(/\n {4}ok +hn-research__staging__sdk-typescript__haiku-5\.5__t1 {2}USD /);
    // A variant with no model has nothing to price.
    const probe = planMatrix([{ id: 'session-probe', split: 'diagnostic', needsModel: false }]);

    expect(renderCostEstimate(probe, estimateCost(probe, { assumptions: ASSUMPTIONS }))).toContain(
      'no-model session-probe__staging__sdk-typescript__no-model__t1'
    );
    // A blocked variant says which reason blocked it, and still shows its row ID.
    const blocked = planMatrix([SHARED], { config: UNRESOLVED_CONFIG });

    expect(
      renderCostEstimate(blocked, estimateCost(blocked, { config: UNRESOLVED_CONFIG }))
    ).toContain('blocked:model-not-listed');
  });

  test('the totals come last, unchanged by the listing', () => {
    expect(text).toContain('Planned rows: 61 (SDK 33, host 28, other 0); blocked by config: 0');
    expect(text).toContain('total: USD 2.9139 of a USD 70.0000 batch budget');
  });

  test('the cycle ceiling is printed beside the per-batch one', () => {
    const estimate = estimateCost(plan, { assumptions: ASSUMPTIONS });

    expect(estimate.budget.maxCycleCost).toBe(firstTaskConfig.budget.maxCycleCost);
    expect(estimate.budget.cycleCeiling).toBe(3 * firstTaskConfig.budget.maxBatchCost);
    expect(estimate.budget.examplesCeiling).toBe(firstTaskConfig.budget.maxBatchCost);
    expect(estimate.budget.cycleEstimate).toBeCloseTo(
      estimate.total + firstTaskConfig.budget.maxBatchCost,
      10
    );
    expect(estimate.budget.withinCycleBudget).toBe(true);
    expect(text).toContain('cycle: ');
    expect(text).toContain('cycle budget (budget.maxCycleCost)');
    expect(cycleProblems(estimate)).toEqual([]);
  });

  test('a cycle over its budget is named, and the plan says so', () => {
    const config = { ...firstTaskConfig, budget: { ...firstTaskConfig.budget, maxCycleCost: 20 } };
    const over = planMatrix([SHARED], { config });
    const estimate = estimateCost(over, { config, assumptions: ASSUMPTIONS });

    expect(estimate.budget.withinCycleBudget).toBe(false);
    const problems = cycleProblems(estimate);

    // The estimate and the ceilings are both over, and each says so on its own line.
    expect(problems).toHaveLength(2);
    expect(problems[0]).toContain('the cycle is estimated at');
    expect(problems[0]).toContain('budget.maxCycleCost (USD 20.0000)');
    expect(problems[1]).toContain('the ceilings of the cycle add up to');
    expect(renderCostEstimate(over, estimate)).toContain('(OVER CYCLE BUDGET)');

    // A ceiling sum above the ceiling is the other way to be over, and it names the sum.
    const raised = {
      ...firstTaskConfig,
      budget: { ...firstTaskConfig.budget, maxBatchCost: 60, maxCycleCost: 120 },
    };
    const ceilings = cycleProblems(
      estimateCost(planMatrix([SHARED], { config: raised }), {
        config: raised,
        assumptions: ASSUMPTIONS,
      })
    );

    expect(
      ceilings.some(line => line.includes('the ceilings of the cycle add up to USD 180.0000'))
    ).toBe(true);
  });
});

describe('gateExecutableVariants', () => {
  const plan = planMatrix([SHARED]);
  const opts = { allowHostVariants: false, allowCliReplay: false };

  test('without an opt-in every host variant is blocked with a named reason and a way to allow it', () => {
    const gated = gateExecutableVariants(plan, 'live', opts);

    expect(gated.totals.variants).toBe(plan.totals.variants);
    expect(gated.totals.host).toBe(plan.totals.host);
    expect(gated.totals.blocked).toBe(plan.totals.host);
    expect(gated.totals.runnable).toBe(plan.totals.variants - plan.totals.host);

    for (const variant of gated.variants) {
      if (variant.surface.kind !== 'host') {
        expect(variant.blocked).toBeNull();
        continue;
      }

      expect(variant.blocked?.reason).toBe(HOST_VARIANTS_REASON);
      expect(variant.blocked?.reason).toBe('host-variants-not-enabled');
      expect(variant.blocked?.detail).toContain('--allow-host-variants');
      expect(variant.blocked?.evidence).toContain('--allow-host-variants');
      expect(variant.blocked?.evidence).toContain(variant.rowId);
    }
  });

  test('a variant the config already blocks keeps the reason the config gave', () => {
    const config = UNRESOLVED_CONFIG;
    const gated = gateExecutableVariants(planMatrix([SHARED], { config }), 'replay', opts);
    const terra = gated.variants.filter(
      variant => variant.surface.kind === 'host' && variant.model?.label === 'gpt-6.2-terra'
    );

    expect(terra.length).toBeGreaterThan(0);
    expect(new Set(terra.map(variant => variant.blocked?.reason))).toEqual(
      new Set(['model-not-listed'])
    );
  });

  test('a plan with no host variant is returned unchanged', () => {
    const sdkOnly = planMatrix([SHARED], { filters: { surface: ['sdk'] } });

    expect(gateExecutableVariants(sdkOnly, 'replay', opts).totals).toEqual(sdkOnly.totals);
  });
  test('replay requires independent opt-in for host agents and the standalone CLI', () => {
    const matrix = planMatrix(describeCases(RUN_CASES).descriptors);

    for (const allowHostVariants of [false, true]) {
      for (const allowCliReplay of [false, true]) {
        const replay = gateExecutableVariants(matrix, 'replay', {
          allowHostVariants,
          allowCliReplay,
        });

        for (const [index, original] of matrix.variants.entries()) {
          const variant = replay.variants[index];

          if (original.blocked === null && original.surface.kind === 'host' && !allowHostVariants) {
            expect(variant?.blocked?.reason).toBe('host-variants-not-enabled');
          } else if (
            original.blocked === null &&
            original.surface.kind === 'cli-direct' &&
            !allowCliReplay
          ) {
            expect(variant?.blocked?.reason).toBe('cli-replay-not-enabled');
          } else {
            expect(variant).toEqual(original);
          }
        }
      }
    }
  });
});
