# @composio/python-sdk

## 0.37.0

### Minor Changes

- 680bd95: Add types for two more webhook events from the platform's webhook contract: `composio.connected_account.activated`, sent when a connected account becomes active, and `composio.trigger.disabled`, sent when Composio disables a trigger on its own. In TypeScript, parse them with `ConnectionActivatedEventSchema` and `TriggerDisabledEventSchema`, or with `WebhookEventSchema`, which now covers both. `WebhookEventTypes` gains `CONNECTION_ACTIVATED` and `TRIGGER_DISABLED`. In Python, use the `ConnectionActivatedEvent` and `TriggerDisabledEvent` TypedDicts and the `is_connection_activated_event` and `is_trigger_disabled_event` guards. `WebhookEventType` gains the same two values. `triggers.parse()` handles these events as before and still returns them on the raw payload.

  In Python, `is_connection_expired_event`, `is_connection_activated_event`, and `is_trigger_disabled_event` now check the whole payload, not just its `type`. A guard returns `True` only when every field its TypedDict requires is present with the right type, without converting values such as `"false"` for a boolean. That's the same set of payloads the matching TypeScript schema accepts. Fields the SDK doesn't know are still allowed. This changes `is_connection_expired_event`: a payload with the right `type` but a missing or malformed field now returns `False`. The connection event TypedDicts also accept a null `id_token` and a fractional `expires_in` in the connection state, as the contract allows.

  Python session webhooks accept a file size in `binary_data.size` that is not a whole number, as the webhook contract and the TypeScript SDK do. Before, `sessions.webhooks.parse()` rejected such an `after_execute` event.

### Patch Changes

- c7d7150: Update the API client dependencies to 2.7.0 to include the latest API changes.
- d3ff576: Accept `composio.connected_account.expired` webhook events that omit the deprecated `data.user_id`. The platform's webhook contract marks the field optional and plans to stop sending it. `ConnectionExpiredEventSchema` used to reject such an event, and `ConnectionExpiredEvent['data']['user_id']` is now optional in both SDKs.
- 1b8dfe6: `LlamaIndexProvider` now validates tool arguments on native async calls (`AsyncComposio`), the same way it does on sync calls. Invalid arguments raise a `ValidationError` instead of reaching the API, and schema defaults are filled in.
- 410b9a3: `triggers.subscribe()` now waits for every chunk of a trigger event before it calls your handler, in any arrival order, as the TypeScript SDK does. It used to deliver a truncated payload, and lose the event, when the final chunk arrived early or another chunk was missing. An event that stays incomplete is dropped after 60 seconds. Characters outside the Basic Multilingual Plane, such as emoji, are no longer corrupted when they are split between two chunks.
- 3a8f6e7: Sync and async sessions now accept `session.update(toolkits=["github"])`, just like session creation. A list replaces the toolkit allowlist. Pass `[]` for an empty allowlist or `None` to remove the filter.
- 88cd76e: You can now combine a linked Session config with `toolkits`, `tools` or `tags` when creating or updating a session. Both sets of restrictions apply. Apollo rejects these fields with a copied config. Both SDKs reject hooks and local tool definitions with a config ID.

  Python now forwards `experimental={"session_config_id": "sc_…"}` on create. To detach a config and keep the session’s own filters, pass `experimental: { sessionConfigId: null }` to `session.update()` in TypeScript or `experimental={"session_config_id": None}` in Python.

- 6fcde9e: Parse trigger webhooks the way the platform's webhook contract describes them, with the same behavior in TypeScript and Python.

  - A trigger webhook whose `user_id` is `null` now parses, with `userId` / `user_id` set to `""`. TypeScript `triggers.parse()` used to report such a V3 event under the `composio.trigger.message` slug with empty IDs and rejected such a V2 event. Python `verify_webhook()` used to return `None` for a V2 event's `user_id`.
  - A `composio.trigger.message` with missing or mistyped metadata is now rejected instead of being reported as a generic event. `triggers.parse()` and `verifyWebhook()` throw `ComposioWebhookPayloadError`, and Python `parse()` and `verify_webhook()` raise `WebhookPayloadError`. The error names the failing fields. `triggers.subscribe()` logs and skips such a message without calling your callback.
  - The toolkit slug of a V3 trigger message now comes from its `toolkit_slug` field, uppercased, so `one_drive` triggers report `ONE_DRIVE` instead of `ONE`. Payloads without `toolkit_slug` still use the first segment of the trigger slug.
  - A realtime trigger event in the legacy format whose `clientUniqueUserId` is `null` now reports an empty user id instead of `null` / `None`.

## 0.36.2

### Patch Changes

