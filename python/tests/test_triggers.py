"""Tests for Triggers class."""

import base64
import functools
import hashlib
import hmac
import itertools
import json
import logging
import pathlib
import threading
import time
from datetime import datetime, timezone
from unittest.mock import Mock, patch

import httpx
import pytest
import requests
from composio_client import NoAuth, NotFoundError, ProjectAuth, UserAuth, omit

from composio import exceptions
from composio.core.models import triggers as triggers_module
from composio.core.models.triggers import (
    _MAX_LOGGED_FRAME_CHARS,
    ComposioSDKTimeoutError,
    Triggers,
    TriggerSubscription,
    WebhookVersion,
    _SubcriptionBuilder,
    _truncate_frame,
)


class TestTriggers:
    """Test cases for Triggers class."""

    @pytest.fixture
    def mock_client(self):
        """Create a mock HTTP client."""
        client = Mock()
        client.triggers_types = Mock()
        client.trigger_instances = Mock()
        client.trigger_instances.manage = Mock()
        client.connected_accounts = Mock()
        return client

    @pytest.fixture
    def triggers(self, mock_client):
        """Create a Triggers instance with default toolkit versions."""
        return Triggers(client=mock_client)

    @pytest.fixture
    def triggers_with_versions(self, mock_client):
        """Create a Triggers instance with custom toolkit versions."""
        return Triggers(
            client=mock_client,
            toolkit_versions={"github": "12082025_00", "slack": "10082025_01"},
        )

    @pytest.fixture
    def mock_trigger_type(self):
        """Mock trigger type response."""
        mock_type = Mock()
        mock_type.slug = "GITHUB_COMMIT_EVENT"
        mock_type.name = "GitHub Commit Event"
        mock_type.description = "Triggered when a commit is pushed"
        mock_type.toolkit = Mock()
        mock_type.toolkit.slug = "github"
        mock_type.toolkit.name = "GitHub"
        return mock_type

    @pytest.fixture
    def mock_trigger_instances(self):
        """Mock trigger instances list response."""
        mock_response = Mock()
        mock_response.items = [
            Mock(
                id="trigger-1",
                connected_account_id="conn-123",
                disabled_at=None,
                state={"lastRun": "2024-01-01T00:00:00Z"},
                trigger_config={"webhook_url": "https://example.com/webhook"},
                trigger_name="GITHUB_COMMIT_EVENT",
                updated_at="2024-01-01T00:00:00Z",
                trigger_data='{"event":"push"}',
            ),
        ]
        mock_response.next_cursor = None
        mock_response.total_pages = 1
        return mock_response

    def test_init_with_default_versions(self, mock_client):
        """Test Triggers initialization with default toolkit versions."""
        triggers = Triggers(client=mock_client)

        assert triggers._client == mock_client
        assert triggers._toolkit_versions is None
        assert callable(triggers.list_enum)
        assert callable(triggers.delete)
        assert callable(triggers.enable)
        assert callable(triggers.disable)

    def test_init_with_custom_versions(self, mock_client):
        """Test Triggers initialization with custom toolkit versions."""
        custom_versions = {"github": "12082025_00", "slack": "10082025_01"}
        triggers = Triggers(client=mock_client, toolkit_versions=custom_versions)

        assert triggers._toolkit_versions == custom_versions

    def test_set_webhook_subscription_creates_when_none_exists(
        self, triggers, mock_client
    ):
        """Test set_webhook_subscription creates a subscription when none exists."""
        webhook_url = "https://example.com/webhooks/composio"
        raw_subscription = {
            "id": "sub_123",
            "webhook_url": webhook_url,
            "version": "V3",
            "enabled_events": ["composio.trigger.message"],
        }
        mock_client.webhook_subscriptions.list.return_value = Mock(items=[])
        mock_client.webhook_subscriptions.create.return_value = raw_subscription

        result = triggers.set_webhook_subscription(webhook_url=webhook_url)

        mock_client.webhook_subscriptions.list.assert_called_once_with(limit=1)
        mock_client.webhook_subscriptions.create.assert_called_once_with(
            webhook_url=webhook_url,
            enabled_events=["composio.trigger.message"],
            version="V3",
        )
        mock_client.webhook_subscriptions.update.assert_not_called()
        assert result == raw_subscription

    def test_set_webhook_subscription_updates_first_existing(
        self, triggers, mock_client
    ):
        """Test set_webhook_subscription updates the first subscription when one exists."""
        webhook_url = "https://example.com/webhooks/composio"
        raw_subscription = {
            "id": "sub_123",
            "webhook_url": webhook_url,
            "version": "V3",
            "enabled_events": [
                "composio.trigger.message",
                "composio.connected_account.expired",
            ],
        }
        mock_client.webhook_subscriptions.list.return_value = Mock(
            items=[Mock(id="sub_123")]
        )
        mock_client.webhook_subscriptions.update.return_value = raw_subscription

        result = triggers.set_webhook_subscription(
            webhook_url=webhook_url,
            enabled_events=[
                "composio.trigger.message",
                "composio.connected_account.expired",
            ],
            version="V3",
        )

        mock_client.webhook_subscriptions.list.assert_called_once_with(limit=1)
        mock_client.webhook_subscriptions.update.assert_called_once_with(
            "sub_123",
            webhook_url=webhook_url,
            enabled_events=[
                "composio.trigger.message",
                "composio.connected_account.expired",
            ],
            version="V3",
        )
        mock_client.webhook_subscriptions.create.assert_not_called()
        assert result == raw_subscription

    def test_set_webhook_subscription_rejects_empty_events(self, triggers):
        """Test set_webhook_subscription rejects empty enabled_events."""
        with pytest.raises(exceptions.ValidationError):
            triggers.set_webhook_subscription(
                webhook_url="https://example.com/webhooks/composio",
                enabled_events=[],
            )

    def test_get_type_with_default_versions(
        self, triggers, mock_client, mock_trigger_type
    ):
        """Test get_type with default toolkit versions."""
        mock_client.triggers_types.retrieve.return_value = mock_trigger_type

        result = triggers.get_type("GITHUB_COMMIT_EVENT")

        # When toolkit_versions is None, it should be converted to omit
        call_kwargs = mock_client.triggers_types.retrieve.call_args.kwargs
        assert call_kwargs["slug"] == "GITHUB_COMMIT_EVENT"
        assert call_kwargs["toolkit_versions"] is omit
        assert result == mock_trigger_type

    def test_get_type_with_custom_versions(
        self, triggers_with_versions, mock_client, mock_trigger_type
    ):
        """Test get_type with custom toolkit versions."""
        mock_client.triggers_types.retrieve.return_value = mock_trigger_type
        custom_versions = {"github": "12082025_00", "slack": "10082025_01"}

        result = triggers_with_versions.get_type("GITHUB_COMMIT_EVENT")

        mock_client.triggers_types.retrieve.assert_called_once_with(
            slug="GITHUB_COMMIT_EVENT",
            toolkit_versions=custom_versions,
        )
        assert result == mock_trigger_type

    def test_list_active_without_filters(
        self, triggers, mock_client, mock_trigger_instances
    ):
        """Test list_active without any filters."""
        mock_client.trigger_instances.list_active.return_value = mock_trigger_instances

        result = triggers.list_active()

        mock_client.trigger_instances.list_active.assert_called_once()
        assert result == mock_trigger_instances

    def test_list_active_with_filters(
        self, triggers, mock_client, mock_trigger_instances
    ):
        """Test list_active with filters."""
        mock_client.trigger_instances.list_active.return_value = mock_trigger_instances

        result = triggers.list_active(
            trigger_ids=["trigger-1"],
            trigger_names=["GITHUB_COMMIT_EVENT"],
            auth_config_ids=["auth-123"],
            connected_account_ids=["conn-123"],
            show_disabled=False,
            limit=10,
            cursor="cursor-abc",
        )

        mock_client.trigger_instances.list_active.assert_called_once()
        call_kwargs = mock_client.trigger_instances.list_active.call_args.kwargs
        assert call_kwargs["query_trigger_ids_1"] == ["trigger-1"]
        assert call_kwargs["query_trigger_names_1"] == ["GITHUB_COMMIT_EVENT"]
        assert call_kwargs["query_auth_config_ids_1"] == ["auth-123"]
        assert call_kwargs["query_connected_account_ids_1"] == ["conn-123"]
        assert call_kwargs["query_show_disabled_1"] is False
        assert call_kwargs["limit"] == 10
        assert call_kwargs["cursor"] == "cursor-abc"
        assert result == mock_trigger_instances

    def test_list_trigger_types_without_filters(self, triggers, mock_client):
        """Test list trigger types without filters."""
        mock_response = Mock()
        mock_client.triggers_types.list.return_value = mock_response

        result = triggers.list()

        mock_client.triggers_types.list.assert_called_once()
        assert result == mock_response

    def test_list_trigger_types_with_filters(self, triggers_with_versions, mock_client):
        """Test list trigger types with filters and custom versions."""
        mock_response = Mock()
        mock_client.triggers_types.list.return_value = mock_response
        custom_versions = {"github": "12082025_00", "slack": "10082025_01"}

        result = triggers_with_versions.list(
            cursor="cursor-123",
            limit=10,
            toolkit_slugs=["github", "slack"],
        )

        mock_client.triggers_types.list.assert_called_once()
        call_kwargs = mock_client.triggers_types.list.call_args.kwargs
        assert call_kwargs["cursor"] == "cursor-123"
        assert call_kwargs["limit"] == 10
        assert call_kwargs["toolkit_slugs"] == ["github", "slack"]
        assert call_kwargs["toolkit_versions"] == custom_versions
        assert result == mock_response

    def test_create_with_connected_account_id(self, triggers, mock_client):
        """Test create trigger with connected_account_id."""
        mock_response = Mock()
        mock_response.trigger_id = "trigger-123"
        mock_client.trigger_instances.upsert.return_value = mock_response

        result = triggers.create(
            slug="GITHUB_COMMIT_EVENT",
            connected_account_id="conn-123",
            trigger_config={"webhook_url": "https://example.com/webhook"},
        )

        # No extra lookup when an explicit connection is pinned.
        mock_client.connected_accounts.list.assert_not_called()
        mock_client.trigger_instances.upsert.assert_called_once()
        call_kwargs = mock_client.trigger_instances.upsert.call_args.kwargs
        assert call_kwargs["slug"] == "GITHUB_COMMIT_EVENT"
        assert call_kwargs["connected_account_id"] == "conn-123"
        assert call_kwargs["body_trigger_config_1"] == {
            "webhook_url": "https://example.com/webhook"
        }
        assert call_kwargs["toolkit_versions"] is None
        # No user_id supplied → omitted from the request (native kwarg, not extra_body).
        assert call_kwargs["user_id"] is omit
        assert result == mock_response

    def test_create_passes_type_and_polling_interval(self, triggers, mock_client):
        """type and polling_interval reach the upsert; unset ones are omitted."""
        triggers.create(
            slug="GMAIL_NEW_GMAIL_MESSAGE",
            user_id="user-123",
            type="poll",
            polling_interval=15,
        )
        triggers.create(slug="GMAIL_NEW_GMAIL_MESSAGE", user_id="user-123")

        with_fields, without_fields = (
            mock_client.trigger_instances.upsert.call_args_list
        )
        assert with_fields.kwargs["type"] == "poll"
        assert with_fields.kwargs["polling_interval"] == 15
        assert without_fields.kwargs["type"] is omit
        assert without_fields.kwargs["polling_interval"] is omit

    def test_create_with_user_id(self, triggers, mock_client):
        """Test create trigger with user_id only.

        The backend resolves the connection from ``user_id``, so the SDK passes
        it straight through and no longer lists connected accounts.
        """
        mock_response = Mock()
        mock_response.trigger_id = "trigger-123"
        mock_client.trigger_instances.upsert.return_value = mock_response

        result = triggers.create(
            slug="GITHUB_COMMIT_EVENT",
            user_id="user-123",
            trigger_config={"webhook_url": "https://example.com/webhook"},
        )

        # The SDK no longer lists connected accounts to resolve the connection,
        # but it still validates the slug up-front (parity with the TS SDK).
        mock_client.connected_accounts.list.assert_not_called()
        mock_client.triggers_types.retrieve.assert_called_once()

        mock_client.trigger_instances.upsert.assert_called_once()
        call_kwargs = mock_client.trigger_instances.upsert.call_args.kwargs
        assert call_kwargs["slug"] == "GITHUB_COMMIT_EVENT"
        # No explicit connection pinned → omitted; user_id is sent as a native kwarg.
        assert call_kwargs["connected_account_id"] is omit
        assert call_kwargs["user_id"] == "user-123"
        assert call_kwargs["body_trigger_config_1"] == {
            "webhook_url": "https://example.com/webhook"
        }
        assert call_kwargs["toolkit_versions"] is None
        assert result == mock_response

    def test_create_with_user_id_and_connected_account_id(self, triggers, mock_client):
        """Test create trigger with both user_id and a pinned connected_account_id.

        When a connection is pinned and 2FA is enabled, the backend validates the
        connection is owned by ``user_id``. Both values are forwarded natively
        (no ``extra_body``). Mirrors the TS ``create`` test.
        """
        mock_response = Mock()
        mock_response.trigger_id = "trigger-123"
        mock_client.trigger_instances.upsert.return_value = mock_response

        result = triggers.create(
            slug="GITHUB_COMMIT_EVENT",
            user_id="user-123",
            connected_account_id="conn-123",
            trigger_config={"webhook_url": "https://example.com/webhook"},
        )

        mock_client.connected_accounts.list.assert_not_called()
        mock_client.trigger_instances.upsert.assert_called_once()
        call_kwargs = mock_client.trigger_instances.upsert.call_args.kwargs
        assert call_kwargs["slug"] == "GITHUB_COMMIT_EVENT"
        assert call_kwargs["connected_account_id"] == "conn-123"
        assert call_kwargs["user_id"] == "user-123"
        assert call_kwargs["body_trigger_config_1"] == {
            "webhook_url": "https://example.com/webhook"
        }
        assert result == mock_response

    def test_create_raises_trigger_type_not_found_for_unknown_slug(
        self, triggers, mock_client
    ):
        """An unknown slug surfaces as TriggerTypeNotFound (parity with the TS SDK)."""
        request = httpx.Request("GET", "https://backend.composio.dev")
        response = httpx.Response(404, request=request)
        mock_client.triggers_types.retrieve.side_effect = NotFoundError(
            "not found", response=response, body=None
        )

        with pytest.raises(exceptions.TriggerTypeNotFound):
            triggers.create(slug="UNKNOWN_TRIGGER", user_id="user-123")

        mock_client.trigger_instances.upsert.assert_not_called()

    def test_create_treats_blank_user_id_as_missing(self, triggers, mock_client):
        """A blank user_id is rejected like a missing one, before any request."""
        with pytest.raises(exceptions.InvalidParams):
            triggers.create(slug="GITHUB_COMMIT_EVENT", user_id="   ")

        mock_client.triggers_types.retrieve.assert_not_called()
        mock_client.trigger_instances.upsert.assert_not_called()

    def test_create_with_custom_toolkit_versions(
        self, triggers_with_versions, mock_client
    ):
        """Test create trigger with custom toolkit versions."""
        mock_response = Mock()
        mock_response.trigger_id = "trigger-123"
        mock_client.trigger_instances.upsert.return_value = mock_response
        custom_versions = {"github": "12082025_00", "slack": "10082025_01"}

        result = triggers_with_versions.create(
            slug="GITHUB_COMMIT_EVENT",
            connected_account_id="conn-123",
            trigger_config={"webhook_url": "https://example.com/webhook"},
        )

        mock_client.trigger_instances.upsert.assert_called_once()
        call_kwargs = mock_client.trigger_instances.upsert.call_args.kwargs
        assert call_kwargs["slug"] == "GITHUB_COMMIT_EVENT"
        assert call_kwargs["connected_account_id"] == "conn-123"
        assert call_kwargs["body_trigger_config_1"] == {
            "webhook_url": "https://example.com/webhook"
        }
        assert call_kwargs["toolkit_versions"] == custom_versions
        assert result == mock_response

    def test_create_without_user_id_or_connected_account_raises_error(
        self, triggers, mock_client
    ):
        """Test create trigger without user_id or connected_account_id raises error."""
        with pytest.raises(exceptions.InvalidParams) as exc_info:
            triggers.create(
                slug="GITHUB_COMMIT_EVENT",
                trigger_config={"webhook_url": "https://example.com/webhook"},
            )

        assert "please provide valid `connected_account_id` or `user_id`" in str(
            exc_info.value
        )

    def test_enable_trigger(self, triggers, mock_client):
        """Test enable trigger."""
        mock_response = Mock()
        mock_client.trigger_instances.manage.update.return_value = mock_response

        result = triggers.enable(trigger_id="trigger-123")

        mock_client.trigger_instances.manage.update.assert_called_once_with(
            trigger_id="trigger-123",
            status="enable",
        )
        assert result == mock_response

    def test_disable_trigger(self, triggers, mock_client):
        """Test disable trigger."""
        mock_response = Mock()
        mock_client.trigger_instances.manage.update.return_value = mock_response

        result = triggers.disable(trigger_id="trigger-123")

        mock_client.trigger_instances.manage.update.assert_called_once_with(
            trigger_id="trigger-123",
            status="disable",
        )
        assert result == mock_response

    def test_delete_trigger(self, triggers, mock_client):
        """Test delete trigger."""
        mock_response = Mock()
        mock_client.trigger_instances.manage.delete.return_value = mock_response

        result = triggers.delete(trigger_id="trigger-123")

        mock_client.trigger_instances.manage.delete.assert_called_once_with(
            trigger_id="trigger-123"
        )
        assert result == mock_response

    def test_list_enum(self, triggers, mock_client):
        """Test list_enum method."""
        mock_response = Mock()
        mock_response.enum = ["GITHUB_COMMIT_EVENT", "SLACK_MESSAGE_RECEIVED"]
        mock_client.triggers_types.retrieve_enum.return_value = mock_response

        result = triggers.list_enum()

        mock_client.triggers_types.retrieve_enum.assert_called_once()
        assert result == mock_response

    def test_subscribe(self, triggers, mock_client):
        """Test subscribe method."""
        with patch(
            "composio.core.models.triggers._SubcriptionBuilder"
        ) as mock_builder_class:
            mock_builder = Mock()
            mock_subscription = Mock()
            mock_builder.connect.return_value = mock_subscription
            mock_builder_class.return_value = mock_builder

            result = triggers.subscribe(timeout=20.0)

            mock_builder_class.assert_called_once_with(client=mock_client)
            mock_builder.connect.assert_called_once_with(
                timeout=20.0, on_subscription_error=None
            )
            assert result == mock_subscription

    def test_subscribe_with_default_timeout(self, triggers, mock_client):
        """Test subscribe method with default timeout."""
        with patch(
            "composio.core.models.triggers._SubcriptionBuilder"
        ) as mock_builder_class:
            mock_builder = Mock()
            mock_subscription = Mock()
            mock_builder.connect.return_value = mock_subscription
            mock_builder_class.return_value = mock_builder

            result = triggers.subscribe()

            mock_builder.connect.assert_called_once_with(
                timeout=15.0, on_subscription_error=None
            )
            assert result == mock_subscription

    def test_subscribe_passes_subscription_error_callback(self, triggers, mock_client):
        """The optional on_subscription_error callback reaches the builder."""
        with patch(
            "composio.core.models.triggers._SubcriptionBuilder"
        ) as mock_builder_class:
            mock_builder = Mock()
            mock_subscription = Mock()
            mock_builder.connect.return_value = mock_subscription
            mock_builder_class.return_value = mock_builder
            on_subscription_error = Mock()

            result = triggers.subscribe(
                timeout=5.0, on_subscription_error=on_subscription_error
            )

            mock_builder.connect.assert_called_once_with(
                timeout=5.0, on_subscription_error=on_subscription_error
            )
            assert result == mock_subscription


