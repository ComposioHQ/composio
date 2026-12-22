import { Console, Effect, FileSystem, Path, Schema } from 'effect';
import { Command, Flag } from 'effect/cli';
import { toStrictJsonSchema } from '../ts/packages/core/src/utils/jsonSchema';
import { prepareJsonSchemaObjectPolicy } from '../ts/packages/json-schema-to-zod/src/schema-policy';
import { run } from './lib/command';
import { ScriptError } from './lib/errors';
import { runCommand } from './lib/runtime';

export interface PolicyOutcome {
  readonly ok: boolean;
  readonly schema?: unknown;
  readonly code?: string | null;
  readonly error?: string;
}

export interface StrictOutcome {
  readonly ok: boolean;
  readonly schema?: unknown;
  readonly unsupported?: ReadonlyArray<readonly [string, string]>;
  readonly changes?: ReadonlyArray<readonly [string, string]>;
  readonly plan?: {
    readonly placeholders: Readonly<Record<string, ReadonlyArray<string>>>;
    readonly owners: Readonly<Record<string, Readonly<Record<string, number>>>>;
  };
  readonly code?: string | null;
  readonly error?: string;
}

export interface ParityRecord {
  readonly slug: string;
  readonly policy: PolicyOutcome;
  readonly strict: StrictOutcome;
}

export type DriftCategory =
  | 'policy'
  | 'strict.schema'
  | 'strict.unsupported'
  | 'strict.changes'
  | 'strict.plan'
  | 'strict.error';

export interface ParityMismatch {
  readonly slug: string;
  readonly categories: ReadonlyArray<DriftCategory>;
}

export interface ParitySummary {
  readonly total: number;
  readonly matched: number;
  readonly mismatched: number;
  readonly counts: Readonly<Record<DriftCategory, number>>;
  readonly samples: Readonly<Record<DriftCategory, ReadonlyArray<string>>>;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Serializes any JSON value with recursively sorted object keys for byte-for-byte comparison. */
export const canonicalJson = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;

  if (!isRecord(value)) return JSON.stringify(value);

  const entries = Object.keys(value)
    .sort()
    .flatMap(key => {
      const child = value[key];

      return child === undefined ? [] : [`${JSON.stringify(key)}:${canonicalJson(child)}`];
    });

  return `{${entries.join(',')}}`;
};

const readErrorCode = (error: unknown): string | null => {
  if (isRecord(error) && typeof error.code === 'string') return error.code;

  return null;
};

const readErrorName = (error: unknown): string => {
  if (error instanceof Error) return error.name;

  return 'Error';
};

export const evaluateTsRecord = (slug: string, schema: unknown): ParityRecord => {
  let policy: PolicyOutcome;

  try {
    policy = { ok: true, schema: prepareJsonSchemaObjectPolicy(schema) };
  } catch (error) {
    policy = { ok: false, code: readErrorCode(error), error: readErrorName(error) };
  }

  let strict: StrictOutcome;

  try {
    const result = toStrictJsonSchema(schema);
    const owners: Record<string, Record<string, number>> = {};

    for (const [pointer, entry] of Object.entries(result.plan.owners)) {
      const normalized: Record<string, number> = {};

      if (entry.object !== undefined) normalized.object = entry.object;

      if (entry.array !== undefined) normalized.array = entry.array;

      owners[pointer] = normalized;
    }

    strict = {
      ok: true,
      schema: result.schema,
      unsupported: result.unsupported.map(item => [item.path, item.keyword]),
      changes: result.changes.map(item => [item.path, item.reason]),
      plan: {
        placeholders: result.plan.placeholders,
        owners,
      },
    };
  } catch (error) {
    strict = { ok: false, code: readErrorCode(error), error: readErrorName(error) };
  }

  return { slug, policy, strict };
};

