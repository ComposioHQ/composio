"""
Webhook event types for typed event handling.

This module provides TypedDict definitions for specific webhook event types,
enabling type-safe handling of events like connection expiration and activation
or a trigger being disabled.
"""

from __future__ import annotations

import typing as t
from enum import Enum

import pydantic
import typing_extensions as te


class WebhookEventType(str, Enum):
    """Known webhook event types."""

    CONNECTION_EXPIRED = "composio.connected_account.expired"
    CONNECTION_ACTIVATED = "composio.connected_account.activated"
    TRIGGER_MESSAGE = "composio.trigger.message"
    TRIGGER_DISABLED = "composio.trigger.disabled"


class ConnectionStatusEnum(str, Enum):
    """Connection status values."""

    INITIALIZING = "INITIALIZING"
    INITIATED = "INITIATED"
    ACTIVE = "ACTIVE"
    FAILED = "FAILED"
    EXPIRED = "EXPIRED"
    INACTIVE = "INACTIVE"
    REVOKED = "REVOKED"


# =============================================================================
# CONNECTED ACCOUNT DATA (matches GET /api/v3/connected_accounts/{id})
# =============================================================================


class ConnectedAccountToolkit(te.TypedDict):
    """Toolkit information in connected account response."""

    slug: str


class ConnectedAccountAuthConfigDeprecated(te.TypedDict, total=False):
    """Deprecated auth config fields."""

    uuid: str


class ConnectedAccountAuthConfig(te.TypedDict, total=False):
    """Auth config details in connected account response."""

    id: te.Required[str]
    auth_scheme: te.Required[str]
    is_composio_managed: te.Required[bool]
    is_disabled: te.Required[bool]
    deprecated: ConnectedAccountAuthConfigDeprecated


class ConnectionStateVal(te.TypedDict, total=False):
    """Connection state value - varies by auth scheme."""

    status: str
    # OAuth2 fields
    access_token: str
    refresh_token: t.Optional[str]
    token_type: str
    expires_in: t.Union[int, float, str, None]
    scope: t.Union[str, t.List[str], None]
    id_token: t.Optional[str]
    code_verifier: str
    callback_url: str
    # OAuth1 fields
    oauth_token: str
    oauth_token_secret: str
    # API Key fields
    api_key: str
    generic_api_key: str
    # Bearer Token fields
    token: str
    # Basic auth fields
    username: str
    password: str


class ConnectionState(te.TypedDict):
    """Connection state data discriminated by auth scheme."""

    authScheme: str
    val: ConnectionStateVal


class ConnectedAccountDeprecated(te.TypedDict, total=False):
    """Deprecated connected account fields."""

    labels: t.List[str]
    uuid: str


class SingleConnectedAccountDetailedResponse(te.TypedDict, total=False):
    """
    Connected account data matching GET /api/v3/connected_accounts/{id} response.

    This is used in webhook payloads for connection lifecycle events.
    It intentionally does NOT reuse composio_client's ConnectedAccountRetrieveResponse
    because webhook payloads arrive in raw snake_case format, while the SDK client
    transforms responses to a different shape. This TypedDict validates the raw
    webhook payload directly without any transformation layer.

    See Also:
        composio_client.types.connected_account_retrieve_response for the SDK version.
    """

    toolkit: te.Required[ConnectedAccountToolkit]
    auth_config: te.Required[ConnectedAccountAuthConfig]
    id: te.Required[str]
    # Deprecated. The platform's webhook contract marks it optional and plans to
    # stop sending it, so read it only when present.
    user_id: str
    status: te.Required[str]  # ConnectionStatusEnum value
    created_at: te.Required[str]
    updated_at: te.Required[str]
    state: te.Required[ConnectionState]
    data: te.Required[t.Dict[str, t.Any]]
    params: te.Required[t.Dict[str, t.Any]]
    status_reason: te.Required[t.Optional[str]]
    is_disabled: te.Required[bool]
    test_request_endpoint: str
    deprecated: ConnectedAccountDeprecated


