# JSON Schema input contract

Contract version: 2

This document defines how the Composio Python and TypeScript SDKs interpret the JSON Schema documents that describe tool inputs. It is normative: "must" and "must not" are requirements on both SDKs. Where it is silent, the JSON Schema specification decides, as the pinned official test suite states it. No validator library is an authority: a library that answers differently is a bug in the SDK that uses it. The machine-readable parts live in [`contract.json`](./contract.json), and the expected answers live in the case files beside it.

## Status

Both SDKs must read every schema the same way. CI fails when they differ on any input listed in section 14.

- Version 2 asserts formats identically in both SDKs, ties patterns to ECMA-262, rejects malformed keyword values with `invalid-keyword`, limits nesting and pattern work, and makes the comparison of the SDKs a required check.
- Version 1 was the first contract.

A change to any rule below, or to `contract.json`, requires a contract version bump, a changeset, and corpus rows that pin the new behavior.

## Scope

The contract covers tool input schemas: validation, native model construction, provider declarations, and argument delivery. It is an SDK profile, not general JSON Schema conformance. Where the profile deliberately differs from the specification, this document says so.

The SDKs never fetch remote schemas, and they never claim that a model service accepts a declaration.

## 1. Dialects

A document selects its dialect with a root `$schema`. The SDKs support exactly these profiles:

| `$schema`         | Vocabulary    | Keywords beside `$ref`              |
| ----------------- | ------------- | ----------------------------------- |
| absent            | Draft 7       | Applied conjunctively (SDK profile) |
| Draft 7 URI       | Draft 7       | Ignored, as Draft 7 specifies       |
| Draft 2020-12 URI | Draft 2020-12 | Applied conjunctively               |

`contract.json` lists the accepted URI spellings. A `$schema` value must match one of them exactly; the SDKs must not infer a dialect from a substring.

Construction must fail with `unsupported-dialect` when `$schema`:

- names Draft 3, Draft 4, Draft 6, or Draft 2019-09,
- names any other URI, or
- is not a string.

The rule applies to every `$schema` at an active schema position, including embedded resources. The error message must name `$schema`, the Draft 7 URI, and the Draft 2020-12 URI, so the author can fix the document without reading this page.

A document uses one dialect. A `$schema` naming a _different supported_ dialect fails with `unsupported-vocabulary` when its subschema becomes active: a definition no reference reaches stays inert data, and a definition that is used fails at construction. An unused definition naming an unsupported dialect still fails at construction, because no active reading of the document can make it valid.

Keywords from another dialect are inactive data, not assertions. For example, `prefixItems` in a Draft 7 document and `additionalItems` in a Draft 2020-12 document constrain nothing. `contract.json` lists the inactive keywords per dialect. `$dynamicRef` and `$dynamicAnchor` are unsupported at active positions and fail with `unsupported-vocabulary`. Draft 2020-12 ignores `dependencies` and uses `dependentRequired` and `dependentSchemas` instead.
The SDKs skip assertion checks, pattern compilation and reference preflight for ignored Draft 7 siblings and the array spelling of `items` in Draft 2020-12, while retaining dialect and resource discovery.

A known keyword with a value of the wrong kind, such as a text `minLength`, fails with `invalid-keyword`. So does a schema position that holds neither an object nor a boolean. `contract.json` lists the kind each keyword needs under `valueShapes`. The following rules apply.

- An inactive keyword is data, so its value is not checked.
- Only a boolean `required` is ignored for legacy schemas, and any other value outside an array of strings fails with `invalid-keyword`.
- An array in `dependencies` must contain only strings or construction fails with `invalid-keyword`.
- An unknown type name, such as `file`, is a type no value has. A type array still accepts values of its known types, and an empty array accepts nothing.

## 2. Schema positions and literal data

A value is a schema only at a schema position: the root, and the children of the keywords that `contract.json` classifies as schema maps, schema arrays, or schema values. When a reference targets extension data, the SDKs check its keyword values and schema positions just as they would at the root.

- `const`, `enum`, `default`, `example`, and `examples` hold literal JSON. A `$ref` inside them is an ordinary key.
- Unreferenced extension data and inactive vocabulary remain opaque.
- Names such as `default`, `$ref`, and `__proto__` are ordinary property names inside `properties` and other schema maps. Reserved JavaScript object keys must survive parsing without changing object prototypes.

## 3. References

- References resolve within the document. Bundled `$id` resources, `$anchor` names, and escaped JSON Pointers (percent-decoding first, then `~1` and `~0`) keep their resource context. In Draft 7, an `$id` that is only a fragment names an anchor.
- Declared Draft 7 ignores an `$id` beside `$ref`, except at the document root, where it names the document.
- A reference without a local target fails with `unresolved-reference`. Remote references always fail; the SDKs never fetch.
- An empty fragment on `$id` names the same resource as the identifier without the fragment.
- Two resources or anchors with the same identifier fail with `ambiguous-reference` even when no reference uses them.
- A reference cycle that revisits an input location without consuming input fails with `nonproductive-reference-cycle`. Cycles through `properties` or `items` are productive and allowed.
- Consumers that need a finite schema must reject productive recursion instead of emitting a permissive substitute.

