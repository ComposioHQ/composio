import type { Reason } from 'effect/Cause';

import { PrettyError } from 'effect-errors/types';

import { extractErrorDetails } from './extract-error-details';
import { extractSpanStackFrames } from './span-annotation';

export const parseError = (error: unknown, reason: Reason<unknown>): PrettyError => {
  const { message, type, isPlainString } = extractErrorDetails(error);

  return new PrettyError(message, extractSpanStackFrames(reason), isPlainString, type);
};
