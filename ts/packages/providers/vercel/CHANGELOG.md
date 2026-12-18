# @composio/vercel

## 0.14.2

### Patch Changes

- Updated dependencies [c7d7150]
- Updated dependencies [d3ff576]
- Updated dependencies [88cd76e]
- Updated dependencies [680bd95]
- Updated dependencies [6fcde9e]
  - @composio/core@0.36.0

## 0.14.1

### Patch Changes

- Updated dependencies [f664bb0]
- Updated dependencies [4937355]
- Updated dependencies [2091be8]
  - @composio/core@0.35.0

## 0.14.0

### Minor Changes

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

## 0.13.0

### Minor Changes

- adf6b02: Show the model each tool's JSON Schema as is. The provider now passes the schema to the AI SDK with `jsonSchema()`, so keywords a Zod schema cannot carry, such as `format: "binary"`, `contentEncoding`, `contentMediaType`, `title`, `default`, and `examples`, reach the model. Internal `$ref`s are still inlined first. Tool-call arguments are validated with the same Zod schema as before, so the values a tool accepts and rejects are unchanged.

  In strict mode the model now sees the output of the strict rewrite itself rather than a Zod rendering of it. Zod adds a `pattern` next to formats such as `email`, and strict structured outputs reject the one it adds for `email`, so a strict request with an email parameter would have failed once Zod forwarded more of the schema.

  `tool.inputSchema` is now an AI SDK `Schema` instead of a Zod schema. Code that called `inputSchema.safeParse()` directly can validate with `asSchema(tool.inputSchema).validate(value)` from `ai`.

## 0.12.1

### Patch Changes

- 20aaa95: Accept the upcoming core prerelease and the upstream versions already used to build and test providers.

## 0.12.0

### Minor Changes

- 9447932: Dereference internal $ref/$defs in tool input schemas before provider translation, so properties reachable only through a reference keep their types and validation instead of degrading to untyped (z.any) or being emitted as a dangling reference.

  This changes the JSON Schema these providers emit for $ref-using tools. Downstream snapshot tests on tool definitions will see diffs. Schemas the Composio API ships with a $ref but no $defs block (e.g. GMAIL_FETCH_EMAILS) degrade to a permissive object schema rather than throwing. The strict-structured-outputs path of @composio/openai-agents is unchanged — OpenAI supports $defs/$ref natively, including recursion.

## 0.11.2

### Patch Changes

- db7b576: Declare Node.js 22.22.3 as the minimum supported runtime for every published TypeScript package so package managers surface incompatible runtimes before users encounter ESM loading failures.
- 04817cb: Fix strict-mode tool schemas for OpenAI structured outputs. Strict normalization now applies OpenAI's contract at every depth (nested objects, `anyOf` branches, array items, inlined `$ref`/`$defs`): every object lists all of its properties in `required` and sets `additionalProperties: false`, so tools with nested or optional parameters no longer produce schemas the API rejects with a 400. Optional parameters are no longer dropped: they stay available and are widened to accept `null`, the emulation of optional fields OpenAI documents, and the strict providers drop a `null` argument the tool's own schema does not accept before executing the tool. Tools whose schema strict mode cannot express (objects with arbitrary keys, `allOf`, `prefixItems`, unresolved `$ref`s) are sent without strict mode with a warning naming the tool and path, instead of being narrowed. `@composio/core` exports the new `toStrictJsonSchema()` and `omitNullToolArguments()` utilities; `removeNonRequiredProperties` is unchanged for other callers. The Python `OpenAIResponsesProvider` gains a matching opt-in `strict=True` constructor flag that also emits `strict: true` on the wrapped tool.

## 0.11.1

### Patch Changes

- fa933a6: Fix the `homepage` links in these packages' `package.json`. They pointed at `github.com/ComposioHQ/composio/tree/main/...`, but the default branch is `next` and no `main` branch exists, so every link 404'd on npm and in editor tooltips. They now point at `tree/next/...`.

## 0.11.0

### Minor Changes

