# Json-Schema-to-Zod

Convert the supported Composio JSON Schema input profile into native Zod schemas at runtime.

## Installation

```sh
npm install @composio/json-schema-to-zod
```

### Simple example

```typescript
import { jsonSchemaToZod } from '@composio/json-schema-to-zod';

const jsonSchema = {
  type: 'object',
  properties: {
    hello: {
      type: 'string',
    },
  },
};

const zodSchema = jsonSchemaToZod(jsonSchema);
```

The root entry builds Zod v3 schemas (`zod/v3`), which every supported zod release ships.

### Object-level keywords and `jsonSchemaToZodShape`

`jsonSchemaToZodShape` converts each entry of `properties` on its own, so assertions that apply to the object as a whole have no place in the shape and are not enforced: `minProperties`, `maxProperties`, `propertyNames`, `uniqueItems`, or a `required` key with no declared property. Keywords on a property (`{ uniqueItems: true, type: 'array' }` as a property schema) are still enforced. When the object-level assertions must hold, use `jsonSchemaToZod`, or check them yourself on the `z.object(shape)` you build.

### Zod v4 schemas

The `/v4` entry builds classic Zod v4 schemas (`zod/v4`) with the same function names, so a caller switches by changing the import path:

```typescript
import { jsonSchemaToZod, jsonSchemaToZodShape } from '@composio/json-schema-to-zod/v4';

const zodSchema = jsonSchemaToZod(jsonSchema);
const shape = jsonSchemaToZodShape(jsonSchema);
```

Both builders validate against the same effective JSON Schema. Native models also materialize supported defaults.
Use `getJsonSchemaSource(model)` to retrieve a fresh copy of the effective declaration, including references and composition assertions:

```typescript
import { getJsonSchemaSource, jsonSchemaToZod } from '@composio/json-schema-to-zod';

const model = jsonSchemaToZod(jsonSchema);
const declaration = getJsonSchemaSource(model);
```

The `/v4` builder also supplies the declaration to native `z.toJSONSchema()`. Third-party Zod v3 exporters cannot reconstruct interpreter guards. Use `getJsonSchemaSource()` when exporting a converted v3 model.

`withoutDefaults` removes schema defaults before validation and materialization. `withoutDescribes` removes descriptions, titles, and examples. `withoutAnnotations` removes unasserted format and content annotations. Assertion formats and integer types remain in the declaration.
Literal values inside `const`, `enum`, defaults, and examples remain data.

`/v4` requires zod `>= 4.1.13`: importing it under an older release throws at load time. 4.1.13 is the first release whose `zod/v4` shares its metadata registry across copies through `globalThis`. That check covers only the zod copy that builds the schema. If the code that serializes the schema loads its own copy of zod below 4.1.13 (a framework that depends on zod directly rather than as a peer), that copy reads a separate registry and the descriptions and annotations are lost. Keep every zod copy in the process at 4.1.13 or later.

### Supported schema profile

Unversioned schemas use Draft 7 vocabulary, accepted OpenAPI extensions, and conjunctive `$ref` siblings.
Explicit Draft 4, 6, and 7 schemas retain their reference-only sibling behavior. Legacy boolean exclusive bounds are normalized to numeric bounds.
Explicit 2019-09 and 2020-12 schemas activate their supported composition, dependency, and array keywords.
Newer keywords in a Draft 7 schema remain annotations.

Named object properties are closed by default. Composition branches share inferred closure at the enclosing instance location.
Authored `additionalProperties: true` keeps an object open. Authored `additionalProperties: false` applies at its original branch.

Local pointers, resource identifiers, anchors, and productive property or array recursion are supported.
External references, unresolved references, and reference cycles that consume no input fail at construction.
Dynamic references and anchors are unsupported. Active `$recursiveRef` supports only the local root (`#` or an empty reference).
Every active schema node must use the root document's supported dialect profile. The profile includes reference-sibling behavior. Same-profile schema URI aliases are accepted.
These boundaries do not constitute complete conformance to every version of JSON Schema.

The asserted formats are `email`, `hostname`, `ip`, `ipv4`, `ipv6`, `uri`, `uuid`, `date-time`, `time`, `date`, and `duration`.
Unknown formats remain annotations. The `base64` content encoding is asserted; other content encodings remain annotations.

Patterns use linear matching where supported. A vetted native lookaround requires an authored integer `maxLength` from 0 through 1000.
Patterns longer than 1024 characters, unsafe patterns, and nonlinear `patternProperties` keys fail at construction.
Validation does not generate code or evaluate schema expressions.

### Defaults and model edits

Defaults never make required input optional. Invalid authored defaults and conflicting `allOf` defaults fail at construction in the default-preserving profile.
Recursive default expansion must terminate. Defaults combined with active `$recursiveRef` require `withoutDefaults: true`.
If materialized defaults would violate an enclosing assertion, parsing returns the original valid input unchanged.
Default values are copied for every parse.

Models guarded by whole-source assertions reject structural edits such as `.partial()`, `.extend()`, or `.strict()`.
Edit the JSON Schema source and convert it again. Annotation-only `.describe()` and `.meta()` clones retain the declaration.
Ordinary unguarded native models retain native editing behavior; structural edits invalidate their retained source declaration.

The `/schema-policy` entry exposes normalization and reference preflight without loading Zod.
The `/validation` entry exposes `createJsonSchemaValidator()`, `createJsonSchemaValidatorAt()`, and `assertJsonSchemaDefaults()` without loading Zod.
Scoped validators use local JSON pointers while retaining the complete document's reference context.

### Overriding a parser

You can pass a function to the `parserOverride` option, which represents a function that receives the current schema node and the reference object, and should return a zod object when it wants to replace a default output. If the default output should be used for the node just return undefined.

## Acknowledgements

This is a fork of [`json-schema-to-zod`](https://github.com/StefanTerdell/json-schema-to-zod).

An explicit `/validation` draft option selects the effective root `$schema` before normalization and preflight.
The option takes precedence over an authored root schema URI without mutating your source object.
Omitting the option preserves the authored or unversioned profile.
