# composio-gemini

Adapts Composio tools to native [`google-genai`](https://pypi.org/project/google-genai/) declarations. The model receives the complete effective JSON Schema, and `handle_response` validates raw arguments before executing each call.

## Installation

```bash
pip install composio composio-gemini google-genai
```

Set `COMPOSIO_API_KEY` and `GOOGLE_API_KEY` in your environment.

## Quickstart

Pass the native tools to Gemini, then send each response through the same Composio provider and session:

```python
from composio import Composio
from composio_gemini import GeminiProvider
from google import genai
from google.genai import types

provider = GeminiProvider()
composio = Composio(provider=provider)
session = composio.create(user_id="user_123")
client = genai.Client()
tools = session.tools()
chat = client.chats.create(
    model="YOUR_GEMINI_MODEL",
    config=types.GenerateContentConfig(
        tools=tools,
        automatic_function_calling=types.AutomaticFunctionCallingConfig(disable=True),
    ),
)

response = chat.send_message("Find my unread emails.")
for _ in range(10):
    parts, executed = provider.handle_response(response, session=session, tools=tools)
    if not executed:
        break
    response = chat.send_message(parts)
else:
    raise RuntimeError("Tool call limit reached")
print(response.text)
```

For tools fetched with `composio.tools.get(user_id=...)`, call `handle_response(response, user_id=..., tools=tools)` instead. Pass the exact fetched `tools` to keep each response bound to its schema and executor. This is required once the same tool has been fetched more than once for a user or session, whether the fetches are concurrent or sequential, such as calling `session.tools()` again. Always pass the user or session when one provider serves multiple users. A response alone does not identify its execution context.

## Migration from callable tools

`wrap_tool` and `wrap_tools` now return `google.genai.types.Tool` objects instead of Python callables. Use the response loop above instead of relying on Automatic Function Calling.

Google GenAI filters callable arguments through the Python signature before invoking them. That removes valid dynamic keys and can erase invalid unknown keys before Composio validates them. Native declarations plus explicit response handling preserve the complete argument object, including free-form and pattern-matched keys.

## Choosing a Google provider

This package uses `google-genai` (`from google import genai`). [`composio-google`](../google) uses `vertexai.generative_models` and is deprecated; it will be removed on or after December 8, 2026. `google-genai` also works with Vertex AI (`genai.Client(vertexai=True, project=..., location=...)`), so use this package for new projects. See the [migration guide](https://github.com/ComposioHQ/composio/issues/5642). [`composio-google-adk`](../google_adk) integrates with Google ADK agents.