- 9ffc696: Add AI SDK 7 support to `@composio/vercel`. The `ai` peer dependency range is now `^6.0.0 || ^7.0.0` (AI SDK 5 is no longer supported; both v6 and v7 are covered by e2e compatibility tests).

## 0.10.0

### Minor Changes

- 025a657: Drop CommonJS entrypoints and publish the TypeScript SDK packages as ESM-only packages. This is a breaking change within the existing 0.x release line: consumers must use Node.js 22.22.3 or newer. CommonJS callers can only rely on Node's native `require(esm)` interop, and the SDK no longer ships custom CommonJS compatibility machinery or `.cjs` artifacts.

## 0.9.3

### Patch Changes

- ce4b213: fix(providers): normalize string tool-call arguments across all providers

  Models occasionally emit tool-call arguments as a JSON string instead of an
  object (most visibly with `COMPOSIO_MULTI_EXECUTE_TOOL` on the Vercel AI SDK),
  which broke downstream validation with errors like
  `tool_use.input: Input should be a valid dictionary`.

  `@composio/core` now exposes a single `normalizeToolArguments` helper, and every
  provider routes model-supplied arguments through it. Object payloads pass
  through unchanged, JSON strings are parsed, empty/`null` payloads become `{}`,
  and anything that cannot resolve to an object throws a typed
  `ComposioInvalidToolArgumentsError` instead of a raw `SyntaxError` or a silently
  forwarded malformed string. This replaces the inconsistent per-provider guards
  that previously existed only in vercel, cloudflare and openai-agents.

## 0.9.2

### Patch Changes

- Updated dependencies [42ebff3]
  - @composio/core@0.10.0

## 0.9.1

### Patch Changes

- Updated dependencies [84a3a07]
- Updated dependencies [c358ffa]
  - @composio/core@0.9.1

## 0.9.0

### Minor Changes

- Bumped to align with `@composio/core@0.9.0` for the Tool Router release train. No public-API change in this provider package.

### Patch Changes

- Updated dependencies [c9b6525]
- Updated dependencies [cc673b6]
- Updated dependencies [9f14971]
- Updated dependencies [81f8027]
- Updated dependencies [711a703]
- Updated dependencies [bccd32b]
- Updated dependencies [bccd32b]
- Updated dependencies [07c9bab]
- Updated dependencies [3ece424]
  - @composio/core@0.9.0

## 0.8.1

### Patch Changes

- Updated dependencies [6b986cd]
- Updated dependencies [1c3276b]
  - @composio/core@0.8.1

## 0.8.0

### Minor Changes

- Bumped to align with `@composio/core@0.8.0` for the file-upload allowlist release train. No public-API change in this package.

### Patch Changes

- Updated dependencies [ebc9778]
  - @composio/core@0.8.0

## 0.6.11

### Patch Changes

- Updated dependencies [27ed0c9]
  - @composio/core@0.6.11

## 0.6.10

### Patch Changes

- Updated dependencies [670ecc9]
  - @composio/core@0.6.10

## 0.6.9

### Patch Changes

- Updated dependencies [5b5723a]
  - @composio/core@0.6.9

## 0.6.8

### Patch Changes

- Updated dependencies [2b19ae9]
  - @composio/core@0.6.8

## 0.6.7

### Patch Changes

- Updated dependencies [8dc5568]
  - @composio/core@0.6.7

## 0.6.6

### Patch Changes

- Updated dependencies [e1f6516]
  - @composio/core@0.6.6

## 0.6.5

### Patch Changes

- Updated dependencies [476d451]
- Updated dependencies
  - @composio/core@0.6.5

## 0.6.5-alpha.0

### Patch Changes

- Updated dependencies
  - @composio/core@0.6.5-alpha.0

## 0.6.4

### Patch Changes

- Updated dependencies [e3f1f6c]
  - @composio/core@0.6.4

## 0.6.3

### Patch Changes

- Updated dependencies [087385d]
  - @composio/core@0.6.3

## 0.6.2

### Patch Changes

- @composio/core@0.6.2

## 0.6.1

### Patch Changes