## 4. Objects

This is a deliberate difference from JSON Schema.

- An object schema with named properties is closed: names outside the closure are rejected. The closure covers every name declared by the same-instance composition group, including dependency triggers and conditional branches.
- An authored `additionalProperties` constraint stays local to its branch.
- An explicitly open object (`additionalProperties: true` or a schema) stays open.

Conditional branches and dependent schemas evaluate properties and items independently of sibling assertions.

## 5. Primitive types

Validation follows JSON types. Booleans are not integers, strings are not coerced to numbers, and integral JSON numbers satisfy `integer`.
Every schema rejects infinity and NaN anywhere in an instance, including nested arrays and objects.
Integers outside the safe JavaScript range (−(2⁵³ − 1) through 2⁵³ − 1) are outside the shared domain because JavaScript can round them before validation.

## 6. Formats

The SDKs assert these formats on strings: `date`, `date-time`, `duration`, `email`, `hostname`, `ip`, `ipv4`, `ipv6`, `time`, `uri`, and `uuid`. They also assert `contentEncoding: base64`. The numeric `int64` extension is described in section 7, and all other formats are annotations. These string formats never constrain a non-string value, and `contentEncoding` applies to strings whether or not the schema declares a `type`. `format-cases.json` holds the reviewed answers.

- `time` and `date-time` follow the RFC 3339 ABNF: the `T` separator is required, a zone is required, valid offsets are accepted, and a leap second is accepted only at 23:59:60 UTC.
- IPvFuture hosts in a URI accept both `V` and `v`.
- `duration` follows RFC 3339 Appendix A.
- `email` accepts RFC 5321 quoted local parts, address literals, and single-label domains.

Where the Ajv oracle's format profile differs, the case file records Ajv's answer and the reason beside the shared expectation.

## 7. SDK extensions

Composio tool schemas carry OpenAPI 3.0 annotations. Under every supported dialect, the SDKs normalize these into explicit assertions:

| Annotation                                         | Meaning                                     |
| -------------------------------------------------- | ------------------------------------------- |
| `nullable: true`                                   | Also accepts `null`                         |
| `min`, `max`                                       | Lower and upper bound for the declared type |
| `exclusiveMinimum: true`, `exclusiveMaximum: true` | Makes the paired bound exclusive            |
| `format: int64` on a number                        | Asserts an integer                          |
| `contentEncoding: base64`                          | Asserts base64 text                         |

An empty `enum` is unsatisfiable.

## 8. Patterns

- Patterns use the ECMA-262 Unicode grammar, with the Annex B compatibility syntax for legacy tokens, so `\d` and `\w` match ASCII only.
- Lone surrogates are outside the shared character domain, so a surrogate range inside a character class contributes no characters.
- Unicode property escapes accept only the `General_Category` and `Script` names and aliases listed in `contract.json`. Any other property fails with `unsupported-pattern`. Which characters a category or script contains follows the Unicode version of the runtime, so characters assigned in recent versions can differ.
- A document may contain at most 16,384 characters across active patterns and `patternProperties` keys.
- The Python fallback stops subdividing at a single character and reuses Unicode property ranges across classes.
- A pattern runs on a linear-time matcher when the matcher supports it.
- Otherwise, a restricted backtracking fallback is allowed only when the schema declares `maxLength` of at most 1,000 and the pattern passes the static budget in `contract.json`.
- A pattern longer than 1,024 characters, or one neither path accepts, fails with `unsupported-pattern` at construction.
- `patternProperties` keys use the linear matcher only.
- A pattern or `patternProperties` key may start with exactly one flag group whose letters come from `i` and `s`, each at most once: `(?i)`, `(?s)`, `(?is)`, or `(?si)`. The group applies to the whole rest of the pattern: `i` matches case-insensitively, and `s` lets `.` match line terminators. This is a deliberate difference from JSON Schema, whose ECMA-262 patterns have no inline flags. Wherever an SDK emits a schema, the pattern keeps its authored text, flag group included.
- Other inline flag syntax is not portable: other letters such as `m`, `x`, or `u`, a flag group after the start of the pattern, a second flag group, a scoped group such as `(?i:...)`, or a negation such as `(?-i)`. An SDK may reject such a pattern with `unsupported-pattern`.
- Literal strings that look like patterns never reach a matcher.

## 9. Defaults

