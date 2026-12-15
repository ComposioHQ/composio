#!/usr/bin/env python3
"""
Python SDK Documentation Generator

Generates MDX documentation from Python source code using griffe.
Output is written to the docs content directory.

Run: cd python && uv run --frozen --only-group docs-reference python scripts/generate-docs.py
"""

from __future__ import annotations

import ast
import hashlib
import json
import re
import shutil
import textwrap
import typing as t
from pathlib import Path
from typing import Any

if t.TYPE_CHECKING:
    import griffe as griffe_t

_griffe: Any | None = None


def load_griffe() -> Any:
    """Load griffe lazily so parser helpers can be unit-tested without it."""
    global _griffe
    if _griffe is None:
        try:
            import griffe as griffe_module
        except ImportError:
            print(
                "Error: griffe not installed. Run: "
                "uv run --frozen --only-group docs-reference python scripts/generate-docs.py"
            )
            raise SystemExit(1)
        _griffe = griffe_module
    return _griffe


# Paths
SCRIPT_DIR = Path(__file__).parent
PACKAGE_DIR = SCRIPT_DIR.parent
OUTPUT_DIR = (
    PACKAGE_DIR.parent / "docs" / "content" / "reference" / "sdk-reference" / "python"
)

# GitHub base URL for source links
GITHUB_BASE = "https://github.com/composiohq/composio/blob/next/python"

# Decorators to document
DECORATORS_TO_DOCUMENT = [
    ("before_execute", "composio.core.models._modifiers"),
    ("after_execute", "composio.core.models._modifiers"),
    ("before_file_upload", "composio.core.models._modifiers"),
    ("schema_modifier", "composio.core.models._modifiers"),
]

# Classes to skip (internal/helper classes)
SKIP_CLASSES = {"WithLogger", "SDKConfig", "TProvider"}

# Expected classes to document (maps class name -> property name on Composio)
EXPECTED_CLASSES = {
    "Tools": "tools",
    "Toolkits": "toolkits",
    "Triggers": "triggers",
    "ConnectedAccounts": "connected_accounts",
    "AuthConfigs": "auth_configs",
    "MCP": "mcp",
}

# Additional public-facing classes worth documenting even though they are not
# exposed as direct properties on ``Composio``.
#
# ``SessionContextImpl`` is intentionally omitted: it is an internal
# implementation detail handed to custom-tool execute functions as a
# ``SessionContext`` instance, never referenced directly, so it must not
# appear in the public SDK reference.
ADDITIONAL_CLASSES = {
    "ToolRouterSession": "core.models.tool_router_session",
    "AsyncToolRouterSession": "core.models._async_sessions",
    "AsyncToolRouterSessionExperimental": "core.models._async_sessions",
    "AsyncToolRouterSessionFilesMount": "core.models._async_resources.tool_router_session_files",
    "AsyncRemoteFile": "core.models._async_resources.files",
    "AsyncTriggerSubscription": "core.models._async_resources.subscription",
    "AsyncConnectionRequest": "core.models._async_resources.connected_accounts",
    "AsyncWebhookSubscriptions": "core.models._async_resources.webhooks",
    "AsyncWebhookEndpoints": "core.models._async_resources.webhooks",
    "AsyncCustomToolkits": "core.models._async_resources.experimental",
    "AsyncExperimentalUsage": "core.models._async_resources.experimental",
}

# Modules to search for classes
CLASS_MODULES = [
    "core.models.tools",
    "core.models.toolkits",
    "core.models.triggers",
    "core.models.connected_accounts",
    "core.models.auth_configs",
    "core.models.mcp",
]

# Pure-docs presentation overrides. The public class name ``ToolRouterSession``
# is kept in source (renaming is a breaking change), but the SDK reference
# presents the session object under the canonical "Session" naming.
DISPLAY_NAME_OVERRIDES = {
    "ToolRouterSession": "Session",
}

SLUG_OVERRIDES = {
    "ToolRouterSession": "session",
}


def to_kebab_case(name: str) -> str:
    """Convert PascalCase to kebab-case."""
    s1 = re.sub("(.)([A-Z][a-z]+)", r"\1-\2", name)
    return re.sub("([a-z0-9])([A-Z])", r"\1-\2", s1).lower()