- Updated dependencies [e746383]
  - @composio/core@0.6.1

## 0.6.0

### Minor Changes

- Breaking: Fixes for cloudflare support, webhook verification and other fixes

### Patch Changes

- Updated dependencies
  - @composio/core@0.6.0

## 0.5.5

### Patch Changes

- Updated dependencies [b132aad]
  - @composio/core@0.5.5

## 0.5.4

### Patch Changes

- Updated dependencies [b3f5875]
  - @composio/core@0.5.4

## 0.5.3

### Patch Changes

- Updated dependencies [498505d]
  - @composio/core@0.5.3

## 0.5.2

### Patch Changes

- Updated dependencies [277f02b]
  - @composio/core@0.5.2

## 0.5.1

### Patch Changes

- Updated dependencies [3055048]
  - @composio/core@0.5.1

## 0.5.0

### Minor Changes

- d80f3e2: Bump core dependency to 0.5.0

## 0.4.0

### Minor Changes

- c7e1217: Add support for dedicated tools for tool router
- 37a89ab: Bump @composio/vercel to minor version.

### Patch Changes

- Updated dependencies [c7e1217]
  - @composio/core@0.4.0

## 0.3.4

### Patch Changes

- Updated dependencies [019f54f]
  - @composio/core@0.3.4

## 0.3.3

### Patch Changes

- Updated dependencies [a76b002]
  - @composio/core@0.3.3

## 0.3.2

### Patch Changes

- Updated dependencies [69cfede]
  - @composio/core@0.3.2

## 0.3.1

### Patch Changes

- Updated dependencies [73db5f5]
  - @composio/core@0.3.1

## 0.3.0

### Patch Changes

- Updated dependencies
  - @composio/core@0.3.0

## 0.2.19

### Patch Changes

- Updated dependencies [07551cd]
- Updated dependencies [9e002c5]
- Updated dependencies [f0e67c4]
- Updated dependencies [31521bd]
- Updated dependencies [9e002c5]
  - @composio/core@0.2.7

## 0.2.19-alpha.4

### Patch Changes

- Updated dependencies [07551cd]
  - @composio/core@0.2.7-alpha.4

## 0.2.19-alpha.3

### Patch Changes

- Updated dependencies [f0e67c4]
  - @composio/core@0.2.7-alpha.3

## 0.2.19-alpha.2

### Patch Changes

- Updated dependencies [31521bd]
  - @composio/core@0.2.7-alpha.2

## 0.2.19-alpha.1

### Patch Changes

- Updated dependencies
  - @composio/core@0.2.7-alpha.1

## 0.2.19-alpha.0

### Patch Changes

- Updated dependencies
  - @composio/core@0.2.7-alpha.0

## 0.2.18

### Patch Changes

- b5cc23f: Fix dangerously skip version check in non agentic providers, Throw error instead of process.exit when api key doesn't exist, bump zod-to-json-schema to 3.25.0, which supports "zod/3"
- Updated dependencies [b5cc23f]
  - @composio/core@0.2.6

## 0.2.17

### Patch Changes

- e2762f2: Fix non-agentic providers to work without specifying versions
- Updated dependencies [e2762f2]
  - @composio/core@0.2.5

## 0.2.16

### Patch Changes

- Updated dependencies [97c4138]
  - @composio/core@0.2.4

## 0.2.15

### Patch Changes

- Updated dependencies [f88ab99]
  - @composio/core@0.2.3

## 0.2.14

### Patch Changes

- cfc2c50: Update zod version to 4
- Updated dependencies [cfc2c50]
  - @composio/core@0.2.2

## 0.2.13

### Patch Changes

- Updated dependencies [6135896]
  - @composio/core@0.2.1

## 0.2.12

### Patch Changes

