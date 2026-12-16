# Async counterparts for generated Python reference examples

Keep these examples aligned with the matching SDK docstring. The source digest makes a changed sync example fail generation until its async counterpart is reviewed.

## AuthConfigs.create

<!-- sync-sha256: 5b3ce340b8fc4bf3becdd147f2fe5c1f46b59a1b94cdd0fab7119302d6e930f8 -->

```python
from composio import AsyncComposio


async def example(composio: AsyncComposio):
    toolkit = await composio.toolkits.get("slack")
    app = next(a for a in toolkit.composio_managed_auth if not a.is_default)
    await composio.auth_configs.create(
        "slack",
        {"type": "use_composio_managed_auth", "managed_app_id": app.managed_app_id},
    )
```

## ConnectedAccounts.refresh

<!-- sync-sha256: 93c7205e1ff018513e6f8ad84ac12a5a889a8d4c41fae43cfc4f01378f098dbc -->

```python
from composio import AsyncComposio


async def example(composio: AsyncComposio):
    await composio.connected_accounts.refresh("ca_abc123")
```

## ConnectedAccounts.revoke

<!-- sync-sha256: ddca9295925ae02881e11ae9d3638821a7ce7853045f9f2c71ba99deaaad9d00 -->

```python
from composio import AsyncComposio


async def example(composio: AsyncComposio):
    result = await composio.connected_accounts.revoke("ca_abc123")
    print(result.connected_account.status)  # "REVOKED"
```

## ConnectedAccounts.complete_auth

<!-- sync-sha256: c81c5401b548b10ca124d745c65c3a0bcbbd8381d7d8b9b2a88426ec7cff6ea9 -->

```python
from composio import AsyncComposio


async def complete_connection(composio: AsyncComposio, user_id: str, session_uri: str) -> str:
    # Pass the session URI received in the verifier redirect.
    result = await composio.connected_accounts.complete_auth(
        user_id=user_id,
        session_uri=session_uri,
    )
    return result.connected_account_id
```

## ConnectedAccounts.update

<!-- sync-sha256: 9a11c1efc837374a6b4ceb8f9000a1ac56abbf9c7408c2b13b319330ac3ecc81 -->

```python
from composio import AsyncComposio


async def example(composio: AsyncComposio):
    # Set an alias
    await composio.connected_accounts.update('ca_abc123', alias='work-gmail')

    # Clear an alias
    await composio.connected_accounts.update('ca_abc123', alias='')
```

## ConnectedAccounts.update_acl

<!-- sync-sha256: 46c0f5228c31320c959560ad5db3377b5ba88f41797866383ef24a10b692ef1c -->

```python
from composio import AsyncComposio


async def example(composio: AsyncComposio):
    await composio.connected_accounts.update_acl(
        'ca_abc',
        allow_all_users=True,
        not_allowed_user_ids=['user_bob'],
    )
```

## ConnectedAccounts.link

<!-- sync-sha256: 52a2a4b13422fe5b138e1d6bbde736d18bc828529194856c05a1623f0de50454 -->

```python
from composio import AsyncComposio


async def example(composio: AsyncComposio):
    # Create a connection request and redirect the user to the redirect url
    connection_request = await composio.connected_accounts.link('user_123', 'auth_config_123')
    redirect_url = connection_request.redirect_url
    print(f"Visit: {redirect_url} to authenticate your account")

    # Wait for the connection to be established
    connected_account = await connection_request.wait_for_connection()

    # Create a connection request with callback URL
    connection_request = await composio.connected_accounts.link(
        'user_123',
        'auth_config_123',
        callback_url='https://your-app.com/callback'
    )
    redirect_url = connection_request.redirect_url
    print(f"Visit: {redirect_url} to authenticate your account")

    # Wait for the connection to be established
    connected_account = await composio.connected_accounts.wait_for_connection(connection_request.id)

    connection_request = await composio.connected_accounts.link(
        'user_creator',
        'auth_config_123',
        experimental={
            'account_type': 'SHARED',
            'acl_config_for_shared': {
                'allow_all_users': True,
                'not_allowed_user_ids': ['user_bob'],
            },
        },
    )
```

## MCP.create

<!-- sync-sha256: 4dda038ffc19565db897608a43e77ed255e116e69106e298a89acaaf4e5a97df -->

