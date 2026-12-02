---
'@composio/google-adk': minor
---

Add `@composio/google-adk`, the Composio provider for the Agent Development Kit for TypeScript (`@google/adk` 2.5 or later). `GoogleAdkProvider` wraps each Composio tool as an ADK `FunctionTool`: the tool declares its input schema to Gemini as JSON Schema, validates each call's arguments against that schema, and runs the call through Composio for the user or session that produced the tools.
