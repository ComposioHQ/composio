/**
 * Record seeded strict-mode round trips for the cross-SDK fuzz check.
 *
 *   bun ts/packages/core/scripts/strict-fuzz-records.ts --seed 1 --count 2000 --out records.jsonl
 *
 * Each line holds a generated tool schema, arguments a model may send for its
 * strict declaration, and what this SDK makes of them.
 * `python/scripts/check_strict_fuzz_records.py` replays every line through the
 * Python SDK. A seed draws the same cases in the same order whatever the count,
 * so a record replays from its seed and any count above its index.
 */
import { Console, Effect, FileSystem } from 'effect';
import { Command, Flag } from 'effect/cli';
import Ajv2020 from 'ajv/dist/2020';
import fc from 'fast-check';
import type { JsonSchema } from '@composio/json-schema-to-zod';
import { createJsonSchemaValidator } from '@composio/json-schema-to-zod/validation';
import { ensure, fail } from '../../../../scripts/lib/errors';
import { runCommand } from '../../../../scripts/lib/runtime';
import { omitNullToolArguments, toStrictJsonSchema } from '../src/utils/jsonSchema';
import { strictCalls } from '../test/fixtures/json-schema-conversion/strict-arbitraries';

/** One generated case and what the TypeScript SDK makes of it. */
export interface StrictFuzzRecord {
  readonly seed: number;
  readonly index: number;
  readonly source: Record<string, unknown>;
  readonly arguments: Record<string, unknown>;
  readonly strict: Record<string, unknown>;
  readonly restored: Record<string, unknown>;
  /** Whether the validator the providers run before execution accepts `restored`. */
  readonly accepted: boolean;
}

/**
 * The first `count` cases `seed` draws. Each comes with what strict mode
 * could not express and whether its arguments are a strict output at all.
 */
export const strictFuzzCases = (seed: number, count: number) => {
  const ajv = new Ajv2020({ strict: false });

  return fc
    .sample(strictCalls, { seed, numRuns: count })
    .map(({ source, arguments: sent }, index) => {
      const result = toStrictJsonSchema(source);
      const sendable = ajv.validate(result.schema, sent);
      const restored = omitNullToolArguments(sent, result.source);
      // SAFETY: `strictCalls` builds JSON Schema objects.
      const accepted = createJsonSchemaValidator(source as JsonSchema)(restored).valid;
      const record: StrictFuzzRecord = {
        seed,
        index,
        source,
        arguments: sent,
        strict: result.schema,
        restored,
        accepted,
      };

      return { record, unsupported: result.unsupported, sendable };
    });
};

const main = Effect.fnUntraced(function* (seed: number, count: number, out: string) {
  yield* ensure(count > 0, '--count must be at least 1');

  const cases = strictFuzzCases(seed, count);
  const unexpressed = cases.find(({ unsupported }) => unsupported.length > 0);

  if (unexpressed !== undefined) {
    return yield* fail(
      `The generator drew a schema strict mode cannot express: ${JSON.stringify({ ...unexpressed.record, unsupported: unexpressed.unsupported })}`
    );
  }

  const unsendable = cases.find(({ sendable }) => !sendable);

  if (unsendable !== undefined) {
    return yield* fail(
      `The generator drew arguments their strict schema rejects: ${JSON.stringify(unsendable.record)}`
    );
  }

  const fs = yield* FileSystem.FileSystem;
  const rejected = cases.filter(({ record }) => !record.accepted).length;

  yield* fs.writeFileString(out, cases.map(({ record }) => `${JSON.stringify(record)}\n`).join(''));
  yield* Console.log(
    `recorded ${count} strict calls drawn with seed ${seed} in ${out}; TypeScript rejects ${rejected} restored`
  );
});

const command = Command.make(
  'strict-fuzz-records',
  {
    seed: Flag.Int('seed').pipe(
      Flag.withDescription('The fast-check seed. The same seed draws the same cases.')
    ),
    count: Flag.Int('count').pipe(Flag.withDescription('How many cases to draw.')),
    out: Flag.String('out').pipe(Flag.withDescription('Where to write the JSON Lines records.')),
  },
  ({ seed, count, out }) => main(seed, count, out)
).pipe(
  Command.withDescription(
    'Record seeded strict-mode tool calls and what the TypeScript SDK makes of them.'
  )
);

if (import.meta.main) runCommand(command);