```python
from composio import AsyncComposio


async def example(composio: AsyncComposio):
    # Using toolkit configuration objects with auth
    server = await composio.mcp.create(
        'personal-mcp-server',
        toolkits=[
            {
                'toolkit': 'github',
                'auth_config_id': 'ac_xyz',
            },
            {
                'toolkit': 'slack',
                'auth_config_id': 'ac_abc',
            },
        ],
        allowed_tools=['GITHUB_CREATE_AN_ISSUE', 'GITHUB_LIST_REPOS', 'SLACK_SEND_MESSAGE'],
        manually_manage_connections=False
    )

    # Using simple toolkit names (most common usage)
    server = await composio.mcp.create(
        'simple-mcp-server',
        toolkits=['composio_search', 'text_to_pdf'],
        allowed_tools=['COMPOSIO_SEARCH_DUCK_DUCK_GO_SEARCH', 'TEXT_TO_PDF_CONVERT_TEXT_TO_PDF']
    )

    # Using all tools from toolkits (default behavior)
    server = await composio.mcp.create(
        'all-tools-server',
        toolkits=['composio_search', 'text_to_pdf']
        # allowed_tools=None means all tools from these toolkits
    )

    # Get server instance for a user
    mcp = await server.generate('user_12345', None)
```

## MCP.list

<!-- sync-sha256: e0b52410b8caa27cddaf118e48fd14e147e62fb6458ca97f3811fb661d686391 -->

```python
from composio import AsyncComposio


async def example(composio: AsyncComposio):
    # List all servers
    all_servers = await composio.mcp.list()

    # List with pagination
    paged_servers = await composio.mcp.list(page_no=2, limit=5)

    # Filter by toolkit
    github_servers = await composio.mcp.list(toolkits='github', name='personal')
```

## MCP.get

<!-- sync-sha256: 19bb67a61278d5cb3dafc3f374581ebd54da27efedd293db52c3a7be90c92dc8 -->

```python
from composio import AsyncComposio


async def example(composio: AsyncComposio):
    server = await composio.mcp.get('mcp_12345')

    print(server['name'])  # "My Personal MCP Server"
    print(server['allowed_tools'])  # ["GITHUB_CREATE_AN_ISSUE", "SLACK_SEND_MESSAGE"]
    print(server['toolkits'])  # ["github", "slack"]
    print(server['server_instance_count'])  # 3
```

## MCP.update

<!-- sync-sha256: a8cfdd56fe6f0db1c92a0be49f220484f37acc0ce80b3860e40a9b18d134ca36 -->

```python
from composio import AsyncComposio


async def example(composio: AsyncComposio):
    # Update server name only
    updated_server = await composio.mcp.update(
        'mcp_12345',
        name='My Updated MCP Server'
    )

    # Update toolkits and tools
    server_with_new_tools = await composio.mcp.update(
        'mcp_12345',
        toolkits=['github', 'slack'],
        allowed_tools=['GITHUB_CREATE_AN_ISSUE', 'SLACK_SEND_MESSAGE']
    )

    # Update with auth configs
    server_with_auth = await composio.mcp.update(
        'mcp_12345',
        toolkits=[
            {'toolkit': 'github', 'auth_config_id': 'auth_abc123'},
            {'toolkit': 'slack', 'auth_config_id': 'auth_def456'}
        ],
        allowed_tools=['GITHUB_CREATE_AN_ISSUE', 'SLACK_SEND_MESSAGE'],
        manually_manage_connections=False
    )
```

## MCP.delete

<!-- sync-sha256: 85f6698ac41b65c7e2b74696de7c815d63f791e843add87647e09739b91ee31d -->

```python
from composio import AsyncComposio


async def example(composio: AsyncComposio):
    # Delete a server
    result = await composio.mcp.delete('mcp_12345')

    if result['deleted']:
        print(f"Server {result['id']} has been successfully deleted")
    else:
        print(f"Failed to delete server {result['id']}")
```

## MCP.generate

<!-- sync-sha256: fd239e43fb9ce1240ab2e1c5313734a1deb839d7a1b4b7b948c038035d174cfe -->

```python
from composio import AsyncComposio


async def example(composio: AsyncComposio):
    mcp = await composio.mcp.generate(
        'user_12345',
        'mcp_67890',
        manually_manage_connections=False
    )

    print(mcp['url'])  # Server URL for the user
    print(mcp['allowed_tools'])  # Available tools
```

## ToolRouterSession.execute_meta

<!-- sync-sha256: c1155a234ad34e3ea81975461b36aa2e6e655d10e875f46fa28f0e01fec88a3c -->

```python
from composio.core.models._async_sessions import AsyncToolRouterSession


async def example(session: AsyncToolRouterSession):
    result = await session.execute_meta(
        "COMPOSIO_SEARCH_TOOLS",
        arguments={"queries": [{"use_case": "send an email"}]},
    )
    print(result.result_type, result.data)
```

