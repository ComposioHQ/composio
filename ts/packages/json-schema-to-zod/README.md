# Json-Schema-to-Zod

Convert the supported Composio JSON Schema input profile into Zod schemas at runtime.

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

The converter builds classic Zod 4 schemas (`zod/v4`) that validate against the JSON Schema document itself instead of translating it into Zod checks. An object schema (`type: 'object'`) becomes a `ZodObject`; any other schema becomes an opaque Zod schema, so read its keywords with `getJsonSchemaSource()` rather than from the Zod definition. Zod 3 is not supported. The `/v4` subpath is a deprecated alias of the package entry point.

### Object-level keywords and `jsonSchemaToZodShape`

`jsonSchemaToZodShape` converts each entry of `properties` on its own, so assertions that apply to the object as a whole have no place in the shape and are not enforced: `minProperties`, `maxProperties`, `propertyNames`, `uniqueItems`, or a `required` key with no declared property. Keywords on a property (`{ uniqueItems: true, type: 'array' }` as a property schema) are still enforced. When the object-level assertions must hold, use `jsonSchemaToZod`, or check them yourself on the `z.object(shape)` you build.

### Source declarations

Converted models validate against the effective JSON Schema and materialize supported defaults.
Use `getJsonSchemaSource(model)` to retrieve a fresh copy of the effective declaration, including references and composition assertions:

```typescript
import { getJsonSchemaSource, jsonSchemaToZod } from '@composio/json-schema-to-zod';

const model = jsonSchemaToZod(jsonSchema);
const declaration = getJsonSchemaSource(model);
```

Converted models also supply the declaration to native `z.toJSONSchema()`. Property models from `jsonSchemaToZodShape` use the tuple keywords of the target dialect. Draft 7 can enforce `unevaluatedItems` as a tail constraint only when no other keyword can evaluate those items.

Older Zod releases omit the export target. In that case, Draft 2020-12 enforces positional constraints. Draft 7 still enforces the length limit of closed tuples and a common item schema when every position has the same schema. It cannot enforce different schemas by position in this form.

`withoutDefaults` removes schema defaults before validation and materialization. `withoutDescribes` removes descriptions, titles, and examples. `withoutAnnotations` removes unasserted format and content annotations. Assertion formats and integer types remain in the declaration.
Literal values inside `const`, `enum`, defaults, and examples remain data.

The package requires zod `>= 4.1.13`: importing it under an older release throws at load time. 4.1.13 is the first release whose `zod/v4` shares its metadata registry across copies through `globalThis`. That check covers only the zod copy that builds the schema. If the code that serializes the schema loads its own copy of zod below 4.1.13 (a framework that depends on zod directly rather than as a peer), that copy reads a separate registry and the descriptions and annotations are lost. Keep every zod copy in the process at 4.1.13 or later.

### Supported schema profile

The profile is defined by the repository's [JSON Schema contract](../../../test/fixtures/json-schema/CONTRACT.md).
Unversioned schemas use Draft 7 vocabulary, accepted OpenAPI extensions, and conjunctive `$ref` siblings.
An explicit Draft 7 schema keeps reference-only sibling behavior. An explicit Draft 2020-12 schema activates its supported composition, dependency, and array keywords and conjoins `$ref` siblings.
Any other `$schema`, including Draft 4, Draft 6, and Draft 2019-09, fails at construction with an error naming both supported URIs.
OpenAPI boolean exclusive bounds are normalized to numeric bounds.
Newer keywords in a Draft 7 schema and `$recursiveRef`/`$recursiveAnchor` in either dialect remain annotations.

Named object properties are closed by default. Composition branches share inferred closure at the enclosing instance location.
Authored `additionalProperties: true` keeps an object open. Authored `additionalProperties: false` applies at its original branch.

Local pointers, resource identifiers, anchors, and productive property or array recursion are supported.
External references, unresolved references, and reference cycles that consume no input fail at construction.
Dynamic references and anchors are unsupported.
Every evaluated schema node must use the root document's supported dialect profile. The profile includes reference-sibling behavior. Same-profile schema URI aliases are accepted.
These boundaries do not constitute complete conformance to every version of JSON Schema.

The asserted formats are `email`, `hostname`, `ip`, `ipv4`, `ipv6`, `uri`, `uuid`, `date-time`, `time`, `date`, and `duration`.
Unknown formats remain annotations. The `base64` content encoding is asserted; other content encodings remain annotations.

Patterns use linear matching where supported. A vetted native lookaround requires an authored integer `maxLength` from 0 through 1000.
Patterns longer than 1024 characters, unsafe patterns, and nonlinear `patternProperties` keys fail at construction.
A pattern may start with one `(?i)`, `(?s)`, `(?is)`, or `(?si)` group, which applies case-insensitive or dot-all matching to the whole pattern. This is not ECMA-262 syntax; other inline flags fail at construction.
Validation does not generate code or evaluate schema expressions.

### Defaults and model edits

Defaults never make required input optional. Invalid authored defaults and conflicting `allOf` defaults fail at construction in the default-preserving profile.
Recursive default expansion must terminate.
If materialized defaults would violate an enclosing assertion, parsing returns the original valid input unchanged.
Default values are copied for every parse. Encoding (`z.encode()`) leaves absent values absent.
`readOnly` objects and arrays are returned frozen, with or without defaults. Class instances such as `Date` are returned as they are.

Object models reject structural edits such as `.partial()`, `.extend()`, or `.strict()` when the schema asserts something about the object as a whole, such as `maxProperties` or `oneOf`.
Edit the JSON Schema source and convert it again. Annotation-only `.describe()` and `.meta()` clones retain the declaration.
Other object models accept structural edits: the result keeps its property assertions, but no longer has a source declaration.

The `/schema-policy` entry exposes normalization and reference preflight without loading Zod.
The `/validation` entry exposes `createJsonSchemaValidator()`, `createJsonSchemaValidatorAt()`, and `assertJsonSchemaDefaults()` without loading Zod.
Scoped validators use local JSON pointers while retaining the complete document's reference context.

## Acknowledgements

This is a fork of [`json-schema-to-zod`](https://github.com/StefanTerdell/json-schema-to-zod).

An explicit `/validation` draft option (`'7'` or `'2020-12'`) selects the effective root `$schema` before normalization and preflight.
The option takes precedence over an authored root schema URI without mutating your source object.
Omitting the option preserves the authored or unversioned profile.