# =============================================================================
# CONNECTION EXPIRED WEBHOOK EVENT
# =============================================================================


class WebhookConnectionMetadata(te.TypedDict):
    """Webhook metadata for connection events."""

    project_id: str
    org_id: str


class ConnectionExpiredEvent(te.TypedDict):
    """
    Connection expired webhook event payload.

    Emitted when a connected account expires due to authentication refresh failure.

    Example:
        >>> from composio.core.models.webhook_events import is_connection_expired_event
        >>>
        >>> def handle_webhook(payload: dict) -> None:
        ...     if is_connection_expired_event(payload):
        ...         print(f"Connection {payload['data']['id']} expired")
        ...         print(f"Toolkit: {payload['data']['toolkit']['slug']}")
    """

    id: str  # Unique message ID (e.g., "msg_847cdfcd-d219-4f18-a6dd-91acd42ca94a")
    timestamp: str  # ISO-8601 timestamp
    type: t.Literal["composio.connected_account.expired"]
    data: SingleConnectedAccountDetailedResponse
    metadata: WebhookConnectionMetadata


# =============================================================================
# CONNECTION ACTIVATED AND TRIGGER DISABLED WEBHOOK EVENTS
# =============================================================================


class WebhookProjectMetadata(te.TypedDict):
    """Webhook metadata for events scoped to a project only, without the organization ID."""

    project_id: str


class ConnectionActivatedEvent(te.TypedDict):
    """
    Connection activated webhook event payload.

    Emitted when a connected account becomes active.

    Example:
        >>> from composio.core.models.webhook_events import is_connection_activated_event
        >>>
        >>> def handle_webhook(payload: dict) -> None:
        ...     if is_connection_activated_event(payload):
        ...         print(f"Connection {payload['data']['id']} is active")
        ...         print(f"Toolkit: {payload['data']['toolkit']['slug']}")
    """

    id: str  # Unique message ID (e.g., "msg_8b7a6d5e-4f3a-4b2c-9d1e-0f8a7b6c5d4e")
    timestamp: str  # ISO-8601 timestamp
    type: t.Literal["composio.connected_account.activated"]
    data: SingleConnectedAccountDetailedResponse
    metadata: WebhookProjectMetadata


class TriggerDisabledData(te.TypedDict):
    """The trigger instance Composio disabled."""

    id: str  # ID of the trigger instance that was disabled
    connected_account_id: str  # ID of the connected account the trigger belonged to
    trigger_name: str  # The trigger that was disabled (e.g., "GITHUB_COMMIT_EVENT")
    user_id: t.Optional[str]  # ID of the user for this connection, or None if not set
    trigger_config: t.Dict[str, t.Any]
    disabled_at: str  # ISO-8601 timestamp of when the trigger was disabled
    disabled_reason: str  # Human-readable reason the trigger was disabled


class TriggerDisabledEvent(te.TypedDict):
    """
    Trigger disabled webhook event payload.

    Emitted when Composio disables a trigger on its own, for example because the
    connected account's authentication expired. Not emitted when you disable the
    trigger or its connected account yourself.

    Example:
        >>> from composio.core.models.webhook_events import is_trigger_disabled_event
        >>>
        >>> def handle_webhook(payload: dict) -> None:
        ...     if is_trigger_disabled_event(payload):
        ...         data = payload["data"]
        ...         print(f"Trigger {data['id']} disabled: {data['disabled_reason']}")
    """

    id: str  # Unique message ID (e.g., "msg_7b3a1c2d-4e5f-4a6b-8c9d-0e1f2a3b4c5d")
    timestamp: str  # ISO-8601 timestamp
    type: t.Literal["composio.trigger.disabled"]
    data: TriggerDisabledData
    metadata: WebhookProjectMetadata


