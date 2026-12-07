import { expect, test } from 'bun:test';
import * as BunServices from '@effect/platform-bun/BunServices';
import { Effect, Schema } from 'effect';
import { ExamplesLive, examplesCheck, examplesRun } from '../src/cli';

const checkInventory = process.env.EXAMPLES_CHECK_INVENTORY === '1';
const runPublished = process.env.EXAMPLES_RUN_PUBLISHED === '1';
const manifestArgs = process.env.EXAMPLES_MANIFEST_ARGS;
const smokeProvider = process.env.EXAMPLES_SMOKE_PROVIDER;
const decodeArgs = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Array(Schema.String)));

test.skipIf(!checkInventory)(
  'published examples match their inventory lock',
  async () => {
    const code = await Effect.runPromise(
      examplesCheck(false).pipe(Effect.provide(ExamplesLive), Effect.provide(BunServices.layer))
    );
    expect(code).toBe(0);
  },
  { timeout: 60_000 }
);

test.skipIf(!runPublished)(
  'the published and checkout examples pass their runtime checks',
  async () => {
    const maxCost = process.env.EXAMPLES_MAX_COST;
    const code = await Effect.runPromise(
      examplesRun(undefined, {
        ...(maxCost
          ? { maxCostUsd: Schema.decodeUnknownSync(Schema.FiniteFromString)(maxCost) }
          : {}),
        staticReportOnly: true,
      }).pipe(Effect.provide(ExamplesLive), Effect.provide(BunServices.layer))
    );
    expect(code).toBe(0);
  },
  { timeout: 180 * 60 * 1000 }
);

test.skipIf(manifestArgs === undefined)(
  'the examples manifest harness passes',
  async () => {
    const child = Bun.spawn(['node', '../../../harness/run.mjs', ...decodeArgs(manifestArgs)], {
      stdout: 'inherit',
      stderr: 'inherit',
    });
    expect(await child.exited).toBe(0);
  },
  { timeout: 180 * 60 * 1000 }
);

for (const provider of ['openai', 'mastra']) {
  test.skipIf(smokeProvider !== provider)(
    `${provider} wraps direct and session tools on staging`,
    async () => {
      expect(process.env.COMPOSIO_API_KEY).toBeTruthy();
      const child = Bun.spawn(
        ['pnpm', '--filter', `${provider}-example`, '--fail-if-no-match', 'run', 'smoke'],
        {
          stdout: 'inherit',
          stderr: 'inherit',
        }
      );
      expect(await child.exited).toBe(0);
    },
    { timeout: 10 * 60 * 1000 }
  );
}
