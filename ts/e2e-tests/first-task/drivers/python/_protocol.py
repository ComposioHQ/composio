"""Shared plumbing for the two Python SDK entry-point drivers.

The protocol is the one documented in drivers/typescript/driver.mjs: JSON lines over
stdin/stdout, one response per request, stderr for logs. Everything SDK-specific lives in
driver_sync.py and driver_async.py.
"""

from __future__ import annotations

import dataclasses
import json
import os
import sys
import typing as t
from pathlib import Path

SDK_PACKAGE = "composio"

# The slugs session.execute_meta accepts; every other session tool goes through session.execute.
META_TOOL_SLUGS = frozenset(
    {
        "COMPOSIO_SEARCH_TOOLS",
        "COMPOSIO_MULTI_EXECUTE_TOOL",
        "COMPOSIO_MANAGE_CONNECTIONS",
        "COMPOSIO_WAIT_FOR_CONNECTIONS",
        "COMPOSIO_REMOTE_WORKBENCH",
        "COMPOSIO_REMOTE_BASH_TOOL",
        "COMPOSIO_GET_TOOL_SCHEMAS",
        "COMPOSIO_SUBMIT_FEEDBACK",
        "COMPOSIO_PROXY_EXECUTE",
    }
)

# sysexits.h EX_CONFIG: the driver was started without a usable configuration.
EXIT_CONFIG = 78
# sysexits.h EX_SOFTWARE: the SDK could not be loaded or constructed.
EXIT_SDK = 70

EMPTY_INPUT_SCHEMA: dict[str, t.Any] = {"type": "object", "properties": {}}


class Protocol:
    """Owns the real stdout. Anything the SDK prints goes to stderr instead."""

    def __init__(self, driver: str) -> None:
        self._driver = driver
        self._out = sys.stdout
        sys.stdout = sys.stderr
        self.api_key = os.environ.get("COMPOSIO_API_KEY", "")
        self.base_url = os.environ.get("COMPOSIO_BASE_URL", "")
        if not self.base_url:
            self.fatal(EXIT_CONFIG, "COMPOSIO_BASE_URL is not set; refusing to start")
        if not self.api_key:
            self.fatal(EXIT_CONFIG, "COMPOSIO_API_KEY is not set; refusing to start")

    def redact(self, text: str) -> str:
        return text.replace(self.api_key, "[REDACTED]") if self.api_key else text

    def fatal(self, code: int, message: str) -> t.NoReturn:
        sys.stderr.write(self.redact(f"{self._driver}: {message}\n"))
        sys.stderr.flush()
        raise SystemExit(code)

    def read(self) -> str | None:
        """The next non-empty request line, or None at end of input."""
        while True:
            line = sys.stdin.readline()
            if line == "":
                return None
            if line.strip():
                return line

    def decode_request(self, line: str) -> dict[str, t.Any] | None:
        try:
            request = json.loads(line)
            if not isinstance(request, dict):
                raise TypeError("request must be a JSON object")
            return request
        except (TypeError, ValueError) as error:
            self.fail(None, error)
            return None

    def respond(self, message: dict[str, t.Any]) -> None:
        self._out.write(self.redact(json.dumps(message, default=str)) + "\n")
        self._out.flush()

    def ok(self, request_id: t.Any, result: t.Any) -> None:
        self.respond({"id": request_id, "ok": True, "result": result})

    def fail(self, request_id: t.Any, error: BaseException) -> None:
        self.respond({"id": request_id, "ok": False, "error": describe_error(error)})

    def unknown(self, request: dict[str, t.Any]) -> None:
        self.respond(
            {
                "id": request.get("id"),
                "ok": False,
                "error": {
                    "name": "UnknownOperation",
                    "message": f"unknown op {request.get('op')}",
                    "status": None,
                    "body": None,
                },
            }
        )


def creation_arguments(request: dict[str, t.Any]) -> dict[str, t.Any]:
    arguments = {"user_id": request["userId"]}
    toolkits = request.get("toolkits")
    if isinstance(toolkits, list):
        arguments["toolkits"] = toolkits
    return arguments


def require_session(session: t.Any) -> t.Any:
    if session is None:
        raise RuntimeError('no session is open; send "open" first')
    return session


def direct_user(request: dict[str, t.Any], session_user: str | None) -> str:
    user = request.get("userId") or session_user
    if isinstance(user, str):
        return user
    raise RuntimeError("execute_direct needs a userId")


def describe_error(error: BaseException) -> dict[str, t.Any]:
    """Walks the cause chain for the HTTP status and body the API client attached."""
    status: int | None = None
    body: t.Any = None
    current: BaseException | None = error
    for _ in range(6):
        if current is None:
            break
        candidate = getattr(current, "status_code", None)
        if status is None and isinstance(candidate, int):
            status = candidate
        if body is None and getattr(current, "body", None) is not None:
            body = to_jsonable(getattr(current, "body"))
        current = current.__cause__ or current.__context__
    return {
        "name": type(error).__name__,
        "message": str(error),
        "status": status,
        "body": body,
    }


def to_jsonable(value: t.Any) -> t.Any:
    """What the SDK returned, as plain JSON data, with the SDK's own field names."""
    if hasattr(value, "model_dump"):
        return value.model_dump(mode="json")
    if dataclasses.is_dataclass(value) and not isinstance(value, type):
        return dataclasses.asdict(value)
    if isinstance(value, dict):
        return {str(key): to_jsonable(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [to_jsonable(item) for item in value]
    return value


def dump(value: t.Any) -> str:
    return json.dumps(to_jsonable(value), default=str)


def field(value: t.Any, name: str) -> t.Any:
    """Reads a result field whether the SDK returned a model or a dict."""
    if isinstance(value, dict):
        return value.get(name)
    return getattr(value, name, None)


def identity(module: t.Any, effective_base_url: t.Any) -> dict[str, t.Any]:
    module_path = Path(module.__file__).resolve()
    return {
        "sdkName": SDK_PACKAGE,
        "sdkVersion": str(module.__version__),
        # A registry install always sits under site-packages; the repository source does not.
        "artifact": "published" if "site-packages" in module_path.parts else "checkout",
        "effectiveBaseUrl": str(effective_base_url),
    }


def hello(module: t.Any, effective_base_url: t.Any) -> dict[str, t.Any]:
    version = sys.version_info
    return {
        **identity(module, effective_base_url),
        "modulePath": str(Path(module.__file__).resolve()),
        "runtime": f"python {version.major}.{version.minor}.{version.micro}",
    }


def tool_definitions(tools: t.Iterable[t.Any]) -> list[dict[str, t.Any]]:
    return [
        {
            "name": field(tool, "slug"),
            "description": field(tool, "description") or "",
            "inputSchema": to_jsonable(field(tool, "input_parameters"))
            or EMPTY_INPUT_SCHEMA,
        }
        for tool in tools
    ]


def session_outcome(result: t.Any) -> dict[str, t.Any]:
    result_type = field(result, "result_type")
    return {
        "content": dump(result),
        # The SDK's own rule: result_type decides, whatever `error` holds.
        "successful": (
            not field(result, "error")
            if result_type is None
            else result_type == "completed"
        ),
    }


def direct_outcome(result: t.Any) -> dict[str, t.Any]:
    return {"content": dump(result), "successful": field(result, "successful") is True}
