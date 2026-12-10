import * as BunServices from '@effect/platform-bun/BunServices';
import { Data, Effect, FileSystem, Layer, Result, Schema } from 'effect';
import { FetchHttpClient } from 'effect/http';
import { join } from 'node:path';
import { type CaseVerdict, Judge } from '../case';
import { migrationDecision } from '../cases/migration';
import { sourceHashOf } from '../cases/index';
import { firstTaskConfig, modelByLabel } from '../config';
import type { TokenUsage } from '../domain';
import { EndpointsLive } from '../endpoints';
import { type Bundle, readBundle, toJsonText } from '../fixtures/bundle';
import { readIndex } from '../fixtures/bundle-index';
import { sha256 } from '../fixtures/digest';
import { GRADED_CHECK } from '../graders/checks';
import { casePassed } from '../graders/derive';
import { makeModelClient } from '../model/client';
import { costOf } from '../model/pricing';
import { ModelClient, ModelError, type ModelClientShape } from '../services';
import { makeModelJudge } from './model-judge';
import {
  auditInstructions,
  AuditSubmission,
  auditTool,
  traceAuditView,
  verifyAuditVerdict,
} from './trace-audit';
import { auditReport, AuditResults, HumanLabels, priorityReviews } from './trace-audit-report';

const fixtures = join(import.meta.dir, '../../fixtures');
const output = join(import.meta.dir, '../../results/trace-audit');
const encoder = new TextEncoder();

class AuditError extends Data.TaggedError('first-task/TraceAuditError')<{
  readonly message: string;
}> {}

const bundleOrder = (bundle: Bundle) => sha256(bundle.manifest.rowId);

const sample = Effect.gen(function* () {
  const index = yield* readIndex(fixtures);
  const expectedSource = sourceHashOf(migrationDecision);
  const candidates = index.bundles.filter(entry => entry.caseId === migrationDecision.id);
  const bundles = yield* Effect.forEach(
    candidates,
    entry =>
      readBundle(fixtures, entry.rowId).pipe(
        Effect.flatMap(bundle =>
          bundle.manifest.case.sourceHash === expectedSource
            ? Effect.succeed({ surface: entry.surface, bundle })
            : Effect.fail(new AuditError({ message: `Stale audit trace ${entry.rowId}` }))
        )
      ),
    { concurrency: 4 }
  );
  const sdk = new Map<string, Bundle[]>();
  const hosts: Bundle[] = [];

  for (const { surface, bundle } of bundles) {
    if (bundle.manifest.surface.kind === 'host') {
      hosts.push(bundle);
      continue;
    }

    if (!sdk.has(surface)) sdk.set(surface, []);

    sdk.get(surface)?.push(bundle);
  }

  const selectedSdk = [...sdk.values()].flatMap(group => {
    const sorted = group.sort((a, b) => bundleOrder(a).localeCompare(bundleOrder(b)));
    const passes = sorted.filter(bundle => bundle.verdict.passed).slice(0, 3);
    const failures = sorted.filter(bundle => !bundle.verdict.passed);

    return [
      ...passes,
      ...failures,
      ...sorted.filter(b => b.verdict.passed && !passes.includes(b)),
    ].slice(0, 7);
  });

  return [...hosts, ...selectedSdk]
    .sort((a, b) => bundleOrder(a).localeCompare(bundleOrder(b)))
    .map((bundle, index) => ({
      id: `trace-${String(index + 1).padStart(2, '0')}`,
      bundle,
      traceDigest: sha256(JSON.stringify(bundle.trace)),
      view: traceAuditView(bundle.trace),
      throughComposio: bundle.verdict.turns.some(
        turn =>
          turn.checks.some(check => check.id === 'retrieved-comment' && check.passed) &&
          turn.checks.some(check => check.id === 'retrieved-official-passage' && check.passed)
      ),
    }));
});

type AuditSample = Effect.Success<typeof sample>;

