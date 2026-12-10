import { describe, expect, test } from 'bun:test';
import { firstTaskConfig } from '../src/config';
import {
  costOf,
  costOfPrice,
  money,
  NO_COST,
  priceAgeProblems,
  stalePrices,
  sumCosts,
} from '../src/model/pricing';
import { modelOf } from './fixtures/model/support';
import { UNLISTED_TERRA } from './unresolved-models';

describe('costOf', () => {
  test('a reported cost wins over the price table', () => {
    const model = modelOf('openrouter');

    expect(costOf({ inputTokens: 303, outputTokens: 40, reportedCost: 0.00006945 }, model)).toEqual(
      {
        amount: 0.00006945,
        currency: firstTaskConfig.budget.currency,
        basis: 'provider-reported',
      }
    );
  });

  test('a reported cost of zero is a cost, not a missing one', () => {
    expect(
      costOf({ inputTokens: 1, outputTokens: 1, reportedCost: 0 }, modelOf('openrouter')).basis
    ).toBe('provider-reported');
  });

  test('without a reported cost the tokens are priced per million from the config', () => {
    const model = modelOf('anthropic');
    const price = model.price;

    if (price === null) throw new Error('the test model needs a price');

    const cost = costOf({ inputTokens: 2_000_000, outputTokens: 500_000 }, model);

    expect(cost.basis).toBe('price-table');
    expect(cost.amount).toBeCloseTo(2 * price.input + 0.5 * price.output, 10);
  });

  test('a model with no price has no cost', () => {
    const model = UNLISTED_TERRA;

    expect(model.price).toBeNull();
    expect(costOf({ inputTokens: 1000, outputTokens: 1000 }, model)).toEqual(NO_COST);
  });
});

describe('sumCosts', () => {
  const currency = firstTaskConfig.budget.currency;
  const reported = { amount: 0.5, currency, basis: 'provider-reported' } as const;
  const priced = { amount: 0.25, currency, basis: 'price-table' } as const;

  test('one basis stays that basis', () => {
    expect(sumCosts([priced, priced])).toEqual({ amount: 0.5, currency, basis: 'price-table' });
  });

  test('two bases are mixed', () => {
    expect(sumCosts([reported, priced])).toEqual({ amount: 0.75, currency, basis: 'mixed' });
  });

  test('unpriced requests add nothing, and only unpriced requests have no total', () => {
    expect(sumCosts([reported, NO_COST])).toEqual(reported);
    expect(sumCosts([NO_COST, NO_COST])).toEqual(NO_COST);
    expect(sumCosts([])).toEqual(NO_COST);
  });
});

describe('costOfPrice', () => {
  const price = { input: 2, output: 10 };

  test('a caller that holds a price reports what the provider reported, not what it computes', () => {
    // The examples runner holds a variant's price and never a ModelConfig. A reported cost is
    // the provider's word, so it wins over the table exactly as it does through `costOf`.
    const usage = { inputTokens: 1_000_000, outputTokens: 1_000_000, reportedCost: 0.125 };

    expect(costOfPrice(usage, price)).toEqual({
      amount: 0.125,
      currency: firstTaskConfig.budget.currency,
      basis: 'provider-reported',
    });
    // The same tokens priced from the table would read USD 12: the reported figure is not that.
    expect(costOfPrice({ inputTokens: 1_000_000, outputTokens: 1_000_000 }, price).amount).toBe(12);
    // A reported cost needs no table: an unlisted model that reports one still has it.
    expect(costOfPrice(usage, null).amount).toBe(0.125);
    // Without either, a variant the config has no price for has no cost, not a zero.
    expect(costOfPrice({ inputTokens: 1_000_000, outputTokens: 1_000_000 }, null)).toEqual(NO_COST);
  });

  test('the money formatter prints what every report prints', () => {
    expect(money('USD', 2.4)).toBe('USD 2.4000');
  });
});

describe('priceAgeProblems', () => {
  const withCheckedOn = (checkedOn: string) => ({
    ...firstTaskConfig,
    models: firstTaskConfig.models.map(model =>
      model.price === null ? model : { ...model, price: { ...model.price, checkedOn } }
    ),
  });

  test('a price older than prices.maxAgeDays is named, with its date and never its amount', () => {
    const config = withCheckedOn('2026-01-01');
    const problems = priceAgeProblems(config, new Date('2026-06-01T00:00:00Z'));

    expect(problems).toHaveLength(config.models.filter(model => model.price !== null).length);
    const first = problems[0] ?? '';
    const priced = config.models.filter(model => model.price !== null);

    expect(first).toContain(priced[0]?.label ?? 'none');
    expect(first).toContain('2026-01-01');
    expect(first).toContain(`older than prices.maxAgeDays (${firstTaskConfig.prices.maxAgeDays})`);
    // Never the figure itself: it is what somebody has to look up again, not what a message decides.
    expect(first).not.toContain(String(priced[0]?.price?.input ?? 'x'));
    expect(first).not.toContain(String(priced[0]?.price?.output ?? 'x'));
  });

  test('a price inside the threshold is fresh, and the live table is fresh today', () => {
    const written = firstTaskConfig.models.find(model => model.price !== null)?.price?.checkedOn;

    expect(written).toBeDefined();
    const dayAfter = new Date(`${written}T12:00:00Z`);

    expect(stalePrices(firstTaskConfig, dayAfter)).toEqual([]);
    expect(priceAgeProblems(firstTaskConfig, dayAfter)).toEqual([]);
    // One day past the threshold, everything priced is stale.
    const late = new Date(
      new Date(`${written}T00:00:00Z`).getTime() +
        (firstTaskConfig.prices.maxAgeDays + 1) * 86_400_000
    );

    expect(priceAgeProblems(firstTaskConfig, late).length).toBeGreaterThan(0);
  });

  test('a checkedOn that is not a date is a problem of its own', () => {
    const problems = priceAgeProblems(withCheckedOn('recently'), new Date('2026-12-06T00:00:00Z'));

    expect(problems[0]).toContain('which is not a date');
  });
});