- 157bf7b: ### Added
  - **Version validation for manual tool execution**: Tools now require explicit toolkit version specification when executing manually to prevent unexpected behavior from `latest` version changes
  - **New `dangerously_skip_version_check` parameter** (Python) / `dangerouslySkipVersionCheck` (TypeScript): Optional flag to bypass version validation (use with caution)
  - **`ToolVersionRequiredError` exception** (Python): Raised when attempting to execute tools with `latest` version without skip flag, includes helpful error messages with 4 possible fixes
  - **`ComposioToolVersionRequiredError` error** (TypeScript): Parallel implementation for TypeScript SDK with detailed error context and resolution suggestions
  - **Comprehensive test coverage**: Added 19 new test methods in Python covering all tool execution scenarios including version resolution, error handling, modifiers, and environment variables

  ### Changed
  - **Tool execution behavior**: Manual execution via `tools.execute()` now validates toolkit versions before API calls
  - **Agentic provider flows**: Automatically set `dangerously_skip_version_check=True` internally to maintain backward compatibility for framework integrations
  - **Instance-level version resolution**: Both `execute()` and `_execute_tool()` methods now consistently resolve versions from instance-level `toolkit_versions` configuration
  - **Modifier support**: Added `dangerously_skip_version_check` to modifier parameter types for complete flow coverage
  - **Test version format**: Updated all test files to use production date-based version format (`20251201_XX`) instead of semantic versioning

  ### Fixed
  - **Consistent version handling**: Removed `toolkit_versions` parameter from `_execute_tool()` in favor of instance-level configuration, ensuring consistent version resolution across the SDK
  - **Code formatting**: Applied ruff formatting to all modified Python files
  - **Array parsing to ZodSchema**: Fixes in json-schema-to-zod to parse array without properties and with properties

  ### Migration Guide

  When manually executing tools, you must now specify toolkit versions:

  **Option 1: Pass explicit version parameter**

  ```python
  tools.execute("GITHUB_CREATE_ISSUE",
      arguments={...},
      version="20251201_01"
  )
  ```

  **Option 2: Configure at SDK initialization**

  ```python
  tools = Tools(client, provider,
      toolkit_versions={"github": "20251201_01"}
  )
  ```

  **Option 3: Use environment variables**

  ```bash
  export COMPOSIO_TOOLKIT_VERSION_GITHUB=20251201_01
  ```

  **Option 4: Skip validation (not recommended)**

  ```python
  tools.execute("GITHUB_CREATE_ISSUE",
      arguments={...},
      dangerously_skip_version_check=True
  )
  ```

  ### Developer Notes
  - Agentic framework integrations (LangChain, CrewAI, etc.) are not affected as they automatically use the skip flag
  - The `latest` version can still be used with the skip flag, but specific versions are strongly recommended
  - Error messages include all available resolution options for better developer experience

- Updated dependencies [157bf7b]
  - @composio/core@0.2.0

## 0.2.11

### Patch Changes

- Updated dependencies [8741165]
  - @composio/core@0.1.55

## 0.2.10

### Patch Changes

- Updated dependencies [e5b9db3]
  - @composio/core@0.1.54

## 0.2.9

### Patch Changes

- 9a1b0e9: - Adds the new experiemntal ToolRouter, Deprecates the existing MCP experience and adds the new MCP components.
  - The old MCP components can be accessed via `deprecated.mcp` until the next release, where it will get removed.
  - Fixes `toolkits.list` and `toolkits.get` methods to add `description` to connection fields
- Updated dependencies [9a1b0e9]
  - @composio/core@0.1.53

## 0.2.8

### Patch Changes

- 7077cee: Add tool versioning support
- Updated dependencies [7077cee]
  - @composio/core@0.1.52

## 0.2.7

### Patch Changes

- Updated dependencies [b9b005a]
  - @composio/core@0.1.51

## 0.2.6

### Patch Changes

- @composio/core@0.1.50

## 0.2.5

### Patch Changes

- Updated dependencies [5027e18]
  - @composio/core@0.1.49

## 0.2.4

### Patch Changes

- Updated dependencies [bb32cc2]
  - @composio/core@0.1.48

## 0.2.3

### Patch Changes

- Updated dependencies [05ce9c6]
  - @composio/core@0.1.47

## 0.2.2

### Patch Changes