class TestVerifyWebhook:
    """Test cases for verify_webhook method."""

    @pytest.fixture
    def mock_client(self):
        """Create a mock HTTP client."""
        client = Mock()
        client.triggers_types = Mock()
        client.trigger_instances = Mock()
        client.trigger_instances.manage = Mock()
        client.connected_accounts = Mock()
        return client

    @pytest.fixture
    def triggers(self, mock_client):
        """Create a Triggers instance."""
        return Triggers(client=mock_client)

    @pytest.fixture
    def test_secret(self):
        """Test webhook secret."""
        return "test-webhook-secret-12345"

    @pytest.fixture
    def test_webhook_id(self):
        """Test webhook ID."""
        return "msg_test123"

    @pytest.fixture
    def test_timestamp(self):
        """Test webhook timestamp (current time in Unix seconds)."""
        return str(int(time.time()))

    @pytest.fixture
    def mock_v1_payload(self):
        """Create mock V1 webhook payload."""
        return {
            "trigger_name": "GITHUB_PUSH_EVENT",
            "connection_id": "conn-123",
            "trigger_id": "trigger-123",
            "payload": {"action": "push", "repository": "test-repo"},
            "log_id": "log-123",
        }

    @pytest.fixture
    def mock_v2_payload(self):
        """Create mock V2 webhook payload."""
        return {
            "type": "github_push_event",
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "log_id": "log-123",
            "data": {
                "connection_id": "conn-123",
                "connection_nano_id": "conn-nano-123",
                "trigger_nano_id": "trigger-nano-123",
                "trigger_id": "trigger-123",
                "user_id": "user-456",
                "action": "push",
                "repository": "test-repo",
            },
        }

    @pytest.fixture
    def mock_v3_payload(self):
        """Create mock V3 webhook payload."""
        return {
            "id": "evt-123",
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "type": "composio.trigger.message",
            "metadata": {
                "log_id": "log-123",
                "trigger_slug": "GITHUB_PUSH_EVENT",
                "trigger_id": "trigger-nano-123",
                "connected_account_id": "conn-nano-123",
                "auth_config_id": "auth-nano-123",
                "user_id": "user-456",
            },
            "data": {"action": "push", "repository": "test-repo"},
        }

    def create_signature(
        self, webhook_id: str, timestamp: str, payload: str, secret: str
    ) -> str:
        """Helper to create a valid v1,base64 signature."""
        to_sign = f"{webhook_id}.{timestamp}.{payload}"
        signature_bytes = hmac.new(
            key=secret.encode("utf-8"),
            msg=to_sign.encode("utf-8"),
            digestmod=hashlib.sha256,
        ).digest()
        return f"v1,{base64.b64encode(signature_bytes).decode('utf-8')}"

    # Successful verification tests with V3 payload

    def test_verify_webhook_v3_payload(
        self, triggers, test_secret, test_webhook_id, test_timestamp, mock_v3_payload
    ):
        """Test successful V3 webhook verification."""
        payload = json.dumps(mock_v3_payload)
        signature = self.create_signature(
            test_webhook_id, test_timestamp, payload, test_secret
        )

        result = triggers.verify_webhook(
            id=test_webhook_id,
            payload=payload,
            signature=signature,
            timestamp=test_timestamp,
            secret=test_secret,
        )

        assert result["version"] == WebhookVersion.V3
        assert result["payload"]["trigger_slug"] == "GITHUB_PUSH_EVENT"
        assert result["payload"]["user_id"] == "user-456"
        assert result["raw_payload"] == mock_v3_payload

    def test_verify_webhook_v3_normalizes_payload(
        self, triggers, test_secret, test_webhook_id, test_timestamp, mock_v3_payload
    ):
        """Test V3 payload normalization."""
        payload = json.dumps(mock_v3_payload)
        signature = self.create_signature(
            test_webhook_id, test_timestamp, payload, test_secret
        )

        result = triggers.verify_webhook(
            id=test_webhook_id,
            payload=payload,
            signature=signature,
            timestamp=test_timestamp,
            secret=test_secret,
        )

        assert (
            result["payload"]["metadata"]["connected_account"]["id"] == "conn-nano-123"
        )
        assert (
            result["payload"]["metadata"]["connected_account"]["auth_config_id"]
            == "auth-nano-123"
        )
        assert (
            result["payload"]["metadata"]["connected_account"]["user_id"] == "user-456"
        )

    def test_verify_webhook_v3_non_trigger_event_type(
        self, triggers, test_secret, test_webhook_id, test_timestamp
    ):
        """Test V3 payload with non-trigger event type is detected as V3, not V2.

        Uses realistic connection metadata (project_id, org_id) instead of
        fabricated trigger metadata, verifying V3 detection works for events
        with different metadata shapes.
        """
        payload_dict = {
            "id": "msg_abc123",
            "timestamp": "2024-01-01T00:00:00Z",
            "type": "composio.connected_account.expired",
            "metadata": {
                "project_id": "pr_koucdrMIwRsf",
                "org_id": "4a4ded8f-d3ae-4dea-a229-c30234298b05",
            },
            "data": {
                "toolkit": {"slug": "gmail"},
                "id": "ca__IvSeEzEBjVt",
                "user_id": "test-user",
                "status": "EXPIRED",
            },
        }
        payload = json.dumps(payload_dict)
        signature = self.create_signature(
            test_webhook_id, test_timestamp, payload, test_secret
        )

        result = triggers.verify_webhook(
            id=test_webhook_id,
            payload=payload,
            signature=signature,
            timestamp=test_timestamp,
            secret=test_secret,
        )

        # Should be detected as V3, not fall back to V2
        assert result["version"] == WebhookVersion.V3
        assert result["raw_payload"] == payload_dict

    # Successful verification with V2 payload

    def test_verify_webhook_v2_payload(
        self, triggers, test_secret, test_webhook_id, test_timestamp, mock_v2_payload
    ):
        """Test successful V2 webhook verification."""
        payload = json.dumps(mock_v2_payload)
        signature = self.create_signature(
            test_webhook_id, test_timestamp, payload, test_secret
        )

        result = triggers.verify_webhook(
            id=test_webhook_id,
            payload=payload,
            signature=signature,
            timestamp=test_timestamp,
            secret=test_secret,
        )

        assert result["version"] == WebhookVersion.V2
        assert result["payload"]["user_id"] == "user-456"

    def test_verify_webhook_v2_null_user_id(
        self, triggers, test_secret, test_webhook_id, test_timestamp, mock_v2_payload
    ):
        """The webhook spec allows a null user_id on V2 trigger data."""
        mock_v2_payload["data"]["user_id"] = None
        payload = json.dumps(mock_v2_payload)
        signature = self.create_signature(
            test_webhook_id, test_timestamp, payload, test_secret
        )

        result = triggers.verify_webhook(
            id=test_webhook_id,
            payload=payload,
            signature=signature,
            timestamp=test_timestamp,
            secret=test_secret,
        )

        assert result["version"] == WebhookVersion.V2
        assert result["payload"]["user_id"] == ""
        assert result["payload"]["metadata"]["connected_account"]["user_id"] == ""

    def test_verify_webhook_v3_null_user_id(
        self, triggers, test_secret, test_webhook_id, test_timestamp, mock_v3_payload
    ):
        """The webhook spec allows a null user_id on V3 trigger metadata."""
        mock_v3_payload["metadata"]["user_id"] = None
        payload = json.dumps(mock_v3_payload)
        signature = self.create_signature(
            test_webhook_id, test_timestamp, payload, test_secret
        )

        result = triggers.verify_webhook(
            id=test_webhook_id,
            payload=payload,
            signature=signature,
            timestamp=test_timestamp,
            secret=test_secret,
        )

        assert result["version"] == WebhookVersion.V3
        assert result["payload"]["trigger_slug"] == "GITHUB_PUSH_EVENT"
        assert result["payload"]["user_id"] == ""
        assert (
            result["payload"]["metadata"]["connected_account"]["id"] == "conn-nano-123"
        )

    @pytest.mark.parametrize(
        ("field", "value"),
        [
            ("log_id", None),
            ("trigger_slug", None),
            ("trigger_id", 42),
            ("connected_account_id", None),
            ("auth_config_id", ["ac_1"]),
            ("user_id", 5),
            ("toolkit_slug", 7),
        ],
    )
    def test_verify_webhook_rejects_malformed_trigger_message(
        self,
        triggers,
        test_secret,
        test_webhook_id,
        test_timestamp,
        mock_v3_payload,
        field,
        value,
    ):
        """A trigger message whose metadata breaks the webhook contract is rejected."""
        mock_v3_payload["metadata"][field] = value
        payload = json.dumps(mock_v3_payload)
        signature = self.create_signature(
            test_webhook_id, test_timestamp, payload, test_secret
        )

        with pytest.raises(exceptions.WebhookPayloadError) as exc_info:
            triggers.verify_webhook(
                id=test_webhook_id,
                payload=payload,
                signature=signature,
                timestamp=test_timestamp,
                secret=test_secret,
            )

        assert "composio.trigger.message" in str(exc_info.value)
        assert f"metadata.{field}" in str(exc_info.value)

    @pytest.mark.parametrize("field", ["log_id", "user_id"])
    def test_verify_webhook_rejects_trigger_message_missing_field(
        self,
        triggers,
        test_secret,
        test_webhook_id,
        test_timestamp,
        mock_v3_payload,
        field,
    ):
        """A trigger message without a required metadata field is rejected."""
        del mock_v3_payload["metadata"][field]
        payload = json.dumps(mock_v3_payload)
        signature = self.create_signature(
            test_webhook_id, test_timestamp, payload, test_secret
        )

        with pytest.raises(exceptions.WebhookPayloadError) as exc_info:
            triggers.verify_webhook(
                id=test_webhook_id,
                payload=payload,
                signature=signature,
                timestamp=test_timestamp,
                secret=test_secret,
            )

        assert f"metadata.{field}" in str(exc_info.value)

    @pytest.mark.parametrize(
        ("toolkit_slug", "expected"),
        [({"toolkit_slug": "one_drive"}, "ONE_DRIVE"), ({}, "ONE")],
    )
    def test_verify_webhook_toolkit_slug(
        self,
        triggers,
        test_secret,
        test_webhook_id,
        test_timestamp,
        mock_v3_payload,
        toolkit_slug,
        expected,
    ):
        """The toolkit comes from toolkit_slug, or the trigger slug prefix without it."""
        mock_v3_payload["metadata"]["trigger_slug"] = "ONE_DRIVE_FILE_CREATED_TRIGGER"
        mock_v3_payload["metadata"].update(toolkit_slug)
        payload = json.dumps(mock_v3_payload)
        signature = self.create_signature(
            test_webhook_id, test_timestamp, payload, test_secret
        )

        result = triggers.verify_webhook(
            id=test_webhook_id,
            payload=payload,
            signature=signature,
            timestamp=test_timestamp,
            secret=test_secret,
        )

        assert result["payload"]["toolkit_slug"] == expected
        assert result["payload"]["metadata"]["toolkit_slug"] == expected

    # Successful verification with V1 payload

    def test_verify_webhook_v1_payload(
        self, triggers, test_secret, test_webhook_id, test_timestamp, mock_v1_payload
    ):
        """Test successful V1 webhook verification."""
        payload = json.dumps(mock_v1_payload)
        signature = self.create_signature(
            test_webhook_id, test_timestamp, payload, test_secret
        )

        result = triggers.verify_webhook(
            id=test_webhook_id,
            payload=payload,
            signature=signature,
            timestamp=test_timestamp,
            secret=test_secret,
        )

        assert result["version"] == WebhookVersion.V1
        assert result["payload"]["trigger_slug"] == "GITHUB_PUSH_EVENT"
        assert result["payload"]["id"] == "trigger-123"

    # Tolerance tests

    def test_verify_webhook_with_tolerance_zero(
        self, triggers, test_secret, test_webhook_id, mock_v3_payload
    ):
        """Test webhook verification with tolerance set to 0 (skip timestamp validation)."""
        # Use an old timestamp (1 hour ago)
        old_timestamp = str(int(time.time()) - 3600)
        payload = json.dumps(mock_v3_payload)
        signature = self.create_signature(
            test_webhook_id, old_timestamp, payload, test_secret
        )

        result = triggers.verify_webhook(
            id=test_webhook_id,
            payload=payload,
            signature=signature,
            timestamp=old_timestamp,
            secret=test_secret,
            tolerance=0,
        )

        assert result["version"] == WebhookVersion.V3

    def test_verify_webhook_with_custom_tolerance(
        self, triggers, test_secret, test_webhook_id, test_timestamp, mock_v3_payload
    ):
        """Test webhook verification with custom tolerance."""
        payload = json.dumps(mock_v3_payload)
        signature = self.create_signature(
            test_webhook_id, test_timestamp, payload, test_secret
        )

        result = triggers.verify_webhook(
            id=test_webhook_id,
            payload=payload,
            signature=signature,
            timestamp=test_timestamp,
            secret=test_secret,
            tolerance=600,  # 10 minutes
        )

        assert result is not None

    # Signature verification error tests

    def test_verify_webhook_empty_payload_raises_error(
        self, triggers, test_secret, test_webhook_id, test_timestamp
    ):
        """Test that empty payload raises WebhookSignatureVerificationError."""
        with pytest.raises(exceptions.WebhookSignatureVerificationError) as exc_info:
            triggers.verify_webhook(
                id=test_webhook_id,
                payload="",
                signature="v1,somesignature",
                timestamp=test_timestamp,
                secret=test_secret,
            )

        assert "No webhook payload was provided" in str(exc_info.value)

    def test_verify_webhook_empty_signature_raises_error(
        self, triggers, test_secret, test_webhook_id, test_timestamp, mock_v3_payload
    ):
        """Test that empty signature raises WebhookSignatureVerificationError."""
        payload = json.dumps(mock_v3_payload)

        with pytest.raises(exceptions.WebhookSignatureVerificationError) as exc_info:
            triggers.verify_webhook(
                id=test_webhook_id,
                payload=payload,
                signature="",
                timestamp=test_timestamp,
                secret=test_secret,
            )

        assert "No signature header value was provided" in str(exc_info.value)

    def test_verify_webhook_empty_secret_raises_error(
        self, triggers, test_webhook_id, test_timestamp, mock_v3_payload
    ):
        """Test that empty secret raises WebhookSignatureVerificationError."""
        payload = json.dumps(mock_v3_payload)

        with pytest.raises(exceptions.WebhookSignatureVerificationError) as exc_info:
            triggers.verify_webhook(
                id=test_webhook_id,
                payload=payload,
                signature="v1,somesignature",
                timestamp=test_timestamp,
                secret="",
            )

        assert "No webhook secret was provided" in str(exc_info.value)

    def test_verify_webhook_empty_webhook_id_raises_error(
        self, triggers, test_secret, test_timestamp, mock_v3_payload
    ):
        """Test that empty webhook ID raises WebhookSignatureVerificationError."""
        payload = json.dumps(mock_v3_payload)

        with pytest.raises(exceptions.WebhookSignatureVerificationError) as exc_info:
            triggers.verify_webhook(
                id="",
                payload=payload,
                signature="v1,somesignature",
                timestamp=test_timestamp,
                secret=test_secret,
            )

        assert "No webhook ID was provided" in str(exc_info.value)

    def test_verify_webhook_empty_timestamp_raises_error(
        self, triggers, test_secret, test_webhook_id, mock_v3_payload
    ):
        """Test that empty timestamp raises WebhookPayloadError."""
        payload = json.dumps(mock_v3_payload)

        with pytest.raises(exceptions.WebhookPayloadError) as exc_info:
            triggers.verify_webhook(
                id=test_webhook_id,
                payload=payload,
                signature="v1,somesignature",
                timestamp="",
                secret=test_secret,
            )

        assert "Invalid webhook timestamp" in str(exc_info.value)

    def test_verify_webhook_invalid_signature_format_raises_error(
        self, triggers, test_secret, test_webhook_id, test_timestamp, mock_v3_payload
    ):
        """Test that signature without v1 prefix raises error."""
        payload = json.dumps(mock_v3_payload)

        with pytest.raises(exceptions.WebhookSignatureVerificationError) as exc_info:
            triggers.verify_webhook(
                id=test_webhook_id,
                payload=payload,
                signature="invalid-signature-no-prefix",
                timestamp=test_timestamp,
                secret=test_secret,
            )

        assert "No valid v1 signature found" in str(exc_info.value)

    def test_verify_webhook_invalid_signature_raises_error(
        self, triggers, test_secret, test_webhook_id, test_timestamp, mock_v3_payload
    ):
        """Test that invalid signature raises WebhookSignatureVerificationError."""
        payload = json.dumps(mock_v3_payload)

        with pytest.raises(exceptions.WebhookSignatureVerificationError) as exc_info:
            triggers.verify_webhook(
                id=test_webhook_id,
                payload=payload,
                signature="v1,invalidbase64signature==",
                timestamp=test_timestamp,
                secret=test_secret,
            )

        assert "The signature provided is invalid" in str(exc_info.value)

    def test_verify_webhook_wrong_secret_raises_error(
        self, triggers, test_secret, test_webhook_id, test_timestamp, mock_v3_payload
    ):
        """Test that signature created with different secret raises error."""
        payload = json.dumps(mock_v3_payload)
        signature = self.create_signature(
            test_webhook_id, test_timestamp, payload, "different-secret"
        )

        with pytest.raises(exceptions.WebhookSignatureVerificationError) as exc_info:
            triggers.verify_webhook(
                id=test_webhook_id,
                payload=payload,
                signature=signature,
                timestamp=test_timestamp,
                secret=test_secret,
            )

        assert "The signature provided is invalid" in str(exc_info.value)

    def test_verify_webhook_modified_payload_raises_error(
        self, triggers, test_secret, test_webhook_id, test_timestamp, mock_v3_payload
    ):
        """Test that modified payload after signing raises error."""
        original_payload = json.dumps(mock_v3_payload)
        signature = self.create_signature(
            test_webhook_id, test_timestamp, original_payload, test_secret
        )

        # Modify the payload
        mock_v3_payload["data"] = {"modified": True}
        modified_payload = json.dumps(mock_v3_payload)

        with pytest.raises(exceptions.WebhookSignatureVerificationError):
            triggers.verify_webhook(
                id=test_webhook_id,
                payload=modified_payload,
                signature=signature,
                timestamp=test_timestamp,
                secret=test_secret,
            )

    # Payload parsing error tests

    def test_verify_webhook_invalid_json_raises_error(
        self, triggers, test_secret, test_webhook_id, test_timestamp
    ):
        """Test that invalid JSON payload raises WebhookPayloadError."""
        invalid_json = "not-valid-json{"
        signature = self.create_signature(
            test_webhook_id, test_timestamp, invalid_json, test_secret
        )

        with pytest.raises(exceptions.WebhookPayloadError) as exc_info:
            triggers.verify_webhook(
                id=test_webhook_id,
                payload=invalid_json,
                signature=signature,
                timestamp=test_timestamp,
                secret=test_secret,
            )

        assert "Failed to parse webhook payload as JSON" in str(exc_info.value)

    def test_verify_webhook_unrecognized_payload_raises_error(
        self, triggers, test_secret, test_webhook_id, test_timestamp
    ):
        """Test that unrecognized payload format raises WebhookPayloadError."""
        unknown_payload = json.dumps({"unknown": "format"})
        signature = self.create_signature(
            test_webhook_id, test_timestamp, unknown_payload, test_secret
        )

        with pytest.raises(exceptions.WebhookPayloadError) as exc_info:
            triggers.verify_webhook(
                id=test_webhook_id,
                payload=unknown_payload,
                signature=signature,
                timestamp=test_timestamp,
                secret=test_secret,
            )

        assert "does not match any known version" in str(exc_info.value)

    def test_verify_webhook_v3_missing_data_field_raises_error(
        self, triggers, test_secret, test_webhook_id, test_timestamp
    ):
        """Test that V3-like payload missing 'data' field raises WebhookPayloadError.

        This tests the fix for a potential KeyError crash when a malformed payload
        has valid V3 markers (type, id, metadata) but is missing the required 'data' field.
        """
        # Payload with V3 markers but missing 'data' field
        v3_like_payload_missing_data = {
            "id": "evt-123",
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "type": "composio.trigger.message",
            "metadata": {
                "log_id": "log-123",
                "trigger_slug": "GITHUB_PUSH_EVENT",
                "trigger_id": "trigger-nano-123",
                "connected_account_id": "conn-nano-123",
                "auth_config_id": "auth-nano-123",
                "user_id": "user-456",
            },
            # Note: 'data' field is intentionally missing
        }
        payload = json.dumps(v3_like_payload_missing_data)
        signature = self.create_signature(
            test_webhook_id, test_timestamp, payload, test_secret
        )

        with pytest.raises(exceptions.WebhookPayloadError) as exc_info:
            triggers.verify_webhook(
                id=test_webhook_id,
                payload=payload,
                signature=signature,
                timestamp=test_timestamp,
                secret=test_secret,
            )

        # Should be rejected as unrecognized format, not crash with KeyError
        assert "does not match any known version" in str(exc_info.value)

    # Timestamp validation tests

    def test_verify_webhook_timestamp_within_tolerance(
        self, triggers, test_secret, test_webhook_id, mock_v3_payload
    ):
        """Test that timestamp within tolerance passes validation."""
        recent_timestamp = str(int(time.time()))
        payload = json.dumps(mock_v3_payload)
        signature = self.create_signature(
            test_webhook_id, recent_timestamp, payload, test_secret
        )

        result = triggers.verify_webhook(
            id=test_webhook_id,
            payload=payload,
            signature=signature,
            timestamp=recent_timestamp,
            secret=test_secret,
            tolerance=300,
        )

        assert result is not None

    def test_verify_webhook_timestamp_outside_tolerance_raises_error(
        self, triggers, test_secret, test_webhook_id, mock_v3_payload
    ):
        """Test that timestamp outside tolerance raises error."""
        # 10 minutes ago
        old_timestamp = str(int(time.time()) - 600)
        payload = json.dumps(mock_v3_payload)
        signature = self.create_signature(
            test_webhook_id, old_timestamp, payload, test_secret
        )

        with pytest.raises(exceptions.WebhookSignatureVerificationError) as exc_info:
            triggers.verify_webhook(
                id=test_webhook_id,
                payload=payload,
                signature=signature,
                timestamp=old_timestamp,
                secret=test_secret,
                tolerance=300,  # 5 minutes
            )

        assert "outside the allowed tolerance" in str(exc_info.value)

    def test_verify_webhook_invalid_timestamp_format_raises_error(
        self, triggers, test_secret, test_webhook_id, mock_v3_payload
    ):
        """Test that invalid timestamp format raises WebhookPayloadError."""
        invalid_timestamp = "not-a-timestamp"
        payload = json.dumps(mock_v3_payload)
        signature = self.create_signature(
            test_webhook_id, invalid_timestamp, payload, test_secret
        )

        with pytest.raises(exceptions.WebhookPayloadError) as exc_info:
            triggers.verify_webhook(
                id=test_webhook_id,
                payload=payload,
                signature=signature,
                timestamp=invalid_timestamp,
                secret=test_secret,
                tolerance=300,
            )

        assert "Invalid webhook timestamp" in str(exc_info.value)

    # Security tests

    def test_verify_webhook_uses_timing_safe_comparison(
        self, triggers, test_secret, test_webhook_id, test_timestamp, mock_v3_payload
    ):
        """Test that signature comparison is timing-safe."""
        payload = json.dumps(mock_v3_payload)
        valid_signature = self.create_signature(
            test_webhook_id, test_timestamp, payload, test_secret
        )

        # Valid signature should work
        result = triggers.verify_webhook(
            id=test_webhook_id,
            payload=payload,
            signature=valid_signature,
            timestamp=test_timestamp,
            secret=test_secret,
        )
        assert result is not None

        # Invalid signature with same format should fail
        invalid_signature = "v1," + "a" * 44  # base64 SHA256 is 44 chars
        with pytest.raises(exceptions.WebhookSignatureVerificationError):
            triggers.verify_webhook(
                id=test_webhook_id,
                payload=payload,
                signature=invalid_signature,
                timestamp=test_timestamp,
                secret=test_secret,
            )

    def test_verify_webhook_handles_unicode_payload(
        self, triggers, test_secret, test_webhook_id, test_timestamp, mock_v3_payload
    ):
        """Test that unicode in payload is handled correctly."""
        mock_v3_payload["data"] = {"message": "你好世界 🌍 مرحبا"}
        payload = json.dumps(mock_v3_payload, ensure_ascii=False)
        signature = self.create_signature(
            test_webhook_id, test_timestamp, payload, test_secret
        )

        result = triggers.verify_webhook(
            id=test_webhook_id,
            payload=payload,
            signature=signature,
            timestamp=test_timestamp,
            secret=test_secret,
        )

        assert result["payload"]["payload"]["message"] == "你好世界 🌍 مرحبا"

    def test_verify_webhook_handles_special_characters_in_secret(
        self, triggers, test_webhook_id, test_timestamp, mock_v3_payload
    ):
        """Test that special characters in secret are handled correctly."""
        special_secret = "secret!@#$%^&*()_+-=[]{}|;:,.<>?"
        payload = json.dumps(mock_v3_payload)
        signature = self.create_signature(
            test_webhook_id, test_timestamp, payload, special_secret
        )

        result = triggers.verify_webhook(
            id=test_webhook_id,
            payload=payload,
            signature=signature,
            timestamp=test_timestamp,
            secret=special_secret,
        )

        assert result is not None

    def test_verify_webhook_supports_multiple_signatures(
        self, triggers, test_secret, test_webhook_id, test_timestamp, mock_v3_payload
    ):
        """Test that multiple signatures in header are supported."""
        payload = json.dumps(mock_v3_payload)
        valid_signature = self.create_signature(
            test_webhook_id, test_timestamp, payload, test_secret
        )
        # Multiple signatures space-separated
        multiple_signatures = f"v1,invalidsig== {valid_signature}"

        result = triggers.verify_webhook(
            id=test_webhook_id,
            payload=payload,
            signature=multiple_signatures,
            timestamp=test_timestamp,
            secret=test_secret,
        )

        assert result is not None

    # Error class tests

    def test_webhook_signature_verification_error_is_trigger_error(self):
        """Test that WebhookSignatureVerificationError inherits from TriggerError."""
        error = exceptions.WebhookSignatureVerificationError("test")
        assert isinstance(error, exceptions.TriggerError)

    def test_webhook_payload_error_is_trigger_error(self):
        """Test that WebhookPayloadError inherits from TriggerError."""
        error = exceptions.WebhookPayloadError("test")
        assert isinstance(error, exceptions.TriggerError)


