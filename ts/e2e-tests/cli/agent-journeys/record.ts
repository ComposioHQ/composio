/**
 * Records one journey with a real model.
 *
 *   ANTHROPIC_API_KEY=… bun run record.ts --set <name> --journey <id> --provider anthropic --model <model>
 *   OPENAI_API_KEY=…    bun run record.ts --set <name> --journey <id> --provider openai    --model <model>
 *
 * aimock sits between the agent loop and the provider, forwards each request,
 * and records the answer. The run is judged by the journey's own checks: a run
 * that reached the goal becomes `fixtures/<journey>.<provider>.<model>.json`;
 * a run that did not leaves the fixtures alone. Either way the transcript is
 * kept in `transcripts/<set>/`, where a set names what was being measured.
 *
 * One command records one journey with one model, once. There are no retries.
 */

import * as BunFileSystem from '@effect/platform-bun/BunFileSystem';
import * as BunPath from '@effect/platform-bun/BunPath';
import { Effect, FileSystem, Layer } from 'effect';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { startRecording, type RecordingSummary } from '../../first-task/src/llm/aimock';
import { adapterFor } from './src/adapters';
import { fixturePath, HAND_AUTHORED, type Provider } from './src/fixtures';
import { journeyById, JOURNEYS, type Journey } from './src/journeys';
import { runJourney } from './src/run-journey';
import { buildSkill } from './src/skill';

const UPSTREAMS: Record<Provider, { url: string; keyVariable: string }> = {
  anthropic: { url: 'https://api.anthropic.com', keyVariable: 'ANTHROPIC_API_KEY' },
  openai: { url: 'https://api.openai.com', keyVariable: 'OPENAI_API_KEY' },
};

const platform = Layer.mergeAll(BunFileSystem.layer, BunPath.layer);

const usage = () =>
  [
    'Usage: bun run record.ts --set <name> --journey <id> --provider <anthropic|openai> --model <model>',
    `Journeys: ${JOURNEYS.map(journey => journey.id).join(', ')}`,
  ].join('\n');

export interface RecordJourneyOptions {
  readonly journey: Journey;
  readonly provider: Provider;
  readonly model: string;
  readonly set: string;
  /** The real key, held only by the recorder. The journey still sends its placeholder. */
  readonly apiKey?: string;
  /** A loopback stand-in for the provider, for a rehearsal or a keyless integration test. */
  readonly upstream?: string;
  /** Test overrides; production recordings keep the established fixture and transcript paths. */
  readonly fixtureTarget?: string;
  readonly transcriptDirectory?: string;
}

export interface JourneyRecording {
  readonly reachedGoal: boolean;
  readonly summary: RecordingSummary;
  readonly fixture: string | null;
  readonly transcriptPath: string;
}

