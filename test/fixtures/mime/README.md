# MIME ground truth

Python and TypeScript read this directory directly.

| File                      | Contract                                                                                                                                             |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `contract.json`           | The default MIME type, the MIME type -> extension table, and the extension -> MIME type table.                                                       |
| `cases.json`              | Expected `getExtensionFromMimeType` / `get_extension_from_mime_type` and `getMimeTypeFromFileName` / `guess` answers, run by both SDKs' test suites. |
| `generate-mime-tables.ts` | Writes `ts/packages/core/src/utils/mimeTables.generated.ts` and `python/composio/utils/_mime_tables.py` from `contract.json`.                        |

After editing `contract.json`, run `bun test/fixtures/mime/generate-mime-tables.ts` and commit both generated modules. Each SDK's tests compare its module with `contract.json`, so a stale or hand-edited module fails CI.

Extension -> MIME type values follow the `mime` npm package, which the CLI's `composio execute` uses; `ts/packages/core/test/utils/mime.test.ts` checks that and lists the extensions `mime` does not know.
