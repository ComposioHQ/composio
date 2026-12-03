# @composio/google-adk

## 0.1.0

### Minor Changes

- 4896a52: Add `@composio/google-adk`, the Composio provider for the Agent Development Kit for TypeScript (`@google/adk` 2.5 or later). `GoogleAdkProvider` wraps each Composio tool as an ADK `FunctionTool`: the tool declares its input schema to Gemini as JSON Schema, with `$ref` pointers inlined, and runs each call through Composio for the user or session that produced the tools.
