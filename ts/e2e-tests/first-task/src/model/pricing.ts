/**
 * What a model request cost. A cost the provider reported wins; otherwise the price table
 * in the config prices the tokens; a model with no price has no cost, never a guessed one.
 */
import { firstTaskConfig, type ModelConfig } from '../config';
import type { Row, TokenUsage } from '../domain';

export type Cost = Row['cost'];

const TOKENS_PER_PRICE_UNIT = 1_000_000;

const currency = firstTaskConfig.budget.currency;

export const NO_COST: Cost = { amount: null, currency, basis: 'none' };

export const costOf = (usage: TokenUsage, model: ModelConfig): Cost => {
  if (usage.reportedCost !== undefined) {
    return { amount: usage.reportedCost, currency, basis: 'provider-reported' };
  }
  if (model.price === null) return NO_COST;
  return {
    amount:
      (usage.inputTokens * model.price.input + usage.outputTokens * model.price.output) /
      TOKENS_PER_PRICE_UNIT,
    currency,
    basis: 'price-table',
  };
};

/**
 * The cost of several requests. Requests with no price contribute nothing and do not
 * change the basis; when none has a price the total is unknown.
 */
export const sumCosts = (costs: ReadonlyArray<Cost>): Cost => {
  const priced = costs.filter(cost => cost.amount !== null);
  if (priced.length === 0) return NO_COST;
  const bases = new Set(priced.map(cost => cost.basis));
  const [only] = bases;
  return {
    amount: priced.reduce((total, cost) => total + (cost.amount ?? 0), 0),
    currency,
    basis: bases.size === 1 && only !== undefined ? only : 'mixed',
  };
};