export const compareToolRecord = (
  tsRecord: ParityRecord,
  pyRecord: ParityRecord
): ParityMismatch | null => {
  const categories: DriftCategory[] = [];

  if (tsRecord.policy.ok !== pyRecord.policy.ok) {
    categories.push('policy');
  } else if (tsRecord.policy.ok) {
    if (canonicalJson(tsRecord.policy.schema) !== canonicalJson(pyRecord.policy.schema)) {
      categories.push('policy');
    }
  } else if ((tsRecord.policy.code ?? null) !== (pyRecord.policy.code ?? null)) {
    categories.push('policy');
  }

  if (tsRecord.strict.ok !== pyRecord.strict.ok) {
    categories.push('strict.error');
  } else if (tsRecord.strict.ok) {
    if (canonicalJson(tsRecord.strict.unsupported) !== canonicalJson(pyRecord.strict.unsupported)) {
      categories.push('strict.unsupported');
    }

    if (canonicalJson(tsRecord.strict.changes) !== canonicalJson(pyRecord.strict.changes)) {
      categories.push('strict.changes');
    }

    if (canonicalJson(tsRecord.strict.plan) !== canonicalJson(pyRecord.strict.plan)) {
      categories.push('strict.plan');
    }

    if (canonicalJson(tsRecord.strict.schema) !== canonicalJson(pyRecord.strict.schema)) {
      categories.push('strict.schema');
    }
  } else if ((tsRecord.strict.code ?? null) !== (pyRecord.strict.code ?? null)) {
    categories.push('strict.error');
  }

  return categories.length > 0 ? { slug: tsRecord.slug, categories } : null;
};

export const summarizeParity = (
  total: number,
  mismatches: ReadonlyArray<ParityMismatch>,
  maxSamples: number
): ParitySummary => {
  const counts: Record<DriftCategory, number> = {
    policy: 0,
    'strict.schema': 0,
    'strict.unsupported': 0,
    'strict.changes': 0,
    'strict.plan': 0,
    'strict.error': 0,
  };
  const samples: Record<DriftCategory, string[]> = {
    policy: [],
    'strict.schema': [],
    'strict.unsupported': [],
    'strict.changes': [],
    'strict.plan': [],
    'strict.error': [],
  };

  for (const mismatch of mismatches) {
    for (const category of mismatch.categories) {
      counts[category] += 1;

      if (samples[category].length < maxSamples) samples[category].push(mismatch.slug);
    }
  }

  return {
    total,
    matched: total - mismatches.length,
    mismatched: mismatches.length,
    counts,
    samples,
  };
};

const PolicyOutcomeSchema = Schema.Struct({
  ok: Schema.Boolean,
  schema: Schema.optional(Schema.Unknown),
  code: Schema.optional(Schema.NullOr(Schema.String)),
  error: Schema.optional(Schema.String),
});

const StrictPlanSchema = Schema.Struct({
  placeholders: Schema.Record(Schema.String, Schema.Array(Schema.String)),
  owners: Schema.Record(Schema.String, Schema.Record(Schema.String, Schema.Number)),
});

const StrictOutcomeSchema = Schema.Struct({
  ok: Schema.Boolean,
  schema: Schema.optional(Schema.Unknown),
  unsupported: Schema.optional(Schema.Array(Schema.Tuple([Schema.String, Schema.String]))),
  changes: Schema.optional(Schema.Array(Schema.Tuple([Schema.String, Schema.String]))),
  plan: Schema.optional(StrictPlanSchema),
  code: Schema.optional(Schema.NullOr(Schema.String)),
  error: Schema.optional(Schema.String),
});

const ParityRecordSchema = Schema.Struct({
  slug: Schema.String,
  policy: PolicyOutcomeSchema,
  strict: StrictOutcomeSchema,
});

const decodeParityRecord = Schema.decodeUnknownSync(ParityRecordSchema);

const parsePythonRecord = (line: string): ParityRecord => {
  try {
    return decodeParityRecord(JSON.parse(line));
  } catch {
    throw new ScriptError({ message: `Malformed Python parity line: ${line.slice(0, 120)}` });
  }
};

const readCatalogText = (catalogPath: string) =>
  Effect.gen(function* () {
    if (catalogPath.endsWith('.gz')) {
      return yield* run('gzip', ['-dc', catalogPath]);
    }

    const fs = yield* FileSystem.FileSystem;

    return yield* fs.readFileString(catalogPath);
  });