- c8b4386: Fix `GeminiProvider.handle_response()` and `ahandle_response()` raising `AttributeError` when a Gemini response candidate has no content. Both now return `([], False)`.

## 0.36.1

### Patch Changes

- f664bb0: Update the API client dependencies to 2.6.1 to include the latest API changes.
- f9145c9: Raise a clear error when you call an async execution helper on the provider you passed to `AsyncComposio` instead of on `composio.provider`. `GeminiProvider.ahandle_response()` previously returned `([], False)` without running the tool, and other providers raised an `AttributeError`.
- d523bb7: Document `AsyncTriggers.parse()` webhook verification, mark `AsyncMCP` deprecated in favour of session MCP, and declare the public `AsyncToolRouterSession` fields (`session_id`, `config`, `config_version`, `preload`).
- f2f137c: `AnthropicProvider` and strict `OpenAIResponsesProvider` now restore a tool call's arguments on any provider instance, not only the one that wrapped the tool. This covers the provider you passed to `AsyncComposio`, `composio.provider` running tools your own instance wrapped, and tools reused across instances. Before, those calls sent Anthropic arguments under their renamed parameter names, and strict Responses arguments with their `null` placeholders. `AnthropicProvider` helpers now accept `tools=` like `OpenAIResponsesProvider`, and both accept declarations wrapped by any instance. If different schemas were fetched for the same tool, pass `tools=` with the declarations you sent to the model.
- 51e88c2: Fix crashes caused by logging configuration. An empty or invalid `COMPOSIO_LOG_VERBOSITY` no longer breaks `import composio`, out-of-range verbosity values use the nearest valid level, and `Composio(logger=...)` accepts loggers with any numeric level.
- 80447b9: `connected_accounts.get()`, `list()`, `delete()`, `update_status()`, `enable()` and `disable()`, and `triggers.list_enum()`, `delete()`, `enable()` and `disable()` are now regular methods with their own signatures and docstrings, so they appear in the SDK reference and in IDE hints. Call them as before; they no longer accept the generated client's request options such as `timeout` or `extra_headers`.
- 2091be8: Block the Azure WireServer address `168.63.129.16` (including its IPv4-mapped IPv6 forms) in the SSRF guard used for file URL fetches.

## 0.36.0

### Minor Changes

- 19b74f5: Update the API client dependencies to 2.6.0 to include the latest API changes.
- d404392: Run `session.tools()` execution modifiers once around each provider-visible call, including local tools and the full `COMPOSIO_MULTI_EXECUTE_TOOL` batch. `beforeExecute` can rewrite local and remote arguments before dispatch, and `afterExecute` can transform the merged response before it reaches the agent. A batch that mixes local and remote tools now sends its remote part first, so an approval or input request reaches the caller before any local tool runs.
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

- 26ac29a: Use `from composio import AsyncComposio` in asyncio applications. Open the client with `async with` and await SDK calls such as session creation and tool execution. Existing synchronous applications continue to use `Composio` from the same package.
- b8f5e4a: Report removed tool log operators as a validation error in the TypeScript SDK. Preserve optional session hook details exactly as returned by the API in the Python SDK.

  Expose connection-revocation support when the toolkit auth config provides it.

- da79342: Start `toolkits.authorize()` connections for Composio-managed OAuth through Connect Link. The legacy endpoint rejects these auth configs. The returned request is initially `INITIATED`. Send the user to its `redirectUrl` (`redirect_url` in Python) to complete authorization. Custom auth configs and other schemes continue to use direct initiation.

## 0.35.1

### Patch Changes

- 43c7ac4: `dereferenceJsonSchema` (TypeScript) and `dereference_json_schema` (Python) throw `JsonSchemaRefResolutionError` once inlining a schema's `$ref` pointers would visit more than 100,000 nodes, in both unresolved-reference modes. A schema whose definitions each reference the next one twice used to expand exponentially and hang the process.
- f7a4ef9: Files the SDKs name from a MIME type now get the same extension in TypeScript and Python. A file served as `application/octet-stream` gets `.bin`, and a MIME type without a `/` (such as an empty string) also gets `.bin`.

  - TypeScript: tool-output downloads and extensionless URL uploads use the exported `getExtensionFromMimeType`, the same map session file mounts use. They used to produce `.octet-stream` and `.txt` for those inputs.
  - Python: an extensionless URL upload uses `get_extension_from_mime_type`, the same map session file mounts use. A generic binary type or a type missing from the table used to leave the generated name without an extension; it now gets `.bin` or the MIME subtype, as in TypeScript.
  - Both: the subtype fallback keeps a subtype only when it looks like an extension: up to 16 lowercase letters, digits, or hyphens, starting with a letter or digit. Anything else, such as `application/vnd.custom` or a subtype with spaces or backslashes from an untrusted `Content-Type` header, gives `.bin`.