def display_name_for(class_name: str) -> str:
    """Resolve the display title for a class (falls back to the class name)."""
    return DISPLAY_NAME_OVERRIDES.get(class_name, class_name)


def slug_for(class_name: str) -> str:
    """Resolve the URL slug / filename stem (falls back to kebab-case)."""
    return SLUG_OVERRIDES.get(class_name, to_kebab_case(class_name))


def escape_yaml_string(s: str) -> str:
    """Escape a string for YAML frontmatter."""
    return json.dumps(s)


def get_source_link(obj: griffe_t.Object) -> str | None:
    """Get GitHub source link for an object."""
    if not hasattr(obj, "filepath") or not obj.filepath:
        return None
    try:
        raw_filepath = obj.filepath
        # Handle case where filepath might be a list (griffe edge case)
        if isinstance(raw_filepath, list):
            resolved_path: Path | None = raw_filepath[0] if raw_filepath else None
        else:
            resolved_path = raw_filepath
        if not resolved_path:
            return None
        rel_path = resolved_path.relative_to(PACKAGE_DIR)
    except ValueError:
        return None
    line = obj.lineno if hasattr(obj, "lineno") and obj.lineno else 1
    return f"{GITHUB_BASE}/{rel_path}#L{line}"


def _matching_bracket(text: str, open_index: int) -> int | None:
    """Return the index of the ``]`` closing the ``[`` at ``open_index``.

    Brackets inside quoted strings, such as ``Literal['[']``, are ignored.
    """
    depth = 0
    quote: str | None = None
    escaped = False
    for index in range(open_index, len(text)):
        char = text[index]
        if quote is not None:
            if escaped:
                escaped = False
            elif char == "\\":
                escaped = True
            elif char == quote:
                quote = None
        elif char in ("'", '"'):
            quote = char
        elif char == "[":
            depth += 1
        elif char == "]":
            depth -= 1
            if depth == 0:
                return index
    return None


def _rewrite_subscript(type_str: str, name: str, render: t.Callable[[str], str]) -> str:
    """Replace every ``name[...]`` with ``render(...)``, honoring nested brackets.

    The outermost occurrence is rewritten first, and the search restarts from
    the beginning so occurrences nested in its arguments are rewritten too.
    """
    pattern = re.compile(rf"(?<!\w){re.escape(name)}\[")
    while match := pattern.search(type_str):
        open_index = match.end() - 1
        close_index = _matching_bracket(type_str, open_index)
        if close_index is None:
            break
        inner = type_str[open_index + 1 : close_index]
        type_str = (
            type_str[: match.start()] + render(inner) + type_str[close_index + 1 :]
        )
    return type_str


def format_type(
    annotation: Any, *, max_length: int | None = 60, unwrap_unpack: bool = True
) -> str:
    """Format a type annotation to readable string.

    Types longer than ``max_length`` are elided; pass ``None`` to keep the
    full type, which parameter signatures need so quoted forward references
    such as ``'Omit'`` are never cut mid-token.
    """
    if annotation is None:
        return "Any"

    type_str = str(annotation)
    # Clean up common prefixes
    type_str = type_str.replace("typing.", "").replace("typing_extensions.", "")
    type_str = type_str.replace("composio.client.types.", "")
    type_str = re.sub(r"\bt\.", "", type_str)
    type_str = re.sub(r"\bte\.", "", type_str)  # typing_extensions alias
    type_str = _rewrite_subscript(type_str, "Optional", lambda inner: f"{inner} | None")
    if unwrap_unpack:
        type_str = _rewrite_subscript(type_str, "Unpack", lambda inner: inner)

    # Truncate very long types
    if max_length is not None and len(type_str) > max_length:
        return type_str[: max_length - 3] + "..."
    return type_str


def _render_rst_role(match: re.Match[str]) -> str:
    """Render an reST role match as inline code, honoring ``~`` short names."""
    target = match.group(1)
    if target.startswith("~"):
        target = target.rsplit(".", 1)[-1]
    return f"`{target}`"