export const runParityCheck = Effect.fnUntraced(function* (options: {
  readonly catalog: string;
  readonly offset: number;
  readonly limit: number;
  readonly maxSamples: number;
  readonly pythonBin: string;
  readonly reportOnly: boolean;
}) {
  const pathService = yield* Path.Path;
  const repoRoot = pathService.resolve(import.meta.dir, '..');
  const pythonScript = pathService.join(repoRoot, 'python/scripts/check_schema_catalog_parity.py');
  const pythonCwd = pathService.join(repoRoot, 'python');
  const catalogPath = pathService.resolve(options.catalog);
  const pythonArgs = [
    pythonScript,
    '--catalog',
    catalogPath,
    '--offset',
    String(options.offset),
    '--limit',
    String(options.limit),
  ];
  const [catalogText, pythonOutput] = yield* Effect.all(
    [
      readCatalogText(catalogPath),
      options.pythonBin === 'uv'
        ? run('uv', ['run', '--python', '3.12', 'python', ...pythonArgs], { cwd: pythonCwd })
        : run(options.pythonBin, pythonArgs, { cwd: pythonCwd }),
    ],
    { concurrency: 2 }
  );
  const pyRecords = new Map<string, ParityRecord>();

  for (const rawLine of pythonOutput.split('\n')) {
    const line = rawLine.trim();

    if (!line) continue;

    const record = parsePythonRecord(line);

    pyRecords.set(record.slug, record);
  }

  const seen = new Set<string>();
  const mismatches: ParityMismatch[] = [];

  let index = 0;
  let checked = 0;

  for (const rawLine of catalogText.split('\n')) {
    const line = rawLine.trim();

    if (!line) continue;

    const row: unknown = JSON.parse(line);

    if (!isRecord(row)) continue;

    const slug = typeof row.slug === 'string' ? row.slug : `row-${index}`;

    if (seen.has(slug)) continue;

    seen.add(slug);

    if (index < options.offset) {
      index += 1;
      continue;
    }

    index += 1;

    const pyRecord = pyRecords.get(slug);

    if (!pyRecord) {
      return yield* new ScriptError({ message: `Missing Python record for tool "${slug}"` });
    }

    const tsRecord = evaluateTsRecord(slug, row.input_parameters);
    const mismatch = compareToolRecord(tsRecord, pyRecord);

    if (mismatch) mismatches.push(mismatch);

    checked += 1;

    if (options.limit > 0 && checked >= options.limit) break;
  }

  const summary = summarizeParity(checked, mismatches, options.maxSamples);

  yield* Console.log(JSON.stringify(summary, null, 2));

  if (!options.reportOnly && summary.mismatched > 0) {
    return yield* new ScriptError({
      message: `Schema catalog parity drift found in ${summary.mismatched} of ${summary.total} tools.`,
    });
  }

  return summary;
});

const command = Command.make(
  'check-schema-catalog-parity',
  {
    catalog: Flag.String('catalog').pipe(
      Flag.withDescription('Path to a tools.jsonl or tools.jsonl.gz catalog snapshot.')
    ),
    offset: Flag.Int('offset').pipe(
      Flag.withDescription('Number of unique tools to skip.'),
      Flag.withDefault(0)
    ),
    limit: Flag.Int('limit').pipe(
      Flag.withDescription('Maximum unique tools to compare (0 = all).'),
      Flag.withDefault(0)
    ),
    maxSamples: Flag.Int('max-samples').pipe(
      Flag.withDescription('Maximum sample tool slugs to print per drift category.'),
      Flag.withDefault(10)
    ),
    pythonBin: Flag.String('python').pipe(
      Flag.withDescription('Python binary path or "uv" to run through uv.'),
      Flag.withDefault('uv')
    ),
    reportOnly: Flag.Boolean('report-only').pipe(
      Flag.withDescription('Print the JSON summary and exit 0 even when drift is found.'),
      Flag.withDefault(false)
    ),
  },
  options => runParityCheck(options)
).pipe(
  Command.withDescription(
    'Compare TypeScript and Python JSON Schema policy and strict projections over a tool catalog.'
  )
);

if (import.meta.main) runCommand(command);
