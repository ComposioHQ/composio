/**
 * examples/existing-checks.md: every row names a check that still exists where it says, has
 * a decision and a reason, and the committed table is the one the data renders.
 */
import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { DECISIONS, EXISTING_CHECKS, renderExistingChecks } from '../src/examples/existing-checks';

const REPO = join(import.meta.dirname, '..', '..', '..', '..');

describe('existing checks', () => {
  test('every row points at code that is still there', () => {
    const stale = EXISTING_CHECKS.flatMap(item => {
      const file = join(REPO, item.file);
      if (!existsSync(file) || !statSync(file).isFile())
        return [`${item.check}: ${item.file} is gone`];
      return item.contains === null || readFileSync(file, 'utf8').includes(item.contains)
        ? []
        : [`${item.check}: ${item.file} no longer contains "${item.contains}"`];
    });
    expect(stale).toEqual([]);
  });

  test('every row says what a user would see, a decision and why', () => {
    for (const item of EXISTING_CHECKS) {
      expect(DECISIONS).toContain(item.decision);
      expect(item.catches.length).toBeGreaterThan(20);
      expect(item.reason.length).toBeGreaterThan(20);
      expect(item.reason).not.toContain('\n');
    }
    expect(new Set(EXISTING_CHECKS.map(item => item.check)).size).toBe(EXISTING_CHECKS.length);
  });

  test('the journey suite, the examples harness and the docs checks are all covered', () => {
    expect([...new Set(EXISTING_CHECKS.map(item => item.area))]).toEqual([
      'CLI agent journeys',
      'Examples harness',
      'Docs checks',
    ]);
    expect(new Set(EXISTING_CHECKS.map(item => item.decision))).toEqual(new Set(DECISIONS));
  });

  test('the committed table is the rendered data', () => {
    const committed = readFileSync(
      join(import.meta.dirname, '..', 'examples', 'existing-checks.md'),
      'utf8'
    );
    expect(committed).toBe(renderExistingChecks());
  });
});
