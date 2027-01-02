# JSON Schema ground truth

Python and TypeScript read this directory directly. The rules these files encode are in [CONTRACT.md](./CONTRACT.md). Expected answers are reviewed data: do not regenerate them with the implementation being tested.

| File                       | Contract                                                                                                                                                                                     |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `contract.json`            | Machine-readable contract: dialect table, keyword families, formats, limits, pattern budget, and error codes.                                                                                |
| `object-cases.json`        | Object acceptance, ingress preservation, and materialized values, including free-form and pattern-key objects.                                                                               |
| `semantic-cases.json`      | Composition, references, aliases, formats, extensions, and strict JSON primitive types. Provider input aliases, unsupported outcomes, and Ajv format-profile differences are data.           |
| `reference-cases.json`     | Exact reference expansion or resolution error, including literal data, pointer escaping, bundled resources, sibling assertions, and finite projection.                                       |
| `strict-cases.json`        | Exact strict declaration or incompatibility list, plus null-placeholder omission and source acceptance at execution.                                                                         |
| `mode-cases.json`          | Default preservation and suppression, requiredness, nested/reference/composed defaults, and invalid-default construction errors.                                                             |
| `rejection-cases.json`     | Unsupported dialects and vocabulary, unsafe patterns, unresolved references, nonproductive cycles, malformed compositions, and malformed keyword values. Every row is an object tool schema. |
| `question-cases.json`      | Exact TypeSafe question projection, options, required arguments, and explicit open-ended fields.                                                                                             |
| `official-cases.json`      | A pinned selection from the official JSON Schema validation suite: 21 groups and 65 instances, with provenance. See `OFFICIAL-SUITE-LICENSE`.                                                |
| `official-deviations.json` | Every check of the official suite that both SDKs answer differently on purpose, as counts per group and dialect, with the contract section that requires each.                               |
| `format-cases.json`        | Accepted and rejected strings per asserted format and encoding, and formats that are annotations.                                                                                            |
| `pattern-cases.json`       | Accepted and rejected strings per pattern, and patterns neither SDK supports.                                                                                                                |
| `provider-contracts.json`  | All 13 TypeScript and 13 Python provider packages, their mode families, framework boundaries, upstream sources, and limits. An inventory entry is not execution evidence.                    |
| `generated/`               | Constants derived from `contract.json`. Run `bun test/fixtures/json-schema/generate-contract-constants.ts` after editing it.                                                                 |
| `provenance/`              | The investigation record behind contract version 1. No test reads it.                                                                                                                        |

Run the data checks and the Ajv oracle self-tests from the repository root:

```sh
pnpm test:schema:corpus
```

Compare the two SDKs. This is the required `SDK parity` check: it asks both the same questions from the official suite, the pattern cases, and generated schemas, and fails on any difference or on a deviation from the suite that `official-deviations.json` does not list. Point `--python` at an environment with the `composio` package installed:

```sh
bun test/fixtures/json-schema/check-sdk-parity.ts --python python/.venv/bin/python
```

Pass another `--seed` or a larger `--count` to search further. Add what it finds to the case files.

Run the full official suite through the Ajv reference adapter (informational):

```sh
bun test/fixtures/json-schema/run-official-suite.ts
```
