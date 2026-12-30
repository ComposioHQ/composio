from __future__ import annotations

import typing as t

import typing_extensions as te

from composio.client.types import (
    auth_config_create_params,
    auth_config_create_response,
    auth_config_delete_response,
    auth_config_list_params,
    auth_config_list_response,
    auth_config_retrieve_response,
    auth_config_update_params,
    auth_config_update_response,
    auth_config_update_status_response,
)
from composio.core.models.base import Resource


class ComposioManagedAuthConfigOptions(
    auth_config_create_params.AuthConfigUnionMember0, total=False
):
    """Options for an auth config on a Composio-managed app."""

    managed_app_id: str
    """The Composio-managed app to use, as ``composio_managed_auth[].managed_app_id``
    from ``composio.toolkits.get(slug)``. Omit to use the toolkit's default app."""


class AuthConfigs(Resource):
    """
    Manage authentication configurations.
    """

    def list(
        self,
        **query: te.Unpack[auth_config_list_params.AuthConfigListParams],
    ) -> auth_config_list_response.AuthConfigListResponse:
        """
        Lists authentication configurations based on provided filter criteria.
        """
        return self._client.auth_configs.list(**query)

    @t.overload
    def create(
        self, toolkit: str, options: auth_config_create_params.AuthConfigUnionMember1
    ) -> auth_config_create_response.AuthConfig: ...

    @t.overload
    def create(
        self, toolkit: str, options: ComposioManagedAuthConfigOptions
    ) -> auth_config_create_response.AuthConfig: ...

    @t.overload
    def create(
        self, toolkit: str, options: auth_config_create_params.AuthConfigUnionMember0
    ) -> auth_config_create_response.AuthConfig: ...

    def create(
        self,
        toolkit: str,
        options: t.Union[
            auth_config_create_params.AuthConfig, ComposioManagedAuthConfigOptions
        ],
    ) -> auth_config_create_response.AuthConfig:
        """
        Create a new auth config

        :param toolkit: The toolkit to create the auth config for.
        :param options: The options to create the auth config with. For a
            Composio-managed auth config, ``managed_app_id`` picks the app.
        :return: The created auth config.

        Example:
            toolkit = composio.toolkits.get("slack")
            app = next(a for a in toolkit.composio_managed_auth if not a.is_default)
            composio.auth_configs.create(
                "slack",
                {"type": "use_composio_managed_auth", "managed_app_id": app.managed_app_id},
            )
        """
        return self._client.auth_configs.create(
            toolkit={"slug": toolkit}, auth_config=options
        ).auth_config

    def get(
        self, nanoid: str
    ) -> auth_config_retrieve_response.AuthConfigRetrieveResponse:
        """
        Retrieves a specific authentication configuration by its ID

        :param nanoid: The ID of the auth config to retrieve.
        :return: The retrieved auth config.
        """
        return self._client.auth_configs.retrieve(nanoid)

    @t.overload
    def update(
        self, nanoid: str, *, options: auth_config_update_params.Variant0
    ) -> auth_config_update_response.AuthConfigUpdateResponse: ...

    @t.overload
    def update(
        self, nanoid: str, *, options: auth_config_update_params.Variant1
    ) -> auth_config_update_response.AuthConfigUpdateResponse: ...

    def update(
        self, nanoid: str, *, options: auth_config_update_params.AuthConfigUpdateParams
    ) -> auth_config_update_response.AuthConfigUpdateResponse:
        """
        Updates an existing authentication configuration.

        This method allows you to modify properties of an auth config such as credentials,
        scopes, or tool restrictions. The update type (custom or default) determines which
        fields can be updated.

        :param nanoid: The ID of the auth config to update.
        :param options: The options to update the auth config with.
        :return: The update result with success and message fields.
        """
        return self._client.auth_configs.update(
            nanoid=nanoid,
            type=options["type"],
            credentials=options.get("credentials", self._client.not_given),  # ty: ignore[invalid-argument-type]
            is_enabled_for_tool_router=options.get(
                "is_enabled_for_tool_router", self._client.not_given
            ),  # ty: ignore[invalid-argument-type]
            tool_access_config=options.get(
                "tool_access_config", self._client.not_given
            ),  # ty: ignore[invalid-argument-type]
        )

    def delete(
        self, nanoid: str
    ) -> auth_config_delete_response.AuthConfigDeleteResponse:
        """
        Deletes an existing authentication configuration.

        :param nanoid: The ID of the auth config to delete.
        :return: The deletion result with success and message fields.
        """
        return self._client.auth_configs.delete(nanoid)

    def __update_status(
        self,
        nanoid: str,
        status: t.Literal["ENABLED", "DISABLED"],
    ) -> auth_config_update_status_response.AuthConfigUpdateStatusResponse:
        return self._client.auth_configs.update_status(status, nanoid=nanoid)

    def enable(
        self, nanoid: str
    ) -> auth_config_update_status_response.AuthConfigUpdateStatusResponse:
        """
        Enables an existing authentication configuration.

        :param nanoid: The ID of the auth config to enable.
        :return: The status update result with success and message fields.
        """
        return self.__update_status(nanoid, "ENABLED")

    def disable(
        self, nanoid: str
    ) -> auth_config_update_status_response.AuthConfigUpdateStatusResponse:
        """
        Disables an existing authentication configuration.

        :param nanoid: The ID of the auth config to disable.
        :return: The status update result with success and message fields.
        """
        return self.__update_status(nanoid, "DISABLED")
