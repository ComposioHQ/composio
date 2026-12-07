# @composio/json-schema-to-zod

## 0.4.3

### Patch Changes

- b68c6d0: Refresh TypeScript runtime and provider test dependencies, including the core OpenAI client and the Cloudflare Workers types. Update the Python release tooling to semver 3.1.3.

## 0.4.2

### Patch Changes

- 1b88005: Simplify the Anthropic tool schema and experimental Pi hook type declarations. Use explicit code-point iteration in JSON Schema to Zod string validation.

## 0.4.1

### Patch Changes

- d5c1861: Update runtime dependencies, require patched Zod 4 releases where used directly, support Anthropic SDK 1.6, and update the AutoGen provider's FLAML dependency. Preserve Zod 3 compatibility fixtures and existing framework version boundaries.

## 0.4.0

### Minor Changes

- f119f05: Add a `@composio/json-schema-to-zod/v4` entry that builds classic Zod v4 schemas with the same `jsonSchemaToZod` and `jsonSchemaToZodShape` functions as the root entry, which keeps building Zod v3 schemas. The v4 builder forwards `format`, `contentEncoding`, `contentMediaType`, and `type: "integer"` into the schema's metadata so `z.toJSONSchema()` and the frameworks built on it render them again; `withoutAnnotations: true` turns that off. `/v4` requires zod `>= 4.1.13`, the first release whose `zod/v4` shares its metadata registry across copies, and throws at load time below it.

  The root builder now reports an issue inside a nested object once, at its own path. Issues raised by `patternProperties`, `additionalProperties`, unrecognized keys, and `oneOf` under a property previously carried that property's name twice (`['x', 'x', 'key']`).

### Patch Changes

- 04fdb41: Check a string tool parameter as base64 only when its `contentEncoding` is `base64`. `format: "binary"` (raw octets in OpenAPI) and other encodings such as `base16` were validated as base64, so the Vercel, LangChain, LlamaIndex, and Claude Agent SDK providers rejected tool calls with plain text or hex in those fields, and the schema sent to the model described them as `contentEncoding: "base64"`. Those fields are now plain strings. `contentEncoding: "base64"` keeps its check, and `format: "byte"` stays unchecked.

## 0.3.4

### Patch Changes

- 077ceb3: Fix tool schemas rejected by OpenAI and Anthropic when a parameter uses `anyOf`, `oneOf`, `allOf`, `$ref`, or similar keywords. The converted schema is a `ZodObject` again, so the LangChain, Vercel, LlamaIndex, and Claude Agent SDK providers send tool parameters with a top-level `type: "object"`. Patterns with escapes such as `\_` or `\:` no longer fail every call to the tool.
- d9f6291: Tool schema `pattern` and `patternProperties` regexes now run on a linear-time engine (RE2, via `re2js`), so a hostile pattern such as `^(a+)+$` can no longer hang argument validation. A `pattern` that needs lookaround still runs on the native engine when a static check shows it cannot backtrack catastrophically, on input up to 1000 characters; otherwise it is left unenforced. A `patternProperties` key that needs lookaround or a backreference now fails conversion with an `InvalidPatternError` (reason `unsupported`). Patterns now match astral characters (emoji) as single characters, as JSON Schema's Unicode regex dialect does.

## 0.3.3

### Patch Changes

- b4b9fc4: Guard schema `pattern` and `patternProperties` compilation. A pattern that does not compile or exceeds 1024 characters now fails conversion with an `InvalidPatternError` that names the offending property path instead of a raw `SyntaxError`. `@composio/core` surfaces that path in the `JsonSchemaToZodError` message. No backtracking heuristic is applied: a hostile `pattern` that backtracks catastrophically remains a known limitation.

## 0.3.2

### Patch Changes

- ab289d6: Preserve Draft 7 acceptance across primitive, composed, referenced, conditional, and typeless schemas. Enforce sibling and object/array assertions, retain positional tuple and `additionalItems` behavior, and prevent native Zod materialization from rejecting values already accepted by the source schema.

## 0.3.1

### Patch Changes

- db7b576: Declare Node.js 22.22.3 as the minimum supported runtime for every published TypeScript package so package managers surface incompatible runtimes before users encounter ESM loading failures.

## 0.3.0

### Minor Changes

