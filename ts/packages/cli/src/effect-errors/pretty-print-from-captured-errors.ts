import * as color from 'src/ui/colors';
import { formatCapturedError, formatTitle, interruptedMessage } from 'effect-errors/pretty-print';

import type { CapturedErrors } from './capture-errors';

export const prettyPrintFromCapturedErrors = ({ errors, interrupted }: CapturedErrors): string => {
  if (interrupted) {
    return interruptedMessage;
  }

  const title = formatTitle(errors.length);
  const formattedFailures = errors.map(formatCapturedError(errors.length));
  const message = [...title, ...formattedFailures].join('\r\n');

  return color.bgBlack(message);
};
