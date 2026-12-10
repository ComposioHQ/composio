/**
 * Runs the real judge over the calibration set and requires it to agree with the set's labels
 * on every outcome that decides a check. Needs the judge provider's key and skips without it:
 *
 *   keyshroud run --only ANTHROPIC_API_KEY -- bun test test/judge-calibration.live.test.ts
 *
 * The set is author-labelled, pending human review, so this measures whether the judge reads
 * the rubrics as their author does, not whether it agrees with a person. Recorded model
 * answers carry proposed labels (`needsHumanReview`): a disagreement on one of those is
 * reported in the table and does not fail the test. An answer the judge returns no usable
 * labels for fails it.
 *
 * The agreement table is printed and written to results/judge-calibration.md.
 */
import { expect, test } from 'bun:test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { Effect, Layer, Result } from 'effect';
import { FetchHttpClient } from 'effect/http';
import { Judge } from '../src/case';
import type { Provider } from '../src/config';
import { agreementTable, compareLabels, rubricOf, type Agreement } from '../src/judge/calibration';
import { Endpoints, HostError, ModelError, SdkDriverError } from '../src/services';
import { calibration, contextFor } from './fixtures/judge/load';

// Loaded here rather than imported: which key this test needs is in the config, and a config
// that fails to load must not turn a keyless `bun test` red.
const loaded = await Promise.all([
  import('../src/config'),
  import('../src/judge/live'),
  import('../src/model/client'),
]).then(
  modules => ({ ok: true as const, modules }),
  (cause: unknown) => ({ ok: false as const, cause })
);

if (!loaded.ok) {
  test.skip(`judge calibration not run: the config failed to load (${String(loaded.cause)})`, () => {});
} else {
  const [{ firstTaskConfig, modelByLabel }, { JudgeLive }, { ModelClientLive }] = loaded.modules;
  const judgeModel = modelByLabel(firstTaskConfig.judge.model);

  const credentialEnv = (provider: Provider): string =>
    firstTaskConfig.providers[provider].credentialEnv;

  const hasKey =
    judgeModel !== undefined && (process.env[credentialEnv(judgeModel.provider)] ?? '') !== '';
  const liveEndpoints = Layer.succeed(
    Endpoints,
    Endpoints.of({
      mode: 'live',
      composioBaseUrl: firstTaskConfig.environment.composioBaseUrl,
      composioWebUrl: firstTaskConfig.environment.composioWebUrl,
      providerBaseUrl: provider => firstTaskConfig.providers[provider].baseUrl,
      providerCredential: provider =>
        Effect.suspend(() => {
          const value = process.env[credentialEnv(provider)] ?? '';

          return value === ''
            ? Effect.fail(
                new ModelError({
                  kind: 'missing-credential',
                  model: provider,
                  status: null,
                  message: `${credentialEnv(provider)} is not set`,
                })
              )
            : Effect.succeed(value);
        }),
      composioProjectKey: Effect.fail(
        new SdkDriverError({
          entryPoint: 'none',
          operation: 'credential',
          message: 'the judge opens no SDK session',
        })
      ),
      composioUserKey: Effect.fail(
        new HostError({
          host: 'none',
          kind: 'missing-credential',
          message: 'the judge starts no host',
        })
      ),
    })
  );
  const judgeLayer = JudgeLive.pipe(
    Layer.provide(ModelClientLive),
    Layer.provide(Layer.mergeAll(liveEndpoints, FetchHttpClient.layer))
  );

  test.skipIf(!hasKey)(
    `the judge (${firstTaskConfig.judge.model}) agrees with the author labels on every decisive outcome`,
    async () => {
      const program = Effect.gen(function* () {
        const judge = yield* Judge;

        return yield* Effect.forEach(
          calibration.items,
          item =>
            judge
              .label({ rubric: rubricOf(item), context: contextFor(item), answer: item.answer })
              .pipe(
                Effect.flatMap(labels => compareLabels(item, labels)),
                Effect.result,
                Effect.map(result => ({ item, result }))
              ),
          { concurrency: 4 }
        );
      });
      const outcomes = await Effect.runPromise(program.pipe(Effect.provide(judgeLayer)));
      const rows: ReadonlyArray<Agreement> = outcomes.flatMap(({ result }) =>
        Result.isSuccess(result) ? [result.success] : []
      );
      const ungraded = outcomes.flatMap(({ item, result }) =>
        Result.isFailure(result) ? [[item.id, result.failure.message.slice(0, 300)] as const] : []
      );

      const agrees = (row: Agreement): boolean => row.decisiveDisagreements.length === 0;

      const authored = rows.filter(row => !row.needsHumanReview);
      const recorded = rows.filter(row => row.needsHumanReview);
      const report = [
        '# Judge calibration (author-labelled, pending human review)',
        '',
        `Judge: ${firstTaskConfig.judge.model} (${judgeModel?.catalogId}). Run at ${new Date().toISOString()}.`,
        '',
        `Labels: ${calibration.labelStatus}. Labelled by ${calibration.labelledBy}, on ${calibration.labelledOn}. No person has labelled or confirmed this set, so the agreement below is between the judge and the rubrics' author. It shows repeatability, not accuracy against a human.`,
        '',
        `Decisive agreement on answers written for the set: ${authored.filter(agrees).length} of ${authored.length}.`,
        `Decisive agreement on recorded model answers, whose labels are proposals: ${recorded.filter(agrees).length} of ${recorded.length}.`,
        `Answers the judge returned no usable labels for: ${ungraded.length}.`,
        '',
        agreementTable(rows),
        ...(ungraded.length === 0
          ? []
          : ['', ...ungraded.map(([id, message]) => `- ${id}: failed to grade: ${message}`)]),
        '',
      ].join('\n');

      mkdirSync(new URL('../results/', import.meta.url), { recursive: true });
      writeFileSync(new URL('../results/judge-calibration.md', import.meta.url), report);
      console.log(report);
      expect(ungraded).toEqual([]);
      expect(
        authored.filter(row => !agrees(row)).map(row => [row.id, row.decisiveDisagreements])
      ).toEqual([]);
    },
    600_000
  );
}