- cad0d2f: `composio-google` now names its removal date in the deprecation warning and README: it will be removed in an SDK release on or after 2026-12-08. Migrate to `composio-gemini`; https://github.com/ComposioHQ/composio/issues/5642 has the steps.
- b68c6d0: Refresh TypeScript runtime and provider test dependencies, including the core OpenAI client and the Cloudflare Workers types. Update the Python release tooling to semver 3.1.3.
- 57d952b: Accept `@google/genai` 2.x and 3.x in `@composio/google` and update JSDoc examples to `ai.models.generateContent`. Widen `composio-gemini` to `google-genai>=2.34.0,<4`, preserve tool schema descriptions/enums/bounds and optional parameters in declarations, and deprecate `composio-google`.

## 0.35.0

### Minor Changes

- 4c53cf0: Session hooks accept a `webhook` handler. `composio.sessions.create()` and `session.update()` take `handler: { type: 'webhook', fallbackAction, timeoutMs }` (TypeScript) or `{"type": "webhook", "fallback_action": ..., "timeout_ms": ...}` (Python) on a `before_execute` or `after_execute` hook. Composio sends each call the hook applies to, before or after it runs, to the project's session webhook URL and waits for your endpoint to let it run, block it, or change it; read the request there with `composio.sessions.webhooks.parse()`. `fallbackAction` is what happens when the endpoint can't answer. A hook result with `status: 'unavailable'` now carries `detail`, the reason the hook could not be evaluated. The event `composio.sessions.webhooks.parse()` returns types the optional `metadata.tool_call_id`, which pairs a call's `before_execute` event with its `after_execute`.
- 94192e7: Read session webhook events with `composio.sessions.webhooks.parse()`. A session hook with a `webhook` handler sends each tool or proxy call it applies to, before or after it runs, to the project's session webhook URL and waits for the endpoint's answer. `parse({ body, headers, verifySecret })` (TypeScript) / `parse(body=..., headers=..., verify_secret=...)` (Python) verifies the signature with the project's session webhook secret, which is required, and returns the typed event with the field names of the webhook reference. `SessionWebhookBeforeExecuteResponse` and `SessionWebhookAfterExecuteResponse` type the answer.

  Proxy webhook events and request overrides support file uploads through `binary_body`.

### Patch Changes

- ae91cc3: Fix Python SDK reference examples for MCP server management and schema modifiers. Pin a tool version in the Quick Start so direct execution reaches the API.

## 0.34.0

### Minor Changes

- 7a1e7db: Choose which Composio-managed app an auth config uses. `composio.toolkits.get(slug)` returns `composioManagedAuth` in TypeScript, one entry per managed app with `managedAppId` and `isDefault`. Pass that id as `managedAppId` (TypeScript) or `managed_app_id` (Python) to `composio.authConfigs.create` / `composio.auth_configs.create`; omit it for the toolkit's default app. Auth config create, get and list responses return `managedAppId` in TypeScript (`null` when the auth config isn't on a managed app).

### Patch Changes

- dbcecde: Update the API client dependencies to 2.1.36 to include the latest API changes.
- e9390bb: Require CrewAI 1.15.42 or later so installing the CrewAI provider does not install the vulnerable ChromaDB dependency by default.

## 0.33.0

### Minor Changes

- 6f8a704: Custom toolkits are no longer experimental. Use `composio.customToolkits` in TypeScript and `composio.custom_toolkits` in Python. `composio.experimental.customToolkits` and `composio.experimental.custom_toolkits` are deprecated aliases of the same object and keep working. Python also exports the class as `CustomToolkits`; `ExperimentalCustomToolkits` stays as an alias.
- 84fb5ba: Surface the server's error details on every API failure, not only the default `tools.execute` path.

  **TypeScript:** `apiErrorCode` is now on `ComposioError`, derived from the `APIError` cause like `statusCode` and `requestId`, so every SDK wrapper gets it. The 429 branch, the 1803 connected-account branch, tool-fetch failures, and session/Tool Router execution now use the server's message, `suggested_fix`, status, and numeric code. Failures that never reached the API keep their original reason in the message. `ComposioConnectedAccountNotFoundError` keeps its 404 default but uses the server's status when it wraps an API error. Server-controlled error text is stripped of control characters and ANSI/OSC escapes before it reaches a message or terminal output.

  **Python:** status errors raised by the SDK now expose `api_error_code`, `suggested_fix`, and `possible_fixes`, and `api_error_details(error)` gives type checkers a typed view of them. `possible_fixes` uses the server's `suggested_fix` when present and otherwise returns guidance for the HTTP status, so 401, 402, 403, 410, and 5xx no longer suggest checking the tool slug and arguments. Server-controlled text is sanitized before it reaches a message. The message already carries the server's explanation; a regression test now locks that. A tool-fetch 400/404 mapped to `ToolNotFoundError` now appends the server's message.

