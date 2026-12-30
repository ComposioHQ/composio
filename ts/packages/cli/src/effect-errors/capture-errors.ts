import { type Cause, hasInterruptsOnly } from 'effect/Cause';

import { captureErrorsFrom } from 'effect-errors/logic/errors';
import type { PrettyError } from 'effect-errors/types';

export interface CapturedErrors {
  interrupted: boolean;
  errors: readonly PrettyError[];
}

export const captureErrors = <E>(cause: Cause<E>): CapturedErrors =>
  hasInterruptsOnly(cause)
    ? { interrupted: true, errors: [] }
    : { interrupted: false, errors: captureErrorsFrom(cause) };