class TestParseWebhook:
    """Test cases for the parse() webhook helper."""

    @pytest.fixture
    def mock_client(self):
        """Create a mock HTTP client."""
        client = Mock()
        client.triggers_types = Mock()
        client.trigger_instances = Mock()
        client.trigger_instances.manage = Mock()
        client.connected_accounts = Mock()
        return client

    @pytest.fixture
    def triggers(self, mock_client):
        """Create a Triggers instance."""
        return Triggers(client=mock_client)

    @pytest.fixture
    def test_secret(self):
        """Test webhook secret."""
        return "test-webhook-secret-12345"

    @pytest.fixture
    def test_webhook_id(self):
        """Test webhook ID."""
        return "msg_test123"

    @pytest.fixture
    def test_timestamp(self):
        """Test webhook timestamp (current time in Unix seconds)."""
        return str(int(time.time()))

    @pytest.fixture
    def mock_v3_payload(self):
        """Create mock V3 webhook payload."""
        return {
            "id": "evt-123",
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "type": "composio.trigger.message",
            "metadata": {
                "log_id": "log-123",
                "trigger_slug": "GITHUB_PUSH_EVENT",
                "trigger_id": "trigger-nano-123",
                "connected_account_id": "conn-nano-123",
                "auth_config_id": "auth-nano-123",
                "user_id": "user-456",
            },
            "data": {"action": "push", "repository": "test-repo"},
        }

    def create_signature(
        self, webhook_id: str, timestamp: str, payload: str, secret: str
    ) -> str:
        """Helper to create a valid v1,base64 signature."""
        to_sign = f"{webhook_id}.{timestamp}.{payload}"
        signature_bytes = hmac.new(
            key=secret.encode("utf-8"),
            msg=to_sign.encode("utf-8"),
            digestmod=hashlib.sha256,
        ).digest()
        return f"v1,{base64.b64encode(signature_bytes).decode('utf-8')}"

    def test_parse_with_request_object_and_verify(
        self, triggers, test_secret, test_webhook_id, test_timestamp, mock_v3_payload
    ):
        """Parse and verify from a framework-style request object."""
        payload = json.dumps(mock_v3_payload)
        signature = self.create_signature(
            test_webhook_id, test_timestamp, payload, test_secret
        )

        request = Mock()
        request.body = payload.encode("utf-8")
        request.headers = {
            "webhook-id": test_webhook_id,
            "webhook-timestamp": test_timestamp,
            "webhook-signature": signature,
        }
        # Avoid Mock auto-creating a callable get_data attribute.
        del request.get_data

        result = triggers.parse(request, verify_secret=test_secret)

        assert result["version"] == WebhookVersion.V3
        assert result["payload"]["trigger_slug"] == "GITHUB_PUSH_EVENT"
        assert result["payload"]["payload"] == {
            "action": "push",
            "repository": "test-repo",
        }

    def test_parse_with_explicit_body_and_headers_no_verify(
        self, triggers, mock_v3_payload
    ):
        """Parse without verifying using explicit body/headers kwargs."""
        payload = json.dumps(mock_v3_payload)

        result = triggers.parse(body=payload, headers={})

        assert result["version"] == WebhookVersion.V3
        assert result["payload"]["trigger_slug"] == "GITHUB_PUSH_EVENT"
        assert result["payload"]["payload"] == {
            "action": "push",
            "repository": "test-repo",
        }

    def test_parse_bad_signature_raises(
        self, triggers, test_secret, test_webhook_id, test_timestamp, mock_v3_payload
    ):
        """A bad signature with verify_secret raises a verification error."""
        payload = json.dumps(mock_v3_payload)

        with pytest.raises(exceptions.WebhookSignatureVerificationError):
            triggers.parse(
                body=payload,
                headers={
                    "webhook-id": test_webhook_id,
                    "webhook-timestamp": test_timestamp,
                    "webhook-signature": "v1,not-a-valid-signature",
                },
                verify_secret=test_secret,
            )

    def test_parse_missing_headers_with_verify_raises(
        self, triggers, test_secret, mock_v3_payload
    ):
        """verify_secret set but missing signature headers raises ValidationError."""
        payload = json.dumps(mock_v3_payload)

        with pytest.raises(exceptions.ValidationError) as exc_info:
            triggers.parse(body=payload, headers={}, verify_secret=test_secret)

        assert "missing signature header" in str(exc_info.value)


