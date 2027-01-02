/**
 * Derive TypeScript and Python constant modules from contract.json.
 *
 *   bun test/fixtures/json-schema/generate-contract-constants.ts          # write
 *   bun test/fixtures/json-schema/generate-contract-constants.ts --check  # fail on drift
 */
import { Console, Effect, FileSystem, Option, Path, Schema } from 'effect';
import { Command, Flag } from 'effect/cli';
import { exitWithFailure } from '../../../scripts/lib/errors';
import { readJson } from '../../../scripts/lib/files';
import { hostPath } from '../../../scripts/lib/platform';
import { runCommand } from '../../../scripts/lib/runtime';

const directory = import.meta.dir;
const repository = hostPath.resolve(directory, '../../..');
export const contractPath = hostPath.join(directory, 'contract.json');

const Strings = Schema.Array(Schema.String);
const Dialect = Schema.Struct({ id: Schema.String, uris: Strings });

/** The parts of contract.json the constant modules carry. */
export const ContractDocument = Schema.Struct({
  contractVersion: Schema.Number,
  dialects: Schema.Struct({
    default: Schema.String,
    supported: Schema.Array(
      Schema.Struct({ id: Schema.String, uris: Strings, referenceSiblings: Schema.String })
    ),
    unversioned: Schema.Struct({ referenceSiblings: Schema.String }),
    rejected: Schema.Array(Dialect),
    rejectionError: Schema.String,
    rejectionMessageIncludes: Strings,
  }),
  keywords: Schema.Struct({
    schemaMap: Strings,
    schemaArray: Strings,
    schemaValue: Strings,
    schemaOrSchemaArray: Strings,
    schemaOrStringArrayMap: Strings,
    annotation: Strings,
    literalData: Strings,
    unsupported: Strings,
    valueShapes: Schema.Record(Schema.String, Strings),
    inactive: Schema.Record(Schema.String, Strings),
  }),
  formats: Schema.Struct({ asserted: Strings, assertedContentEncodings: Strings }),
  limits: Schema.Record(Schema.String, Schema.Number),
  categories: Schema.Record(Schema.String, Schema.String),
  scripts: Schema.Record(Schema.String, Schema.String),
  patterns: Schema.Record(Schema.String, Schema.Number),
  errors: Schema.Record(Schema.String, Schema.String),
});

export type Contract = typeof ContractDocument.Type;

export interface Target {
  readonly id: string;
  readonly language: 'typescript' | 'python';
  readonly file: string;
  readonly names?: ReadonlyArray<string>;
}

/**
 * Every generated module. The two `generated/` modules carry the whole
 * contract; each package module carries only the constants its production
 * code imports, so no package reaches into `test/` at runtime.
 */
