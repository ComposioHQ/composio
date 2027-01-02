# JSON Schema ground truth

Python and TypeScript read this directory directly. The rules these files encode are in [CONTRACT.md](./CONTRACT.md). Expected answers are reviewed data: do not regenerate them with the implementation being tested.

| File                       | Contract                                                                                                                                                                           |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `contract.json`            | Machine-readable contract: dialect table, keyword families, formats, limits, pattern budget, and error codes.                                                                      |
| `object-cases.json`        | Object acceptance, ingress preservation, and materialized values, including free-form and pattern-key objects.                                                                     |
| `semantic-cases.json`      | Composition, references, aliases, formats, extensions, and strict JSON primitive types. Provider input aliases, unsupported outcomes, and Ajv format-profile differences are data. |
| `reference-cases.json`     | Exact reference expansion or resolution error, including literal data, pointer escaping, bundled resources, sibling assertions, and finite projection.                             |
| `strict-cases.json`        | Exact strict declaration or incompatibility list, plus null-placeholder omission and source acceptance at execution.                                                               |
| `mode-cases.json`          | Default preservation and suppression, requiredness, nested/reference/composed defaults, and invalid-default construction errors.                                                   |
| `rejection-cases.json`     | Unsupported dialects and vocabulary, unsafe patterns, unresolved references, nonproductive cycles, malformed compositions, and malformed keyword values.                           |
| `question-cases.json`      | Exact TypeSafe question projection, options, required arguments, and explicit open-ended fields.                                                                                   |
| `official-cases.json`      | A pinned selection from the official JSON Schema validation suite: 21 groups and 65 instances, with provenance. See `OFFICIAL-SUITE-LICENSE`.                                      |
| `official-deviations.json` | Reviewed differences from required groups by dialect, with `rejected` for construction failure or one digit per instance (1 accepts, 0 rejects).                                   |
| `boundary-cases.json`      | Regression inputs, public object builders, nonfinite values and construction limits.                                                                                               |
| `format-cases.json`        | Reviewed string formats and encodings, plus annotation examples. The numeric `int64` extension is separate.                                                                        |
| `pattern-cases.json`       | Accepted and rejected strings per pattern, and patterns neither SDK supports.                                                                                                      |
| `provider-contracts.json`  | TypeScript and Python provider packages, their mode families, framework boundaries, upstream sources, and limits. An inventory entry is not execution evidence.                    |
| `generated/`               | Constants derived from `contract.json`. Run `bun test/fixtures/json-schema/generate-contract-constants.ts` after editing it.                                                       |
| `provenance/`              | The investigation record behind contract version 1. No test reads it.                                                                                                              |

Run the data checks and the Ajv oracle self-tests from the repository root:

```sh
pnpm --filter @composio/json-schema-to-zod build
pnpm test:schema:corpus
```

The required parity check compares both converters on compatible official groups, boundary cases, formats, patterns and seeded inputs. It checks reviewed answers for required groups, formats and patterns. Optional groups only compare the SDKs. For schemas declaring an object type it also compares public tool and model construction. Use a Python environment with the Composio package installed.

```sh
pnpm --filter @composio/json-schema-to-zod build
bun test/fixtures/json-schema/check-sdk-parity.ts --python python/.venv/bin/python
```

Pass another `--seed` or a larger `--count` to search further. Add what it finds to the case files.

Run the required groups through the informational Ajv adapter. Add `--include-optional` for optional groups.

```sh
bun test/fixtures/json-schema/run-official-suite.ts
```
