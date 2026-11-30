# JSON Schema ground truth

Python and TypeScript read this directory directly. Expected answers are reviewed data; do not regenerate them with the implementation being tested. The SDK keeps the effective source document and its reference context through validation, native model construction, provider serialization, and argument delivery.

| File | Contract |
| --- | --- |
| `object-cases.json` | Object acceptance, ingress preservation, and materialized values, including free-form and pattern-key objects. |
| `semantic-cases.json` | Composition, references, aliases, formats, extensions, and strict JSON primitive types. Provider-specific input aliases and explicit unsupported outcomes are data. |
| `reference-cases.json` | Exact reference expansion or resolution error, including literal data, pointer escaping, bundled resources, sibling assertions, and finite projection. |
| `strict-cases.json` | Exact strict declaration or incompatibility list, plus null-placeholder omission and source acceptance at execution. |
| `mode-cases.json` | Default preservation and suppression, requiredness, nested/reference/composed defaults, and invalid-default construction errors. |
| `rejection-cases.json` | Unsupported vocabulary, unsafe patterns, unresolved references, nonproductive cycles, and malformed compositions. Every row is already an object tool schema. |
| `question-cases.json` | Exact TypeSafe question projection, options, required arguments, and explicit open-ended fields. |
| `official-cases.json` | A pinned selection from the official JSON Schema validation suite: 21 groups and 65 instances. Source schemas receive an explicit dialect URI; instance expectations are unchanged. Provenance identifies every selected group. See `OFFICIAL-SUITE-LICENSE`. |
| `provider-contracts.json` | All 12 TypeScript and 13 Python packages, their mode families, public framework boundaries, upstream source links, tests, and limits. An inventory entry is not execution evidence. |
| `history.json` | The seven labeled issues and 79 related PRs reviewed against the recorded baseline, distinguishing merged fixes from closed proposals. |

The investigation baseline is `1dedd9f94b7a17825c2c8793691affe02d99179a`. The seven labeled reports span traversal, references, composition, formats, and provider argument handling. The 79 reviewed PRs comprise 44 merged changes, 33 closed proposals, and two open proposals at collection time; `history.json` records their individual dispositions. A closed proposal is not evidence that its patch shipped.

| Finding at the baseline | Regression contract |
| --- | --- |
| Dereferencers rewrote literal `$ref` data although another reference checker already protected it. | Shared schema-position rules; literal and real-reference controls in the same corpus. |
| Reference spreading overwrote colliding assertions rather than applying the declared dialect. | Exact sibling conjunction, old-draft sibling rules, bundled resources, and unresolved-reference errors. |
| Whole-schema validation could accept a value that native materialization rejected. | Combined-property closure and native invocation must preserve source-valid inputs. |
| Native export dropped constraints independently of validation. | Source-aware export and independent declaration oracles, followed by actual framework invocation. |
| Passing local suites missed these contracts: the 53 original object cases contained no `$ref` or root parent-property/composition combinations. | One language-neutral corpus, provider-specific supported or unsupported outcomes, and shared-fixture CI triggers. |

The SDK profile uses Draft 7 assertion vocabulary by default, with supported 2019-09 and 2020-12 vocabulary selected by an explicit `$schema`. Unversioned tool schemas deliberately apply assertions adjacent to `$ref` conjunctively; explicitly declared older drafts keep reference-only sibling semantics. Bundled `$id` resources, anchors, escaped pointers, and productive child recursion retain their root context. Each document uses one dialect and reference-sibling profile; differing `$schema` declarations at active subschemas fail explicitly. Literal and inactive declarations remain data. Construction rejects unresolved references and reference cycles that revisit the same input location without progress. It never fetches remote schemas. Finite consumers reject recursive graphs rather than emitting a permissive substitute. The standalone dereferencer retains its explicit sentinel compatibility option.

A schema position differs from literal JSON. `const`, `enum`, `default`, examples, and unknown annotations remain data unless a reference explicitly addresses a supported schema-shaped target. Inactive dialect vocabulary remains opaque. Property names such as `default`, `$ref`, and `__proto__` are ordinary names inside schema maps. Reserved JavaScript object keys survive parsing and transformation without changing object prototypes.

Objects with named properties default to closed inputs. Closure covers the names declared by the same-instance composition group; authored `additionalProperties` constraints remain local to their branch. Explicit open and schema-valued objects remain open. This SDK policy differs from general JSON Schema. The official selection avoids that difference; other oracle checks grade the effective SDK declaration.

Primitive validation follows JSON types: booleans are not integers, strings are not coerced into numbers, integral JSON numbers satisfy `integer`, and nonfinite numbers are rejected. Legacy nullable, numeric bounds, base64, and integer annotations normalize consistently. The asserted string formats are `email`, `hostname`, `ip`, `ipv4`, `ipv6`, `uri`, `uuid`, `date`, `date-time`, `time`, and `duration`; unknown formats remain annotations. RFC 3339 times require a zone and support valid offsets and leap seconds. Offset-free times previously accepted by some native validators require migration. Oracle format disagreements are explicit tests, not silently disabled assertions.

Patterns use the supported linear matcher where possible. A restricted native fallback requires an authored input bound of at most 1,000 characters. Unsupported or unsafe patterns fail during construction. Literal strings containing regex-looking text do not enter the matcher.