class TestTriggerSubscriptionParsing:
    """Tests for realtime (Pusher) payload parsing in TriggerSubscription."""

    @pytest.fixture
    def subscription(self):
        """Create a TriggerSubscription with a mock client."""
        return TriggerSubscription(client=Mock())

    def test_parse_payload_v3_realtime_envelope(self, subscription):
        """A V3 realtime envelope is parsed (no KeyError: 'nanoId')."""
        event = json.dumps(
            {
                "id": "evt-1",
                "type": "composio.trigger.message",
                "metadata": {
                    "log_id": "log-1",
                    "trigger_slug": "GMAIL_NEW_GMAIL_MESSAGE",
                    "trigger_id": "ti_abc",
                    "connected_account_id": "ca_abc",
                    "auth_config_id": "ac_abc",
                    "user_id": "user-1",
                },
                "data": {"subject": "hello"},
            }
        )

        result = subscription._parse_payload(event)

        assert result is not None
        assert result["id"] == "ti_abc"
        assert result["trigger_slug"] == "GMAIL_NEW_GMAIL_MESSAGE"
        assert result["toolkit_slug"] == "GMAIL"
        assert result["user_id"] == "user-1"
        assert result["payload"] == {"subject": "hello"}
        assert result["metadata"]["connected_account"]["id"] == "ca_abc"
        assert result["metadata"]["connected_account"]["auth_config_id"] == "ac_abc"

    def test_parse_payload_legacy_envelope(self, subscription):
        """A legacy (V1/V2) realtime envelope still parses correctly."""
        event = json.dumps(
            {
                "appName": "gmail",
                "payload": {"subject": "hello"},
                "originalPayload": {"raw": 1},
                "metadata": {
                    "id": "uuid-1",
                    "nanoId": "ti_abc",
                    "triggerName": "GMAIL_NEW_GMAIL_MESSAGE",
                    "triggerData": "",
                    "triggerConfig": {},
                    "connection": {
                        "id": "conn-uuid",
                        "connectedAccountNanoId": "ca_abc",
                        "authConfigNanoId": "ac_abc",
                        "integrationId": "int-uuid",
                        "clientUniqueUserId": "user-1",
                        "status": "ACTIVE",
                    },
                },
            }
        )

        result = subscription._parse_payload(event)

        assert result is not None
        assert result["id"] == "ti_abc"
        assert result["toolkit_slug"] == "gmail"
        assert result["trigger_slug"] == "GMAIL_NEW_GMAIL_MESSAGE"
        assert result["metadata"]["connected_account"]["id"] == "ca_abc"
        assert result["original_payload"] == {"raw": 1}

    def test_parse_payload_malformed_returns_none(self, subscription):
        """Truly undecodable or unrecognized frames are skipped, not raised."""
        assert subscription._parse_payload("not-json") is None
        assert subscription._parse_payload(json.dumps({"unexpected": True})) is None

    def test_parse_payload_legacy_non_dict_metadata_does_not_raise(self, subscription):
        """A legacy frame with a non-dict metadata is skipped, not raised.

        Guards the broadened `except Exception` in _parse_payload: such a frame
        must return None rather than propagate into pysher's dispatch loop.
        """
        event = json.dumps({"appName": "gmail", "metadata": "not-a-dict"})
        assert subscription._parse_payload(event) is None

    def test_parse_payload_non_trigger_v3_event(self, subscription):
        """A non-trigger composio.* event is normalized as a COMPOSIO event."""
        event = json.dumps(
            {
                "id": "evt-1",
                "type": "composio.connected_account.expired",
                "metadata": {"project_id": "pr_1"},
                "data": {"status": "EXPIRED"},
            }
        )

        result = subscription._parse_payload(event)

        assert result is not None
        assert result["toolkit_slug"] == "COMPOSIO"
        assert result["trigger_slug"] == "composio.connected_account.expired"
        assert result["original_payload"] == json.loads(event)

    def test_parse_payload_legacy_missing_optional_fields(self, subscription):
        """A legacy frame missing optional fields is delivered, not dropped."""
        event = json.dumps(
            {
                "appName": "gmail",
                "payload": {"subject": "hello"},
                # originalPayload + triggerData intentionally omitted
                "metadata": {
                    "id": "uuid-1",
                    "nanoId": "ti_abc",
                    "triggerName": "GMAIL_NEW_GMAIL_MESSAGE",
                    "triggerConfig": {},
                    "connection": {
                        "id": "conn-uuid",
                        "connectedAccountNanoId": "ca_abc",
                        "authConfigNanoId": "ac_abc",
                        "integrationId": "int-uuid",
                        "clientUniqueUserId": "user-1",
                        "status": "ACTIVE",
                    },
                },
            }
        )

        result = subscription._parse_payload(event)

        assert result is not None
        assert result["original_payload"] is None
        assert result["metadata"]["trigger_data"] is None

    @pytest.mark.parametrize(
        "metadata",
        [
            {},
            {
                "trigger_slug": "GMAIL_NEW_GMAIL_MESSAGE",
                "trigger_id": "ti_abc",
                "connected_account_id": "ca_abc",
                "auth_config_id": "ac_abc",
                "user_id": "user-1",
            },
            {
                "trigger_slug": None,
                "trigger_id": "ti_abc",
                "connected_account_id": "ca_abc",
                "auth_config_id": "ac_abc",
                "user_id": 123,
                "log_id": "log-1",
            },
        ],
        ids=["empty", "missing-log-id", "mistyped"],
    )
    def test_parse_payload_skips_malformed_trigger_message(
        self, subscription, metadata
    ):
        """A trigger frame whose metadata breaks the contract is skipped, not raised."""
        event = json.dumps(
            {
                "id": "evt-1",
                "type": "composio.trigger.message",
                "metadata": metadata,
                "data": {"subject": "hello"},
            }
        )

        assert subscription._parse_payload(event) is None

    def test_handle_event_does_not_deliver_malformed_trigger_message(
        self, subscription
    ):
        """Only a well-formed trigger frame reaches the callback."""
        callback = Mock(__name__="callback")
        subscription.handle()(callback)
        malformed = json.loads(self._v3_frame("GMAIL_NEW_GMAIL_MESSAGE"))
        del malformed["metadata"]["connected_account_id"]

        subscription._handle_event(json.dumps(malformed))
        callback.assert_not_called()

        subscription._handle_event(self._v3_frame("GMAIL_NEW_GMAIL_MESSAGE"))
        callback.assert_called_once()

    def test_parse_payload_legacy_null_client_unique_user_id(self, subscription):
        """A legacy frame whose clientUniqueUserId is null reports an empty user id."""
        event = json.dumps(
            {
                "appName": "gmail",
                "payload": {},
                "metadata": {
                    "id": "uuid-1",
                    "nanoId": "ti_abc",
                    "triggerName": "GMAIL_NEW_GMAIL_MESSAGE",
                    "triggerConfig": {},
                    "connection": {
                        "id": "conn-uuid",
                        "connectedAccountNanoId": "ca_abc",
                        "authConfigNanoId": "ac_abc",
                        "integrationId": "int-uuid",
                        "clientUniqueUserId": None,
                        "status": "ACTIVE",
                    },
                },
            }
        )

        result = subscription._parse_payload(event)

        assert result is not None
        assert result["user_id"] == ""
        assert result["metadata"]["connected_account"]["user_id"] == ""

    @staticmethod
    def _make_event(**overrides):
        """Build a minimal TriggerEvent dict for filter-matching tests."""
        event = {
            "id": "ti_1",
            "uuid": "ti_1",
            "user_id": "user-1",
            "toolkit_slug": "GMAIL",
            "trigger_slug": "GMAIL_NEW_GMAIL_MESSAGE",
            "metadata": {
                "id": "ti_1",
                "connected_account": {
                    "id": "ca_1",
                    "auth_config_id": "ac_1",
                },
            },
        }
        event.update(overrides)
        return event

    def test_filters_match_no_filters_matches(self, subscription):
        """An empty filterset matches any event."""
        assert subscription._filters_match(self._make_event(), {}, "cb") is True

    def test_filters_match_does_not_crash_on_non_string_event_value(self, subscription):
        """A non-string identity field must not raise AttributeError (Vector B)."""
        event = self._make_event(user_id=123)
        assert subscription._filters_match(event, {"user_id": "123"}, "cb") is True
        assert subscription._filters_match(event, {"user_id": "999"}, "cb") is False

    def test_filters_match_empty_event_value_does_not_fail_open(self, subscription):
        """A synthesized empty identity field must not match a "" filter."""
        event = self._make_event(user_id="")
        assert subscription._filters_match(event, {"user_id": ""}, "cb") is False

    # Toolkit slugs such as `one_drive`, `launch_darkly` and `agent_mail` contain
    # an underscore, so the toolkit derived from the trigger slug's first segment
    # is `ONE`, not `ONE_DRIVE`.
    @staticmethod
    def _v3_frame(trigger_slug):
        return json.dumps(
            {
                "id": "evt-1",
                "type": "composio.trigger.message",
                "metadata": {
                    "trigger_slug": trigger_slug,
                    "trigger_id": "ti_abc",
                    "connected_account_id": "ca_abc",
                    "auth_config_id": "ac_abc",
                    "user_id": "user-1",
                    "log_id": "log-1",
                },
                "data": {},
            }
        )

    @pytest.mark.parametrize("toolkit", ["one_drive", "ONE_DRIVE"])
    def test_filters_match_toolkit_slug_with_underscore(self, subscription, toolkit):
        """A `toolkit` filter matches events of a toolkit whose slug has an underscore."""
        event = subscription._parse_payload(
            self._v3_frame("ONE_DRIVE_FILE_CREATED_TRIGGER")
        )
        assert event is not None
        assert subscription._filters_match(event, {"toolkit": toolkit}, "cb") is True

    def test_filters_match_toolkit_prefix_needs_full_segment(self, subscription):
        """A `toolkit` filter that only shares a prefix with the trigger slug does not match."""
        event = subscription._parse_payload(self._v3_frame("ONE_DRIVEX_FILE_CREATED"))
        assert event is not None
        assert (
            subscription._filters_match(event, {"toolkit": "one_drive"}, "cb") is False
        )

    def test_truncate_frame_bounds_long_frames(self):
        """A long raw frame is truncated so PII-bearing frames aren't dumped."""
        short = "x" * 10
        assert _truncate_frame(short) == short

        long = "y" * (_MAX_LOGGED_FRAME_CHARS + 100)
        truncated = _truncate_frame(long)
        assert len(truncated) < len(long)
        assert truncated.startswith("y" * _MAX_LOGGED_FRAME_CHARS)
        assert str(len(long)) in truncated