## ToolRouterSession.list_config_history

<!-- sync-sha256: f7c3ff78f28a019b91987331b1dabf84e42ec833bb830233de0b4033e40c5ff1 -->

```python
from composio.core.models._async_sessions import AsyncToolRouterSession


async def example(session: AsyncToolRouterSession):
    history = await session.list_config_history(limit=10)
    for entry in history.items:
        print(entry.version, entry.is_current)
```

## Toolkits.get_many

<!-- sync-sha256: 77a0bb5562b9dab6e85352dcb15a06ba5140a83df80092f675e3ed4dd63bfc34 -->

```python
from composio import AsyncComposio


async def example(composio: AsyncComposio):
    toolkits = await composio.toolkits.get_many(["github", "slack"])
    for toolkit in toolkits:
        print(toolkit.slug, toolkit.name)
```

## Toolkits.changelog

<!-- sync-sha256: 28c83114d9f6f14d063b803415333d41b44032e9a861bc49f8e65ef6b0bca034 -->

```python
from composio import AsyncComposio


async def example(composio: AsyncComposio):
    changelog = await composio.toolkits.changelog()
    for entry in changelog.items:
        print(entry.slug, [v.version for v in entry.versions])
```

## Toolkits.recommend_scopes

<!-- sync-sha256: 1c30a563257109156902b73020e719be16f7dfadd79272af96d674e98f6f034e -->

```python
from composio import AsyncComposio


async def example(composio: AsyncComposio):
    recommendation = await composio.toolkits.recommend_scopes(
        "gmail",
        tools=["GMAIL_SEND_EMAIL", "GMAIL_FETCH_EMAILS"],
    )
    print(recommendation.scopes.least_privilege)
```

## Toolkits.list_grant_contexts

<!-- sync-sha256: 25622d9a3168dc70a3c8510be86f22f4fcacb4c7dd3c24111a49cd89cd00407c -->

```python
from composio import AsyncComposio


async def example(composio: AsyncComposio):
    contexts = await composio.toolkits.list_grant_contexts("gmail")
    for dimension in contexts.grant_context_dimensions:
        print(dimension.dimension, dimension.values)
```

## Tools.get_raw_tool_router_meta_tools

<!-- sync-sha256: 1615032d4661b5457c61bc0f4d101acaf8ce6c53b1230fbf22c010a21798ebb7 -->

```python
import asyncio
from composio import AsyncComposio

async def main():
    async with AsyncComposio() as composio:
        tools_model = composio.tools

        # Get meta tools for a session
        meta_tools = await tools_model.get_raw_tool_router_meta_tools("session_123")
        print(meta_tools)

        # Get meta tools with schema modifiers
        from composio import schema_modifier

        @schema_modifier
        def modify_schema(tool: str, toolkit: str, schema):
            # Customize the schema
            schema.description = f"Modified: {schema.description}"
            return schema

        meta_tools = await tools_model.get_raw_tool_router_meta_tools(
            "session_123",
            modifiers=[modify_schema]
        )


asyncio.run(main())
```

## Triggers.set_webhook_subscription

<!-- sync-sha256: 7e2d6b97a7c44c8938bc26ae27ef53375a107c3e3e2f310c22aa62c30713be96 -->

```python
from composio import AsyncComposio


async def example(composio: AsyncComposio):
    await composio.triggers.set_webhook_subscription(
        webhook_url="https://example.com/webhooks/composio",
    )
```

## Triggers.verify_webhook

<!-- sync-sha256: a335bff7bbc1681f6f395e8790cf0e15d66f6dd2f5f150627bfcb588da5b80e0 -->

```python
from collections.abc import Mapping

def verify_trigger(body: str, headers: Mapping[str, str], secret: str):
    # Pass the raw body and headers from your HTTP handler.
    result = composio.triggers.verify_webhook(
        id=headers["webhook-id"],
        payload=body,
        signature=headers["webhook-signature"],
        timestamp=headers["webhook-timestamp"],
        secret=secret,
    )
    return result["payload"]
```

## Triggers.parse

<!-- sync-sha256: 9e3d84391b11e505107665e5c272567dbf3ac8adf93301f1e12a77202905581a -->

```python
from collections.abc import Mapping

def parse_trigger(body: bytes, headers: Mapping[str, str], secret: str):
    # Pass the raw body and headers from your HTTP handler.
    result = composio.triggers.parse(
        body=body,
        headers=headers,
        verify_secret=secret,
    )
    return result["payload"]
```
