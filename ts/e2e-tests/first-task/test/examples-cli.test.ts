/**
 * What `examples run` exits with, without a key or the network: a failed example row and a
 * failed published-dependency type-check both count, and the report-only option takes the
 * type-check out of the exit code and nothing else.
 */
import { describe, expect, test } from 'bun:test';
import { runExitCode } from '../src/examples/cli';

const passedRow = { status: 'passed' } as const;
const failedRow = { status: 'failed' } as const;
const blockedRow = { status: 'blocked' } as const;
const clean = { status: 'passed' } as const;
const failing = { status: 'failed' } as const;

describe('examples run exit code', () => {
  test('is 0 when every row and every type-check passed', () => {
    expect(runExitCode([passedRow, blockedRow], [clean], false)).toBe(0);
    expect(runExitCode([passedRow], null, false)).toBe(0);
  });

  test('is 1 when an example row failed', () => {
    expect(runExitCode([passedRow, failedRow], [clean], false)).toBe(1);
    expect(runExitCode([failedRow], null, false)).toBe(1);
  });

  test('is 1 when a type-check failed, even with no rows as under --only static', () => {
    expect(runExitCode([], [clean, failing], false)).toBe(1);
    expect(runExitCode([passedRow], [failing], false)).toBe(1);
  });

  test('report-only leaves a failed type-check out of the exit code', () => {
    expect(runExitCode([], [clean, failing], true)).toBe(0);
    expect(runExitCode([passedRow], [failing], true)).toBe(0);
  });

  test('report-only still exits 1 on a failed example row', () => {
    expect(runExitCode([failedRow], [failing], true)).toBe(1);
  });
});