# Type alias for non-trigger webhook events with specific typed schemas.
# Trigger events (composio.trigger.message) are handled through the
# TriggerEvent type in triggers.py via the trigger subscription system.
WebhookEvent = t.Union[
    ConnectionExpiredEvent, ConnectionActivatedEvent, TriggerDisabledEvent
]


_CONNECTION_EXPIRED_ADAPTER = pydantic.TypeAdapter(ConnectionExpiredEvent)
_CONNECTION_ACTIVATED_ADAPTER = pydantic.TypeAdapter(ConnectionActivatedEvent)
_TRIGGER_DISABLED_ADAPTER = pydantic.TypeAdapter(TriggerDisabledEvent)


def _is_event(
    payload: t.Any, event_type: WebhookEventType, adapter: pydantic.TypeAdapter[t.Any]
) -> bool:
    if not isinstance(payload, dict) or payload.get("type") != event_type.value:
        return False
    # Strict, because the caller keeps the original dict: a value lax mode would
    # coerce (such as "false" for a bool) must fail rather than pass unconverted.
    try:
        adapter.validate_python(payload, strict=True)
    except pydantic.ValidationError:
        return False
    return True


def is_connection_expired_event(
    payload: t.Dict[str, t.Any],
) -> t.TypeGuard[ConnectionExpiredEvent]:
    """
    Check if a webhook payload is a valid connection expired event.

    The payload must have the connection expired ``type`` and every field
    ``ConnectionExpiredEvent`` requires, with the right types. Fields the SDK
    doesn't know are allowed. The payload itself is narrowed, not copied.

    :param payload: The webhook payload to check
    :return: True if this is a valid connection expired event

    Example:
        >>> from composio.core.models.webhook_events import is_connection_expired_event
        >>>
        >>> if is_connection_expired_event(payload):
        ...     handle_connection_expired(payload)  # payload is narrowed to ConnectionExpiredEvent
    """
    return _is_event(
        payload, WebhookEventType.CONNECTION_EXPIRED, _CONNECTION_EXPIRED_ADAPTER
    )


def is_connection_activated_event(
    payload: t.Dict[str, t.Any],
) -> t.TypeGuard[ConnectionActivatedEvent]:
    """
    Check if a webhook payload is a valid connection activated event.

    The payload must have the connection activated ``type`` and every field
    ``ConnectionActivatedEvent`` requires, with the right types. Fields the SDK
    doesn't know are allowed. The payload itself is narrowed, not copied.

    :param payload: The webhook payload to check
    :return: True if this is a valid connection activated event

    Example:
        >>> from composio.core.models.webhook_events import is_connection_activated_event
        >>>
        >>> if is_connection_activated_event(payload):
        ...     handle_connection_activated(payload)  # payload is narrowed to ConnectionActivatedEvent
    """
    return _is_event(
        payload, WebhookEventType.CONNECTION_ACTIVATED, _CONNECTION_ACTIVATED_ADAPTER
    )


def is_trigger_disabled_event(
    payload: t.Dict[str, t.Any],
) -> t.TypeGuard[TriggerDisabledEvent]:
    """
    Check if a webhook payload is a valid trigger disabled event.

    The payload must have the trigger disabled ``type`` and every field
    ``TriggerDisabledEvent`` requires, with the right types. Fields the SDK
    doesn't know are allowed. The payload itself is narrowed, not copied.

    :param payload: The webhook payload to check
    :return: True if this is a valid trigger disabled event

    Example:
        >>> from composio.core.models.webhook_events import is_trigger_disabled_event
        >>>
        >>> if is_trigger_disabled_event(payload):
        ...     handle_trigger_disabled(payload)  # payload is narrowed to TriggerDisabledEvent
    """
    return _is_event(
        payload, WebhookEventType.TRIGGER_DISABLED, _TRIGGER_DISABLED_ADAPTER
    )