def normalize_inline_rst(text: str) -> str:
    """Normalize inline reStructuredText markup to MDX-friendly markdown.

    Converts reST roles such as ``:class:`Foo` `` into plain inline code and
    reST double-backtick literals (``name``) into single-backtick inline code
    so generated prose renders correctly on the docs site. A ``~`` role prefix
    (``:class:`~mod.Foo` ``) renders as the short target name, matching Sphinx.
    """
    if not text:
        return text
    # ReST roles: :class:`X`, :func:`mod.func`, :meth:`X.y`, :mod:`~pkg.mod`,
    # ... A leading ``~`` requests the short target name, so drop the path.
    normalized = re.sub(r":[a-zA-Z]+:`([^`]+)`", _render_rst_role, text)
    # ReST double-backtick literals: ``name`` -> `name`
    return re.sub(r"``([^`]+)``", r"`\1`", normalized)


def parse_docstring(docstring: str | None) -> dict[str, Any]:
    """Parse docstring into components."""
    if not docstring:
        return {
            "description": "",
            "params": {},
            "returns": None,
            "examples": [],
            "raises": [],
            "deprecated": None,
        }

    lines = docstring.strip().split("\n")
    description_lines = []
    params: dict[str, str] = {}
    returns = None
    examples: list[dict[str, str]] = []
    raises: list[dict[str, str]] = []
    deprecated_lines: list[str] = []

    section = "description"
    current_param = None
    current_raise: dict[str, str] | None = None
    example_lines: list[str] = []

    for line in lines:
        stripped = line.strip()

        # Check for a ``.. deprecated::`` directive (reStructuredText).
        if re.match(r"\.\.\s+deprecated::", stripped):
            section = "deprecated"
            rest = re.sub(r"\.\.\s+deprecated::\s*", "", stripped).strip()
            if rest:
                deprecated_lines.append(rest)
            continue

        # Check for :param name: description
        param_match = re.match(r":param\s+(\w+):\s*(.*)", stripped)
        if param_match:
            section = "params"
            current_param = param_match.group(1)
            params[current_param] = param_match.group(2)
            continue

        # Check for :returns: or :return:
        return_match = re.match(r":returns?:\s*(.*)", stripped)
        if return_match:
            section = "returns"
            returns = return_match.group(1)
            continue

        # Check for :raises Exc: description (plus common Sphinx synonyms).
        raise_match = re.match(
            r":(?:raises?|except|throws?)\s+([\w.]+):\s*(.*)", stripped
        )
        if raise_match:
            section = "raises"
            current_raise = {
                "exception": raise_match.group(1),
                "description": raise_match.group(2).strip(),
            }
            raises.append(current_raise)
            continue

        # Check for Example section
        if stripped.lower().startswith("example"):
            section = "examples"
            continue

        # Add to appropriate section
        if section == "description":
            description_lines.append(stripped)
        elif section == "params" and current_param and stripped:
            params[current_param] += " " + stripped
        elif section == "returns" and returns and stripped:
            returns += " " + stripped
        elif section == "raises" and current_raise is not None and stripped:
            current_raise["description"] = (
                current_raise["description"] + " " + stripped
            ).strip()
        elif section == "examples":
            example_lines.append(line)
        elif section == "deprecated" and stripped:
            deprecated_lines.append(stripped)

    if example_lines:
        examples.append(normalize_example("\n".join(example_lines)))

    return {
        "description": normalize_inline_rst(" ".join(description_lines).strip()),
        "params": {name: normalize_inline_rst(desc) for name, desc in params.items()},
        "returns": normalize_inline_rst(returns) if returns else None,
        "examples": examples,
        "raises": [
            {
                "exception": entry["exception"],
                "description": normalize_inline_rst(entry["description"]),
            }
            for entry in raises
        ],
        "deprecated": (
            normalize_inline_rst(" ".join(deprecated_lines).strip())
            if deprecated_lines
            else None
        ),
    }