### Patch Changes

- 55d8924: Preserve the originating `tool_use_id` in Python Anthropic tool results and retain session execution status, log IDs, and returned Instant charges in provider execution results. Clarify the TypeScript Anthropic helpers' existing result projection and message correlation in their API documentation.
- f74ef60: Include `blocked` in the Python session execution result type so blocked results can be parsed by `ToolRouterSessionExecuteResponse`.
- 54949b2: Exclude the Claude Agent SDK provider's tests package from its wheel to avoid shadowing consuming projects' tests.
- 19a7a09: Update the API client dependencies to 2.1.33 to include the latest API changes.
- 6dde98e: Stop emitting a `DeprecationWarning` on Python 3.14+ when registering custom tools. The async-function check now uses `inspect.iscoroutinefunction`, and async tools are still rejected as before.
- 23360bb: Stop connection polling at the deadline after a rate-limited response. When a `429` with `Retry-After` reaches the timeout, `waitForConnection()` and `wait_for_connection()` now time out instead of sending another status request with a fresh client retry cycle.
- 495be0f: Fix `composio_google` raising `ParseError` while wrapping tools whose schemas use JSON Schema keywords outside the Vertex AI `Schema` subset, such as `human_parameter_name`, `examples`, `const`, `oneOf`, type lists, and non-string enums. `wrap_tool` now reduces each schema to that subset: it drops unsupported keywords, turns `oneOf` into `anyOf`, a `null` type or enum member into `nullable`, a string `const` into a one-value `enum`, and moves non-string enum values into the description.
- 39fc590: Allow OpenAI Agents SDK 0.21 in the TypeScript provider's peer dependencies. Require composio 0.32.0 or newer for the Python OpenAI Agents provider so installs cannot retain an older core.
- bd26f32: Match the `toolkit` filter of trigger subscriptions for toolkits whose slug contains an underscore

  The toolkit of an incoming event is derived from the first `_` segment of its trigger slug, so `ONE_DRIVE_FILE_CREATED_TRIGGER` was attributed to `ONE` and `handle(toolkit="one_drive")` skipped every OneDrive event. The same happened to `launch_darkly` and `agent_mail`. A `toolkit` filter now also matches when the trigger slug starts with `<toolkit>_`.

- 4ee12da: Use generated client types for inline local-tool payloads and share Python result handling between session tool and meta-tool execution. Public methods and request and response shapes are unchanged.
- d5c1861: Update runtime dependencies, require patched Zod 4 releases where used directly, support Anthropic SDK 1.6, and update the AutoGen provider's FLAML dependency. Preserve Zod 3 compatibility fixtures and existing framework version boundaries.

## 0.32.0

### Minor Changes

- f22ab26: Update `composio-client` to 2.1.0. Breaking (experimental API): `composio.experimental.custom_toolkits.create()` and `upsert()` take the MCP server URL as `mcp_url` instead of `app_url`.
- f22ab26: Renames in-process custom tools to local tools, so they are no longer confused with the server-side custom toolkits on `composio.experimental.custom_toolkits`. Pass `experimental={"local_tools": ..., "local_toolkits": ...}` to `composio.create()`, and `local_tools=` and `local_toolkits=` to `composio.use()`. List them with `session.local_tools()` and `session.local_toolkits()`. The types are now `LocalTool`, `LocalToolkit`, `RegisteredLocalTool` and `RegisteredLocalToolkit`. The `custom_tools` and `custom_toolkits` options and session methods still work but emit `ComposioDeprecationWarning`, and the `Custom*` type names remain as aliases. Passing both a new option and its deprecated alias raises `InvalidParams`. The request sent to the API is unchanged.
- f22ab26: `wait_for_connection()` handles rate limits: the delay between polls grows from 1 to 5 seconds, and a poll rejected with a 429 waits as long as its `Retry-After` header asks (up to the timeout) and polls again instead of failing the wait. A NaN timeout now times out instead of polling forever.

### Patch Changes

- f22ab26: The error for a missing API key now explains how to set `COMPOSIO_API_KEY` or pass `api_key=`, and links to where to get a project API key, instead of suggesting `composio login`, which the Python package doesn't install.
