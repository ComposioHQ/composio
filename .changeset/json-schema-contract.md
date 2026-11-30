---
'@composio/core': major
'@composio/json-schema-to-zod': major
'@composio/anthropic': minor
'@composio/claude-agent-sdk': minor
'@composio/cloudflare': minor
'@composio/eve': minor
'@composio/google': minor
'@composio/langchain': minor
'@composio/llamaindex': minor
'@composio/mastra': minor
'@composio/openai': minor
'@composio/openai-agents': minor
'@composio/typesafe': minor
'@composio/vercel': minor
'@composio/python-sdk': major
---

Preserve JSON Schema reference graphs, literal data, composed assertions, formats, and provider declarations under one shared input contract. Python and TypeScript now consume the same regression data. Named properties remain closed by default; explicit open objects stay open. Strict structured outputs retain optional fields as nullable placeholders and restore arguments against the original schema.

Schema construction rejects unresolved references, recursion that cannot advance through an input value, unsupported dynamic-reference vocabulary, and patterns that cannot be evaluated safely. The standalone dereferencer retains its explicit sentinel compatibility mode. TypeScript providers require the coordinated core release; their packed peer range follows that release through `workspace:^`.

Python breaking change: Gemini tools are native, noncallable Google GenAI declarations. Use the documented manual function-calling loop and pass the fetched tools to `handle_response(..., tools=tools)`. The SDK's automatic callable path discards arguments before validation and cannot preserve this contract. Primitive schema annotations also enforce JSON types instead of accepting Pydantic coercions.

The core strict-conversion convenience option now uses the shared nullable projection instead of deleting optional properties. Source-aware exports apply to supported, unmodified converted models; unsupported structural edits require editing the JSON Schema and converting it again.

Default suppression now removes schema-position default annotations without making optional properties required. Preservation rejects invalid or conflicting defaults instead of coercing them or silently losing them. RFC 3339 times require a zone. Python LangChain/Graph fail explicitly when native serialization cannot preserve a source; Claude MCP uses owned source validation before execution.