class TestWebhookContractExamples:
    """The examples in the published webhook contract parse through ``parse()``."""

    @pytest.fixture
    def triggers(self):
        return Triggers(client=Mock())

    @staticmethod
    def _example(event: str) -> str:
        spec = json.loads(
            (
                pathlib.Path(__file__).parents[2]
                / "docs"
                / "public"
                / "openapi-webhooks.json"
            ).read_text()
        )
        body = spec["webhooks"][event]["post"]["requestBody"]
        return json.dumps(body["content"]["application/json"]["example"])

    def test_trigger_message_example(self, triggers):
        result = triggers.parse(
            body=self._example("composio.trigger.message"), headers={}
        )

        assert result["version"] == WebhookVersion.V3
        assert result["payload"]["id"] == "ti_xyz789"
        assert result["payload"]["trigger_slug"] == "GITHUB_COMMIT_EVENT"
        assert result["payload"]["toolkit_slug"] == "GITHUB"
        assert result["payload"]["user_id"] == "user-123"
        connected_account = result["payload"]["metadata"]["connected_account"]
        assert connected_account["id"] == "ca_def456"
        assert connected_account["auth_config_id"] == "ac_xyz789"

    def test_trigger_message_v2_example(self, triggers):
        result = triggers.parse(
            body=self._example("composio.trigger.message.v2"), headers={}
        )

        assert result["version"] == WebhookVersion.V2
        assert result["payload"]["id"] == "ti_xyz789"
        assert result["payload"]["uuid"] == "5727dbbb-3b26-4abe-aec6-181a7b2c3d4e"
        assert result["payload"]["trigger_slug"] == "GITHUB_COMMIT_EVENT"
        assert result["payload"]["user_id"] == "user-123"
        connected_account = result["payload"]["metadata"]["connected_account"]
        assert connected_account["id"] == "ca_def456"
        assert connected_account["uuid"] == "d3547de1-d1f2-4344-b4c2-6d1e5a7b8c9d"


