import { isMeteringPaymentRequired } from '@composio/client/effect';
import { Option, type Predicate } from 'effect';

export type BillingRefusal = Predicate.Refinement.Out<typeof isMeteringPaymentRequired>;

export const findBillingRefusal = (error: unknown): Option.Option<BillingRefusal> => {
  let current = error;
  const seen = new Set<Error>();

  while (current instanceof Error && !seen.has(current)) {
    seen.add(current);

    if (isMeteringPaymentRequired(current)) return Option.some(current);

    current = current.cause;
  }

  return Option.none();
};

export type BillingRecovery = {
  readonly headline: string;
  readonly instruction: string;
  readonly url?: string;
};

export const billingRecoveryText = (recovery: BillingRecovery): string =>
  [recovery.headline, billingRecoveryAction(recovery)].join('\n');

export const billingRecoveryAction = ({ instruction, url }: BillingRecovery): string =>
  url === undefined ? instruction : `${instruction}\nOpen: ${url}`;