`skip_defaults=True` and the TypeScript suppression option remove default annotations only at schema positions and never change requiredness. Preservation applies valid defaults to missing optional values, including nested and referenced values, when the resulting arguments still satisfy the complete source. If default insertion would violate an ancestor assertion, keep the original valid input. A default cannot make a required field optional. Invalid, conflicting, or nonterminating defaults fail explicitly in preservation mode; suppression provides an annotation-free path. Defaults are not JSON Schema validation assertions, so validation-only consumers do not reject a schema solely for an invalid default annotation.

Native models are projections of the source. Source-aware export preserves assertions and literal data instead of trusting a native model round trip. Guarded Zod models reject structural edits that would invalidate those assertions; edit the source and convert again. Supported annotation edits retain source export. Ordinary fully represented native Zod models keep their existing native editing behavior. Python source-derived models also reject structural subclass exports; edit the JSON Schema and convert again.

Provider tests serialize through the framework's real export API and call its real tool entry point with a recording executor. Agentic adapters reject invalid arguments before execution. Raw declaration adapters forward normalized arguments to the SDK target and rely on backend validation; supported strict Responses projections add local source validation after null omission. Strict model-facing schemas can intentionally differ from source acceptance. Their exact transforms are graded separately from execution. TypeSafe publishes questions, with explicit open-ended property outcomes, rather than claiming a lossless JSON Schema declaration.

Some provider constraints require property aliases. Restoration follows composed objects, arrays, and tuple tails. Ambiguous open namespaces, conflicting alias locations, or literal/name assertions that cannot survive renaming fail at construction. The corpus records those provider-specific limits. Python LangChain and LangGraph also reject sources their native serializer cannot preserve, including selected literal-reference data and productive recursion. Their finite declarations undergo a construction-time preservation check.

Python Gemini returns native, noncallable Google GenAI tools. Use manual function calling and pass the fetched tools to `handle_response(response, tools=tools)`. This preserves the exact source snapshot for a fetch. Repeated user/slug fetches require explicit tools; cross-provider or cross-user snapshots are rejected. The previous automatic callable API dropped arguments before validation. The migration and runnable loop live in the Gemini provider README.

| Report | Regression paths |
| --- | --- |
| [#3145](https://github.com/ComposioHQ/composio/issues/3145): missing object type in file handling | File modifiers infer object schemas and handle modern prefixes and legacy tuple tails without rewriting literal data. |
| [#3307](https://github.com/ComposioHQ/composio/issues/3307): definitions lost through Mastra | Ingress, preserved source exports, bundled-reference fixtures, and actual Mastra serialization. Missing upstream definitions fail explicitly in supported construction paths. |
| [#4064](https://github.com/ComposioHQ/composio/issues/4064): free-form arguments rejected or dropped | Object corpus plus real framework invocation and exact backend argument assertions. |
| [#4668](https://github.com/ComposioHQ/composio/issues/4668): offset times rejected | RFC 3339 format corpus across both languages, native converter versions, and provider invocation. |
| [#5577](https://github.com/ComposioHQ/composio/issues/5577): aliases miss composition | `alias-composition-*`, nested arrays, incompatible namespace/name/literal constraints, and restored executor arguments. |
| [#5598](https://github.com/ComposioHQ/composio/issues/5598): parent properties conflict with composition | `composition-parent-*`, `parent-properties-*`, source export, and actual provider execution. |
| [#5610](https://github.com/ComposioHQ/composio/issues/5610): literal reference data rewritten | `opaque-*`, `literal-reference-data-*`, keyword-named properties, declaration export, and exact argument preservation. |

Run TypeScript schema coverage from the repository root with `pnpm test:schema:coverage`. The gate includes every runtime source file in both converter packages and the five core files `jsonSchema.ts`, `schemaPropertyKeys.ts`, `zodSchema.ts`, `tool.types.ts`, and `FileToolModifier.utils.neutral.ts`. Every included file must reach 100% lines and branches, without coverage exclusions. Provider declaration and invocation matrices run in the normal package tests; run them with bounded workspace concurrency:

```sh
pnpm --workspace-concurrency=2 --filter './ts/packages/providers/*' exec vitest run test/schema-contract.test.ts --maxWorkers=1
```

Python's `config/coverage-json-schema.toml` lists all eleven runtime schema modules, including the standalone converter, shared model converter, reference/dialect/pattern/format policies, and strict transformation. Run the unit command used by `.github/workflows/py.test.yml` with that configuration and `scripts/check_json_schema_coverage.py`; both total and per-file missing lines/branches must be zero. Selected provider lanes must import successfully, consume the shared cases, and execute their native entry points. Autogen and TypeSafe use separate dependency environments because the independently distributed frameworks do not share one compatible dependency set.

Shared fixture changes trigger both language workflows and invalidate TypeScript test caches. The gates prove the declared code and selected contracts; they do not prove every JSON Schema combination or live acceptance by every model service. The [official suite](https://github.com/json-schema-org/JSON-Schema-Test-Suite) remains a broader conformance reference, and the provider inventory links the specific vendor and framework contracts behind each adapter.
