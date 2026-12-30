"""Require every public SDK method to be a ``def``.

A public method bound in ``__init__`` (``self.get = self._client.x.retrieve``,
``self.enable = functools.partial(...)``) or declared as a ``Callable`` class
attribute has no signature or docstring of its own. The SDK reference generator
reads it as a plain attribute and drops it, and IDEs and type checkers see the
generated client's signature instead of ours. Write a ``def`` that delegates.

A line that must stay an attribute (a per-instance callable on a response
model, say) opts out with ``# public-method-check: ignore -- <reason>``.

Usage: python scripts/check_public_methods.py [PATH ...]  (defaults to composio/)
"""

from __future__ import annotations

import ast
import sys
from pathlib import Path

DEFAULT_ROOT = Path(__file__).resolve().parent.parent / "composio"
# The generated HTTP client is not SDK surface written in this repository.
EXCLUDED_PARTS = {"client"}
IGNORE_PRAGMA = "public-method-check: ignore"


def _is_public(name: str) -> bool:
    return not name.startswith("_")


def _attribute_chain(node: ast.expr) -> list[str]:
    parts: list[str] = []
    while isinstance(node, ast.Attribute):
        parts.append(node.attr)
        node = node.value
    if isinstance(node, ast.Name):
        parts.append(node.id)
    return parts[::-1]


def _binds_callable(value: ast.expr) -> str | None:
    """Describe why ``value`` looks like a method being bound, or return None."""
    if isinstance(value, ast.Lambda):
        return "a lambda"
    if isinstance(value, ast.Call):
        func = _attribute_chain(value.func)
        if func and func[-1] == "partial":
            return "functools.partial(...)"
    chain = _attribute_chain(value)
    # self._client.<resource>.<method>: a generated-client method, not a value
    # such as self._client.base_url.
    if chain[:2] == ["self", "_client"] and len(chain) >= 4:
        return ".".join(chain)
    return None


def _mentions_callable(annotation: ast.expr) -> bool:
    for node in ast.walk(annotation):
        if (isinstance(node, ast.Name) and node.id == "Callable") or (
            isinstance(node, ast.Attribute) and node.attr == "Callable"
        ):
            return True
        # A quoted annotation such as "t.Callable[[str], Foo]".
        if isinstance(node, ast.Constant) and isinstance(node.value, str):
            try:
                quoted = ast.parse(node.value, mode="eval").body
            except SyntaxError:
                continue
            if _mentions_callable(quoted):
                return True
    return False


def check_source(source: str, filename: str) -> list[str]:
    errors: list[str] = []
    lines = source.splitlines()
    tree = ast.parse(source, filename=filename)

    def ignored(node: ast.stmt) -> bool:
        # The pragma sits on the statement's line or the comment line above it.
        start = max(node.lineno - 2, 0)
        return any(IGNORE_PRAGMA in line for line in lines[start : node.lineno])

    for cls in ast.walk(tree):
        if not isinstance(cls, ast.ClassDef) or not _is_public(cls.name):
            continue
        for stmt in cls.body:
            if (
                isinstance(stmt, ast.AnnAssign)
                and isinstance(stmt.target, ast.Name)
                and _is_public(stmt.target.id)
                and _mentions_callable(stmt.annotation)
                and not ignored(stmt)
            ):
                errors.append(
                    f"{filename}:{stmt.lineno}: {cls.name}.{stmt.target.id} is "
                    "declared as a Callable attribute; define it with def"
                )
            if not isinstance(stmt, (ast.FunctionDef, ast.AsyncFunctionDef)):
                continue
            for node in ast.walk(stmt):
                if not isinstance(node, (ast.Assign, ast.AnnAssign)) or ignored(node):
                    continue
                if isinstance(node, ast.Assign):
                    targets, value = node.targets, node.value
                else:
                    targets, value = [node.target], node.value
                reason = None if value is None else _binds_callable(value)
                if (
                    reason is None
                    and isinstance(node, ast.AnnAssign)
                    and _mentions_callable(node.annotation)
                ):
                    reason = "a Callable-annotated attribute"
                if reason is None:
                    continue
                for target in targets:
                    chain = _attribute_chain(target)
                    if len(chain) == 2 and chain[0] == "self" and _is_public(chain[1]):
                        errors.append(
                            f"{filename}:{node.lineno}: {cls.name}.{chain[1]} is "
                            f"bound to {reason}; define it with def"
                        )
    return errors


def _python_files(paths: list[Path]) -> list[Path]:
    files: list[Path] = []
    for path in paths:
        candidates = [path] if path.is_file() else sorted(path.rglob("*.py"))
        root = path if path.is_dir() else path.parent
        for file in candidates:
            if EXCLUDED_PARTS.intersection(file.relative_to(root).parts[:-1]):
                continue
            files.append(file)
    return files


def main(argv: list[str]) -> int:
    paths = [Path(arg) for arg in argv] or [DEFAULT_ROOT]
    errors = [
        error
        for file in _python_files(paths)
        for error in check_source(file.read_text(encoding="utf-8"), str(file))
    ]
    for error in errors:
        print(error, file=sys.stderr)
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