class TestChunkedEventResilience:
    """A malformed chunked frame must never tear down the subscription.

    ``_handle_chunked_events`` is bound directly as a pysher channel callback,
    and pysher invokes bound callbacks without a try/except. Before the fix,
    any malformed frame (bad JSON, missing key, wrong type) propagated up and
    killed the subscription — the same failure mode already guarded against in
    ``_parse_payload``.
    """

    @pytest.fixture
    def subscription(self):
        """Create a TriggerSubscription with a mock client."""
        return TriggerSubscription(client=Mock())

    def test_malformed_json_does_not_raise(self, subscription):
        """A non-JSON frame is logged and skipped, not raised."""
        # Must not raise — pysher's dispatch loop has no try/except.
        subscription._handle_chunked_events("not valid json {")
        # No chunks were buffered for the bad frame.
        assert subscription._chunks == {}

    @pytest.mark.parametrize(
        "event",
        [
            [],
            {"id": "evt-1", "index": 0},
            {"id": [], "index": 0, "chunk": "x", "final": True},
            {"id": "evt-1", "index": "zero", "chunk": "x", "final": True},
            {"id": "evt-1", "index": True, "chunk": "x", "final": True},
            {"id": "evt-1", "index": 0, "chunk": 1, "final": True},
            {"id": "evt-1", "index": 0, "chunk": "x", "final": "true"},
        ],
    )
    def test_invalid_frame_is_skipped(self, subscription, event):
        """Missing or wrongly typed fields are skipped without dispatching."""
        with patch.object(subscription, "_handle_event") as mock_handle:
            subscription._handle_chunked_events(json.dumps(event))

        mock_handle.assert_not_called()
        assert subscription._chunks == {}

    def test_decoder_failure_does_not_raise(self, subscription):
        """Unexpected decoder failures are contained at the callback boundary."""
        with patch(
            "composio.core.models.triggers.json.loads", side_effect=RecursionError
        ):
            subscription._handle_chunked_events("[]")

        assert subscription._chunks == {}

    @pytest.mark.parametrize("bad_index", ["bad", -1, 1_001])
    def test_bad_frame_keeps_the_chunks_already_received(self, subscription, bad_index):
        """A bad frame is skipped without losing the rest of its event."""
        with patch.object(subscription, "_handle_event") as mock_handle:
            self._receive(subscription, 0, "hel")
            self._receive(subscription, bad_index, "x", final=True)
            self._receive(subscription, 1, "lo", final=True)

        mock_handle.assert_called_once_with(event="hello")
        assert subscription._chunks == {}

    @staticmethod
    def _receive(subscription, index, chunk, final=False, id="evt-1"):
        subscription._handle_chunked_events(
            json.dumps({"id": id, "index": index, "chunk": chunk, "final": final})
        )

    @pytest.mark.parametrize("order", list(itertools.permutations(range(3))))
    def test_chunks_reassemble_in_any_arrival_order(self, subscription, order):
        """The payload is delivered once, when its last missing chunk arrives."""
        chunks = ["he", "ll", "o"]
        with patch.object(subscription, "_handle_event") as mock_handle:
            for index in order:
                mock_handle.assert_not_called()
                self._receive(subscription, index, chunks[index], final=index == 2)

        mock_handle.assert_called_once_with(event="hello")
        assert subscription._chunks == {}

    def test_missing_chunk_is_never_delivered_truncated(self, subscription):
        """A duplicate does not stand in for the chunk that is still missing."""
        with patch.object(subscription, "_handle_event") as mock_handle:
            self._receive(subscription, 0, "stale")
            self._receive(subscription, 0, "hel")
            self._receive(subscription, 2, "!", final=True)
            mock_handle.assert_not_called()

            self._receive(subscription, 1, "lo")

        mock_handle.assert_called_once_with(event="hello!")

    def test_character_split_between_chunks_is_restored(self, subscription):
        """The platform splits by UTF-16 unit, which can cut an emoji in half."""
        with patch.object(subscription, "_handle_event") as mock_handle:
            self._receive(subscription, 0, "hi \ud83d")
            self._receive(subscription, 1, "\ude00", final=True)

        mock_handle.assert_called_once_with(event="hi \U0001f600")

    def test_incomplete_event_expires(self, subscription):
        """Chunks of an event that never completed do not outlive the TTL."""
        with (
            patch.object(subscription, "_handle_event") as mock_handle,
            patch.object(triggers_module.time, "monotonic") as clock,
        ):
            clock.return_value = 0.0
            self._receive(subscription, 0, "hel")
            clock.return_value = 59.0
            self._receive(subscription, 0, "hel")
            clock.return_value = 60.0
            self._receive(subscription, 1, "lo", final=True)

        mock_handle.assert_not_called()

    @pytest.mark.parametrize(
        ("seconds_after_handler", "expected"), [(29.0, ["A", "B"]), (30.0, ["A"])]
    )
    def test_handler_time_does_not_count_towards_the_ttl(
        self, subscription, seconds_after_handler, expected
    ):
        """Pysher reads nothing during a handler, so a waiting event cannot age."""
        received = []
        first, second = (
            json.dumps(
                {
                    "id": event_id,
                    "type": "composio.connected_account.expired",
                    "metadata": {},
                    "data": {},
                }
            )
            for event_id in ("A", "B")
        )

        with patch.object(triggers_module.time, "monotonic") as clock:
            clock.return_value = 0.0

            @subscription.handle()
            def slow_handler(event):
                received.append(event["id"])
                clock.return_value += 120.0

            self._receive(subscription, 0, second[:20], id="b")
            clock.return_value += 30.0
            self._receive(subscription, 0, first, final=True, id="a")
            clock.return_value += seconds_after_handler
            self._receive(subscription, 1, second[20:], final=True, id="b")

        assert received == expected

    def test_incomplete_events_are_capped_by_least_recent_use(self, subscription):
        """Lost chunks cannot grow a long-running listener without bound."""
        with patch.object(subscription, "_handle_event") as mock_handle:
            for index in range(100):
                self._receive(subscription, 0, "a", id=str(index))
            self._receive(subscription, 0, "a", id="0")
            self._receive(subscription, 0, "a", id="new")
            self._receive(subscription, 1, "0", final=True, id="0")
            self._receive(subscription, 1, "1", final=True, id="1")

        mock_handle.assert_called_once_with(event="a0")