def normalize_example(example: str) -> dict[str, str]:
    """Read a bare example or one authored Python fence."""
    code = textwrap.dedent(example).strip()
    if not code:
        raise ValueError("Empty Python reference example")

    lines = code.splitlines()
    markers = [
        i for i, line in enumerate(lines) if re.match(r"\s*(?:`{3,}|~{3,})", line)
    ]
    meta = ""
    if markers:
        opening = re.fullmatch(r"(`{3,}|~{3,})(?:python|py)(?:\s+(.*))?", lines[0])
        if opening is None or markers != [0, len(lines) - 1]:
            raise ValueError(
                "Use a single closed Python fence in each reference example"
            )
        marker = opening[1]
        closing = lines[-1].strip()
        if len(closing) < len(marker) or set(closing) != {marker[0]}:
            raise ValueError("Unclosed Python reference example fence")
        meta = (opening[2] or "").strip()
        if meta == "signature":
            raise ValueError(
                "The signature option is reserved for generated signatures"
            )
        if meta:
            opt_out = re.fullmatch(r'nocheck="([^"]*)"', meta)
            if opt_out is None or not opt_out[1].strip():
                raise ValueError(
                    'Python reference examples require nocheck="<reason>" to opt out'
                )
        code = "\n".join(lines[1:-1]).strip()
        if not code:
            raise ValueError("Empty Python reference example")
    return {"code": code, "meta": meta}


def extract_class_info(
    cls: griffe_t.Class, class_name: str, config: dict
) -> dict[str, Any]:
    """Extract documentation from a class."""
    griffe_module = load_griffe()
    doc = parse_docstring(cls.docstring.value if cls.docstring else None)

    info = {
        "name": class_name,
        "access": config.get("access"),
        "source_link": get_source_link(cls),
        "description": doc["description"],
        "deprecated": doc.get("deprecated"),
        "properties": [],
        "methods": [],
    }

    members = dict(cls.members)
    # Local session registration is shared by both session classes. Publish
    # its methods under each public owner while keeping internal bases private.
    for base in cls.resolved_bases:
        if base.name == "_LocalSessionTools":
            members = {**base.members, **members}
    # Extract properties/attributes
    for name, member in members.items():
        if name.startswith("_"):
            continue
        if isinstance(member, griffe_module.Attribute):
            attr_doc = member.docstring.value if member.docstring else ""
            info["properties"].append(
                {
                    "name": name,
                    "type": format_type(member.annotation),
                    "description": (
                        normalize_inline_rst(attr_doc.strip()) if attr_doc else ""
                    ),
                }
            )

    # Extract methods
    for name, member in members.items():
        if name.startswith("_"):
            continue
        if isinstance(member, griffe_module.Function):
            method_doc = parse_docstring(
                member.docstring.value if member.docstring else None
            )

            params = []
            for p in member.parameters:
                if p.name in ("self", "cls"):
                    continue
                params.append(
                    {
                        "name": p.name,
                        "kind": p.kind.value if p.kind else None,
                        "type": format_type(
                            p.annotation,
                            max_length=None,
                            unwrap_unpack=p.kind
                            != griffe_module.ParameterKind.var_keyword,
                        ),
                        "optional": p.default is not None,
                        "description": method_doc["params"].get(p.name, ""),
                    }
                )

            info["methods"].append(
                {
                    "name": name,
                    "source_link": get_source_link(member),
                    "is_async": "async" in member.labels,
                    "description": method_doc["description"],
                    "parameters": params,
                    "return_type": format_type(member.returns),
                    "return_description": method_doc["returns"],
                    "raises": method_doc["raises"],
                    "examples": method_doc["examples"],
                }
            )

    return info


def format_method_parameters(parameters: list[dict[str, Any]]) -> str:
    """Preserve the parameter kinds that constrain how a method is called."""
    parts = []
    previous_kind = None
    has_star = False
    for param in parameters:
        kind = param["kind"]
        if previous_kind == "positional-only" and kind != previous_kind:
            parts.append("/")
        if kind == "keyword-only" and not has_star:
            parts.append("*")
            has_star = True

        name = param["name"]
        if kind == "variadic positional":
            name = f"*{name}"
            has_star = True
        elif kind == "variadic keyword":
            name = f"**{name}"
        part = f"{name}: {param['type']}"
        if param["optional"] and kind not in (
            "variadic positional",
            "variadic keyword",
        ):
            part += " = ..."
        parts.append(part)
        previous_kind = kind

    if previous_kind == "positional-only":
        parts.append("/")
    return ", ".join(parts)