- Preservation mode applies valid defaults to missing optional values, including nested and referenced values, when the resulting arguments still satisfy the complete source. If an inserted default would violate an ancestor assertion, the original valid input is kept.
- A default never makes a required field optional.
- Invalid, conflicting, or nonterminating defaults fail at construction in preservation mode.
- Suppression mode removes `default` annotations at schema positions only and never changes requiredness.
- Defaults are annotations, so a validation-only consumer must not reject a schema solely for an invalid default.

## 10. Native models and export

Native models are projections of the source document.

- Tool ingress accepts unknown type names, and Python models preserve field names such as `_id` and `model_config` through aliases.
- When `allOf` declares a nested object, Python builds it from the branch schema even if the closure policy added a `true` placeholder for its name.
- TypeScript builds Zod 4 models. Zod 3 is not supported.
- Exporting a converted model returns the source document, not a round trip through the native model.
- A structural edit to a converted model that would invalidate source assertions fails; edit the JSON Schema and convert again. Annotation edits keep source export.

## 11. Provider projections

- Agentic adapters validate arguments against the source before execution.
- A source the strict projection cannot express (`strict.unsupported`) gets no placeholder omission: a `null` its source rejects stays rejected, whatever omitting it would yield. `executeAccepted` in the case files records that outcome for `input`, and `output` records only the omission a strict declaration would make.
- The strict projection rejects a union (`strict.unsupported`) unless at most one branch can accept an object and at most one can accept an array. Only an explicit `type`, `const`, `enum`, or `false` rules a branch out. Omission then drops exactly the placeholders the projection added.
- Raw declaration adapters forward normalized arguments and rely on backend validation.
- Strict structured-output projections keep optional fields as required nullable placeholders, omit placeholder nulls before execution, and validate the restored arguments against the source.
- When a provider requires property aliases, restoration follows compositions, arrays, and tuple tails. Ambiguous open namespaces, conflicting alias locations, and literal or name assertions that cannot survive renaming fail at construction.
- A provider that cannot represent a source fails at construction rather than emitting a lossy declaration. `unsupportedProviders` in the case files records these outcomes.
- TypeSafe publishes questions, not lossless declarations.

## 12. Limits

Construction rejects a document deeper than 128 JSON levels, counting the root as level one and including maps and arrays.

Construction also enforces the limits in `contract.json`: reference chain depth, node depth, dereferenced node count, and the null-acceptance check budget.

## 13. Errors

Construction errors carry one of these codes:

| Code                            | Cause                                                     |
| ------------------------------- | --------------------------------------------------------- |
| `unsupported-dialect`           | `$schema` outside the supported list, or not a string     |
| `unsupported-vocabulary`        | An unsupported keyword or dialect combination             |
| `unsupported-pattern`           | A pattern outside the pattern rules                       |
| `nonproductive-reference-cycle` | A cycle that makes no progress through the input          |
| `unresolved-reference`          | A missing local target or any remote reference            |
| `ambiguous-reference`           | Duplicate resource or anchor identifiers                  |
| `invalid-composition`           | `allOf`, `anyOf`, or `oneOf` that is not a nonempty array |
| `invalid-schema-map`            | An active schema map with a non-object value              |
| `invalid-keyword`               | A keyword value, or a schema, of the wrong kind           |
| `invalid-default`               | A default that fails its schema, conflicts, or never ends |

Every active schema map, including `$defs` and `definitions`, must be an object or construction fails with `invalid-schema-map`.

## 14. Verification

| Evidence                          | What it proves                                                                                                                                 |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Case files in this directory      | Reviewed expected answers. Never regenerate them with the implementation under test.                                                           |
| `test/json-schema-corpus.test.ts` | Case files are consistent with each other and with `contract.json`.                                                                            |
| `test/json-schema-oracle.ts`      | An independent Ajv grader applying this contract's dialect table, format profile, and leading pattern flag group.                              |
| `generated/` constants            | Derived from `contract.json` by `generate-contract-constants.ts`.                                                                              |
| `check-sdk-parity.ts`             | Compares construction and validation on compatible required and optional official groups, reviewed cases and seeded inputs.                    |
| `official-deviations.json`        | For each deviating required group and dialect, `rejected` means construction failed and each digit otherwise records one answer in test order. |
| Official suite lane               | Runs the pinned JSON-Schema-Test-Suite through the Ajv oracle for drift. Informational, never gating.                                          |

The gate checks the reviewed format, encoding and pattern answers directly.
Optional groups compare only the SDKs and never use deviations.
For each schema declaring `type: object`, TypeScript conversion after `ToolSchema` ingress and both Python builders (`json_schema_to_model` and `pydantic_model_from_param_schema`) must agree with direct conversion on construction.
The gate compares construction outcomes without comparing error codes.
The SDK tests use shared rows to exercise nonfinite inputs directly because JSON cannot encode them.

The investigation that produced this contract is recorded in [`provenance/investigation-history.json`](./provenance/investigation-history.json). No test reads it.
