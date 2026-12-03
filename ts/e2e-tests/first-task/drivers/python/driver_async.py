"""SDK entry-point driver for the native async Python SDK (composio.AsyncComposio).

Protocol and operations: see drivers/typescript/driver.mjs. The API key and base URL come
from COMPOSIO_API_KEY and COMPOSIO_BASE_URL only. One event loop runs for the whole process
and every SDK call is awaited on it; only the blocking stdin read leaves the loop.
"""

from __future__ import annotations

import asyncio
import json
import traceback
import typing as t

import _protocol as p


async def main() -> None:
    protocol = p.Protocol("driver_async.py")
    try:
        import composio
        from composio import AsyncComposio

        # Tracking is off so the only host this process talks to is COMPOSIO_BASE_URL.
        # Everything else is the SDK's default.
        client = AsyncComposio(
            api_key=protocol.api_key, base_url=protocol.base_url, allow_tracking=False
        )
    except Exception:
        protocol.fatal(
            p.EXIT_SDK, f"cannot load {p.SDK_PACKAGE}: {traceback.format_exc()}"
        )

    session: t.Any = None
    session_user: str | None = None

    def require_session() -> t.Any:
        if session is None:
            raise RuntimeError('no session is open; send "open" first')
        return session

    async with client:
        while True:
            line = await asyncio.to_thread(protocol.read)
            if line is None:
                break
            try:
                request = json.loads(line)
            except ValueError as error:
                protocol.fail(None, error)
                continue
            request_id = request.get("id")
            op = request.get("op")
            try:
                if op == "hello":
                    protocol.ok(request_id, p.hello(composio, client.client.base_url))
                elif op == "open":
                    if session is not None:
                        raise RuntimeError("a session is already open in this driver")
                    user_id = request["userId"]
                    toolkits = request.get("toolkits")
                    session = (
                        await client.create(user_id=user_id, toolkits=toolkits)
                        if isinstance(toolkits, list)
                        else await client.create(user_id=user_id)
                    )
                    session_user = user_id
                    if request.get("search") is False:
                        await session.update(search={"enable": False})
                    protocol.ok(
                        request_id,
                        {
                            "sessionId": session.session_id,
                            "userId": user_id,
                            **p.identity(composio, client.client.base_url),
                        },
                    )
                elif op == "tools":
                    tools = await client.tools.get_raw_tool_router_meta_tools(
                        require_session().session_id
                    )
                    protocol.ok(request_id, p.tool_definitions(tools))
                elif op == "execute":
                    name = request["name"]
                    arguments = request.get("arguments") or {}
                    result = (
                        await require_session().execute_meta(name, arguments=arguments)
                        if name in p.META_TOOL_SLUGS
                        else await require_session().execute(name, arguments=arguments)
                    )
                    protocol.ok(request_id, p.session_outcome(result))
                elif op == "execute_direct":
                    user = request.get("userId") or session_user
                    if not isinstance(user, str):
                        raise RuntimeError("execute_direct needs a userId")
                    result = await client.tools.execute(
                        request["slug"],
                        request.get("arguments") or {},
                        user_id=user,
                        dangerously_skip_version_check=True,
                    )
                    protocol.ok(request_id, p.direct_outcome(result))
                elif op == "connected_accounts":
                    page = await client.connected_accounts.list(
                        user_ids=[request["userId"]]
                    )
                    protocol.ok(request_id, {"count": len(page.items)})
                elif op == "close":
                    deleted = False
                    if (
                        session is not None
                        and request.get("deleteSession") is not False
                    ):
                        await session.delete()
                        deleted = True
                    session = None
                    protocol.ok(request_id, {"deleted": deleted})
                    break
                else:
                    protocol.unknown(request)
            except Exception as error:
                protocol.fail(request_id, error)
                if op == "close":
                    break


if __name__ == "__main__":
    asyncio.run(main())