class TestTriggerSubscriptionStop:
    """Tests for TriggerSubscription.stop lifecycle handling."""

    @pytest.fixture
    def subscription(self):
        """Create a TriggerSubscription with a mock client."""
        sub = TriggerSubscription(client=Mock())
        sub._alive = True
        return sub

    def test_stop_clears_alive_synchronously(self, subscription):
        """``_alive`` is cleared before ``stop`` returns, not after disconnect.

        A main thread parked in ``wait_forever`` checks ``_alive`` every
        second; clearing it synchronously (rather than after a potentially
        blocking ``disconnect``) lets that loop exit promptly.
        """
        disconnect_started = threading.Event()

        def blocking_disconnect():
            disconnect_started.set()
            # Block so we can prove _alive was cleared without waiting on
            # the disconnect.
            threading.Event().wait(timeout=5)

        subscription._connection = Mock()
        subscription._connection.disconnect = blocking_disconnect

        subscription.stop()

        # _alive is False the moment stop() returns, even though disconnect
        # is still running in the background.
        assert subscription.is_alive() is False
        assert disconnect_started.wait(timeout=2)

    def test_stop_does_not_block_on_slow_disconnect(self, subscription):
        """``stop()`` returns even if ``disconnect`` would block forever.

        pysher's ``Connection.disconnect`` joins the websocket thread. When
        ``stop()`` is called from a callback that pysher dispatches on that
        same thread, the join deadlocks. Running the disconnect on a daemon
        thread breaks the reentrancy: ``stop`` returns immediately even when
        ``disconnect`` never completes.
        """
        started = threading.Event()
        never_set = threading.Event()

        def blocking_disconnect():
            started.set()
            # Simulate pysher joining a thread that never finishes (the
            # deadlock state from the bug report).
            never_set.wait(timeout=5)

        subscription._connection = Mock()
        subscription._connection.disconnect = blocking_disconnect

        # If stop() were to call disconnect() inline it would block here.
        subscription.stop()

        # stop() returned control and the disconnect is running in the
        # background.
        assert subscription.is_alive() is False
        assert started.wait(timeout=2)

    def test_has_errored_ignores_socket_flag_while_pysher_retries(self, subscription):
        """A recoverable drop is not an error while pysher keeps retrying.

        websocket-client's ``has_errored`` stays set through pysher's
        reconnect backoff, so ``has_errored()`` must not consult it: only
        the pysher connection thread (alive across reconnects) decides.
        """
        connection = Mock()
        connection.is_alive.return_value = True
        connection.socket = Mock()
        connection.socket.has_errored = True
        subscription._connection = connection

        assert subscription.has_errored() is False

    def test_has_errored_when_pysher_thread_died(self, subscription):
        """Once pysher gives up for good, the connection counts as errored.

        After an unrecoverable ``pusher:error`` (4000-4099) pysher
        disconnects and its connection thread exits; websocket-client's
        flag may never have been set, but ``has_errored()`` must still
        report the dead connection.
        """
        connection = Mock()
        connection.is_alive.return_value = False
        connection.socket = Mock()
        connection.socket.has_errored = False
        subscription._connection = connection

        assert subscription.has_errored() is True

    def test_wait_forever_returns_when_pysher_gives_up(self, subscription):
        """``wait_forever`` unblocks once the pysher thread is gone."""
        connection = Mock()
        connection.is_alive.return_value = False
        subscription._connection = connection

        waiter = threading.Thread(target=subscription.wait_forever, daemon=True)
        waiter.start()
        try:
            waiter.join(timeout=2)
            assert not waiter.is_alive()
        finally:
            subscription._alive = False
            waiter.join(timeout=2)

    def test_restart_preserves_pysher_worker(self, subscription):
        """Manual reconnect keeps the real worker and subscription wait alive."""
        connected = threading.Event()
        reconnected = threading.Event()
        closed = threading.Event()
        done = threading.Event()
        attempts = []

        class Socket:
            has_errored = False

            def run_forever(self, **kwargs):
                closed.clear()
                attempts.append(threading.current_thread())
                (connected if len(attempts) == 1 else reconnected).set()
                closed.wait(timeout=5)

            def close(self):
                closed.set()

        connection = triggers_module.PusherConnection(
            event_handler=Mock(), url="ws://localhost", reconnect_interval=0
        )
        subscription._connection = connection
        waiter = threading.Thread(
            target=lambda: (subscription.wait_forever(), done.set()), daemon=True
        )
        restarter = threading.Thread(target=subscription.restart, daemon=True)
        with patch("pysher.connection.websocket.WebSocketApp", return_value=Socket()):
            connection.start()
            try:
                assert connected.wait(timeout=2)
                waiter.start()
                restarter.start()
                assert reconnected.wait(timeout=2)
                assert subscription.has_errored() is False
                assert attempts[:2] == [connection, connection]
                restarter.join(timeout=2)
                assert not restarter.is_alive()
                assert not done.wait(timeout=1.1)
                # Terminal worker death must end a wait already in progress.
                connection.disconnect(timeout=2)
                assert done.wait(timeout=2)
            finally:
                subscription._alive = False
                connection.disconnect(timeout=2)
                restarter.join(timeout=2)
                if waiter.ident is not None:
                    waiter.join(timeout=2)

    def test_wait_forever_survives_reconnect_backoff(self, subscription):
        """``wait_forever`` does not return early on a recoverable drop.

        The pysher thread stays alive through its reconnect backoff even
        though the socket flagged an error; the wait must survive until
        ``stop()`` clears ``_alive``.
        """
        connection = Mock()
        connection.is_alive.return_value = True
        connection.socket = Mock()
        connection.socket.has_errored = True
        subscription._connection = connection

        done = threading.Event()
        waiter = threading.Thread(
            target=lambda: (subscription.wait_forever(), done.set()),
            daemon=True,
        )
        waiter.start()

        assert not done.wait(timeout=2.5)
        subscription.stop()
        assert done.wait(timeout=5)


class TestSubscriptionBuilderConnectTimeout:
    """Tests for _SubcriptionBuilder.connect timeout teardown."""

    def _make_builder(self, pusher: Mock) -> _SubcriptionBuilder:
        """Build a _SubcriptionBuilder with a patched pusher factory."""
        client = Mock()
        client.base_url = "https://api.example.com"
        with patch.object(
            _SubcriptionBuilder, "_get_pusher_instance", return_value=pusher
        ):
            b = _SubcriptionBuilder(client=client)
        b.subscription = Mock()
        b.subscription.is_alive.return_value = False
        b.internal = Mock()
        b.internal.get_sdk_realtime_credentials.return_value = Mock(
            project_id="p", pusher_key="k", pusher_cluster="c"
        )
        b._get_connection_handler = Mock(  # type: ignore[method-assign]
            return_value=lambda *a, **k: None
        )
        return b

    def test_connect_disconnects_pusher_on_timeout(self):
        """On timeout, the partially-connected pusher is torn down.

        pysher's connection loop redials every ``reconnect_interval`` until
        ``disconnect`` is called. If ``connect`` raises without disconnecting,
        each timed-out attempt leaks a websocket thread for the life of the
        process. The fix wraps the wait loop in try/except so the timeout
        path disconnects before re-raising.
        """
        pusher = Mock()
        builder = self._make_builder(pusher)
        # subscription.is_alive() returns False, so the wait loop never
        # returns early -> the deadline elapses -> timeout path runs.
        builder.subscription.is_alive.return_value = False  # ty: ignore[missing-attribute]

        with (
            patch.object(
                _SubcriptionBuilder, "_get_pusher_instance", return_value=pusher
            ),
            pytest.raises(ComposioSDKTimeoutError),
        ):
            builder.connect(timeout=0.1)

        pusher.disconnect.assert_called_once()

    @pytest.mark.parametrize("jump", [-60.0, 60.0])
    def test_connect_timeout_ignores_a_system_clock_jump(self, monkeypatch, jump):
        clock = {"now": 0.0, "wall_offset": 0.0}

        def sleep(seconds):
            clock["now"] += seconds
            clock["wall_offset"] = jump

        monkeypatch.setattr(time, "monotonic", lambda: clock["now"])
        monkeypatch.setattr(time, "time", lambda: clock["now"] + clock["wall_offset"])
        monkeypatch.setattr(time, "sleep", sleep)
        pusher = Mock()
        builder = self._make_builder(pusher)

        with (
            patch.object(
                _SubcriptionBuilder, "_get_pusher_instance", return_value=pusher
            ),
            pytest.raises(ComposioSDKTimeoutError),
        ):
            builder.connect(timeout=3.0)

        assert clock["now"] == 3.0

    def test_connect_returns_subscription_without_disconnecting(self):
        """On success, the pusher stays connected and is attached to the sub."""
        pusher = Mock()
        builder = self._make_builder(pusher)
        builder.subscription.is_alive.return_value = True  # ty: ignore[missing-attribute]

        with patch.object(
            _SubcriptionBuilder, "_get_pusher_instance", return_value=pusher
        ):
            result = builder.connect(timeout=2.0)

        assert result is builder.subscription
        pusher.disconnect.assert_not_called()

    def test_connect_raises_recorded_failure_fast(self):
        """An establish-time failure raises promptly instead of timing out.

        The connection handler records the failure (for example a channel-auth
        rejection raised inside ``pusher.subscribe()``); the wait loop must
        surface it on its next poll and tear down the pusher, not spin until
        the deadline and report a generic timeout.
        """
        pusher = Mock()
        builder = self._make_builder(pusher)
        failure = RuntimeError("auth rejected")
        # The connection handler records the failure; on the mocked
        # subscription this is the wait loop's re-raise hook.
        builder.subscription._raise_on_connection_error.side_effect = failure  # ty: ignore[missing-attribute]
        builder._get_connection_handler = Mock(  # type: ignore[method-assign]
            return_value=lambda *a, **k: None
        )

        started = time.monotonic()
        with (
            patch.object(
                _SubcriptionBuilder, "_get_pusher_instance", return_value=pusher
            ),
            pytest.raises(RuntimeError, match="auth rejected"),
        ):
            builder.connect(timeout=15.0)

        assert time.monotonic() - started < 5.0
        pusher.disconnect.assert_called_once()


class TestAsyncCallbackRejection:
    """Async trigger callbacks are rejected when registered (#4810).

    Callbacks run synchronously, so an ``async def`` callback would only
    create a coroutine that is never awaited and its body would never run.
    """

    _FRAME = json.dumps(
        {
            "id": "evt_1",
            "type": "composio.trigger.message",
            "timestamp": "2026-10-11T00:00:00Z",
            "metadata": {
                "trigger_id": "ti_1",
                "trigger_slug": "GITHUB_COMMIT_EVENT",
                "user_id": "user_1",
                "connected_account_id": "ca_1",
                "auth_config_id": "ac_1",
                "log_id": "log_1",
            },
            "data": {},
        }
    )

    @pytest.fixture
    def subscription(self):
        """Create a TriggerSubscription with a mock client."""
        return TriggerSubscription(client=Mock())

    def test_async_handler_is_rejected_at_registration(self, subscription):
        async def on_event(event):
            pass

        with pytest.raises(exceptions.ValidationError, match="on_event"):
            subscription.handle()(on_event)

        assert subscription._callbacks == []

    def test_async_callable_object_is_rejected(self, subscription):
        class Handler:
            async def __call__(self, event):
                pass

        with pytest.raises(exceptions.ValidationError, match="Handler"):
            subscription.handle()(Handler())

    def test_async_generator_handler_is_rejected(self, subscription):
        async def on_event(event):
            yield event

        with pytest.raises(exceptions.ValidationError, match="on_event"):
            subscription.handle()(on_event)

        assert subscription._callbacks == []

    def test_async_generator_callable_object_is_rejected(self, subscription):
        class Handler:
            async def __call__(self, event):
                yield event

        with pytest.raises(exceptions.ValidationError, match="Handler"):
            subscription.handle()(Handler())

    def test_partial_of_async_callable_object_is_rejected(self, subscription):
        class Handler:
            async def __call__(self, dependency, event):
                pass

        with pytest.raises(exceptions.ValidationError, match="Handler"):
            subscription.handle()(functools.partial(Handler(), "dep"))

        assert subscription._callbacks == []

    def test_nested_partial_of_async_generator_is_rejected(self, subscription):
        async def on_event(a, b, event):
            yield event

        wrapped = functools.partial(functools.partial(on_event, 1), 2)
        with pytest.raises(exceptions.ValidationError, match="on_event"):
            subscription.handle()(wrapped)

    def test_sync_handler_still_registers_and_runs(self, subscription):
        ran = []

        @subscription.handle()
        def on_event(event):
            ran.append(event["id"])

        subscription._handle_event(self._FRAME)

        assert ran == ["ti_1"]

    def test_coroutine_returned_by_sync_handler_is_closed_and_logged(
        self, subscription
    ):
        ran = []

        async def on_event(event):
            ran.append(event["id"])

        subscription.handle()(lambda event: on_event(event))

        with patch.object(subscription, "_logger") as logger:
            subscription._handle_event(self._FRAME)

        assert ran == []
        logger.error.assert_called_once()
        assert "returned a coroutine" in logger.error.call_args.args[0]

    def test_async_generator_returned_by_sync_handler_is_logged(self, subscription):
        ran = []

        async def on_event(event):
            ran.append(event["id"])
            yield event

        subscription.handle()(lambda event: on_event(event))

        with patch.object(subscription, "_logger") as logger:
            subscription._handle_event(self._FRAME)

        assert ran == []
        logger.error.assert_called_once()
        assert "returned an async generator" in logger.error.call_args.args[0]

    def test_coroutine_returned_by_subscription_error_callback_is_logged(
        self, subscription
    ):
        async def on_error(payload):
            pass

        subscription._on_subscription_error = lambda payload: on_error(payload)

        with patch.object(subscription, "_logger") as logger:
            subscription._handle_subscription_error('{"error": "auth failed"}')

        messages = [call.args[0] for call in logger.error.call_args_list]
        assert any("returned a coroutine" in message for message in messages)

    def test_async_subscription_error_callback_is_rejected_before_connecting(self):
        async def on_error(payload):
            pass

        with patch(
            "composio.core.models.triggers._SubcriptionBuilder"
        ) as mock_builder_class:
            with pytest.raises(exceptions.ValidationError, match="on_error"):
                Triggers(client=Mock()).subscribe(
                    on_subscription_error=on_error  # ty: ignore[invalid-argument-type]
                )

            mock_builder_class.assert_not_called()


