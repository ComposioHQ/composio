# @composio/eve

## 0.2.2

### Patch Changes

- Updated dependencies [c7d7150]
- Updated dependencies [d3ff576]
- Updated dependencies [88cd76e]
- Updated dependencies [680bd95]
- Updated dependencies [6fcde9e]
  - @composio/core@0.36.0

## 0.2.1

### Patch Changes

- 4937355: `requireApprovalForTools` now reads the tools inside a multi-execute call through `@composio/core`'s shared helper. Which calls need approval is unchanged.
- Updated dependencies [f664bb0]
- Updated dependencies [4937355]
- Updated dependencies [2091be8]
  - @composio/core@0.35.0

## 0.2.0

### Minor Changes

- 3ebc1fe: Refresh TypeScript SDK and provider dependencies.
- 43cbe6b: Both SDKs now interpret tool input schemas under one written contract, version 1 (`test/fixtures/json-schema/CONTRACT.md`), and read the same regression data. Schemas the contract does not support fail when a tool is built, with an error that names the fix, instead of failing or silently misbehaving when the tool runs.

  Dialects: a schema without `$schema` uses Draft 7. A declared `$schema` must exactly match a Draft 7 or Draft 2020-12 URI. Draft 3, 4, 6, 2019-09, any other URI, and a non-string `$schema` now fail with `unsupported-dialect`, including inside definitions no reference uses; the message names both supported URIs. A Draft 2020-12 subschema inside a Draft 7 document fails once a reference reaches it. `$recursiveRef` and `$recursiveAnchor` are plain data. OpenAPI 3.0 annotations (`nullable`, boolean `exclusiveMinimum`/`exclusiveMaximum`, `min`/`max`, `format: int64`, `contentEncoding: base64`) still apply under both dialects.

  Construction also rejects unresolved or remote references, reference cycles that make no progress through the input, `$dynamicRef`, patterns that cannot be evaluated safely or are longer than 1,024 characters (newly enforced in Python), and non-object values in active `properties`, `patternProperties`, `dependencies`, or `dependentSchemas` maps (new in TypeScript; Python raised an unhandled error before).

  Validation follows JSON types: booleans are not integers and strings are not coerced into numbers, so Python no longer applies Pydantic coercions. RFC 3339 `time` and `date-time` values require a zone. In preservation mode, invalid, conflicting, or nonterminating defaults fail at construction; suppression mode removes default annotations without changing which fields are required. Exporting a converted model returns the source schema; a structural edit to a converted model fails, so edit the JSON Schema and convert again.

  TypeScript supports Zod 4 only. `@composio/json-schema-to-zod` returns Zod 4 schemas from its main entry, keeps `/v4` as a deprecated alias, and drops the Zod 3 backend. Custom tools whose `inputParams` or `outputParams` are Zod 3 schemas throw `Custom tool schemas must use Zod 4`; rebuild them with Zod 4.1.13 or later, or pass a JSON Schema document. The Zod peer range for core, slim, and the converter is now `>=4.1.13 <5`, and `@composio/core` no longer depends on `zod-to-json-schema`.

  The TypeScript converter prepares a shared reference index for nested validators, so each nested validator can use the index without cloning the enclosing schema. Default conflict checks use the contract’s construction work limit.

  Providers: agentic adapters in both SDKs validate arguments against the source schema before the tool runs, so invalid arguments now raise a validation error on the client instead of reaching the backend. The strict structured-output projection keeps optional fields as nullable placeholders instead of deleting them, and restores arguments against the original schema. `@composio/langchain` registers its tools with a `z.any()` schema that validates through the converted model and carries the JSON Schema declaration as metadata; code that reads fields from `tool.schema` sees `z.any()`. `@composio/anthropic` and both TypeSafe providers reject schemas whose property aliases would sit under dynamic keys, or whose references are missing or recursive. TypeSafe also rejects root `not`, `if`, `dependencies`, `dependentRequired`, and `dependentSchemas`, and still publishes questions rather than lossless declarations. Python LangChain and LangGraph fail when their native serializer cannot preserve a schema. The TypeScript Google ADK provider validates call arguments against its declaration before executing. TypeScript providers and `@composio/experimental` require this core release through their `workspace:^` peer.

  OpenAI Responses: when the same provider fetches different schemas for a tool name, pass the original tool declarations in the TypeScript execution options or as Python `tools=`. Each strict call then restores and validates arguments against the exact declaration used for that request. Calls with an unambiguous schema can keep their existing signatures.

  Python Gemini: `GeminiProvider` returns native, noncallable Google GenAI tools whose declarations include defaults. Use manual function calling and pass the fetched tools to `handle_response(response, tools=tools)`; the Gemini provider README shows the loop. Invalid arguments come back to the model as an error function response it can correct, instead of raising. A second fetch of the same tool for the same user or session requires `tools=`. The previous automatic function-calling path discarded arguments before validation.

  Python `composio-claude-agent-sdk` now depends on `mcp>=1.23,<2` and validates arguments with the source schema before execution; failures return `is_error: True`.

### Patch Changes

- Updated dependencies [19b74f5]
- Updated dependencies [07d3f85]
- Updated dependencies [f5157ab]
- Updated dependencies [d404392]
- Updated dependencies [3ebc1fe]
- Updated dependencies [43cbe6b]
- Updated dependencies [85fe406]
- Updated dependencies [b8f5e4a]
- Updated dependencies [da79342]
  - @composio/core@0.34.0
  - @composio/json-schema-to-zod@0.5.0

## 0.1.0

### Minor Changes

- ce5a8a4: Add `@composio/eve`, the Composio provider for the eve agent framework (eve 1.4 or later, Node.js 24 or later). It ships `EveProvider`, `defineComposioTools`, `requireApprovalForTools`, `denyEveToolCall`, and the `(ctx, next)` hook types that `@composio/experimental/eve` exported. Change imports from `@composio/experimental/eve` to `@composio/eve`. Compared with `@composio/experimental/eve`, eve rebuilds the tools after a restart, so a call waiting for approval resumes in the new process, and every wrapped tool applies eve's `steered()` policy: while someone else's message steers the turn, eve asks the turn's caller before a Composio tool runs on their connected accounts.

### Patch Changes

- b68c6d0: Refresh TypeScript runtime and provider test dependencies, including the core OpenAI client and the Cloudflare Workers types. Update the Python release tooling to semver 3.1.3.
