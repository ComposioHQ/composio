#!/usr/bin/env node
/**
 * Derive TypeScript and Python constant modules from contract.json.
 *
 *   node test/fixtures/json-schema/generate-contract-constants.mjs          # write
 *   node test/fixtures/json-schema/generate-contract-constants.mjs --check  # fail on drift
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const directory = path.dirname(fileURLToPath(import.meta.url));
const repository = path.resolve(directory, '../../..');
export const contractPath = path.join(directory, 'contract.json');

/**
 * Every generated module. The two `generated/` modules carry the whole
 * contract; each package module carries only the constants its production
 * code imports, so no package reaches into `test/` at runtime.
 */
export const targets = [
  {
    id: 'typescript',
    language: 'typescript',
    file: path.join(directory, 'generated', 'contract-constants.ts'),
  },
  {
    id: 'python',
    language: 'python',
    file: path.join(directory, 'generated', 'contract_constants.py'),
  },
  {
    id: 'json-schema-to-zod',
    language: 'typescript',
    file: path.join(repository, 'ts/packages/json-schema-to-zod/src/contract-constants.ts'),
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
      'INACTIVE_KEYWORDS',
      'ASSERTED_FORMATS',
      'MAX_DEREFERENCED_NODES',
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
    file: path.join(repository, 'ts/packages/core/src/utils/jsonSchemaContract.ts'),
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
    file: path.join(repository, 'python/composio/utils/schema_contract_constants.py'),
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
      'INACTIVE_KEYWORDS',
      'MAX_REF_CHAIN_DEPTH',
      'MAX_NODE_DEPTH',
      'MAX_DEREFERENCED_NODES',
      'MAX_NULL_CHECK_DEPTH',
      'MAX_NULL_CHECK_NODES',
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

const banner = 'Generated from contract.json by generate-contract-constants.mjs. Do not edit.';
// Package modules live far from the contract, so their banner names its path.
const packageBanner =
  'Generated from test/fixtures/json-schema/contract.json by generate-contract-constants.mjs. Do not edit.';
const sorted = values => [...values].sort();

/** The constants both languages expose, in a fixed order. */
const allConstants = contract => {
  const { dialects, keywords, formats, limits, patterns } = contract;
  const dialectUris = list =>
    Object.fromEntries(list.map(dialect => [dialect.id, [...dialect.uris]]));
  return [
    ['CONTRACT_VERSION', 'number', contract.contractVersion],
    ['DEFAULT_DIALECT', 'string', dialects.default],
    ['SUPPORTED_DIALECT_URIS', 'map-of-lists', dialectUris(dialects.supported)],
    [
      'DIALECT_REFERENCE_SIBLINGS',
      'map',
      {
        ...Object.fromEntries(
          dialects.supported.map(dialect => [dialect.id, dialect.referenceSiblings])
        ),
        unversioned: dialects.unversioned.referenceSiblings,
      },
    ],
    ['REJECTED_DIALECT_URIS', 'map-of-lists', dialectUris(dialects.rejected)],
    ['DIALECT_REJECTION_ERROR', 'string', dialects.rejectionError],
    ['DIALECT_REJECTION_MESSAGE_INCLUDES', 'list', dialects.rejectionMessageIncludes],
    ['SCHEMA_MAP_KEYWORDS', 'set', keywords.schemaMap],
    ['SCHEMA_ARRAY_KEYWORDS', 'set', keywords.schemaArray],
    ['SCHEMA_VALUE_KEYWORDS', 'set', keywords.schemaValue],
    ['SCHEMA_OR_SCHEMA_ARRAY_KEYWORDS', 'set', keywords.schemaOrSchemaArray],
    ['SCHEMA_OR_STRING_ARRAY_MAP_KEYWORDS', 'set', keywords.schemaOrStringArrayMap],
    ['ANNOTATION_KEYWORDS', 'set', keywords.annotation],
    ['LITERAL_DATA_KEYWORDS', 'set', keywords.literalData],
    ['UNSUPPORTED_KEYWORDS', 'set', keywords.unsupported],
    ['INACTIVE_KEYWORDS', 'map-of-sets', keywords.inactive],
    ['ASSERTED_FORMATS', 'set', formats.asserted],
    ['ASSERTED_CONTENT_ENCODINGS', 'set', formats.assertedContentEncodings],
    ['MAX_REF_CHAIN_DEPTH', 'number', limits.maxRefChainDepth],
    ['MAX_NODE_DEPTH', 'number', limits.maxNodeDepth],
    ['MAX_DEREFERENCED_NODES', 'number', limits.maxDereferencedNodes],
    ['MAX_NULL_CHECK_DEPTH', 'number', limits.maxNullCheckDepth],
    ['MAX_NULL_CHECK_NODES', 'number', limits.maxNullCheckNodes],
    ['MAX_PATTERN_LENGTH', 'number', patterns.maxPatternLength],
    ['FALLBACK_MAX_INPUT_LENGTH', 'number', patterns.fallbackMaxInputLength],
    ['LARGE_QUANTIFIER_SPAN', 'number', patterns.largeQuantifierSpan],
    ['MAX_FALLBACK_DEGREE', 'number', patterns.maxFallbackDegree],
    ['MAX_FALLBACK_CHOICES', 'number', patterns.maxFallbackChoices],
    ['MAX_FALLBACK_REPEAT_COUNT', 'number', patterns.maxFallbackRepeatCount],
    ['ERROR_CODES', 'set', Object.keys(contract.errors)],
  ];
};

/** The constants a target exposes, in the fixed contract order. */
const constants = (contract, names) => {
  const all = allConstants(contract);
  if (names === undefined) return all;
  const known = new Set(all.map(([name]) => name));
  const unknown = names.filter(name => !known.has(name));
  if (unknown.length > 0) throw new Error(`Unknown contract constants: ${unknown.join(', ')}`);
  return all.filter(([name]) => names.includes(name));
};

const WIDTH = 88;
const TS_WIDTH = 100;

// TypeScript output follows the repository's Prettier settings (100 columns,
// single quotes, es5 trailing commas) for the same reason.
const tsString = value => `'${value.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`;
const tsKey = key => (/^[A-Za-z_$][\w$]*$/.test(key) ? key : tsString(key));
const tsList = (values, depth, lead, tail) => {
  const items = values.map(tsString);
  const inline = `[${items.join(', ')}]`;
  if (lead + inline.length + tail <= TS_WIDTH) return inline;
  const indent = '  '.repeat(depth + 1);
  return `[\n${items.map(item => `${indent}${item},`).join('\n')}\n${'  '.repeat(depth)}]`;
};
const tsValue = (kind, value, lead) => {
  const tail = ' as const;'.length;
  switch (kind) {
    case 'number':
      return String(value);
    case 'string':
      return tsString(value);
    case 'list':
      return tsList(value, 0, lead, tail);
    case 'set':
      return tsList(sorted(value), 0, lead, tail);
    case 'map':
    case 'map-of-lists':
    case 'map-of-sets': {
      const entries = Object.entries(value).map(([key, item]) => {
        const head = `${tsKey(key)}: `;
        const rendered =
          kind === 'map'
            ? tsString(item)
            : tsList(kind === 'map-of-sets' ? sorted(item) : item, 1, 2 + head.length, 1);
        return `  ${head}${rendered},`;
      });
      return `{\n${entries.join('\n')}\n}`;
    }
    default:
      throw new Error(`Unknown constant kind ${kind}`);
  }
};

export const renderTypeScript = (contract, names) =>
  [
    `// ${packageBanner}`,
    '',
    ...constants(contract, names).map(([name, kind, value]) => {
      const head = `export const ${name} = `;
      const suffix = kind === 'number' ? ';' : ' as const;';
      return `${head}${tsValue(kind, value, head.length)}${suffix}`;
    }),
    '',
  ].join('\n');

// Python output follows ruff's formatter (88 columns, magic trailing commas) so
// a copy under python/ stays format-clean. `lead` is the column where the
// expression starts and `tail` the characters that follow it on its last line.
const pyString = value => JSON.stringify(value);
const pyIndent = depth => '    '.repeat(depth);
const fits = (text, lead, tail) => !text.includes('\n') && lead + text.length + tail <= WIDTH;
const pyItems = (open, items, close, depth) =>
  `${open}\n${items.map(item => `${pyIndent(depth + 1)}${item},`).join('\n')}\n${pyIndent(depth)}${close}`;
const pyTuple = (values, depth, lead, tail) => {
  const items = values.map(pyString);
  const inline = values.length === 1 ? `(${items[0]},)` : `(${items.join(', ')})`;
  return fits(inline, lead, tail) ? inline : pyItems('(', items, ')', depth);
};
const pySet = (values, depth, lead, tail) => {
  const items = sorted(values).map(pyString);
  const literal = `{${items.join(', ')}}`;
  if (fits(`frozenset(${literal})`, lead, tail)) return `frozenset(${literal})`;
  const inner = fits(literal, (depth + 1) * 4, 0) ? literal : pyItems('{', items, '}', depth + 1);
  return `frozenset(\n${pyIndent(depth + 1)}${inner}\n${pyIndent(depth)})`;
};
const pyValue = (kind, value, lead) => {
  switch (kind) {
    case 'number':
      return String(value);
    case 'string':
      return pyString(value);
    case 'list':
      return pyTuple(value, 0, lead, 0);
    case 'set':
      return pySet(value, 0, lead, 0);
    case 'map':
    case 'map-of-lists':
    case 'map-of-sets': {
      const entries = Object.entries(value).map(([key, item]) => {
        const head = `${pyString(key)}: `;
        const itemLead = 8 + head.length;
        const rendered =
          kind === 'map'
            ? pyString(item)
            : kind === 'map-of-sets'
              ? pySet(item, 2, itemLead, 1)
              : pyTuple(item, 2, itemLead, 1);
        return `${pyIndent(2)}${head}${rendered},`;
      });
      return `MappingProxyType(\n${pyIndent(1)}{\n${entries.join('\n')}\n${pyIndent(1)}}\n)`;
    }
    default:
      throw new Error(`Unknown constant kind ${kind}`);
  }
};

export const renderPython = (contract, names) =>
  [
    `"""${names === undefined ? banner : packageBanner}"""`,
    '',
    'from types import MappingProxyType',
    '',
    ...constants(contract, names).map(
      ([name, kind, value]) => `${name} = ${pyValue(kind, value, name.length + 3)}`
    ),
    '',
  ].join('\n');

const renderers = { typescript: renderTypeScript, python: renderPython };

/** Every target's module text, keyed by target id. */
export const render = contract =>
  Object.fromEntries(
    targets.map(target => [target.id, renderers[target.language](contract, target.names)])
  );

const main = () => {
  const check = process.argv.includes('--check');
  const rendered = render(JSON.parse(readFileSync(contractPath, 'utf8')));
  const stale = [];
  for (const { id, file } of targets) {
    let current;
    try {
      current = readFileSync(file, 'utf8');
    } catch {
      current = undefined;
    }
    if (current === rendered[id]) continue;
    if (check) {
      stale.push(path.relative(process.cwd(), file));
    } else {
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, rendered[id]);
      console.log(`wrote ${path.relative(process.cwd(), file)}`);
    }
  }
  if (stale.length > 0) {
    console.error(
      `Stale contract constants: ${stale.join(', ')}. Run node test/fixtures/json-schema/generate-contract-constants.mjs`
    );
    process.exitCode = 1;
  }
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
