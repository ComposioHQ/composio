"""Tests for webhook event types."""

import json
from pathlib import Path

import pydantic
import pytest

from composio.core.models.webhook_events import (
    ConnectionActivatedEvent,
    ConnectionExpiredEvent,
    TriggerDisabledEvent,
    WebhookEventType,
    is_connection_activated_event,
    is_connection_expired_event,
    is_trigger_disabled_event,
)


def _contract_example(event_type: str) -> dict:
    contract = json.loads(
        (
            Path(__file__).resolve().parents[2]
            / "docs"
            / "public"
            / "openapi-webhooks.json"
        ).read_text()
    )
    return contract["webhooks"][event_type]["post"]["requestBody"]["content"][
        "application/json"
    ]["example"]


class TestWebhookEventType:
    """Tests for WebhookEventType enum."""

    def test_connection_expired_value(self) -> None:
        """Should have correct value for CONNECTION_EXPIRED."""
        assert (
            WebhookEventType.CONNECTION_EXPIRED.value
            == "composio.connected_account.expired"
        )

    def test_trigger_message_value(self) -> None:
        """Should have correct value for TRIGGER_MESSAGE."""
        assert WebhookEventType.TRIGGER_MESSAGE.value == "composio.trigger.message"

    def test_connection_activated_value(self) -> None:
        assert (
            WebhookEventType.CONNECTION_ACTIVATED.value
            == "composio.connected_account.activated"
        )

    def test_trigger_disabled_value(self) -> None:
        assert WebhookEventType.TRIGGER_DISABLED.value == "composio.trigger.disabled"


class TestIsConnectionExpiredEvent:
    """Tests for is_connection_expired_event helper function."""

    @pytest.fixture
    def valid_payload(self) -> dict:
        """Return a valid connection expired event payload."""
        return {
            "id": "msg_847cdfcd-d219-4f18-a6dd-91acd42ca94a",
            "timestamp": "2026-02-02T10:14:20.955Z",
            "type": "composio.connected_account.expired",
            "data": {
                "toolkit": {"slug": "gmail"},
                "auth_config": {
                    "id": "ac_izZGRCZ9qyxk",
                    "auth_scheme": "OAUTH2",
                    "is_composio_managed": True,
                    "is_disabled": False,
                },
                "id": "ca__IvSeEzEBjVt",
                "user_id": "test-user",
                "status": "EXPIRED",
                "created_at": "2026-02-02T08:35:44.272Z",
                "updated_at": "2026-02-02T10:14:20.949Z",
                "state": {
                    "authScheme": "OAUTH2",
                    "val": {"status": "EXPIRED"},
                },
                "data": {},
                "params": {},
                "status_reason": None,
                "is_disabled": False,
            },
            "metadata": {
                "project_id": "pr_koucdrMIwRsf",
                "org_id": "4a4ded8f-d3ae-4dea-a229-c30234298b05",
            },
        }

    def test_returns_true_for_valid_payload(self, valid_payload: dict) -> None:
        """Should return True for a valid connection expired event."""
        assert is_connection_expired_event(valid_payload) is True

    def test_returns_false_for_trigger_message(self) -> None:
        """Should return False for a trigger message event."""
        payload = {
            "id": "msg_123",
            "timestamp": "2026-02-02T10:14:20.955Z",
            "type": "composio.trigger.message",
            "data": {},
            "metadata": {},
        }
        assert is_connection_expired_event(payload) is False

    def test_returns_false_for_none(self) -> None:
        """Should return False for None input."""
        assert is_connection_expired_event(None) is False  # type: ignore

    def test_returns_false_for_string(self) -> None:
        """Should return False for string input."""
        assert is_connection_expired_event("string") is False  # type: ignore

    def test_returns_false_for_empty_dict(self) -> None:
        """Should return False for empty dict."""
        assert is_connection_expired_event({}) is False

    def test_returns_false_for_missing_type(self, valid_payload: dict) -> None:
        """Should return False when type field is missing."""
        del valid_payload["type"]
        assert is_connection_expired_event(valid_payload) is False