def async_reference_example(class_name: str, method_name: str, code: str) -> str:
    """Use an authored counterpart, refusing stale examples after docstring edits."""
    source = (SCRIPT_DIR / "async-reference-examples.md").read_text()
    key = f"{class_name}.{method_name}"
    matches = re.findall(
        r"^## (\w+\.\w+)\n\n<!-- sync-sha256: ([a-f0-9]+) -->\n\n```python\n([\s\S]*?)\n```",
        source,
        re.MULTILINE,
    )
    variants = {name: (digest, example) for name, digest, example in matches}
    if key not in variants:
        raise ValueError(f"Add {key} to scripts/async-reference-examples.md")
    digest, example = variants[key]
    if digest != hashlib.sha256(code.encode()).hexdigest():
        raise ValueError(
            f"Review the changed sync example and update {key} in scripts/async-reference-examples.md"
        )
    normalized = normalize_example(f"```python\n{example}\n```")["code"]
    ast.parse(normalized)
    return normalized


def generate_class_mdx(
    info: dict[str, Any], prop_to_class: dict[str, str] | None = None
) -> str:
    """Generate MDX for a class."""
    lines = []

    # Frontmatter
    desc = (
        info["description"].split("\n")[0]
        if info["description"]
        else f"{info['name']} class"
    )
    if len(desc) > 150:
        desc = desc[:147] + "..."

    lines.append("---")
    lines.append(f"title: {escape_yaml_string(display_name_for(info['name']))}")
    lines.append(f"description: {escape_yaml_string(desc)}")
    lines.append("---")
    lines.append("")

    if any(method["examples"] for method in info["methods"]):
        lines.extend(
            [
                (
                    "Examples prefer `AsyncComposio`. Sync remains supported and is not deprecated today. "
                    "See the [Python async migration guide](/docs/migration-guide/python-async). "
                    "Pass your open client or session to partial example functions. Signatures on this page describe this specific class."
                ),
                "",
            ]
        )

    # Class-level deprecation callout (rendered as a fumadocs warning callout).
    deprecated_note = info.get("deprecated")
    if deprecated_note:
        lines.append('<Callout type="warn" title="Deprecated">')
        lines.append(deprecated_note)
        lines.append("</Callout>")
        lines.append("")

    source_link = info.get("source_link", "")

    # Properties
    property_rows = []
    if info["properties"]:
        if prop_to_class:
            for prop in info["properties"]:
                prop_name = prop["name"]
                if prop_name in prop_to_class:
                    class_name = prop_to_class[prop_name]
                    link = f"/reference/sdk-reference/python/{slug_for(class_name)}"
                    property_rows.append(
                        {
                            "name": f"[`{prop_name}`]({link})",
                            "type": f"`{class_name}`",
                            "description": prop["description"],
                        }
                    )
                elif info["name"] in ADDITIONAL_CLASSES:
                    # A class page lists its public fields too, not only the
                    # ones that link to another class page.
                    property_rows.append(
                        {
                            "name": f"`{prop_name}`",
                            "type": f"`{prop['type']}`",
                            "description": prop["description"],
                        }
                    )
        elif info["name"] in ADDITIONAL_CLASSES:
            for prop in info["properties"]:
                property_rows.append(
                    {
                        "name": f"`{prop['name']}`",
                        "type": f"`{prop['type']}`",
                        "description": prop["description"],
                    }
                )

    if property_rows:
        # A bare `|` in a union type would split the table cell.
        property_rows = [
            {
                **row,
                "type": row["type"].replace("|", "\\|"),
                "description": row["description"].replace("|", "\\|"),
            }
            for row in property_rows
        ]
        include_descriptions = any(row["description"] for row in property_rows)
        lines.append("## Properties")
        lines.append("")
        if include_descriptions:
            lines.append("| Name | Type | Description |")
            lines.append("|------|------|-------------|")
            for row in property_rows:
                lines.append(
                    f"| {row['name']} | {row['type']} | {row['description']} |"
                )
        else:
            lines.append("| Name | Type |")
            lines.append("|------|------|")
            for row in property_rows:
                lines.append(f"| {row['name']} | {row['type']} |")
        lines.append("")

    # Methods
    if info["methods"]:
        lines.append("## Methods")
        lines.append("")

        for method in info["methods"]:
            lines.append(f"### {method['name']}()")
            lines.append("")

            if method["description"]:
                lines.append(method["description"])
                lines.append("")

            # Signature
            params_str = format_method_parameters(method["parameters"])
            ret_type = method["return_type"] if method["return_type"] != "Any" else ""
            prefix = "async def" if method.get("is_async") else "def"
            sig = f"{prefix} {method['name']}({params_str})"
            if ret_type:
                sig += f" -> {ret_type}"

            lines.append("```python signature")
            lines.append(sig)
            lines.append("```")
            lines.append("")

            # Parameters
            if method["parameters"]:
                lines.append("**Parameters**")
                lines.append("")
                include_descriptions = any(
                    p["description"] for p in method["parameters"]
                )
                if include_descriptions:
                    lines.append("| Name | Type | Description |")
                    lines.append("|------|------|-------------|")
                else:
                    lines.append("| Name | Type |")
                    lines.append("|------|------|")
                for p in method["parameters"]:
                    opt = "?" if p["optional"] else ""
                    safe_type = p["type"].replace("|", "\\|")
                    parameter_row = f"| `{p['name']}{opt}` | `{safe_type}` |"
                    if include_descriptions:
                        description = p["description"].replace("|", "\\|")
                        parameter_row += f" {description} |"
                    lines.append(parameter_row)
                lines.append("")

            # Returns
            if method["return_type"] and method["return_type"] not in ("None", "Any"):
                ret_desc = method["return_description"] or ""
                lines.append("**Returns**")
                lines.append("")
                if ret_desc:
                    lines.append(f"`{method['return_type']}` — {ret_desc}")
                else:
                    lines.append(f"`{method['return_type']}`")
                lines.append("")

            # Raises
            raises = method.get("raises") or []
            if raises:
                lines.append("**Raises**")
                lines.append("")
                for entry in raises:
                    exc_desc = entry["description"]
                    if exc_desc:
                        lines.append(f"- `{entry['exception']}` — {exc_desc}")
                    else:
                        lines.append(f"- `{entry['exception']}`")
                lines.append("")

            # Examples
            if method["examples"]:
                lines.append("**Example**")
                lines.append("")
                for ex in method["examples"]:
                    meta = f" {ex['meta']}" if ex["meta"] else ""
                    async_code = async_reference_example(
                        info["name"], method["name"], ex["code"]
                    )
                    lines.extend(
                        [
                            "<Tabs groupId=\"python-mode\" items={['Async', 'Sync']} persist>",
                            '<Tab value="Async">',
                            f"```python{meta}",
                            async_code,
                            "```",
                            "</Tab>",
                            '<Tab value="Sync">',
                            f"```python{meta}",
                            ex["code"],
                            "```",
                            "</Tab>",
                            "</Tabs>",
                        ]
                    )
                lines.append("")

            lines.append("---")
            lines.append("")

    # Source link at bottom
    if source_link:
        lines.append(f"[View source]({source_link})")
        lines.append("")

    return "\n".join(lines)