- Updated dependencies [ee12d25]
- Updated dependencies [9458513]
  - @composio/core@0.1.46

## 0.2.1

### Patch Changes

- @composio/core@0.1.45

## 0.2.0

### Minor Changes

- 69cb3d2: Add support for ai-sdk v5

## 0.1.44

### Patch Changes

- b4b8b94: Fix telemetry flags and disable when passed
- Updated dependencies [b4b8b94]
  - @composio/core@0.1.44

## 0.1.43

### Patch Changes

- eb7691e: Add strict mode to vercel provider
- Updated dependencies [eb7691e]
  - @composio/core@0.1.43

## 0.1.42

### Patch Changes

- @composio/core@0.1.42

## 0.1.41

### Patch Changes

- 025600f: Bump composio client version to 0.1.0-alpha.31
- Updated dependencies [025600f]
  - @composio/core@0.1.41

## 0.1.40

### Patch Changes

- 1664c34: Fix auth config creation/updation methods to accept tool access configs
- Updated dependencies [1664c34]
  - @composio/core@0.1.40

## 0.1.39

### Patch Changes

- Fix jsonSchema to zod parsing which used to eliminate min/max and examples proeperties
- Updated dependencies
  - @composio/core@0.1.39

## 0.1.38

### Patch Changes

- 6c980ad: Add generics for CLI trigger type generation
- Updated dependencies [6c980ad]
  - @composio/core@0.1.38

## 0.1.37

### Patch Changes

- 09c4a26: Fix issues with tools.execute requiring userId for no auth apps
- Updated dependencies [09c4a26]
  - @composio/core@0.1.37

## 0.1.36

### Patch Changes

- 7276d1e: Fix issues with json schema to zod parsing causing nested objects to be marked as required
- c223e54: Fix file upload handlers
- 7276d1e: Fix issues with objects with default values being marked as required
- 9a10986: Fix: Relax strict type/schema validations on API responses
- 06612f5: Downgrade chalk to v4 to allow CJS as well
- cb1b401: Update composio api client to latest version
- da57771: dont't validate if authConfigIds is provided
- 91c3647: Update deps
- b001330: Fix package bumps
- 77e96e4: Fix JSON Schema to Zod Parsing
- ea79c18: Bump packages
- cb1b401: Bump packages for authconfig fixes
- ea79c18: Update packages
- a79dfac: Relax connected account schema parsing
- Create stable release
- ea79c18: Fix: Gracefully handle connected account responses for missing fields
- 91c3647: Fix proxy execute params and bump langchain packages
- ea79c18: Bump packages
- Updated dependencies [7276d1e]
- Updated dependencies [c223e54]
- Updated dependencies [7276d1e]
- Updated dependencies [9a10986]
- Updated dependencies [06612f5]
- Updated dependencies [cb1b401]
- Updated dependencies [da57771]
- Updated dependencies [91c3647]
- Updated dependencies [b001330]
- Updated dependencies [77e96e4]
- Updated dependencies [ea79c18]
- Updated dependencies [cb1b401]
- Updated dependencies [ea79c18]
- Updated dependencies [a79dfac]
- Updated dependencies
- Updated dependencies [ea79c18]
- Updated dependencies [91c3647]
- Updated dependencies [ea79c18]
  - @composio/core@0.1.36

## 0.1.36-next.13

### Patch Changes

- 77e96e4: Fix JSON Schema to Zod Parsing
- Updated dependencies [77e96e4]
  - @composio/core@0.1.36-next.13

## 0.1.36-next.12

### Patch Changes

- Update deps
- Updated dependencies
  - @composio/core@0.1.36-next.12

## 0.1.36-next.11

### Patch Changes

- Fix proxy execute params and bump langchain packages
- Updated dependencies
  - @composio/core@0.1.36-next.11

## 0.1.36-next.10

### Patch Changes

- Fix: Relax strict type/schema validations on API responses
- Updated dependencies
  - @composio/core@0.1.36-next.10

## 0.1.36-next.9

### Patch Changes

