# @composio/experimental

## 0.4.2

### Patch Changes

- Updated dependencies [c7d7150]
- Updated dependencies [d3ff576]
- Updated dependencies [88cd76e]
- Updated dependencies [680bd95]
- Updated dependencies [6fcde9e]
  - @composio/core@0.36.0

## 0.4.1

### Patch Changes

- 5f9a0ac: Update `typebox` to 1.4.8.
- Updated dependencies [f664bb0]
- Updated dependencies [4937355]
- Updated dependencies [2091be8]
  - @composio/core@0.35.0

## 0.4.0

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
- Updated dependencies [b8f5e4a]
- Updated dependencies [da79342]
  - @composio/core@0.34.0

## 0.3.0

### Minor Changes

- ce5a8a4: Remove the `@composio/experimental/eve` export and the optional `eve` peer dependency. The eve provider now ships as `@composio/eve` with the same exports; change imports from `@composio/experimental/eve` to `@composio/eve`.

### Patch Changes

- b68c6d0: Refresh TypeScript runtime and provider test dependencies, including the core OpenAI client and the Cloudflare Workers types. Update the Python release tooling to semver 3.1.3.

## 0.2.10

### Patch Changes

- 44414f1: Validate the HTTPS host when extracting Composio auth links in Pi and Eve.
- 1b88005: Simplify the Anthropic tool schema and experimental Pi hook type declarations. Use explicit code-point iteration in JSON Schema to Zod string validation.

## 0.2.9

### Patch Changes

- d5c1861: Update runtime dependencies, require patched Zod 4 releases where used directly, support Anthropic SDK 1.6, and update the AutoGen provider's FLAML dependency. Preserve Zod 3 compatibility fixtures and existing framework version boundaries.

## 0.2.8

### Patch Changes

- fd59eba: Update SDK and provider dependencies to compatible releases. Accept Anthropic SDK 0.132 and OpenAI Agents 0.20 in provider peer ranges, and add Pi coding-agent 1.x to the experimental provider's supported peer range.

## 0.2.7

### Patch Changes

- 1afd8be: Stop re-sending a workbench tool execution after a network failure. The Python `run_composio_tool` helper retried a timed-out or dropped request up to three more times, so a tool the backend had already run could repeat its side effect, such as sending the same email twice. It now returns the error after the first attempt; rate-limited (429) requests still retry.
- 31e8b3f: Report a failed tool execution and a call that needs user input as errors from the Python workbench helpers. `run_composio_tool` returned an empty error, which reads as success, for a `failed` execution without error text and for an `input_required` answer, and `proxy_execute` returned `(None, "")` for a proxied call that needs user input. Both now return a non-empty error. For `input_required` the error says that the call needs user input and was not executed, and `run_composio_tool` returns the questions as `input_requests` without the opaque `request_state`.

## 0.2.6

### Patch Changes

- 485c09d: Refresh runtime dependencies and support Anthropic SDK 0.127 in the Anthropic provider.

## 0.2.5

### Patch Changes

- 7055914: Move published dependency ranges to their current upstream releases: zod 4.5, openai 7.10, typebox 1.3.27, @mastra/schema-compat 1.3.8, and @cloudflare/workers-types 5.20260905. `@composio/anthropic` also accepts `@anthropic-ai/sdk` 0.124 as a peer, the line it is now tested against.
- 100d568: Stamp eve's durable callback descriptors on the tools `EveProvider` wraps. eve only stamps descriptors on `defineTool` calls it finds in an agent's own source, so tools built inside `node_modules` were rejected at resolve time and every Composio tool was dropped from the step. Each wrapped tool now persists only its slug and an id for the resolve that produced it, and re-attaches to that resolve's Composio executor when eve replays or resumes a parked call.

## 0.2.4

### Patch Changes

- 4e633d1: Update TypeBox to 1.3.18.

## 0.2.3

### Patch Changes

- db7b576: Declare Node.js 22.22.3 as the minimum supported runtime for every published TypeScript package so package managers surface incompatible runtimes before users encounter ESM loading failures.

## 0.2.2

### Patch Changes

- 4ceaede: Refresh the TypeBox runtime dependency.

## 0.2.1

### Patch Changes

- 503b50a: Refresh runtime dependencies across the TypeScript SDK packages.

## 0.2.0

### Minor Changes

- b07fcad: Add an eve provider: `EveProvider` makes `session.tools()` return eve-native `defineTool`s, `defineComposioTools` is the replay-safe `step.started` resolver, and `(ctx, next)` hooks can rewrite, deny, or transform Tool Router meta-tool calls.

  Preserve successful local-tool results when the remote half of a mixed `COMPOSIO_MULTI_EXECUTE_TOOL` batch fails at the transport layer, so callers can see which side effects already completed before retrying.

### Patch Changes

- 58bc93b: Refresh dependency ranges and lockfiles across the workspace.
- fa933a6: Fix the `homepage` links in these packages' `package.json`. They pointed at `github.com/ComposioHQ/composio/tree/main/...`, but the default branch is `next` and no `main` branch exists, so every link 404'd on npm and in editor tooltips. They now point at `tree/next/...`.

## 0.1.0

### Minor Changes

- d17a268: Add the experimental BYO local workbench helpers on the new `@composio/experimental/workbench` subpath.

  These let you run a Composio Tool Router session in a sandbox you own instead of Composio's hosted remote sandbox:

  - `experimental_createLocalWorkbenchSession(composio, session)` takes a caller-created session and returns `{ helperSource, env }`. It throws unless the session was created with `workbench: { enable: false }` (a local sandbox and the remote workbench cannot both run for one session).
  - `experimental_createWorkbenchEnv(options)` builds the environment variables the in-sandbox helper needs to reach Composio.
  - `experimental_createPythonWorkbenchHelperSource(options)` returns the Python helper source.

  The local workbench assumes code runs in the developer's sandbox and exposes Apollo-parity Python helpers for `run_composio_tool`, `invoke_llm`, `web_search`, and `proxy_execute`.

  > **Security caveat:** the helper authenticates with the developer's full _project_ API key, injected into the sandbox env as `COMPOSIO_API_KEY`. Any code or tool output running in the sandbox can read and exfiltrate it — treat the sandbox as your security boundary and rotate the key. A session-scoped `x-session-access-key` (so the long-lived project key never enters the sandbox) is the planned follow-up.

- d17a268: Add an experimental package with a Pi coding-agent provider, static Composio tool wrapping, and dynamic Tool Router session helpers.

### Patch Changes

- d17a268: Add `proxy_execute` to the experimental local workbench helper. The in-sandbox helper from `experimental_createLocalWorkbenchSession` (`@composio/experimental/workbench`) now exposes `proxy_execute(method, endpoint, toolkit, query_params=None, body=None, headers=None)` alongside `run_composio_tool`, `invoke_llm`, and `web_search`, so a local sandbox can make authenticated direct API calls to a connected toolkit when no pre-built tool exists. It posts to the public `…/session/{id}/proxy_execute` route with the session's project API key, and always returns a `(data, error)` tuple.
