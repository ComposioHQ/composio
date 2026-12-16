"""Live Gemini API check; runs only when GEMINI_API_KEY is set."""

import os

import pytest

from composio.client.types import Tool

pytest.importorskip("composio_gemini")
genai = pytest.importorskip("google.genai")

pytestmark = pytest.mark.skipif(
    not os.environ.get("GEMINI_API_KEY"), reason="GEMINI_API_KEY not set"
)


def test_handle_response_executes_gemini_function_call() -> None:
    from composio_gemini import GeminiProvider

    calls: list[dict] = []

    def execute_tool(slug, arguments, **kwargs):
        calls.append(arguments)
        return {"data": {"temp": 21}, "error": None, "successful": True}

    tool = Tool.model_construct(
        slug="GET_WEATHER",
        description="Get the current weather for a city",
        input_parameters={
            "type": "object",
            "properties": {"city": {"type": "string"}},
            "required": ["city"],
        },
    )
    provider = GeminiProvider()
    tools = provider.wrap_tools([tool], execute_tool)
    client = genai.Client(api_key=os.environ["GEMINI_API_KEY"])
    response = client.models.generate_content(
        model="gemini-4-neon",
        contents="What is the weather in Rome? Use the tool.",
        config=genai.types.GenerateContentConfig(tools=tools),
    )
    parts, executed = provider.handle_response(response, tools=tools)

    assert executed
    assert calls and calls[0].get("city")
    assert parts[0].function_response.response == {"temp": 21}