class TestConnectionExpiredEventType:
    """Tests for ConnectionExpiredEvent TypedDict structure."""

    def test_type_annotation(self) -> None:
        """Should have correct type annotations."""
        # This test verifies the TypedDict can be used for type hints
        event: ConnectionExpiredEvent = {
            "id": "msg_123",
            "timestamp": "2026-02-02T10:14:20.955Z",
            "type": "composio.connected_account.expired",
            "data": {
                "toolkit": {"slug": "gmail"},
                "auth_config": {
                    "id": "ac_123",
                    "auth_scheme": "OAUTH2",
                    "is_composio_managed": True,
                    "is_disabled": False,
                },
                "id": "ca_123",
                "user_id": "user_123",
                "status": "EXPIRED",
                "created_at": "2026-02-02T08:35:44.272Z",
                "updated_at": "2026-02-02T10:14:20.949Z",
                "state": {"authScheme": "OAUTH2", "val": {}},
                "data": {},
                "params": {},
                "status_reason": None,
                "is_disabled": False,
            },
            "metadata": {"project_id": "pr_123", "org_id": "org_123"},
        }

        # Verify type narrowing works
        assert event["type"] == "composio.connected_account.expired"
        assert event["data"]["toolkit"]["slug"] == "gmail"
        assert event["metadata"]["project_id"] == "pr_123"


class TestConnectionExpiredEventContract:
    """The TypedDict accepts what the platform's webhook contract sends."""

    @pytest.fixture
    def example(self) -> dict:
        return _contract_example("composio.connected_account.expired")

    def test_accepts_the_contract_example(self, example: dict) -> None:
        pydantic.TypeAdapter(ConnectionExpiredEvent).validate_python(example)

    def test_accepts_an_event_without_the_deprecated_user_id(
        self, example: dict
    ) -> None:
        example["data"].pop("user_id", None)

        pydantic.TypeAdapter(ConnectionExpiredEvent).validate_python(example)


class TestConnectionActivatedEventContract:
    """The TypedDict accepts what the platform's webhook contract sends."""

    @pytest.fixture
    def example(self) -> dict:
        return _contract_example("composio.connected_account.activated")

    def test_accepts_the_contract_example(self, example: dict) -> None:
        pydantic.TypeAdapter(ConnectionActivatedEvent).validate_python(example)

    def test_accepts_an_event_without_the_deprecated_user_id(
        self, example: dict
    ) -> None:
        example["data"].pop("user_id", None)

        pydantic.TypeAdapter(ConnectionActivatedEvent).validate_python(example)

    def test_accepts_the_oauth2_state_values_the_contract_allows(
        self, example: dict
    ) -> None:
        example["data"]["state"] = {
            "authScheme": "OAUTH2",
            "val": {
                "status": "ACTIVE",
                "access_token": "token",
                "id_token": None,
                "expires_in": 3599.5,
            },
        }

        pydantic.TypeAdapter(ConnectionActivatedEvent).validate_python(example)

    def test_rejects_another_event_type(self, example: dict) -> None:
        example["type"] = "composio.connected_account.expired"

        with pytest.raises(pydantic.ValidationError):
            pydantic.TypeAdapter(ConnectionActivatedEvent).validate_python(example)


class TestTriggerDisabledEventContract:
    """The TypedDict accepts what the platform's webhook contract sends."""

    @pytest.fixture
    def example(self) -> dict:
        return _contract_example("composio.trigger.disabled")

    def test_accepts_the_contract_example(self, example: dict) -> None:
        pydantic.TypeAdapter(TriggerDisabledEvent).validate_python(example)

    def test_accepts_a_null_user_id(self, example: dict) -> None:
        example["data"]["user_id"] = None

        pydantic.TypeAdapter(TriggerDisabledEvent).validate_python(example)

    def test_rejects_data_without_disabled_reason(self, example: dict) -> None:
        example["data"].pop("disabled_reason", None)

        with pytest.raises(pydantic.ValidationError):
            pydantic.TypeAdapter(TriggerDisabledEvent).validate_python(example)


