# `@composio/json-schema-to-effect-schema`

Internal, eval-free JSON Schema validation exposed through Effect Schema.

The package uses `@cfworker/json-schema`, an interpreter designed for runtimes where dynamic code
generation is unavailable. It also normalizes the OpenAPI and Composio schema extensions accepted by
the previous Zod-backed tool-input validator.

Validation shares the normalization, reference resolution, asserted formats, and pattern policy from
`@composio/json-schema-to-zod/validation`. It accepts and rejects the same source inputs as the native
Zod converters. Effect validation preserves the supplied value and does not materialize defaults.

Named properties are closed by default. Explicit object openness and branch-local closure remain
assertions. Construction rejects unresolved references, nonproductive reference cycles, unsupported
dynamic vocabulary, malformed combiners, and patterns that cannot be enforced safely.
Productive object and array recursion remains supported.

Run `pnpm --filter @composio/json-schema-to-effect-schema test:schema:coverage` from the repository
root to enforce 100% lines and branches for every runtime source file.

An explicit `draft` option (`'7'` or `'2020-12'`) selects the effective root schema profile before normalization and construction checks.
Omit the option to use the authored schema URI or the unversioned Composio profile.