export const targets: ReadonlyArray<Target> = [
  {
    id: 'typescript',
    language: 'typescript',
    file: hostPath.join(directory, 'generated', 'contract-constants.ts'),
  },
  {
    id: 'python',
    language: 'python',
    file: hostPath.join(directory, 'generated', 'contract_constants.py'),
  },
  {
    id: 'json-schema-to-zod',
    language: 'typescript',
    file: hostPath.join(repository, 'ts/packages/json-schema-to-zod/src/contract-constants.ts'),
    names: [
      'DEFAULT_DIALECT',
      'SUPPORTED_DIALECT_URIS',
      'DIALECT_REFERENCE_SIBLINGS',
      'SCHEMA_MAP_KEYWORDS',
      'SCHEMA_ARRAY_KEYWORDS',
      'SCHEMA_VALUE_KEYWORDS',
      'SCHEMA_OR_SCHEMA_ARRAY_KEYWORDS',
      'SCHEMA_OR_STRING_ARRAY_MAP_KEYWORDS',
      'LITERAL_DATA_KEYWORDS',
      'UNSUPPORTED_KEYWORDS',
      'KEYWORD_VALUE_SHAPES',
      'INACTIVE_KEYWORDS',
      'ASSERTED_FORMATS',
      'MAX_NODE_DEPTH',
      'MAX_DEREFERENCED_NODES',
      'CATEGORIES',
      'SCRIPTS',
      'MAX_DOCUMENT_PATTERN_LENGTH',
      'MAX_PATTERN_LENGTH',
      'FALLBACK_MAX_INPUT_LENGTH',
      'LARGE_QUANTIFIER_SPAN',
      'MAX_FALLBACK_DEGREE',
      'MAX_FALLBACK_CHOICES',
      'MAX_FALLBACK_REPEAT_COUNT',
    ],
  },
  {
    id: 'core',
    language: 'typescript',
    file: hostPath.join(repository, 'ts/packages/core/src/utils/jsonSchemaContract.ts'),
    names: [
      'MAX_REF_CHAIN_DEPTH',
      'MAX_NODE_DEPTH',
      'MAX_DEREFERENCED_NODES',
      'MAX_NULL_CHECK_DEPTH',
      'MAX_NULL_CHECK_NODES',
    ],
  },
  {
    id: 'composio-python',
    language: 'python',
    file: hostPath.join(repository, 'python/composio/utils/schema_contract_constants.py'),
    names: [
      'SUPPORTED_DIALECT_URIS',
      'DIALECT_REFERENCE_SIBLINGS',
      'SCHEMA_MAP_KEYWORDS',
      'SCHEMA_ARRAY_KEYWORDS',
      'SCHEMA_VALUE_KEYWORDS',
      'SCHEMA_OR_SCHEMA_ARRAY_KEYWORDS',
      'SCHEMA_OR_STRING_ARRAY_MAP_KEYWORDS',
      'ANNOTATION_KEYWORDS',
      'LITERAL_DATA_KEYWORDS',
      'UNSUPPORTED_KEYWORDS',
      'KEYWORD_VALUE_SHAPES',
      'INACTIVE_KEYWORDS',
      'MAX_REF_CHAIN_DEPTH',
      'MAX_NODE_DEPTH',
      'MAX_DEREFERENCED_NODES',
      'MAX_NULL_CHECK_DEPTH',
      'MAX_NULL_CHECK_NODES',
      'CATEGORIES',
      'SCRIPTS',
      'MAX_DOCUMENT_PATTERN_LENGTH',
      'MAX_PATTERN_LENGTH',
      'FALLBACK_MAX_INPUT_LENGTH',
      'LARGE_QUANTIFIER_SPAN',
      'MAX_FALLBACK_DEGREE',
      'MAX_FALLBACK_CHOICES',
      'MAX_FALLBACK_REPEAT_COUNT',
    ],
  },
];
export const outputs = Object.fromEntries(targets.map(target => [target.id, target.file]));

const banner = 'Generated from contract.json by generate-contract-constants.ts. Do not edit.';
// Package modules live far from the contract, so their banner names its path.
const packageBanner =
  'Generated from test/fixtures/json-schema/contract.json by generate-contract-constants.ts. Do not edit.';
const sorted = (values: ReadonlyArray<string>) => [...values].sort();

type Constant =
  | { readonly name: string; readonly kind: 'number'; readonly value: number }
  | { readonly name: string; readonly kind: 'string'; readonly value: string }
  | { readonly name: string; readonly kind: 'list' | 'set'; readonly value: ReadonlyArray<string> }
  | {
      readonly name: string;
      readonly kind: 'map';
      readonly value: Readonly<Record<string, string>>;
    }
  | {
      readonly name: string;
      readonly kind: 'map-of-lists' | 'map-of-sets';
      readonly value: Readonly<Record<string, ReadonlyArray<string>>>;
    };