class TestWebhookEventGuards:
    """Each guard accepts its own event and rejects the others."""

    @pytest.mark.parametrize(
        ("event_type", "guard"),
        [
            ("composio.connected_account.expired", is_connection_expired_event),
            ("composio.connected_account.activated", is_connection_activated_event),
            ("composio.trigger.disabled", is_trigger_disabled_event),
        ],
    )
    def test_guard_matches_only_its_event(self, event_type: str, guard) -> None:
        for other_type in (
            "composio.connected_account.expired",
            "composio.connected_account.activated",
            "composio.trigger.disabled",
        ):
            assert guard(_contract_example(other_type)) is (other_type == event_type)

    @pytest.mark.parametrize(
        "guard", [is_connection_activated_event, is_trigger_disabled_event]
    )
    def test_guard_rejects_non_dict_payloads(self, guard) -> None:
        assert guard(None) is False
        assert guard({}) is False

    @pytest.mark.parametrize(
        ("event_type", "guard", "section", "field"),
        [
            (
                "composio.connected_account.expired",
                is_connection_expired_event,
                "data",
                "status",
            ),
            (
                "composio.connected_account.expired",
                is_connection_expired_event,
                "metadata",
                "org_id",
            ),
            (
                "composio.connected_account.activated",
                is_connection_activated_event,
                "data",
                "auth_config",
            ),
            (
                "composio.trigger.disabled",
                is_trigger_disabled_event,
                "data",
                "disabled_reason",
            ),
        ],
    )
    def test_guard_rejects_its_event_without_a_required_field(
        self, event_type: str, guard, section: str, field: str
    ) -> None:
        example = _contract_example(event_type)
        example[section].pop(field, None)

        assert guard(example) is False

    @pytest.mark.parametrize(
        ("event_type", "guard"),
        [
            ("composio.connected_account.expired", is_connection_expired_event),
            ("composio.connected_account.activated", is_connection_activated_event),
            ("composio.trigger.disabled", is_trigger_disabled_event),
        ],
    )
    def test_guard_keeps_fields_the_sdk_does_not_know_yet(
        self, event_type: str, guard
    ) -> None:
        example = _contract_example(event_type)
        example["added_later"] = True
        example["data"]["added_later"] = {"nested": True}

        assert guard(example) is True
        assert example["added_later"] is True
        assert example["data"]["added_later"] == {"nested": True}

    @pytest.mark.parametrize(
        ("event_type", "guard"),
        [
            ("composio.connected_account.expired", is_connection_expired_event),
            ("composio.connected_account.activated", is_connection_activated_event),
        ],
    )
    def test_connection_guard_accepts_what_the_contract_allows(
        self, event_type: str, guard
    ) -> None:
        example = _contract_example(event_type)
        example["data"].pop("user_id", None)
        example["data"]["status_reason"] = None
        example["data"]["state"] = {
            "authScheme": "OAUTH2",
            "val": {
                "status": "ACTIVE",
                "access_token": "token",
                "id_token": None,
                "expires_in": 3599.5,
            },
        }

        assert guard(example) is True

    @pytest.mark.parametrize(
        ("event_type", "guard", "value"),
        [
            (
                "composio.connected_account.expired",
                is_connection_expired_event,
                "false",
            ),
            ("composio.connected_account.activated", is_connection_activated_event, 0),
        ],
    )
    def test_guard_rejects_a_value_it_would_have_to_coerce(
        self, event_type: str, guard, value: object
    ) -> None:
        example = _contract_example(event_type)
        example["data"]["is_disabled"] = value

        assert guard(example) is False