def generate_index_mdx(classes: list[dict], decorators: list[dict]) -> str:
    """Generate index page."""

    # Classes table
    class_rows = []
    for c in classes:
        link = f"/reference/sdk-reference/python/{slug_for(c['name'])}"
        desc = (
            c["description"][:80] + "..."
            if len(c["description"]) > 80
            else c["description"]
        )
        class_rows.append(f"| [`{display_name_for(c['name'])}`]({link}) | {desc} |")

    # Decorators section
    dec_section = ""
    if decorators:
        dec_lines = ["## Decorators", ""]
        for d in decorators:
            dec_lines.append(f"### {d['name']}")
            dec_lines.append("")
            if d["description"]:
                dec_lines.append(d["description"])
                dec_lines.append("")
            if d["source_link"]:
                dec_lines.append(f"[View source]({d['source_link']})")
                dec_lines.append("")
            # Signature
            params = ", ".join(
                f"{p['name']}: {p['type']}" + (" = ..." if p["optional"] else "")
                for p in d["parameters"]
            )
            dec_lines.append("```python signature")
            dec_lines.append(f"@{d['name']}({params})")
            dec_lines.append("def my_modifier(...):")
            dec_lines.append("    ...")
            dec_lines.append("```")
            dec_lines.append("")
        dec_section = "\n".join(dec_lines)

    return f"""---
title: {escape_yaml_string("Python SDK Reference")}
description: {escape_yaml_string("API reference for the Composio Python SDK")}
---

# Python SDK Reference

Complete API reference for the `composio` Python package.

Prefer `AsyncComposio` for new Python applications. See the [Python async migration guide](/docs/migration-guide/python-async) for client selection and migration steps.

## Installation

<PackageInstall ecosystem="python" packages="composio" />

## Classes

| Class | Description |
|-------|-------------|
{chr(10).join(class_rows)}

## Quick Start

Both clients read your API key from the `COMPOSIO_API_KEY` environment variable. Set it before running these examples, or pass `api_key=` to the client.

<Tabs groupId="python-mode" items={{['Async', 'Sync']}} persist>
<Tab value="Async">

```python
import asyncio
from composio import AsyncComposio


async def main():
    async with AsyncComposio() as composio:
        session = await composio.create(user_id="user-123")
        tools = await session.tools()
        print(len(tools))
        result = await composio.tools.execute(
            "GITHUB_LIST_STARGAZERS",
            arguments={{"owner": "ComposioHQ", "repo": "composio"}},
            user_id="user-123",
            version="20250909_00",
        )


asyncio.run(main())
```

</Tab>
<Tab value="Sync">

```python
from composio import Composio

composio = Composio()
session = composio.create(user_id="user-123")
tools = session.tools()
print(len(tools))
result = composio.tools.execute(
    "GITHUB_LIST_STARGAZERS",
    arguments={{"owner": "ComposioHQ", "repo": "composio"}},
    user_id="user-123",
    version="20250909_00",
)
```

</Tab>
</Tabs>

{dec_section}
"""