- 9fa49ec: Update composio api client to latest version
- Bump packages for authconfig fixes
- Updated dependencies [9fa49ec]
- Updated dependencies
  - @composio/core@0.1.36-next.9

## 0.1.36-next.8

### Patch Changes

- Fix package bumps
- Updated dependencies
  - @composio/core@0.1.36-next.8

## 0.1.36-next.7

### Patch Changes

- da57771: dont't validate if authConfigIds is provided
- Updated dependencies [da57771]
  - @composio/core@0.1.36-next.7

## 0.1.36-next.6

### Patch Changes

- 06612f5: Downgrade chalk to v4 to allow CJS as well
- Relax connected account schema parsing
- Updated dependencies [06612f5]
- Updated dependencies
  - @composio/core@0.1.36-next.6

## 0.1.36-next.5

### Patch Changes

- dd630fe: Bump packages
- Bump packages
- Updated dependencies [dd630fe]
- Updated dependencies
  - @composio/core@0.1.36-next.5

## 0.1.36-next.4

### Patch Changes

- Update packages
- Updated dependencies
  - @composio/core@0.1.36-next.4

## 0.1.36-next.3

### Patch Changes

- Fix: Gracefully handle connected account responses for missing fields
- Updated dependencies
  - @composio/core@0.1.36-next.3

## 0.1.36-next.2

### Patch Changes

- Fix issues with objects with default values being marked as required
- Updated dependencies
  - @composio/core@0.1.36-next.2

## 0.1.36-next.1

### Patch Changes

- Fix issues with json schema to zod parsing causing nested objects to be marked as required
- Updated dependencies
  - @composio/core@0.1.36-next.1

## 0.1.36-next.0

### Patch Changes

- Fix file upload handlers
- Updated dependencies
  - @composio/core@0.1.36-next.0

## 0.1.35

### Patch Changes

- git status
- Updated dependencies
  - @composio/core@0.1.35

## 0.1.34

### Patch Changes

- Add exports for connection request
- Updated dependencies
  - @composio/core@0.1.34

## 0.1.33

### Patch Changes

- Fix types and exports
- Updated dependencies
  - @composio/core@0.1.33

## 0.1.32

### Patch Changes

- Add support for File type in uploading files
- Updated dependencies
  - @composio/core@0.1.32

## 0.1.31

### Patch Changes

- e660385: Fix file upload / download
- Updated dependencies [e660385]
  - @composio/core@0.1.31

## 0.1.30

### Patch Changes

- Improved support for file handling
- Updated dependencies
  - @composio/core@0.1.30

## 0.1.29

### Patch Changes

- Add file upload / download modifiers
- Updated dependencies
  - @composio/core@0.1.29

## 0.1.28

### Patch Changes

- Add MCP support for providers
- Updated dependencies
  - @composio/core@0.1.28

## 0.1.27

### Patch Changes

- Remove cusrsor and important flags from tools.get
- Updated dependencies
  - @composio/core@0.1.27

## 0.1.26

### Patch Changes

- Fix function signatures for toolkits auth fields
- Updated dependencies
  - @composio/core@0.1.26

## 0.1.25

### Patch Changes

- Add MCP server to composio SDk
- Updated dependencies
  - @composio/core@0.1.25

## 0.1.24

### Patch Changes

- Fix auth schemes for creating connected accounts
- Updated dependencies
  - @composio/core@0.1.24

## 0.1.23

### Patch Changes

- Improvements in DX in triggers and bug fixes in tools
- Updated dependencies
  - @composio/core@0.1.23

## 0.1.22

### Patch Changes

- Adds support for connected accounts allowMultiple flag, and other improvements
- Updated dependencies
  - @composio/core@0.1.22

## 0.1.21

### Patch Changes

- Add host name support in SDK
- Updated dependencies
  - @composio/core@0.1.21

## 0.1.20

### Patch Changes

- 1ab34ef: Fix json schema support in tools
- Updated dependencies [1ab34ef]
  - @composio/core@0.1.20

## 0.1.19

### Patch Changes

- c8e89d5: Fix telemetry transport
- Updated dependencies [c8e89d5]
  - @composio/core@0.1.19

