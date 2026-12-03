/**
 * Official-suite adapter for the TypeScript converter, for
 * `run-official-suite.mjs --adapter test/fixtures/json-schema/adapters/json-schema-to-zod.mjs`.
 * It loads the built package, so build it first:
 *
 *   pnpm --filter @composio/json-schema-to-zod build
 *
 * The SDK profile closes objects with named properties and rejects unsupported
 * vocabulary at construction, so some mismatches and construction errors are
 * the contract working as specified.
 */
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const entry = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../../ts/packages/json-schema-to-zod/dist/index.mjs'
);
if (!existsSync(entry))
  throw new Error(
    `Missing ${entry}. Build it with: pnpm --filter @composio/json-schema-to-zod build`
  );
const { jsonSchemaToZod } = await import(pathToFileURL(entry).href);

export const adapter = {
  name: 'json-schema-to-zod',
  prepare: ({ schema }) => {
    const model = jsonSchemaToZod(schema);
    return instance => model.safeParse(instance).success;
  },
};
