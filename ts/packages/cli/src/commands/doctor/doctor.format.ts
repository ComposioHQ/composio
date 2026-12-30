import type { DoctorCheck, DoctorStatus } from './doctor.checks';

const PLAIN_STATUS: Readonly<Record<DoctorStatus, string>> = {
  ok: 'ok  ',
  warn: 'warn',
  fail: 'FAIL',
  skip: 'skip',
};

/** One check as checklist text: the id and detail, then the fix on its own line. */
export const formatCheck = (check: DoctorCheck) =>
  check.fix === undefined
    ? `${check.id}  ${check.detail}`
    : `${check.id}  ${check.detail}\nFix: ${check.fix}`;

/** One check as a plain line for a stderr that is not a terminal. */
export const formatPlainCheck = (check: DoctorCheck) => {
  const line = `${PLAIN_STATUS[check.status]}  ${check.id}  ${check.detail}`;

  return check.fix === undefined ? line : `${line}\n      Fix: ${check.fix}`;
};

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
