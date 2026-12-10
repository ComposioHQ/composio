/**
 * What a model request cost, and whether the table it is priced from can still be trusted.
 *
 * This is the one place the cost rule exists: a cost the provider reported wins; otherwise the
 * price table in the config prices the tokens; a model with no price has no cost, never a
 * guessed one. Callers that only need a figure (`plan`, `examples`) take it from `costOf`, so a
 * reported cost cannot depend on which caller asked.
 */
import {
  firstTaskConfig,
  type FirstTaskConfig,
  type ModelConfig,
  type ModelPrice,
} from '../config';
import type { Row, TokenUsage } from '../domain';

export type Cost = Row['cost'];

const TOKENS_PER_PRICE_UNIT = 1_000_000;

const currency = firstTaskConfig.budget.currency;

export const NO_COST: Cost = { amount: null, currency, basis: 'none' };

/** An amount in `budget.currency`, to the four decimals every printed cost uses. */
export const money = (currency: string, amount: number): string =>
  currency + ' ' + amount.toFixed(4);

export const costOf = (usage: TokenUsage, model: ModelConfig): Cost =>
  costOfPrice(usage, model.price);

export type TokenPrice = Pick<ModelPrice, 'input' | 'output'>;

/**
 * The same rule for a caller that holds a price and not a model — the examples runner plans
 * prices per variant. `null` is an unlisted model: no price, so no cost, never a guess.
 */
export const costOfPrice = (usage: TokenUsage, price: TokenPrice | null): Cost => {
  if (usage.reportedCost !== undefined) {
    return { amount: usage.reportedCost, currency, basis: 'provider-reported' };
  }

  if (price === null) return NO_COST;

  return {
    amount:
      (usage.inputTokens * price.input + usage.outputTokens * price.output) / TOKENS_PER_PRICE_UNIT,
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

const DAY_MS = 86_400_000;

/** A configured price that the config has to refresh before anything is estimated or spent. */
export interface StalePrice {
  readonly model: string;
  readonly checkedOn: string;
  /** Whole days since `checkedOn`, or null when that is not a date. */
  readonly ageDays: number | null;
}

/**
 * Every priced model whose `price.checkedOn` is older than `prices.maxAgeDays`, or whose date
 * cannot be read. Models without a price are not listed: their variants are already unpriced.
 */
export const stalePrices = (config: FirstTaskConfig, now: Date): ReadonlyArray<StalePrice> =>
  config.models.flatMap(model => {
    const price = model.price;

    if (price === null) return [];

    const checked = Date.parse(price.checkedOn);
    const ageDays = Number.isNaN(checked) ? null : Math.floor((now.getTime() - checked) / DAY_MS);

    if (ageDays !== null && ageDays <= config.prices.maxAgeDays) return [];

    return [{ model: model.label, checkedOn: price.checkedOn, ageDays }];
  });

/**
 * One line per price the config has to refresh. It names the model and the date and never the
 * price, because the amount is what somebody has to look up, not what the message decides.
 */
export const priceAgeProblems = (config: FirstTaskConfig, now: Date): ReadonlyArray<string> =>
  stalePrices(config, now).map(stale => {
    const age =
      stale.ageDays === null
        ? 'which is not a date'
        : stale.ageDays + ' day' + (stale.ageDays === 1 ? '' : 's') + ' ago';

    return (
      stale.model +
      ': the price was checked on ' +
      stale.checkedOn +
      ' (' +
      age +
      '), older than prices.maxAgeDays (' +
      config.prices.maxAgeDays +
      '); refresh it in first-task.config.ts'
    );
  });
