"""
Type inference verification tests for Gemini provider.

This file verifies that type checkers correctly infer `list[Tool]`
when using the Gemini provider with Composio.

**This file is NOT executed at runtime.** It is analyzed statically by type
checkers to verify that type inference works correctly.

Run: ty check tests/test_type_inference_gemini.py

Requirements:
    - composio (core SDK)
    - composio-gemini
"""

from typing import TYPE_CHECKING

from composio import Composio

if TYPE_CHECKING:
    from typing_extensions import assert_type

    from google.genai.types import Tool

    from composio_gemini import GeminiProvider


def test_gemini_provider_toolkits() -> None:
    """Verify Gemini provider returns list[Tool] for toolkits query."""
    if TYPE_CHECKING:
        composio: Composio[Tool, list[Tool]] = Composio(provider=GeminiProvider())
        tools = composio.tools.get(user_id="test", toolkits=["github"])

        # Type checker should infer: list[Tool]
        assert_type(tools, list[Tool])


def test_gemini_provider_slug() -> None:
    """Verify Gemini provider returns list[Tool] for slug query."""
    if TYPE_CHECKING:
        composio: Composio[Tool, list[Tool]] = Composio(provider=GeminiProvider())
        tools = composio.tools.get(user_id="test", slug="GITHUB_CREATE_REPO")

        assert_type(tools, list[Tool])


def test_gemini_provider_tools_list() -> None:
    """Verify Gemini provider returns list[Tool] for tools list query."""
    if TYPE_CHECKING:
        composio: Composio[Tool, list[Tool]] = Composio(provider=GeminiProvider())
        tools = composio.tools.get(
            user_id="test",
            tools=["GITHUB_CREATE_REPO", "GITHUB_GET_USER"],
        )

        assert_type(tools, list[Tool])


def test_gemini_provider_search() -> None:
    """Verify Gemini provider returns list[Tool] for search query."""
    if TYPE_CHECKING:
        composio: Composio[Tool, list[Tool]] = Composio(provider=GeminiProvider())
        tools = composio.tools.get(user_id="test", search="github repository")

        assert_type(tools, list[Tool])


def test_gemini_provider_inferred() -> None:
    """Verify Gemini provider type is correctly inferred without explicit annotation."""
    if TYPE_CHECKING:
        composio = Composio(provider=GeminiProvider())
        tools = composio.tools.get(user_id="test", toolkits=["github"])

        # Should infer list[Tool] from provider type
        assert_type(tools, list[Tool])