- 5e57815: Keep the content of free-form object arguments, and apply dynamic key rules only where they belong.

  An object schema with no named properties, written as `{ "type": "object" }` or `{ "properties": {} }`, used to become a strict empty object. The only value that passed was `{}`. Any real payload was rejected. Such an object is now open, so arbitrary content is accepted and preserved. This works at the root, nested inside another object, and inside array items.

  Dynamic keys are now routed to the schemas that actually claim them. Every matching `patternProperties` entry validates its key. A schema-valued `additionalProperties` applies only to keys that no declared property and no pattern matches. Before this change a key could pass by satisfying an unrelated pattern instead of its own.

  **What no longer works**

  Converting a property-less object no longer gives you a schema that rejects everything.

  ```ts
  const schema = jsonSchemaToZod({ type: 'object' });

  schema.parse({ anything: 1 });
  // before: threw, because the result was z.object({}).strict()
  // now:    returns { anything: 1 }
  ```

  **What to do instead**

  If you want a property-less object to stay closed, say so in the JSON Schema:

  ```ts
  const schema = jsonSchemaToZod({ type: 'object', additionalProperties: false });

  schema.parse({ anything: 1 }); // throws, as before
  ```

  Objects that name at least one property are unchanged. They still reject unknown keys when `additionalProperties` is omitted.

## 0.2.2

### Patch Changes

- 1503786: Model the parser-supported `min`, `max`, and `example` JSON Schema extensions in the exported recursive schema type.

## 0.2.1

### Patch Changes

- 58bc93b: Refresh dependency ranges and lockfiles across the workspace.
- fa933a6: Fix the `homepage` links in these packages' `package.json`. They pointed at `github.com/ComposioHQ/composio/tree/main/...`, but the default branch is `next` and no `main` branch exists, so every link 404'd on npm and in editor tooltips. They now point at `tree/next/...`.

## 0.2.0

### Minor Changes

- 025a657: Drop CommonJS entrypoints and publish the TypeScript SDK packages as ESM-only packages. This is a breaking change within the existing 0.x release line: consumers must use Node.js 22.22.3 or newer. CommonJS callers can only rely on Node's native `require(esm)` interop, and the SDK no longer ships custom CommonJS compatibility machinery or `.cjs` artifacts.

## 0.1.20

### Patch Changes

- eec8fd9: Bump SDK version for latest changes

## 0.1.19

### Patch Changes

- b5cc23f: Fix dangerously skip version check in non agentic providers, Throw error instead of process.exit when api key doesn't exist, bump zod-to-json-schema to 3.25.0, which supports "zod/3"

## 0.1.18

### Patch Changes

- cfc2c50: Update zod version to 4

## 0.1.17

### Patch Changes

- 157bf7b: Fix array parsing

## 0.1.16

### Patch Changes

- 8741165: Add zod 4 support via zod/v3 and fix zod schema parsing

## 0.1.15

### Patch Changes

- 51033d8: Fix additional properties in nested structures

## 0.1.14

### Patch Changes

- 5027e18: Fix openai responses schema parsing

## 0.1.13

### Patch Changes

- Fix parsing of additional properties

## 0.1.12

### Patch Changes

- Fix additionalProperties to be always present

## 0.1.11

### Patch Changes

- Fix jsonSchema to zod parsing which used to eliminate min/max and examples proeperties

## 0.1.10

### Patch Changes

- 7276d1e: Fix issues with json schema to zod parsing causing nested objects to be marked as required
- 7276d1e: Fix issues with objects with default values being marked as required
- 06612f5: Downgrade chalk to v4 to allow CJS as well
- 77e96e4: Fix JSON Schema to Zod Parsing
- cb1b401: Bump packages for authconfig fixes
- Create stable release

## 0.1.10-next.5

### Patch Changes

- 77e96e4: Fix JSON Schema to Zod Parsing

## 0.1.10-next.4

### Patch Changes

- Bump packages for authconfig fixes

## 0.1.10-next.3

### Patch Changes

- 06612f5: Downgrade chalk to v4 to allow CJS as well

## 0.1.10-next.2

### Patch Changes

- Downgrade chalk to v4 to allow CJS as well

## 0.1.10-next.1

### Patch Changes

- Fix issues with objects with default values being marked as required

## 0.1.10-next.0

### Patch Changes

- Fix issues with json schema to zod parsing causing nested objects to be marked as required

## 0.1.9

### Patch Changes

- Add host name support in SDK

## 0.1.8

### Patch Changes

- 1ab34ef: Fix json schema support in tools

## 0.1.7

### Patch Changes

- c8e89d5: Fix telemetry transport

## 0.1.6

### Patch Changes

- 37a1f01: Feat better connected account creation flow

## 0.1.5

### Patch Changes

- df31cc2: Fix json schema parsing

## 0.1.2

### Patch Changes

- f943ba4: Export all the types from the core SDK

## 0.1.2

### Patch Changes

- 208e320: Update json schema transformations issues related to strict mode

## 0.1.1

### Patch Changes

- 4ddfafc: Add json schema to zod schema