/** The constants both languages expose, in a fixed order. */
const allConstants = (contract: Contract): ReadonlyArray<Constant> => {
  const { dialects, keywords, formats, limits, patterns } = contract;

  const dialectUris = (
    list: ReadonlyArray<{ readonly id: string; readonly uris: ReadonlyArray<string> }>
  ) => Object.fromEntries(list.map(dialect => [dialect.id, [...dialect.uris]]));

  return [
    { name: 'CONTRACT_VERSION', kind: 'number', value: contract.contractVersion },
    { name: 'DEFAULT_DIALECT', kind: 'string', value: dialects.default },
    {
      name: 'SUPPORTED_DIALECT_URIS',
      kind: 'map-of-lists',
      value: dialectUris(dialects.supported),
    },
    {
      name: 'DIALECT_REFERENCE_SIBLINGS',
      kind: 'map',
      value: {
        ...Object.fromEntries(
          dialects.supported.map(dialect => [dialect.id, dialect.referenceSiblings])
        ),
        unversioned: dialects.unversioned.referenceSiblings,
      },
    },
    { name: 'REJECTED_DIALECT_URIS', kind: 'map-of-lists', value: dialectUris(dialects.rejected) },
    { name: 'DIALECT_REJECTION_ERROR', kind: 'string', value: dialects.rejectionError },
    {
      name: 'DIALECT_REJECTION_MESSAGE_INCLUDES',
      kind: 'list',
      value: dialects.rejectionMessageIncludes,
    },
    { name: 'SCHEMA_MAP_KEYWORDS', kind: 'set', value: keywords.schemaMap },
    { name: 'SCHEMA_ARRAY_KEYWORDS', kind: 'set', value: keywords.schemaArray },
    { name: 'SCHEMA_VALUE_KEYWORDS', kind: 'set', value: keywords.schemaValue },
    { name: 'SCHEMA_OR_SCHEMA_ARRAY_KEYWORDS', kind: 'set', value: keywords.schemaOrSchemaArray },
    {
      name: 'SCHEMA_OR_STRING_ARRAY_MAP_KEYWORDS',
      kind: 'set',
      value: keywords.schemaOrStringArrayMap,
    },
    { name: 'ANNOTATION_KEYWORDS', kind: 'set', value: keywords.annotation },
    { name: 'LITERAL_DATA_KEYWORDS', kind: 'set', value: keywords.literalData },
    { name: 'UNSUPPORTED_KEYWORDS', kind: 'set', value: keywords.unsupported },
    { name: 'KEYWORD_VALUE_SHAPES', kind: 'map-of-sets', value: keywords.valueShapes },
    { name: 'INACTIVE_KEYWORDS', kind: 'map-of-sets', value: keywords.inactive },
    { name: 'ASSERTED_FORMATS', kind: 'set', value: formats.asserted },
    { name: 'ASSERTED_CONTENT_ENCODINGS', kind: 'set', value: formats.assertedContentEncodings },
    { name: 'MAX_REF_CHAIN_DEPTH', kind: 'number', value: limits.maxRefChainDepth },
    { name: 'MAX_NODE_DEPTH', kind: 'number', value: limits.maxNodeDepth },
    { name: 'MAX_DEREFERENCED_NODES', kind: 'number', value: limits.maxDereferencedNodes },
    { name: 'MAX_NULL_CHECK_DEPTH', kind: 'number', value: limits.maxNullCheckDepth },
    { name: 'MAX_NULL_CHECK_NODES', kind: 'number', value: limits.maxNullCheckNodes },
    { name: 'CATEGORIES', kind: 'map', value: contract.categories },
    { name: 'SCRIPTS', kind: 'map', value: contract.scripts },
    {
      name: 'MAX_DOCUMENT_PATTERN_LENGTH',
      kind: 'number',
      value: patterns.maxDocumentPatternLength,
    },
    { name: 'MAX_PATTERN_LENGTH', kind: 'number', value: patterns.maxPatternLength },
    { name: 'FALLBACK_MAX_INPUT_LENGTH', kind: 'number', value: patterns.fallbackMaxInputLength },
    { name: 'LARGE_QUANTIFIER_SPAN', kind: 'number', value: patterns.largeQuantifierSpan },
    { name: 'MAX_FALLBACK_DEGREE', kind: 'number', value: patterns.maxFallbackDegree },
    { name: 'MAX_FALLBACK_CHOICES', kind: 'number', value: patterns.maxFallbackChoices },
    { name: 'MAX_FALLBACK_REPEAT_COUNT', kind: 'number', value: patterns.maxFallbackRepeatCount },
    { name: 'ERROR_CODES', kind: 'set', value: Object.keys(contract.errors) },
  ];
};

