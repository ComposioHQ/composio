import { formatErrorTitle, maybeWarnAboutPlainStrings } from 'effect-errors/pretty-print/common';
import type { PrettyError } from 'effect-errors/types';

import { maybeAdviseSpansUsage, maybePrintSpansTimeline } from './captured-errors';

export const formatCapturedError =
  (failuresCount: number) =>
  ({ errorType, message, spans, isPlainString }: PrettyError, index: number) =>
    [
      ...formatErrorTitle(errorType, message, failuresCount, index),
      ...maybeWarnAboutPlainStrings(isPlainString),
      ...maybePrintSpansTimeline(spans),
      ...maybeAdviseSpansUsage(spans),
      '',
      '',
    ].join(' \r\n');
