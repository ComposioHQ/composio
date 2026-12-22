import { describe, expect, it } from 'bun:test';
import { Effect, FileSystem, Path } from 'effect';
import {
  canonicalJson,
  compareToolRecord,
  evaluateTsRecord,
  runParityCheck,
  summarizeParity,
} from '../scripts/check-schema-catalog-parity';
import { runPromise } from '../scripts/lib/runtime';

describe('check-schema-catalog-parity', () => {
  it('serializes JSON with recursively sorted keys', () => {
    expect(canonicalJson({ b: 1, a: { d: 2, c: 3 } })).toBe('{"a":{"c":3,"d":2},"b":1}');
  });

  it('categorizes policy and strict drift accurately', () => {
    const base = evaluateTsRecord('TOOL_A', {
      type: 'object',
      properties: { name: { type: 'string' } },
    });
    const drifted = {
      ...base,
      strict: {
        ...base.strict,
        plan: { placeholders: { '#': ['other'] }, owners: {} },
      },
    };
    const mismatch = compareToolRecord(base, drifted);

    expect(mismatch).toEqual({ slug: 'TOOL_A', categories: ['strict.plan'] });
    expect(summarizeParity(2, mismatch ? [mismatch] : [], 5)).toEqual({
      total: 2,
      matched: 1,
      mismatched: 1,
      counts: {
        policy: 0,
        'strict.schema': 0,
        'strict.unsupported': 0,
        'strict.changes': 0,
        'strict.plan': 1,
        'strict.error': 0,
      },
      samples: {
        policy: [],
        'strict.schema': [],
        'strict.unsupported': [],
        'strict.changes': [],
        'strict.plan': ['TOOL_A'],
        'strict.error': [],
      },
    });
  });

  it('confirms byte-for-byte TS and Python parity over a synthetic catalog', async () => {
    const rows = [
      {
        slug: 'SIMPLE_OPTIONAL',
        input_parameters: {
          type: 'object',
          properties: {
            required_id: { type: 'string' },
            optional_note: { type: 'string' },
          },
          required: ['required_id'],
        },
      },
      {
        slug: 'SINGLE_OBJECT_UNION',
        input_parameters: {
          type: 'object',
          properties: {
            payload: {
              anyOf: [
                { type: 'object', properties: { x: { type: 'string' } } },
                { type: 'string' },
              ],
            },
          },
          required: ['payload'],
        },
      },
      {
        slug: 'AMBIGUOUS_MULTI_OBJECT_UNION',
        input_parameters: {
          type: 'object',
          properties: {
            payload: {
              anyOf: [
                { type: 'object', properties: { a: { type: 'string' } } },
                { type: 'object', properties: { b: { type: 'number' } } },
              ],
            },
          },
          required: ['payload'],
        },
      },
    ];
    const summary = await runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const pathService = yield* Path.Path;
          const dir = yield* fs.makeTempDirectoryScoped();
          const catalog = pathService.join(dir, 'tools.jsonl');

          yield* fs.writeFileString(
            catalog,
            rows.map(row => JSON.stringify(row)).join('\n') + '\n'
          );

          return yield* runParityCheck({
            catalog,
            offset: 0,
            limit: 0,
            maxSamples: 5,
            pythonBin: 'uv',
            reportOnly: true,
          });
        })
      )
    );

    expect(summary.total).toBe(3);
    expect(summary.counts['strict.schema']).toBe(0);
    expect(summary.counts['strict.unsupported']).toBe(0);
    expect(summary.counts['strict.changes']).toBe(0);
    expect(summary.counts['strict.plan']).toBe(0);
    expect(summary.counts['strict.error']).toBe(0);
  });
});
