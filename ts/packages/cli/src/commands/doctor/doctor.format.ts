import type { DoctorCheck, DoctorStatus } from './doctor.checks';

const PLAIN_STATUS: Readonly<Record<DoctorStatus, string>> = {
  ok: 'ok  ',
  warn: 'warn',
  fail: 'FAIL',
  skip: 'skip',
};

/** `text` without control characters, so a path or name read from a file cannot drive the terminal. */
const printable = (text: string) => text.replace(/\p{Cc}/gu, '');

/** One check as checklist text: the id and detail, then the fix on its own line. */
export const formatCheck = (check: DoctorCheck) =>
  check.fix === undefined
    ? `${check.id}  ${printable(check.detail)}`
    : `${check.id}  ${printable(check.detail)}\nFix: ${printable(check.fix)}`;

/** One check as a plain line for a stderr that is not a terminal. */
export const formatPlainCheck = (check: DoctorCheck) =>
  `${PLAIN_STATUS[check.status]}  ${formatCheck(check).replace('\n', '\n      ')}`;

/** The closing line, counting failures and warnings. */
export const formatSummary = (checks: ReadonlyArray<DoctorCheck>) => {
  const count = (status: DoctorStatus) => checks.filter(check => check.status === status).length;

  const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;

  const failed = count('fail');
  const warned = count('warn');

  if (failed === 0 && warned === 0) return 'Everything Composio needs is in place.';

  return [
    failed > 0 ? plural(failed, 'failing check') : '',
    warned > 0 ? plural(warned, 'warning') : '',
  ]
    .filter(Boolean)
    .join(' and ');
};