/** Record once, retain its transcript, and promote only a clean recording that reached the goal. */
export const recordJourney = (options: RecordJourneyOptions): Promise<JourneyRecording> =>
  Effect.runPromise(
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const { journey, provider, model } = options;
      const outDirectory =
        options.transcriptDirectory ?? join(import.meta.dir, 'transcripts', options.set);
      mkdirSync(outDirectory, { recursive: true });

      const git = (...args: string[]): string =>
        execFileSync('git', args, { cwd: import.meta.dir, encoding: 'utf8' }).trim();
      const CLI_PACKAGE = ':/ts/packages/cli';
      /** What the run measured: the checkout, and the skill text the model was given. */
      const provenance = {
        recordedOn: new Date().toISOString().slice(0, 10),
        revision: git('rev-parse', '--short', 'HEAD'),
        // Uncommitted changes to the CLI or the skill mean the revision alone does not name what ran.
        cliPackageModified: git('status', '--porcelain', '--', CLI_PACKAGE) !== '',
        // The system prompt and the reference files the model can open.
        skillSha256: createHash('sha256').update(JSON.stringify(buildSkill())).digest('hex'),
      };

      const fixturesDir = yield* fs.makeTempDirectoryScoped({
        prefix: 'agent-journeys-recording-',
      });
      const recorder = yield* startRecording({
        fixturesDir,
        providerKeys: options.apiKey === undefined ? {} : { [provider]: options.apiKey },
        ...(options.upstream === undefined ? {} : { upstreams: { [provider]: options.upstream } }),
      });
      const run = yield* Effect.tryPromise({
        try: () => runJourney(journey, adapterFor(provider, model, recorder.url)),
        catch: cause => new Error(`Journey ${journey.id} failed during recording`, { cause }),
      });
      yield* Effect.addFinalizer(() => Effect.promise(() => run.rig.stop()));

      const summary = yield* recorder.finish;
      const checks = journey.checks(run);
      const reachedGoal = checks.every(check => check.ok);
      // Reported, never a failure: what the model tried on the way.
      const detours = journey.detours?.(run) ?? [];
      const fixtureFile = yield* fs.readFileString(summary.file);
      const transcriptFile = JSON.stringify(
        {
          journey: journey.id,
          provider,
          model,
          ...provenance,
          prompt: journey.prompt,
          reachedGoal,
          stop: run.transcript.stop,
          modelTurns: run.transcript.modelTurns,
          checks,
          detours,
          commands: run.transcript.commands.map(({ command, exitCode: code, stdout, stderr }) => ({
            command,
            exitCode: code,
            stdout,
            stderr,
          })),
          messages: run.transcript.messages,
          replies: run.transcript.replies,
        },
        null,
        2
      );

      // Keep the journey guard in front of both persistent outputs as well as the recorder's
      // own scan: nothing that could carry a credential is kept, whatever was captured.
      const leaks = [fixtureFile, transcriptFile].flatMap(text => [
        ...(options.apiKey && text.includes(options.apiKey) ? ['the API key'] : []),
        // A provider key by its prefix, or a credential header recorded as a JSON key.
        ...(/sk-ant-|sk-proj-|"(?:x-api-key|authorization)"\s*:/i.test(text)
          ? ['a credential marker']
          : []),
      ]);
      if (leaks.length > 0) {
        throw new Error(
          `Refusing to write: the recording contains ${[...new Set(leaks)].join(' and ')}.`
        );
      }

      const stem = `${journey.id}.${provider}.${model}`;
      const transcriptPath = join(outDirectory, `${stem}.json`);
      writeFileSync(transcriptPath, `${transcriptFile}\n`);

      console.log(`journey   ${journey.id}`);
      console.log(`model     ${provider} ${model}`);
      console.log(
        `stop      ${JSON.stringify(run.transcript.stop)} after ${run.transcript.modelTurns} model turn(s)`
      );
      for (const command of run.transcript.commands) {
        console.log(`  [${command.exitCode}] ${command.command}`);
      }
      for (const check of checks) {
        console.log(
          `  ${check.ok ? 'ok  ' : 'FAIL'} ${check.name}${check.ok ? '' : ` (saw ${check.seen ?? 'nothing'})`}`
        );
      }
      for (const detour of detours.filter(taken => !taken.ok)) {
        console.log(`  detour ${detour.name} (saw ${detour.seen ?? 'it'})`);
      }
      console.log(`transcript ${transcriptPath}`);

      if (summary.upstreamErrors.length > 0) {
        throw new Error(
          `Refusing to promote: ${summary.upstreamErrors.length} upstream model failure(s): ${summary.upstreamErrors
            .map(error => `${error.provider} ${error.status ?? '?'} ${error.message}`)
            .join('; ')}`
        );
      }

      let fixture: string | null = null;
      if (reachedGoal) {
        fixture = options.fixtureTarget ?? fixturePath(journey.id, provider, model);
        copyFileSync(summary.file, fixture);
        console.log(`fixture    ${fixture} (${summary.turns.length} turn(s))`);
      } else {
        console.log('fixture    not written: the run did not reach the goal');
      }
      return { reachedGoal, summary, fixture, transcriptPath };
    }).pipe(Effect.scoped, Effect.provide(platform))
  );

const main = async (): Promise<number> => {
  const { values } = parseArgs({
    options: {
      journey: { type: 'string' },
      provider: { type: 'string' },
      model: { type: 'string' },
      set: { type: 'string' },
      // For rehearsing the recorder against a local stand-in for the provider.
      upstream: { type: 'string' },
    },
  });

  const provider = z.enum(['anthropic', 'openai']).safeParse(values.provider);
  const set = z
    .string()
    .regex(/^[a-z0-9][a-z0-9-]*$/)
    .safeParse(values.set);
  if (
    !set.success ||
    !values.journey ||
    !provider.success ||
    !values.model ||
    values.model === HAND_AUTHORED
  ) {
    console.error(usage());
    return 2;
  }
  const journey = journeyById(values.journey);
  const model = values.model;
  const upstream = UPSTREAMS[provider.data];
  const apiKey = process.env[upstream.keyVariable];
  if (!apiKey && !values.upstream) {
    console.error(`${upstream.keyVariable} is not set; nothing was sent.`);
    return 2;
  }

  const result = await recordJourney({
    journey,
    provider: provider.data,
    model,
    set: set.data,
    ...(apiKey === undefined ? {} : { apiKey }),
    ...(values.upstream === undefined ? {} : { upstream: values.upstream }),
  });
  return result.reachedGoal ? 0 : 1;
};

if (import.meta.main) {
  process.exit(await main());
}
