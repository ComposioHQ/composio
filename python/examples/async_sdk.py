"""
AsyncComposio example

Runs the native asyncio client end to end, without an LLM: create a session,
fetch its provider-wrapped tools, run session calls concurrently, and use the
direct Tools API on the same client.

Requires COMPOSIO_API_KEY. Set COMPOSIO_BASE_URL to target a non-production
backend.
"""

import asyncio
import os

from composio import AsyncComposio


async def main() -> None:
    # One client per event loop. Leaving the block closes the HTTP connection
    # pool and stops any trigger subscriptions.
    async with AsyncComposio() as composio:
        user_id = os.environ.get("COMPOSIO_EXAMPLES_USER_ID", "default")

        session = await composio.create(user_id=user_id, toolkits=["hackernews"])
        print(f"Session created: {session.session_id}")

        # Provider-wrapped tool definitions (OpenAI format by default).
        tools = await session.tools()
        print(f"Session tools: {len(tools)}")

        # Session calls are coroutines, so independent calls can run together.
        search, user = await asyncio.gather(
            session.search(query="find the top Hacker News stories"),
            session.execute("HACKERNEWS_GET_USER", arguments={"username": "pg"}),
        )
        print(f"Search returned {len(search.results)} result(s)")
        if user.result_type != "completed":
            raise RuntimeError(f"HACKERNEWS_GET_USER {user.result_type}: {user.error}")
        print(f"HACKERNEWS_GET_USER: {user.data}")

        # The direct APIs share the same client and connection pool.
        toolkit = await composio.toolkits.get("hackernews")
        direct_tools = await composio.tools.get(
            user_id, toolkits=["hackernews"], limit=3
        )
        print(f"Toolkit {toolkit.slug}: {len(direct_tools)} direct tool(s) fetched")


if __name__ == "__main__":
    asyncio.run(main())