def main():
    griffe_module = load_griffe()

    print("Starting Python SDK documentation generation...\n")
    print(f"Output: {OUTPUT_DIR}\n")

    # Clean output
    if OUTPUT_DIR.exists():
        shutil.rmtree(OUTPUT_DIR)
    OUTPUT_DIR.mkdir(parents=True)

    # Load package
    print("Loading composio package...")
    try:
        package = griffe_module.load("composio", search_paths=[str(PACKAGE_DIR)])
    except Exception as e:
        print(f"Error: {e}")
        raise SystemExit(1)

    # Find Composio class
    composio_cls = package.members["sdk"].members["Composio"]
    print("  Found Composio class")

    # Discover classes from EXPECTED_CLASSES
    classes_to_doc = {"Composio": {"cls": composio_cls, "access": None, "prop": None}}
    prop_to_class = {}  # Maps property name -> class name

    for module_name in CLASS_MODULES:
        try:
            parts = module_name.split(".")
            current = package
            for part in parts:
                current = current.members[part]

            # Find expected classes in this module
            for class_name, prop_name in EXPECTED_CLASSES.items():
                if class_name in current.members:
                    cls = current.members[class_name]
                    if isinstance(cls, griffe_module.Class):
                        classes_to_doc[class_name] = {
                            "cls": cls,
                            "access": f"composio.{prop_name}",
                            "prop": prop_name,
                        }
                        prop_to_class[prop_name] = class_name
                        print(f"  Found {class_name} (via composio.{prop_name})")
        except (KeyError, AttributeError):
            continue

    # Add standalone public-facing classes that are not surfaced via a direct
    # ``composio.<property>`` access pattern.
    for class_name, module_name in ADDITIONAL_CLASSES.items():
        try:
            parts = module_name.split(".")
            current = package
            for part in parts:
                current = current.members[part]

            if class_name in current.members:
                cls = current.members[class_name]
                if isinstance(cls, griffe_module.Class):
                    classes_to_doc[class_name] = {
                        "cls": cls,
                        "access": None,
                        "prop": None,
                    }
                    print(f"  Found {class_name}")
        except (KeyError, AttributeError):
            continue

    # The async facade imports its public resource classes. Resolve those
    # first-party aliases so documentation follows the types actually shipped.
    async_module = package.members["async_sdk"]
    async_props = {
        "AsyncTools": "tools",
        "AsyncToolkits": "toolkits",
        "AsyncToolRouter": "sessions",
        "AsyncConnectedAccounts": "connected_accounts",
        "AsyncAuthConfigs": "auth_configs",
        "AsyncTriggers": "triggers",
        "AsyncMCP": "mcp",
        "AsyncWebhooks": "webhooks",
        "AsyncLogs": "logs",
        "AsyncKeyring": "keyring",
        "AsyncExperimentalAPI": "experimental",
    }
    classes_to_doc["AsyncComposio"] = {
        "cls": async_module.members["AsyncComposio"],
        "access": None,
    }
    for name, prop in async_props.items():
        classes_to_doc[name] = {
            "cls": async_module.members[name].final_target,
            "access": f"composio.{prop}",
        }
    property_links = {
        "Composio": prop_to_class,
        "AsyncComposio": {
            **{prop: name for name, prop in async_props.items()},
            "custom_toolkits": "AsyncCustomToolkits",
        },
        "AsyncWebhooks": {
            "endpoints": "AsyncWebhookEndpoints",
            "subscriptions": "AsyncWebhookSubscriptions",
        },
        "AsyncExperimentalAPI": {
            "custom_toolkits": "AsyncCustomToolkits",
            "usage": "AsyncExperimentalUsage",
        },
        "AsyncToolRouterSession": {
            "experimental": "AsyncToolRouterSessionExperimental"
        },
        "AsyncToolRouterSessionExperimental": {
            "files": "AsyncToolRouterSessionFilesMount"
        },
    }

    # Generate docs for each class
    documented_classes = []

    for class_name, config in classes_to_doc.items():
        cls = config["cls"]
        print(f"  Processing {class_name}...")

        info = extract_class_info(cls, class_name, {"access": config["access"]})  # ty: ignore[invalid-argument-type]

        mdx = generate_class_mdx(info, property_links.get(class_name))

        file_path = OUTPUT_DIR / f"{slug_for(class_name)}.mdx"
        file_path.write_text(mdx)

        documented_classes.append(
            {
                "name": class_name,
                "description": info["description"] or f"{class_name} class",
            }
        )

    # Process decorators
    decorators = []
    for dec_name, dec_module in DECORATORS_TO_DOCUMENT:
        module_path = dec_module.split(".")
        current = package

        for part in module_path[1:]:
            if part in current.members:
                current = current.members[part]

        if dec_name in current.members:
            func = current.members[dec_name]
            if isinstance(func, griffe_module.Function):
                print(f"  Processing decorator {dec_name}...")
                doc = parse_docstring(func.docstring.value if func.docstring else None)

                params = []
                for p in func.parameters:
                    if p.name in ("self", "cls"):
                        continue
                    params.append(
                        {
                            "name": p.name,
                            "type": format_type(p.annotation, max_length=None),
                            "optional": p.default is not None,
                            "description": doc["params"].get(p.name, ""),
                        }
                    )

                decorators.append(
                    {
                        "name": dec_name,
                        "source_link": get_source_link(func),
                        "description": doc["description"],
                        "parameters": params,
                    }
                )

    # Generate index
    index_content = generate_index_mdx(documented_classes, decorators)
    (OUTPUT_DIR / "index.mdx").write_text(index_content)

    # Generate meta.json
    meta = {
        "title": "Python SDK",
        "pages": [slug_for(c["name"]) for c in documented_classes],
    }
    (OUTPUT_DIR / "meta.json").write_text(json.dumps(meta, indent=2))

    print(f"\nDone! Generated {len(documented_classes)} class docs + index")
    print(f"  Classes: {', '.join(c['name'] for c in documented_classes)}")
    print(f"  Decorators: {', '.join(d['name'] for d in decorators)}")  # ty: ignore[no-matching-overload]


if __name__ == "__main__":
    main()
