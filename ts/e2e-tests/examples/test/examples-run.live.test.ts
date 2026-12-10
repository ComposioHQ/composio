/**
 * Runs the published no-auth examples, byte for byte, against the configured backend and
 * reports each result. Skipped without the project key:
 *
 *   keyshroud run --only COMPOSIO_API_KEY -- bun test test/examples-run.live.test.ts
 *
 * The provider-specific examples that call a model run only when that provider's key is
 * present too (ANTHROPIC_API_KEY, OPENAI_API_KEY, GEMINI_API_KEY), each once on the cheapest
 * configured model. Every tool call is a read-only Hacker News lookup. The README
 * quickstarts create a session for a first-task- user the proxy supplies; nothing creates a
 * connected account.
 */
import { describe, expect, test } from 'bun:test';
import * as BunServices from '@effect/platform-bun/BunServices';
import { Effect } from 'effect';
import { FetchHttpClient } from 'effect/http';
import { firstTaskConfig } from '../../first-task/src/config';
import type { Row } from '../../first-task/src/domain';
import { RUN_PLANS, type RunPlan, variantId, variantsOf } from '../src/plan';
import { EndpointsFromEnv, loadSuiteInventory, runSuiteExamples, runTarget } from '../src/suite';

const present = (name: string): boolean => (process.env[name] ?? '') !== '';
const TIMEOUT_MS = 600_000;

const runPlans = (plans: ReadonlyArray<RunPlan>): Promise<ReadonlyArray<Row>> =>
  Effect.runPromise(
    Effect.gen(function* () {
      const loaded = yield* loadSuiteInventory;
      const { rows } = yield* runSuiteExamples(
        loaded,
        plans.map(plan => plan.id)
      );

      return rows;
    }).pipe(
      Effect.provide(EndpointsFromEnv),
      Effect.provide(FetchHttpClient.layer),
      Effect.provide(BunServices.layer)
    )
  );

/** The four-character mark a report line starts with: passed, a failed diagnostic, or a failure. */
const mark = (item: { readonly passed: boolean; readonly diagnostic?: boolean }): string => {
  if (item.passed) return 'ok  ';

  return item.diagnostic === true ? 'note' : 'FAIL';
};

const report = (row: Row): string => {
  const checks = row.turns[0]?.checks ?? [];
  const lines = checks.map(item => `    ${mark(item)} ${item.id}: ${item.evidence.slice(0, 300)}`);

  return [
    `${row.status.padEnd(7)} ${row.case.id} (${row.artifacts.versions ?? ''})`,
    ...lines,
  ].join('\n');
};

const failures = (rows: ReadonlyArray<Row>): ReadonlyArray<string> =>
  rows.flatMap(row =>
    row.status === 'passed'
      ? []
      : (row.turns[0]?.checks ?? [])
          .filter(item => !item.passed && item.diagnostic !== true)
          .map(item => `${row.case.id} [${item.id}] ${item.evidence}`)
          .concat(row.blocked === null ? [] : [`${row.case.id} blocked: ${row.blocked.detail}`])
  );

describe.skipIf(!present(runTarget.projectKeyEnv))(
  'published examples against the configured backend',
  () => {
    const documented = RUN_PLANS.filter(plan => plan.model === null);

    test(
      'documented TypeScript and Python examples that need only the project key',
      async () => {
        const rows = await runPlans(documented);

        for (const row of rows) console.log(report(row));

        expect(rows.map(row => row.case.id).sort()).toEqual(
          documented.map(plan => `example.${plan.id}`).sort()
        );
        expect(
          new Set(rows.map(row => (row.surface.kind === 'example' ? row.surface.language : '')))
        ).toEqual(new Set(['typescript', 'python']));
        expect(failures(rows)).toEqual([]);

        for (const row of rows) {
          expect(row.status).toBe('passed');
          expect(row.artifacts.effectiveBackend).toBe(firstTaskConfig.environment.composioBaseUrl);
          expect(row.environment).toBe(firstTaskConfig.environment.name);
          expect(row.case.sourceHash).toMatch(/^[0-9a-f]{64}$/);
        }
      },
      TIMEOUT_MS
    );

    for (const plan of RUN_PLANS) {
      if (plan.model?.kind !== 'provider-specific') continue;

      const provider = plan.model.provider;
      // One execution per example here: the cheapest configured model of its provider.
      const cheapest = variantsOf(plan, runTarget.models)
        .flatMap(variant => (variant === null || variant.price === null ? [] : [variant]))
        .sort((a, b) => (a.price?.input ?? 0) - (b.price?.input ?? 0))[0];

      test.skipIf(!present(runTarget.providerKeyEnv(provider)) || cheapest === undefined)(
        `${plan.title}: the model's tool call and the tool result agree with what was printed`,
        async () => {
          const rows = await Effect.runPromise(
            Effect.gen(function* () {
              const loaded = yield* loadSuiteInventory;

              return (yield* runSuiteExamples(loaded, [variantId(plan, cheapest ?? null)], {
                maxCostUsd: 1,
              })).rows;
            }).pipe(
              Effect.provide(EndpointsFromEnv),
              Effect.provide(FetchHttpClient.layer),
              Effect.provide(BunServices.layer)
            )
          );

          for (const row of rows) console.log(report(row));

          expect(rows).toHaveLength(1);
          expect(failures(rows)).toEqual([]);
          expect(rows[0]?.status).toBe('passed');
          expect(rows[0]?.model?.label).toBe(cheapest?.label ?? '');
          expect(rows[0]?.usage.toolCalls).toBeGreaterThanOrEqual(1);
        },
        TIMEOUT_MS
      );
    }
  }
);