/** The constants a target exposes, in the fixed contract order. */
const constants = (contract: Contract, names: ReadonlyArray<string> | undefined) => {
  const all = allConstants(contract);

  if (names === undefined) return all;

  const known = new Set(all.map(({ name }) => name));
  const unknown = names.filter(name => !known.has(name));

  if (unknown.length > 0) throw new Error(`Unknown contract constants: ${unknown.join(', ')}`);

  return all.filter(({ name }) => names.includes(name));
};

const WIDTH = 88;
const TS_WIDTH = 100;

// TypeScript output follows the repository's Prettier settings (100 columns,
// single quotes, es5 trailing commas) for the same reason.
const tsString = (value: string) => `'${value.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`;
const tsKey = (key: string) => (/^[A-Za-z_$][\w$]*$/.test(key) ? key : tsString(key));
const tsList = (values: ReadonlyArray<string>, depth: number, lead: number, tail: number) => {
  const items = values.map(tsString);
  const inline = `[${items.join(', ')}]`;

  if (lead + inline.length + tail <= TS_WIDTH) return inline;

  const indent = '  '.repeat(depth + 1);

  return `[\n${items.map(item => `${indent}${item},`).join('\n')}\n${'  '.repeat(depth)}]`;
};
const tsValue = (constant: Constant, lead: number) => {
  const tail = ' as const;'.length;

  switch (constant.kind) {
    case 'number':
      return String(constant.value);
    case 'string':
      return tsString(constant.value);
    case 'list':
      return tsList(constant.value, 0, lead, tail);
    case 'set':
      return tsList(sorted(constant.value), 0, lead, tail);
    case 'map': {
      const entries = Object.entries(constant.value).map(
        ([key, item]) => `  ${tsKey(key)}: ${tsString(item)},`
      );

      return `{\n${entries.join('\n')}\n}`;
    }
    case 'map-of-lists':
    case 'map-of-sets': {
      const { kind } = constant;
      const entries = Object.entries(constant.value).map(([key, item]) => {
        const head = `${tsKey(key)}: `;
        const rendered = tsList(
          kind === 'map-of-sets' ? sorted(item) : item,
          1,
          2 + head.length,
          1
        );

        return `  ${head}${rendered},`;
      });

      return `{\n${entries.join('\n')}\n}`;
    }
  }
};

export const renderTypeScript = (contract: Contract, names?: ReadonlyArray<string>) =>
  [
    `// ${packageBanner}`,
    '',
    ...constants(contract, names).map(constant => {
      const head = `export const ${constant.name} = `;
      const suffix = constant.kind === 'number' ? ';' : ' as const;';

      return `${head}${tsValue(constant, head.length)}${suffix}`;
    }),
    '',
  ].join('\n');

// Python output follows ruff's formatter (88 columns, magic trailing commas) so
// a copy under python/ stays format-clean. `lead` is the column where the
// expression starts and `tail` the characters that follow it on its last line.
const pyString = (value: string) => JSON.stringify(value);
const pyIndent = (depth: number) => '    '.repeat(depth);
const fits = (text: string, lead: number, tail: number) =>
  !text.includes('\n') && lead + text.length + tail <= WIDTH;
const pyItems = (open: string, items: ReadonlyArray<string>, close: string, depth: number) =>
  `${open}\n${items.map(item => `${pyIndent(depth + 1)}${item},`).join('\n')}\n${pyIndent(depth)}${close}`;
