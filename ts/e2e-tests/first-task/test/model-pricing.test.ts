import { describe, expect, test } from 'bun:test';
import { firstTaskConfig } from '../src/config';
import { costOf, NO_COST, sumCosts } from '../src/model/pricing';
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
