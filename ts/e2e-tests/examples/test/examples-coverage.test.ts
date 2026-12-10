/**
 * examples/coverage.md and examples/run-summary.json: a runnable snippet nothing executes is
 * counted apart from the exclusions, each execution of an LLM example keeps its own result,
 * type-check failures are listed with a reproduction, and every writer goes through the scanner.
 */
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { RunSummary } from '../src/coverage';
import { mergeSummaries, renderCoverage } from '../src/coverage';
import { buildInventory } from '../src/inventory';
import type { StaticResult } from '../src/typecheck';
import { FIXTURES, context, published } from './fixtures/examples/blocks';

const inventory = buildInventory(published(FIXTURES), context);
const render = (summary: RunSummary | null): string =>
  renderCoverage({
    inventory,
    projections: [],
    generated: { apiOperations: 0, components: 0 },
    summary,
  });

const countOf = (text: string, measure: string): number => {
  const line = text.split('\n').find(candidate => candidate.startsWith(`| ${measure}`));

  return Number(line?.split('|').at(-2)?.trim());
};

const result = (caseId: string, model: string | null, status: string) => ({
  caseId,
  model,
  language: 'typescript',
  status,
  firstFailed: status === 'passed' ? null : 'answer-agrees',
  detail: status === 'passed' ? '' : 'figures not in the tool result',
  sourceHash: 'h',
  artifacts: {},
});

const summaryOf = (results: RunSummary['results']): RunSummary => ({
  ranAt: '2026-12-03T00:00:00.000Z',
  repoSha: 'fixture',
  environment: 'staging',
  results,
});

describe('coverage counts', () => {
  const text = render(null);
  const uncovered = inventory.entries.filter(entry => entry.coverage.live === 'uncovered');
  const excluded = inventory.entries.filter(entry => entry.coverage.live === 'excluded');

  test('a runnable snippet nothing executes is not counted as excluded', () => {
    expect(uncovered.map(entry => entry.rule)).toEqual(['no-auth']);
    expect(countOf(text, 'Runnable, not yet covered')).toBe(1);
    expect(countOf(text, 'Excluded from execution, with a reason')).toBe(excluded.length);
    expect(excluded.every(entry => !(entry.coverage.detail ?? '').startsWith('unassigned'))).toBe(
      true
    );
  });

  test('it is listed under its own heading, outside the exclusions', () => {
    const own = text.slice(
      text.indexOf('## Runnable, not yet covered'),
      text.indexOf('## Excluded from execution')
    );

    expect(own).toContain('docs/content/docs/fixture.mdx:10 [typescript]');
    expect(own).toContain('`check --strict` fails while the list is not empty');
    const exclusions = text.slice(text.indexOf('## Excluded from execution'));

    expect(exclusions).not.toContain('### unassigned');
  });

  test('the counts say which static check covers how many snippets', () => {
    const table = text.slice(
      text.indexOf('## Static checks'),
      text.indexOf('## Published-dependency')
    );

    expect(table).toContain('| first-task:published-typecheck |');
    expect(table).toContain('| first-task:cli-surface |');
    expect(table).toContain('this suite');
  });
});

describe('run summary', () => {
  const CASE = 'example.program.typescript.anthropic-index';

  test('each execution of one example keeps its own result', () => {
    const merged = mergeSummaries(
      summaryOf([result(CASE, 'haiku-5.5', 'passed'), result(CASE, 'opus-5.5', 'failed')]),
      summaryOf([result(CASE, 'opus-5.5', 'passed')])
    );

    expect(merged.results.map(item => `${item.model}:${item.status}`)).toEqual([
      'haiku-5.5:passed',
      'opus-5.5:passed',
    ]);
  });

  test('a result from before the example ran per model gives way to the per-model ones', () => {
    const merged = mergeSummaries(
      summaryOf([result(CASE, null, 'passed'), result('example.installer-help', null, 'passed')]),
      summaryOf([result(CASE, 'haiku-5.5', 'passed')])
    );

    expect(merged.results.map(item => `${item.caseId}@${item.model}`)).toEqual([
      'example.installer-help@null',
      `${CASE}@haiku-5.5`,
    ]);
  });

  test('a run that did not type-check keeps the last type-check', () => {
    const checked = { ranAt: '2026-12-02T00:00:00.000Z', results: [] };
    const merged = mergeSummaries({ ...summaryOf([]), static: checked }, summaryOf([]));

    expect(merged.static).toEqual(checked);
  });
});

describe('published-dependency type-check in the report', () => {
  const target = inventory.entries.find(entry => entry.rule === 'connected-account');
  const failing: StaticResult = {
    id: target?.id ?? '',
    source: 'docs/content/docs/fixture.mdx:40',
    language: 'typescript',
    classification: 'static-only',
    status: 'failed',
    failedCheck: 'tsc',
    detail: "(3,24): error TS2339: Property 'nope' does not exist on type 'Composio'.",
    packages: [],
    suppressed: false,
    reproduce:
      'save the block as snippet.ts; npm install @composio/core@0.0.0 typescript && npx tsc --noEmit snippet.ts',
  };
  const text = render({
    ...summaryOf([]),
    static: { ranAt: '2026-12-03T00:00:00.000Z', results: [failing] },
  });
  const section = text.slice(
    text.indexOf('## Published-dependency type-check'),
    text.indexOf('## Executed')
  );

  test('says how many covered snippets were checked and how many fail at which step', () => {
    expect(section).toContain('1 of 7 covered snippets checked, 0 clean, 1 failing');
    expect(section).toContain('| tsc | 1 | 0 |');
  });

  test('lists a failing auth example with its first error and a reproduction', () => {
    expect(section).toContain('[typescript, static-only] tsc:');
    expect(section).toContain("Property 'nope' does not exist");
    expect(section).toContain(
      'Reproduce: save the block as snippet.ts; npm install @composio/core@0.0.0'
    );
  });

  test('without a recorded run it says how to produce one', () => {
    expect(render(null)).toContain('run --only static');
  });
});

describe('every examples writer goes through the scanner', () => {
  const source = (name: string): string =>
    readFileSync(join(import.meta.dirname, '..', 'src', name), 'utf8');

  test('the lock, the coverage report, the existing-checks table and the run summary', () => {
    const cli = source('cli.ts');

    expect(cli).not.toContain('writeFileString');

    for (const output of [
      'files.lock',
      'files.coverage',
      'files.existingChecks',
      'files.summary',
    ]) {
      expect(cli).toContain(`scrubbedWrite(${output},`);
    }
  });

  test('rows and per-example artifacts', () => {
    const run = source('run.ts');

    // Unscanned writes go to the dependency cache only; nothing under the results directory.
    expect(run).not.toMatch(/writeFileString\(\s*path\.join\(out\b/);
    expect(run.match(/scrubbedWrite\(\s*path\.join\(out\b/g)?.length).toBe(5);
    expect(run).toContain('appendRow(file, row)');
  });
});