class TestSubscriptionErrorHandler:
    """Tests for TriggerSubscription._handle_subscription_error."""

    @pytest.fixture
    def subscription(self):
        """Create a TriggerSubscription with a mock client."""
        return TriggerSubscription(client=Mock())

    def test_invokes_callback_with_parsed_payload(self, subscription):
        """The callback receives the subscription error payload as a dict."""
        callback = Mock()
        subscription._on_subscription_error = callback

        subscription._handle_subscription_error('{"type": "AuthError", "status": 401}')

        callback.assert_called_once_with({"type": "AuthError", "status": 401})

    def test_malformed_frame_reaches_callback_as_raw(self, subscription):
        """A non-JSON frame is logged, not raised, and passed as ``{'raw': ...}``."""
        callback = Mock()
        subscription._on_subscription_error = callback

        subscription._handle_subscription_error("not valid json {")

        callback.assert_called_once_with({"raw": "not valid json {"})

    def test_callback_exception_is_contained(self, subscription):
        """A faulty handler is logged, never rethrown into pysher's thread."""
        subscription._on_subscription_error = Mock(side_effect=RuntimeError("boom"))

        subscription._handle_subscription_error('{"error": "auth failed"}')

    def test_no_callback_is_a_no_op(self, subscription):
        """Without a registered callback the frame is only logged."""
        subscription._handle_subscription_error('{"error": "auth failed"}')

    def test_fail_subscription_invokes_callback_and_records_error(self, subscription):
        """Establish-time failures reach the callback as ``{'error': ...}``."""
        callback = Mock()
        subscription._on_subscription_error = callback

        subscription._fail_subscription(RuntimeError("auth rejected"))

        callback.assert_called_once_with({"error": "auth rejected"})
        assert subscription._connection_error is not None

    def test_fail_subscription_without_callback_only_records(self, subscription):
        """The failure is recorded even when no callback is registered."""
        subscription._fail_subscription(RuntimeError("auth rejected"))

        assert subscription._connection_error is not None

    def test_fail_subscription_contains_callback_exception(self, subscription):
        """A faulty callback cannot break the failure path."""
        subscription._on_subscription_error = Mock(side_effect=RuntimeError("boom"))

        subscription._fail_subscription(RuntimeError("auth rejected"))

        assert subscription._connection_error is not None

    def test_raise_on_connection_error_raises_recorded_error(self, subscription):
        """The wait loop re-raises the recorded failure."""
        subscription._fail_subscription(RuntimeError("auth rejected"))

        with pytest.raises(RuntimeError, match="auth rejected"):
            subscription._raise_on_connection_error()

    def test_raise_on_connection_error_is_noop_when_healthy(self, subscription):
        """No recorded failure means the wait loop proceeds normally."""
        subscription._raise_on_connection_error()

    def test_connection_handler_binds_subscription_error(self):
        """The builder binds ``pusher:subscription_error`` to the handler."""
        client = Mock()
        client.base_url = "https://api.example.com"
        builder = _SubcriptionBuilder(client=client)
        channel = Mock()
        pusher = Mock()
        pusher.subscribe.return_value = channel

        handler = builder._get_connection_handler(
            project_id="p", pusher=pusher, subscription=builder.subscription
        )
        handler("connection-payload")

        bound = {
            call.kwargs["event_name"]: call.kwargs["callback"]
            for call in channel.bind.call_args_list
        }
        assert (
            bound["pusher:subscription_error"]
            == builder.subscription._handle_subscription_error
        )
        assert bound["trigger_to_client"] == builder.subscription._handle_event
        assert (
            bound["chunked-trigger_to_client"]
            == builder.subscription._handle_chunked_events
        )

    def test_connection_handler_routes_subscribe_failure_to_error_path(self):
        """Auth failures inside ``pusher.subscribe()`` reach the error path.

        pysher performs the channel-auth request synchronously inside
        ``subscribe()``; without this routing the callback is skipped and the
        caller waits out the connect timeout for a generic error.
        """
        client = Mock()
        client.base_url = "https://api.example.com"
        builder = _SubcriptionBuilder(client=client)
        callback = Mock()
        builder.subscription._on_subscription_error = callback
        pusher = Mock()
        pusher.subscribe.side_effect = exceptions.TriggerSubscriptionAuthError(
            "auth failed"
        )

        handler = builder._get_connection_handler(
            project_id="p", pusher=pusher, subscription=builder.subscription
        )
        handler("connection-payload")  # must not raise

        callback.assert_called_once_with({"error": "auth failed"})
        assert builder.subscription.is_alive() is False


class TestPusherChannelAuth:
    """Tests for the hardened pysher channel-auth request."""

    @staticmethod
    def _pusher() -> triggers_module._ComposioPusher:
        return triggers_module._ComposioPusher(
            key="app-key",
            cluster="mt1",
            auth_endpoint="https://api.example.com/api/v3/internal/sdk/realtime/auth",
            auth_endpoint_headers={"x-api-key": "sk-secret-value"},
        )

    def test_auth_request_carries_a_timeout(self):
        """pysher sends the auth POST with no timeout; the subclass bounds it."""
        pusher = self._pusher()
        pusher.connection.socket_id = "123.456"
        response = Mock(status_code=200)
        response.json.return_value = {"auth": "app-key:signature"}

        with patch.object(
            triggers_module.requests, "post", return_value=response
        ) as post:
            token = pusher._generate_auth_token("private-project_triggers")

        assert token == "app-key:signature"
        post.assert_called_once_with(
            "https://api.example.com/api/v3/internal/sdk/realtime/auth",
            data={"channel_name": "private-project_triggers", "socket_id": "123.456"},
            headers={"x-api-key": "sk-secret-value"},
            timeout=triggers_module.PUSHER_AUTH_TIMEOUT,
        )
        assert triggers_module.PUSHER_AUTH_TIMEOUT == (5.0, 15.0)

    def test_presence_request_carries_a_timeout(self):
        pusher = self._pusher()
        pusher.connection.socket_id = "123.456"
        response = Mock(status_code=200)
        response.json.return_value = {"auth": "app-key:signature"}

        with patch.object(
            triggers_module.requests, "post", return_value=response
        ) as post:
            pusher._generate_presence_token("presence-room")

        assert post.call_args.kwargs["timeout"] == triggers_module.PUSHER_AUTH_TIMEOUT
        assert post.call_args.kwargs["data"]["user_data"] == {}

    @pytest.mark.parametrize("status_code", [401, 403, 500])
    def test_non_200_raises_typed_error_without_the_api_key(self, status_code):
        """A non-200 used to trip a bare ``assert`` on the websocket thread."""
        pusher = self._pusher()
        response = Mock(status_code=status_code)

        with (
            patch.object(triggers_module.requests, "post", return_value=response),
            pytest.raises(exceptions.TriggerSubscriptionAuthError) as info,
        ):
            pusher._generate_auth_token("private-project_triggers")

        assert isinstance(info.value, exceptions.TriggerSubscriptionError)
        assert f"HTTP {status_code}" in str(info.value)
        assert "sk-secret-value" not in str(info.value)

    def test_transport_failure_raises_typed_error(self):
        with (
            patch.object(
                triggers_module.requests,
                "post",
                side_effect=requests.ConnectTimeout("slow"),
            ),
            pytest.raises(
                exceptions.TriggerSubscriptionAuthError, match="ConnectTimeout"
            ),
        ):
            self._pusher()._generate_auth_token("private-project_triggers")

    @pytest.mark.parametrize("body", [{}, {"auth": ""}, {"auth": 1}, []])
    def test_missing_auth_token_raises_typed_error(self, body):
        response = Mock(status_code=200)
        response.json.return_value = body

        with (
            patch.object(triggers_module.requests, "post", return_value=response),
            pytest.raises(
                exceptions.TriggerSubscriptionAuthError, match="`auth` token"
            ),
        ):
            self._pusher()._generate_auth_token("private-project_triggers")


class TestPusherClusterValidation:
    """The cluster comes from an API response and lands in the websocket host."""

    @staticmethod
    def _builder() -> _SubcriptionBuilder:
        client = Mock()
        client.base_url = "https://api.example.com"
        client.sdk_auth = ProjectAuth("sk-secret-value")
        return _SubcriptionBuilder(client=client)

    @pytest.mark.parametrize("cluster", ["mt1", "eu", "ap-southeast-1", "us3"])
    def test_valid_cluster_builds_the_expected_host(self, cluster):
        pusher = self._builder()._get_pusher_instance(key="app-key", cluster=cluster)

        assert isinstance(pusher, triggers_module._ComposioPusher)
        assert pusher.host == f"ws-{cluster}.pusher.com"
        assert pusher.auth_endpoint_headers["x-api-key"] == "sk-secret-value"

    def test_user_only_client_authorizes_the_channel_with_the_user_key(self):
        client = Mock()
        client.base_url = "https://api.example.com"
        client.sdk_auth = UserAuth("uak_user_key")
        client.default_headers = {}

        pusher = _SubcriptionBuilder(client=client)._get_pusher_instance(
            key="app-key", cluster="mt1"
        )

        assert "x-api-key" not in pusher.auth_endpoint_headers
        assert pusher.auth_endpoint_headers["x-user-api-key"] == "uak_user_key"

    def test_user_key_default_header_authorizes_the_channel_without_auth(self):
        """Under ``NoAuth`` a caller-placed user key header is the credential."""
        client = Mock()
        client.base_url = "https://api.example.com"
        client.sdk_auth = NoAuth()
        client.default_headers = {"X-User-Api-Key": "uak_header_key"}

        pusher = _SubcriptionBuilder(client=client)._get_pusher_instance(
            key="app-key", cluster="mt1"
        )

        assert "x-api-key" not in pusher.auth_endpoint_headers
        assert pusher.auth_endpoint_headers["x-user-api-key"] == "uak_header_key"

    @pytest.mark.parametrize(
        ("cluster", "reason"),
        [
            ("", "did not include"),
            (None, "did not include"),
            ("MT1", "outside"),
            ("mt1.evil.example", "outside"),
            ("mt1/../evil", "outside"),
            ("mt1 ", "outside"),
            ("mt1:8080", "outside"),
            ("a" * 65, "longer than 64"),
        ],
    )
    def test_invalid_cluster_is_rejected_before_building_pusher(self, cluster, reason):
        with (
            patch.object(triggers_module, "_ComposioPusher") as pusher_cls,
            pytest.raises(exceptions.InvalidPusherClusterError, match=reason) as info,
        ):
            self._builder()._get_pusher_instance(key="app-key", cluster=cluster)

        pusher_cls.assert_not_called()
        assert isinstance(info.value, exceptions.TriggerSubscriptionError)
        assert isinstance(info.value, exceptions.ValidationError)
        # The offending value is never echoed; the response is untrusted.
        if cluster:
            assert cluster not in str(info.value)


class TestPysherLogger:
    def test_module_does_not_import_unittest(self):
        """``unittest.mock`` used to stand in for a logger at runtime."""
        source = pathlib.Path(triggers_module.__file__).read_text()

        assert "unittest" not in source
        assert not hasattr(triggers_module, "mock")

    def test_silent_logger_emits_nothing(self, caplog):
        logger = triggers_module._silent_pysher_logger()

        assert isinstance(logger, logging.Logger)
        assert logger.propagate is False
        assert any(isinstance(h, logging.NullHandler) for h in logger.handlers)
        with caplog.at_level(logging.DEBUG):
            logger.info("Connection: Message - %s", '{"data": "raw frame"}')
            logger.error("Connection: Error")
        assert caplog.records == []

    def test_silent_logger_is_idempotent(self):
        first = triggers_module._silent_pysher_logger()
        second = triggers_module._silent_pysher_logger()

        assert first is second
        assert sum(isinstance(h, logging.NullHandler) for h in first.handlers) == 1

    def test_connect_installs_the_silent_logger(self):
        client = Mock()
        client.base_url = "https://api.example.com"
        pusher = Mock()
        builder = _SubcriptionBuilder(client=client)
        builder.subscription = Mock()
        builder.subscription.is_alive.return_value = True
        builder.internal = Mock()
        builder.internal.get_sdk_realtime_credentials.return_value = Mock(
            project_id="p", pusher_key="k", pusher_cluster="mt1"
        )

        with patch.object(
            _SubcriptionBuilder, "_get_pusher_instance", return_value=pusher
        ):
            builder.connect(timeout=2.0)

        assert isinstance(pusher.connection.logger, logging.Logger)
        assert pusher.connection.logger.name == triggers_module._PYSHER_LOGGER_NAME