const reviewPacket = (entries: AuditSample, ids?: ReadonlySet<string>) =>
  entries
    .filter(entry => ids?.has(entry.id) ?? true)
    .map(({ id, traceDigest, bundle }) => ({
      id,
      traceDigest,
      label: null,
      reason: '',
      view: traceAuditView(bundle.trace, false),
    }));

const decodeVerdict = Schema.decodeUnknownEffect(AuditSubmission);

/** The baseline judge's outcome: insufficient evidence when it could not use its own labels. */
const baselineStatus = (verdict: CaseVerdict): 'insufficient-evidence' | 'pass' | 'fail' => {
  if (verdict.turns.some(turn => turn.checks.some(check => check.id === GRADED_CHECK))) {
    return 'insufficient-evidence';
  }

  return casePassed(verdict) ? 'pass' : 'fail';
};

const asAttempt = <A, E, R>(effect: Effect.Effect<A, E, R>, use: TokenUsage[]) =>
  Effect.gen(function* () {
    const result = yield* Effect.result(effect);
    const usage = use.splice(0);

    return Result.isSuccess(result)
      ? { result: result.success, error: null, usage }
      : { result: null, error: String(result.failure), usage };
  });

const report = (packetPath?: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const scores = yield* fs
      .readFileString(join(output, 'results.json'))
      .pipe(Effect.flatMap(Schema.decodeUnknownEffect(Schema.fromJsonString(AuditResults))));
    const model = modelByLabel(firstTaskConfig.judge.model);

    if (model === undefined || model.catalogId !== scores.model) {
      return yield* new AuditError({
        message: 'The audit results use a different judge from the config',
      });
    }

    const labels =
      packetPath === undefined
        ? []
        : yield* fs
            .readFileString(packetPath)
            .pipe(Effect.flatMap(Schema.decodeUnknownEffect(Schema.fromJsonString(HumanLabels))));
    const digests = new Map(scores.results.map(row => [row.id, row.traceDigest]));

    if (
      new Set(labels.map(label => label.id)).size !== labels.length ||
      labels.some(
        label =>
          digests.get(label.id) !== label.traceDigest ||
          (label.label !== null && label.reason.trim() === '')
      )
    ) {
      return yield* new AuditError({
        message: 'Review packet has duplicate IDs, unmatched traces, or a label without a reason',
      });
    }

    if (packetPath === undefined) {
      const entries = yield* sample;

      if (
        entries.length !== digests.size ||
        entries.some(entry => digests.get(entry.id) !== entry.traceDigest)
      ) {
        return yield* new AuditError({
          message: 'The committed cohort differs from these results',
        });
      }

      const priority = priorityReviews(scores);

      yield* fs.writeFileString(
        join(output, 'review-priority.json'),
        toJsonText(reviewPacket(entries, priority))
      );
    }

    const markdown = auditReport(scores, model, labels);

    yield* fs.writeFileString(join(output, 'summary.md'), markdown);
    yield* Effect.sync(() => console.log(markdown));
  });

