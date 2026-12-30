/**
 * Writes the TypeScript and Python MIME table modules from contract.json.
 *
 *   bun test/fixtures/mime/generate-mime-tables.ts
 *
 * Both SDKs' test suites compare their module with contract.json, so a table
 * edited by hand or a contract change without a rerun fails CI.
 */
import { Effect, Schema } from 'effect';
import { Command } from 'effect/cli';
import { readJson, writeFile } from '../../../scripts/lib/files';
import { hostPath } from '../../../scripts/lib/platform';
import { runCommand } from '../../../scripts/lib/runtime';

const directory = import.meta.dir;
const root = hostPath.resolve(directory, '../../..');
const outputs = {
  typescript: hostPath.join(root, 'ts/packages/core/src/utils/mimeTables.generated.ts'),
  python: hostPath.join(root, 'python/composio/utils/_mime_tables.py'),
};
const source = 'test/fixtures/mime/contract.json';
const generator = 'bun test/fixtures/mime/generate-mime-tables.ts';

const Table = Schema.Record(Schema.String, Schema.String);
const Contract = Schema.Struct({
  defaultMimeType: Schema.String,
  extensionByMimeType: Table,
  mimeTypeByExtension: Table,
});

type MimeContract = typeof Contract.Type;

const tsString = (value: string) => `'${value.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`;
const tsKey = (key: string) => (/^[A-Za-z_$][\w$]*$/.test(key) ? key : tsString(key));
const tsTable = (name: string, table: Readonly<Record<string, string>>) =>
  [
    `export const ${name}: Readonly<Record<string, string>> = {`,
    ...Object.entries(table).map(([key, value]) => `  ${tsKey(key)}: ${tsString(value)},`),
    '};',
  ].join('\n');

const pyString = (value: string) => JSON.stringify(value);
const pyTable = (name: string, table: Readonly<Record<string, string>>) =>
  [
    `${name}: dict[str, str] = {`,
    ...Object.entries(table).map(([key, value]) => `    ${pyString(key)}: ${pyString(value)},`),
    '}',
  ].join('\n');

export const renderTypeScript = (contract: MimeContract) =>
  [
    `// Generated from ${source}. Do not edit: change the contract and run`,
    `// \`${generator}\`.`,
    '',
    `export const DEFAULT_MIME_TYPE = ${tsString(contract.defaultMimeType)};`,
    '',
    tsTable('EXTENSION_BY_MIME_TYPE', contract.extensionByMimeType),
    '',
    tsTable('MIME_TYPES_BY_EXTENSION', contract.mimeTypeByExtension),
    '',
  ].join('\n');

export const renderPython = (contract: MimeContract) =>
  [
    `"""Generated from ${source}.`,
    '',
    `Do not edit: change the contract and run \`\`${generator}\`\`.`,
    '"""',
    '',
    `DEFAULT_MIME_TYPE = ${pyString(contract.defaultMimeType)}`,
    '',
    pyTable('EXTENSION_BY_MIME_TYPE', contract.extensionByMimeType),
    '',
    pyTable('MIME_TYPE_BY_EXTENSION', contract.mimeTypeByExtension),
    '',
  ].join('\n');

const main = Effect.gen(function* () {
  const contract = yield* readJson(Contract, hostPath.join(directory, 'contract.json'));

  yield* writeFile(outputs.typescript, renderTypeScript(contract));
  yield* writeFile(outputs.python, renderPython(contract));
});

const command = Command.make('generate-mime-tables', {}, () => main).pipe(
  Command.withDescription('Write the TypeScript and Python MIME table modules from contract.json.')
);

if (import.meta.main) runCommand(command);
