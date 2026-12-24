from composio import Composio

composio = Composio()

# List all auth configs
auth_configs = composio.auth_configs.list()
print(auth_configs)

# Use composio managed auth
auth_config = composio.auth_configs.create(
    toolkit="github",
    options={
        "type": "use_composio_managed_auth",
    },
)
print(auth_config)

# Use custom auth
auth_config = composio.auth_configs.create(  # type: ignore[call-overload]  # credentials TypedDict omits client_id/client_secret/oauth_redirect_uri; API accepts them
    toolkit="notion",
    options={
        "name": "Notion Auth",
        "type": "use_custom_auth",
        "auth_scheme": "OAUTH2",
        "credentials": {
            "client_id": "1234567890",  # ty: ignore[unknown-typed-dict-constructor-key]
            "client_secret": "1234567890",  # ty: ignore[unknown-typed-dict-constructor-key]
            "oauth_redirect_uri": "https://backend.composio.dev/api/v3/toolkits/auth/callback",  # ty: ignore[unknown-typed-dict-constructor-key]
        },
    },
)  # ty: ignore[no-matching-overload]
print(auth_config)

# When creating an auth config, you can check for required fields
required_fields = composio.toolkits.get_auth_config_creation_fields(
    toolkit="NOTION",
    auth_scheme="OAUTH2",
)
print(required_fields)

# Retrieve a specific auth config
auth_config_retrieved = composio.auth_configs.get(auth_config.id)
print(auth_config_retrieved)

# Fetch required input fields for auth config
toolkit = composio.toolkits.get(slug="notion")
required_input_fields = [
    field.name for field in toolkit.auth_config_details or [] if field.mode
]
print(required_input_fields)

# Update an auth config
auth_config_updated = composio.auth_configs.update(  # type: ignore[call-overload]  # credentials TypedDict omits client_id/client_secret, which the API accepts
    auth_config.id,
    options={
        "type": "custom",
        "credentials": {
            "client_id": "1234567890",  # ty: ignore[unknown-typed-dict-constructor-key]
            "client_secret": "1234567890",  # ty: ignore[unknown-typed-dict-constructor-key]
        },
        "tool_access_config": {
            "tools_for_connected_account_creation": ["NOTION_ADD_PAGE_CONTENT"],
        },
    },
)  # ty: ignore[no-matching-overload]
print(auth_config_updated)

# Enable an auth config
composio.auth_configs.enable(auth_config.id)
print("Auth config enabled")

# Disable an auth config
composio.auth_configs.disable(auth_config.id)
print("Auth config disabled")

# Delete an auth config
composio.auth_configs.delete(auth_config.id)
print("Auth config deleted")