## 0.1.18

### Patch Changes

- 37a1f01: Feat better connected account creation flow
- Updated dependencies [37a1f01]
  - @composio/core@0.1.18

## 0.1.17

### Patch Changes

- df31cc2: Fix json schema parsing
- Updated dependencies [df31cc2]
  - @composio/core@0.1.17

## 0.1.16

### Patch Changes

- f943ba4: Export all the types from the core SDK
- Updated dependencies [f943ba4]
  - @composio/core@0.1.16

## 0.1.15

### Patch Changes

- 208e320: Update json schema transformations issues related to strict mode
- Updated dependencies [208e320]
  - @composio/core@0.1.15

## 0.1.14

### Patch Changes

- 4ddfafc: Add json schema to zod schema
- Updated dependencies [4ddfafc]
  - @composio/core@0.1.14

## 0.1.13

### Patch Changes

- 040b5a4: Ability to create sessions for transferring request ids
- Updated dependencies [040b5a4]
  - @composio/core@0.1.13

## 0.1.12

### Patch Changes

- c1443db: Improved error handling and telemetry
- b121e73: Update packages to stable version
- f144202: Update tsdocs across all the functions
- ba8d991: Fix initiate connection flows and api issues
- ca59bcd: Update documentations and fix API discrepencies
- e51680c: Fix versioning with changesets
- 0b15376: Add custom toolkit examples
- de3f522: Stable version with test coverage and other stuff
- a2f9537: Update tools.get to accept discriminated unions
- 83a0d15: Test github ci publish
- eeec413: Rename modifiers, add docs and other miscellanious improvements
- Updated dependencies [c1443db]
- Updated dependencies [b121e73]
- Updated dependencies [f144202]
- Updated dependencies [ba8d991]
- Updated dependencies [ca59bcd]
- Updated dependencies [e51680c]
- Updated dependencies [0b15376]
- Updated dependencies [de3f522]
- Updated dependencies [a2f9537]
- Updated dependencies [83a0d15]
- Updated dependencies [eeec413]
  - @composio/core@0.1.12

## 0.1.12-alpha.16

### Patch Changes

- 0b15376: Add custom toolkit examples
- Updated dependencies [0b15376]
  - @composio/core@0.1.12-alpha.16

## 0.1.12-alpha.15

### Patch Changes

- f144202: Update tsdocs across all the functions
- Updated dependencies [f144202]
  - @composio/core@0.1.12-alpha.15

## 0.1.12-alpha.14

### Patch Changes

- 83a0d15: Test github ci publish
- Updated dependencies [83a0d15]
  - @composio/core@0.1.12-alpha.14

## 0.1.12-alpha.13

### Patch Changes

- a2f9537: Update tools.get to accept discriminated unions
- Updated dependencies [a2f9537]
  - @composio/core@0.1.12-alpha.13

## 0.1.12-alpha.12

### Patch Changes

- de3f522: Stable version with test coverage and other stuff
- Updated dependencies [de3f522]
  - @composio/core@0.1.12-alpha.12

## 0.1.12-alpha.11

### Patch Changes

- Improved error handling and telemetry
- Updated dependencies
  - @composio/core@0.1.12-alpha.11

## 0.1.12-alpha.10

### Patch Changes

- eeec413: Rename modifiers, add docs and other miscellanious improvements
- Updated dependencies [eeec413]
  - @composio/core@0.1.12-alpha.10

## 0.1.12-alpha.9

### Patch Changes

- ba8d991: Fix initiate connection flows and api issues
- Updated dependencies [ba8d991]
  - @composio/core@0.1.12-alpha.9

## 0.1.12-alpha.8

### Patch Changes

- ca59bcd: Update documentations and fix API discrepencies
- Updated dependencies [ca59bcd]
  - @composio/core@0.1.12-alpha.8

## 0.1.12-alpha.7

### Patch Changes

- e51680c: Fix versioning with changesets
- Updated dependencies [e51680c]
  - @composio/core@0.1.12-alpha.7