const pyTuple = (values: ReadonlyArray<string>, depth: number, lead: number, tail: number) => {
  const items = values.map(pyString);
  const inline = values.length === 1 ? `(${items[0]},)` : `(${items.join(', ')})`;

  return fits(inline, lead, tail) ? inline : pyItems('(', items, ')', depth);
};
const pySet = (values: ReadonlyArray<string>, depth: number, lead: number, tail: number) => {
  const items = sorted(values).map(pyString);
  const literal = `{${items.join(', ')}}`;

  if (fits(`frozenset(${literal})`, lead, tail)) return `frozenset(${literal})`;

  const inner = fits(literal, (depth + 1) * 4, 0) ? literal : pyItems('{', items, '}', depth + 1);

  return `frozenset(\n${pyIndent(depth + 1)}${inner}\n${pyIndent(depth)})`;
};
const pyMapping = (entries: ReadonlyArray<string>) =>
  `MappingProxyType(\n${pyIndent(1)}{\n${entries.join('\n')}\n${pyIndent(1)}}\n)`;
const pyValue = (constant: Constant, lead: number) => {
  switch (constant.kind) {
    case 'number':
      return String(constant.value);
    case 'string':
      return pyString(constant.value);
    case 'list':
      return pyTuple(constant.value, 0, lead, 0);
    case 'set':
      return pySet(constant.value, 0, lead, 0);
    case 'map':
      return pyMapping(
        Object.entries(constant.value).map(
          ([key, item]) => `${pyIndent(2)}${pyString(key)}: ${pyString(item)},`
        )
      );
    case 'map-of-lists':
    case 'map-of-sets': {
      const { kind } = constant;

      return pyMapping(
        Object.entries(constant.value).map(([key, item]) => {
          const head = `${pyString(key)}: `;
          const itemLead = 8 + head.length;
          const rendered =
            kind === 'map-of-sets' ? pySet(item, 2, itemLead, 1) : pyTuple(item, 2, itemLead, 1);

          return `${pyIndent(2)}${head}${rendered},`;
        })
      );
    }
  }
};

export const renderPython = (contract: Contract, names?: ReadonlyArray<string>) =>
  [
    `"""${names === undefined ? banner : packageBanner}"""`,
    '',
    'from types import MappingProxyType',
    '',
    ...constants(contract, names).map(
      constant => `${constant.name} = ${pyValue(constant, constant.name.length + 3)}`
    ),
    '',
  ].join('\n');

const renderers = { typescript: renderTypeScript, python: renderPython };

/** Every target's module text, keyed by target id. */
export const render = (contract: Contract): Record<string, string> =>
  Object.fromEntries(
    targets.map(target => [target.id, renderers[target.language](contract, target.names)])
  );

const main = Effect.fnUntraced(function* (check: boolean) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const rendered = render(yield* readJson(ContractDocument, contractPath));
  const stale: string[] = [];

  for (const { id, file } of targets) {
    const current = yield* fs.readFileString(file).pipe(Effect.option);

    if (Option.contains(current, rendered[id])) continue;

    if (check) {
      stale.push(path.relative(path.resolve(), file));
    } else {
      yield* fs.makeDirectory(path.dirname(file), { recursive: true });
      yield* fs.writeFileString(file, rendered[id] ?? '');
      yield* Console.log(`wrote ${path.relative(path.resolve(), file)}`);
    }
  }

  if (stale.length > 0) {
    yield* Console.error(
      `Stale contract constants: ${stale.join(', ')}. Run bun test/fixtures/json-schema/generate-contract-constants.ts`
    );
    return yield* exitWithFailure;
  }
});

const command = Command.make(
  'generate-contract-constants',
  {
    check: Flag.Boolean('check').pipe(
      Flag.withDescription(
        'Fail when a generated module differs from contract.json instead of writing it.'
      ),
      Flag.withDefault(false)
    ),
  },
  ({ check }) => main(check)
).pipe(
  Command.withDescription(
    'Write the TypeScript and Python constant modules derived from contract.json.'
  )
);

if (import.meta.main) runCommand(command);