const run = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const args = process.argv.slice(2);

  if (args[0] === '--report' && args.length <= 2) return yield* report(args[1]);

  if (args.length > 1 || (args.length === 1 && args[0] !== '--live')) {
    return yield* new AuditError({
      message: 'Usage: bun src/judge/run-trace-audit.ts [--live | --report [review-packet.json]]',
    });
  }

  const live = args[0] === '--live';
  const entries = yield* sample;

  if (entries.length < 25 || entries.length > 40) {
    return yield* new AuditError({
      message: `Expected 25–40 shared-task traces, found ${entries.length}`,
    });
  }

  yield* fs.makeDirectory(output, { recursive: true });
  const planned = entries.map(({ id, bundle, view, traceDigest, throughComposio }) => ({
    id,
    traceDigest,
    rowId: bundle.manifest.rowId,
    surface: bundle.manifest.surface.kind,
    recordedGate: bundle.verdict.passed,
    throughComposio,
    traceBytes: encoder.encode(JSON.stringify(bundle.trace)).byteLength,
    compactBytes: encoder.encode(JSON.stringify(view)).byteLength,
  }));

  yield* fs.writeFileString(join(output, 'plan.json'), toJsonText(planned));
  yield* fs.writeFileString(join(output, 'review-all.json'), toJsonText(reviewPacket(entries)));
  yield* Effect.sync(() =>
    console.log(`${planned.length} frozen traces. Plan and blind review packet at ${output}`)
  );

  if (!live) return;

  const model = modelByLabel(firstTaskConfig.judge.model);

  if (model?.catalogId == null || model.price === null) {
    return yield* new AuditError({ message: 'The configured judge must have a price' });
  }

  const price = model.price;
  const client = yield* ModelClient;
  const budget = firstTaskConfig.budget.maxVariantCost;
  const maxOutputTokens = firstTaskConfig.judge.maxOutputTokens;

  let spent = 0;
  let reserved = 0;

  const summaries = yield* Effect.forEach(
    entries,
    ({ id, bundle, view }) =>
      Effect.gen(function* () {
        const use: TokenUsage[] = [];
        const metered: ModelClientShape = {
          open: params =>
            client.open(params).pipe(
              Effect.map(conversation => ({
                ...conversation,
                user: text =>
                  Effect.gen(function* () {
                    const bytes = encoder.encode(
                      JSON.stringify({ text, system: params.system, tools: params.tools })
                    ).byteLength;
                    const estimate =
                      ((bytes + 4096) * price.input + params.maxOutputTokens * price.output) /
                      1_000_000;

                    if (spent + reserved + estimate > budget) {
                      return yield* new ModelError({
                        model: model.label,
                        kind: 'provider-error',
                        status: null,
                        message: `Would exceed the USD ${budget} audit budget`,
                      });
                    }

                    reserved += estimate;
                    const turn = yield* conversation.user(text).pipe(
                      Effect.ensuring(
                        Effect.sync(() => {
                          reserved -= estimate;
                        })
                      )
                    );

                    use.push(turn.usage);
                    spent += costOf(turn.usage, model).amount ?? 0;
                    return turn;
                  }),
              }))
            ),
        };
        const baselineJudge = makeModelJudge(metered, { model, maxOutputTokens });
        const baseline = migrationDecision.grade(bundle.trace).pipe(
          Effect.provideService(Judge, baselineJudge),
          Effect.map(verdict => ({
            status: baselineStatus(verdict),
            turns: verdict.turns,
          }))
        );
        const audit = Effect.gen(function* () {
          const conversation = yield* metered.open({
            model,
            system: auditInstructions,
            tools: [auditTool],
            maxOutputTokens: firstTaskConfig.budget.maxOutputTokensPerCall,
            toolChoice: { tool: auditTool.name },
          });
          const turn = yield* conversation.user(JSON.stringify(view));
          const [call] = turn.toolCalls;

          if (turn.toolCalls.length !== 1 || call?.name !== auditTool.name) {
            return yield* new AuditError({
              message: 'Judge did not submit one trace audit verdict',
            });
          }

          const verdict = yield* decodeVerdict(call.arguments);

          return verifyAuditVerdict(view, verdict);
        });
        const attempts = yield* Effect.forEach([1, 2], () =>
          Effect.gen(function* () {
            return {
              baseline: yield* asAttempt(baseline, use),
              audit: yield* asAttempt(audit, use),
            };
          })
        );

        yield* Effect.sync(() => console.log(`${id} scored twice`));
        return { id, attempts };
      }),
    { concurrency: firstTaskConfig.budget.concurrency }
  );
  const results = summaries.map(({ id, attempts }) => ({
    ...planned.find(row => row.id === id),
    id,
    attempts,
  }));

  yield* fs.writeFileString(
    join(output, 'results.json'),
    toJsonText({ model: model.catalogId, results })
  );
  yield* report();
});

if (import.meta.main) {
  const modelLayer = makeModelClient({ retries: 0 }).pipe(
    Layer.provide(EndpointsLive),
    Layer.provide(FetchHttpClient.layer)
  );

  await Effect.runPromise(run.pipe(Effect.provide(Layer.merge(BunServices.layer, modelLayer))));
}
