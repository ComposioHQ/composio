"""
Claude Agent SDK Provider for Composio

This provider enables integration with Claude Agent SDK,
allowing Composio tools to be used as MCP tools within Claude agents.
"""

import asyncio
import json
import typing as t

from claude_agent_sdk import (
    McpSdkServerConfig,
    SdkMcpTool,
)
from claude_agent_sdk import (
    tool as sdk_tool,
)
from mcp.server import Server
from mcp.types import CallToolResult, TextContent
from mcp.types import Tool as McpTool

from composio.core.provider import AgenticProvider
from composio.core.provider.agentic import AgenticProviderExecuteFn
from composio.types import Tool
from composio.utils.shared import (
    alias_tool_input_schema,
    json_schema_to_model,
    normalize_tool_arguments,
    validate_and_serialize_tool_arguments,
)


class ClaudeAgentSDKProvider(
    AgenticProvider[SdkMcpTool, list[SdkMcpTool]],
    name="claude_agent_sdk",
):
    """
    Composio provider for Claude Agent SDK.

    This provider wraps Composio tools as MCP tools that can be used with
    the Claude Agent SDK's `query()` function via the `mcp_servers` option.

    Example:
        ```python
        import asyncio
        from composio import Composio
        from composio_claude_agent_sdk import ClaudeAgentSDKProvider
        from claude_agent_sdk import query, ClaudeAgentOptions

        composio = Composio(provider=ClaudeAgentSDKProvider())

        async def main():
            tools = composio.tools.get(user_id="default", toolkits=["gmail"])
            mcp_server = composio.provider.create_mcp_server(tools)

            async for message in query(
                prompt="Fetch my latest email",
                options=ClaudeAgentOptions(
                    mcp_servers={"composio": mcp_server},
                    permission_mode="bypassPermissions",
                ),
            ):
                print(message)

        asyncio.run(main())
        ```
    """

    async_tool_execution = "native"

    def __init__(
        self,
        server_name: str = "composio",
        server_version: str = "1.0.0",
    ) -> None:
        """
        Initialize the Claude Agent SDK provider.

        Args:
            server_name: Name for the MCP server (default: "composio")
            server_version: Version for the MCP server (default: "1.0.0")
        """
        super().__init__()
        self.server_name = server_name
        self.server_version = server_version

    def wrap_tool(
        self,
        tool: Tool,
        execute_tool: AgenticProviderExecuteFn,
    ) -> SdkMcpTool:
        """
        Wrap a Composio tool as a Claude Agent SDK MCP tool.

        Args:
            tool: The Composio tool to wrap
            execute_tool: Function to execute the tool

        Returns:
            A Claude Agent SDK MCP tool definition
        """
        aliases = alias_tool_input_schema(tool.input_parameters or {})
        args_model = json_schema_to_model(aliases.schema, skip_default=False)
        schema = args_model.model_json_schema()

        @sdk_tool(
            tool.slug,
            tool.description or f"Execute {tool.slug}",
            schema,
        )
        async def tool_handler(args: t.Dict[str, t.Any]) -> t.Dict[str, t.Any]:
            """Execute the Composio tool with the given arguments."""
            try:
                arguments = aliases.restore_arguments(
                    validate_and_serialize_tool_arguments(
                        args_model, normalize_tool_arguments(args)
                    )
                )
                async_execute = getattr(type(execute_tool), "aexecute", None)
                if async_execute is None:
                    result = await asyncio.to_thread(execute_tool, tool.slug, arguments)
                else:
                    result = await async_execute(execute_tool, tool.slug, arguments)
                # Format the result for Claude Agent SDK
                result_text = result if isinstance(result, str) else json.dumps(result)
                return {
                    "content": [
                        {
                            "type": "text",
                            "text": result_text,
                        }
                    ]
                }
            except Exception as e:
                return {
                    "is_error": True,
                    "content": [
                        {
                            "type": "text",
                            "text": json.dumps(
                                {
                                    "successful": False,
                                    "error": str(e),
                                    "data": None,
                                }
                            ),
                        }
                    ],
                }

        return tool_handler

    def _json_schema_to_simple_schema(self, schema: dict) -> dict:
        """Return the provider-visible schema for a Composio JSON schema."""
        return alias_tool_input_schema(schema or {}).schema

    def wrap_tools(
        self,
        tools: t.Sequence[Tool],
        execute_tool: AgenticProviderExecuteFn,
    ) -> list[SdkMcpTool]:
        """
        Wrap multiple Composio tools as Claude Agent SDK MCP tools.

        Args:
            tools: Sequence of Composio tools to wrap
            execute_tool: Function to execute the tools

        Returns:
            List of Claude Agent SDK MCP tool definitions
        """
        return [self.wrap_tool(tool, execute_tool) for tool in tools]

    def create_mcp_server(
        self,
        wrapped_tools: list[SdkMcpTool],
    ) -> McpSdkServerConfig:
        """
        Create an MCP server configuration for use with Claude Agent SDK.

        This is the primary method for integrating Composio tools with Claude agents.
        The returned configuration can be passed directly to the `mcp_servers` option.

        Args:
            wrapped_tools: List of wrapped Claude Agent SDK MCP tools
                          (from composio.tools.get())

        Returns:
            MCP server configuration for Claude Agent SDK

        Example:
            ```python
            tools = composio.tools.get(user_id="default", toolkits=["gmail"])
            mcp_server = composio.provider.create_mcp_server(tools)

            async for message in query(
                prompt="Send an email",
                options=ClaudeAgentOptions(
                    mcp_servers={"composio": mcp_server},
                ),
            ):
                print(message)
            ```
        """
        tools_by_name = {tool.name: tool for tool in wrapped_tools}
        declarations = [
            McpTool.model_validate(
                {
                    "name": tool.name,
                    "description": tool.description,
                    "inputSchema": tool.input_schema,
                    "annotations": tool.annotations,
                }
            )
            for tool in wrapped_tools
        ]

        async def call_tool(name: str, arguments: t.Dict[str, t.Any]) -> CallToolResult:
            try:
                wrapped = tools_by_name.get(name)
                if wrapped is None:
                    raise ValueError(f"Tool '{name}' not found")
                result = await wrapped.handler(arguments)
                return CallToolResult.model_validate(
                    {
                        "content": result.get("content", []),
                        "isError": result.get("is_error", False),
                    }
                )
            except Exception as error:
                return CallToolResult(
                    content=[TextContent(type="text", text=str(error))], isError=True
                )

        # The wrapped handler validates the authoritative Composio schema.
        # MCP/SDK revalidation uses a different JSON Schema profile (including
        # binary-float multipleOf), so register through MCP's public APIs.
        server = Server(self.server_name, version=self.server_version)

        async def list_tools() -> list[McpTool]:
            return declarations

        server.list_tools()(list_tools)
        server.call_tool(validate_input=False)(call_tool)
        return McpSdkServerConfig(type="sdk", name=self.server_name, instance=server)
