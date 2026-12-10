/**
 * Unbiased pass-rate estimators and confidence intervals over repeated trials.
 *
 * With n graded trials of which c passed:
 * - pass@k: the chance that at least one of k trials passes (Chen et al. 2021).
 * - pass^k: the chance that all of k trials pass (Yao et al. 2024, tau-bench).
 * - wilson: the 95% Wilson score interval for c passes in n trials.
 */

import { logBinomialCoefficient } from 'knotkit/combinatorics';

const ratio = (numeratorN: number, denominatorN: number, k: number): number =>
  k > numeratorN
    ? 0
    : Math.exp(logBinomialCoefficient(numeratorN, k) - logBinomialCoefficient(denominatorN, k));

const assertCounts = (n: number, c: number, k: number): void => {
  if (!Number.isInteger(n) || !Number.isInteger(c) || !Number.isInteger(k)) {
    throw new RangeError('counts must be integers (n=' + n + ', c=' + c + ', k=' + k + ')');
  }

  if (c < 0 || c > n || k < 1 || k > n) {
    throw new RangeError(
      'need 0 <= c <= n and 1 <= k <= n (n=' + n + ', c=' + c + ', k=' + k + ')'
    );
  }
};

/**
 * pass@k: the chance that at least one of k trials passes, estimated without bias from c
 * passes in n trials. It answers "can it do this at all" and rises with k.
 */
export const passAtK = (n: number, c: number, k: number): number => {
  assertCounts(n, c, k);
  return 1 - ratio(n - c, n, k);
};

/**
 * pass^k: the chance that all of k trials pass. It answers "can a user rely on it" and
 * falls with k.
 */
export const passHatK = (n: number, c: number, k: number): number => {
  assertCounts(n, c, k);
  return ratio(c, n, k);
};

/** A pass-rate interval, both ends between 0 and 1. */
export interface Interval {
  low: number;
  high: number;
}

/** The 95% Wilson score interval for c passes in n trials. */
export const wilson = (c: number, n: number): Interval => {
  if (n === 0) return { low: 0, high: 1 };

  const z = 1.96;
  const p = c / n;
  const denominator = 1 + (z * z) / n;
  const centre = (p + (z * z) / (2 * n)) / denominator;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / denominator;

  return { low: Math.max(0, centre - half), high: Math.min(1, centre + half) };
};
