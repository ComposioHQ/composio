#!/usr/bin/env node
/**
 * Writes the TypeScript and Python MIME table modules from contract.json.
 *
 *   node test/fixtures/mime/generate-mime-tables.mjs
 *
 * Both SDKs' test suites compare their module with contract.json, so a table
 * edited by hand or a contract change without a rerun fails CI.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const directory = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(directory, '../../..');
const contract = JSON.parse(readFileSync(path.join(directory, 'contract.json'), 'utf8'));
const outputs = {
  typescript: path.join(root, 'ts/packages/core/src/utils/mimeTables.generated.ts'),
  python: path.join(root, 'python/composio/utils/_mime_tables.py'),
};
const source = 'test/fixtures/mime/contract.json';
const command = 'node test/fixtures/mime/generate-mime-tables.mjs';

const tsString = value => `'${value.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`;
const tsKey = key => (/^[A-Za-z_$][\w$]*$/.test(key) ? key : tsString(key));
const tsTable = (name, table) =>
  [
    `export const ${name}: Readonly<Record<string, string>> = {`,
    ...Object.entries(table).map(([key, value]) => `  ${tsKey(key)}: ${tsString(value)},`),
    '};',
  ].join('\n');

const pyString = value => JSON.stringify(value);
const pyTable = (name, table) =>
  [
    `${name}: dict[str, str] = {`,
    ...Object.entries(table).map(([key, value]) => `    ${pyString(key)}: ${pyString(value)},`),
    '}',
  ].join('\n');

const typescript = [
  `// Generated from ${source}. Do not edit: change the contract and run`,
  `// \`${command}\`.`,
  '',
  `export const DEFAULT_MIME_TYPE = ${tsString(contract.defaultMimeType)};`,
  '',
  tsTable('EXTENSION_BY_MIME_TYPE', contract.extensionByMimeType),
  '',
  tsTable('MIME_TYPES_BY_EXTENSION', contract.mimeTypeByExtension),
  '',
].join('\n');

const python = [
  `"""Generated from ${source}.`,
  '',
  `Do not edit: change the contract and run \`\`${command}\`\`.`,
  '"""',
  '',
  `DEFAULT_MIME_TYPE = ${pyString(contract.defaultMimeType)}`,
  '',
  pyTable('EXTENSION_BY_MIME_TYPE', contract.extensionByMimeType),
  '',
  pyTable('MIME_TYPE_BY_EXTENSION', contract.mimeTypeByExtension),
  '',
].join('\n');

writeFileSync(outputs.typescript, typescript);
writeFileSync(outputs.python, python);
