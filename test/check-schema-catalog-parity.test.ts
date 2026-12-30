import { describe, expect, it, setDefaultTimeout } from 'bun:test';
import { Effect, FileSystem, Path, Stream } from 'effect';
import {
  canonicalJson,
  compareToolRecord,
  evaluateTsRecord,
  runParityCheck,
  splitBoundedLines,
  summarizeParity,
} from '../scripts/check-schema-catalog-parity';
import { spawn } from '../scripts/lib/command';
import { runPromise } from '../scripts/lib/runtime';

const checkCatalog = (
  lines: ReadonlyArray<string>,
  options: { readonly offset?: number; readonly limit?: number; readonly gzip?: boolean } = {}
) =>
  runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const pathService = yield* Path.Path;
        const dir = yield* fs.makeTempDirectoryScoped();
        const catalog = pathService.join(dir, 'tools.jsonl');

        yield* fs.writeFileString(catalog, lines.join('\n') + '\n');

        if (options.gzip) yield* spawn('gzip', [catalog]);

        return yield* runParityCheck({
          catalog: options.gzip ? `${catalog}.gz` : catalog,
          offset: options.offset ?? 0,
          limit: options.limit ?? 0,
          maxSamples: 5,
          pythonBin: 'uv',
          reportOnly: true,
        });
      })
    )
  );

const toolLine = (slug: unknown) =>
  JSON.stringify({ slug, input_parameters: { type: 'object', properties: {} } });

// Most cases start the Python SDK through uv, which can take seconds on a cold cache.
setDefaultTimeout(60_000);

describe.concurrent('check-schema-catalog-parity', () => {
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
    const objectA = { type: 'object', properties: { a: { type: 'string' } } };
    const objectB = { type: 'object', properties: { b: { type: 'number' } } };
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
            payload: { anyOf: [objectA, objectB] },
          },
          required: ['payload'],
        },
      },
      {
        slug: 'NULLABLE_OBJECT_UNION',
        input_parameters: { anyOf: [{ ...objectA, nullable: true }, objectB] },
      },
      {
        slug: 'DRAFT_7_IGNORED_NULLABLE_SIBLING',
        input_parameters: {
          $schema: 'http://json-schema.org/draft-07/schema#',
          anyOf: [{ $ref: '#/definitions/A', nullable: true }, objectB],
          definitions: { A: objectA },
        },
      },
      {
        slug: 'UNUSED_SELF_REFERENCING_UNION',
        input_parameters: {
          anyOf: [objectA, objectB],
          $defs: { Loop: { anyOf: [{ $ref: '#/$defs/Loop' }, objectA] } },
        },
      },
    ];
    const summary = await checkCatalog(rows.map(row => JSON.stringify(row)));

    expect(summary).toMatchObject({ total: rows.length, matched: rows.length, mismatched: 0 });
  });

  it('skips rows that are not objects on both sides', async () => {
    const summary = await checkCatalog(['[1,2,3]', '"text"', 'null', '7', toolLine('TOOL_A')]);

    expect(summary).toMatchObject({ total: 1, matched: 1 });
  });

  it('names rows without a string slug by position on both sides', async () => {
    const summary = await checkCatalog([
      toolLine('TOOL_A'),
      toolLine(123),
      toolLine(null),
      toolLine(undefined),
    ]);

    expect(summary).toMatchObject({ total: 4, matched: 4 });
  });

  it('treats missing input_parameters as null on both sides', async () => {
    const summary = await checkCatalog([
      '{"slug":"MISSING"}',
      '{"slug":"N","input_parameters":null}',
    ]);

    expect(summary).toMatchObject({ total: 2, matched: 2 });
  });

  it('compares schemas that hold non-finite numbers', async () => {
    const summary = await checkCatalog([
      '{"slug":"HUGE","input_parameters":{"type":"object","properties":{"x":{"type":"number","minimum":-1e400,"maximum":1e400}},"required":["x"]}}',
    ]);

    expect(summary).toMatchObject({ total: 1, matched: 1 });
  });

  it('stops reading a compressed catalog once offset and limit are reached', async () => {
    const summary = await checkCatalog(
      [toolLine('A'), toolLine('A'), toolLine('B'), toolLine('C'), 'not json'],
      { offset: 1, limit: 2, gzip: true }
    );

    expect(summary).toMatchObject({ total: 2, matched: 2 });
  });

  it('rejects an unterminated line before buffering all of it', async () => {
    let chunksRead = 0;

    const endless = Stream.forever(Stream.make('aaaa')).pipe(
      Stream.tap(() => Effect.sync(() => (chunksRead += 1)))
    );
    const error = await runPromise(
      endless.pipe(splitBoundedLines(10), Stream.runDrain, Effect.flip)
    );

    expect(error.message).toBe('Catalog line exceeds 10 characters.');
    expect(chunksRead).toBe(3);
  });

  it('accepts lines up to the limit across chunks', async () => {
    const lines = await runPromise(
      Stream.make('aaaa', 'aaaa\nbb', 'bb\n').pipe(splitBoundedLines(8), Stream.runCollect)
    );

    expect(lines).toEqual(['aaaaaaaa', 'bbbb']);
  });

  it.each(['same path', 'symlink', 'hard link'])(
    'refuses to overwrite the catalog through --out: %s',
    async kind => {
      const { result, catalogAfter } = await runPromise(
        Effect.scoped(
          Effect.gen(function* () {
            const fs = yield* FileSystem.FileSystem;
            const pathService = yield* Path.Path;
            const python = pathService.resolve(import.meta.dir, '../python');
            const dir = yield* fs.makeTempDirectoryScoped();
            const catalog = pathService.join(dir, 'tools.jsonl');
            const link = pathService.join(dir, 'out.jsonl');

            yield* fs.writeFileString(catalog, toolLine('TOOL_A'));

            if (kind === 'symlink') yield* fs.symlink(catalog, link);

            if (kind === 'hard link') yield* fs.link(catalog, link);

            const out = kind === 'same path' ? catalog : link;
            const script = 'scripts/check_schema_catalog_parity.py';
            const args = ['run', '--python', '3.12', 'python', script];
            const result = yield* spawn('uv', [...args, '--catalog', catalog, '--out', out], {
              cwd: python,
            });

            return { result, catalogAfter: yield* fs.readFileString(catalog) };
          })
        )
      );

      expect(result.exitCode).toBe(2);
      expect(result.stderr).toContain('--out must not be the same file as --catalog');
      expect(catalogAfter).toBe(toolLine('TOOL_A'));
    }
  );

  it('rejects an overlong catalog line in the Python worker', async () => {
    const result = await runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const pathService = yield* Path.Path;
          const python = pathService.resolve(import.meta.dir, '../python');
          const dir = yield* fs.makeTempDirectoryScoped();
          const catalog = pathService.join(dir, 'tools.jsonl');

          yield* fs.writeFileString(catalog, `${'a'.repeat(20)}\n`);

          return yield* spawn(
            'uv',
            [
              'run',
              '--python',
              '3.12',
              'python',
              'scripts/check_schema_catalog_parity.py',
              '--catalog',
              catalog,
              '--max-line-chars',
              '10',
            ],
            { cwd: python }
          );
        })
      )
    );

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('Catalog line exceeds 10 characters.');
  });
});
