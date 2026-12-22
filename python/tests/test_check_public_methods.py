"""Tests for scripts/check_public_methods.py."""

from __future__ import annotations

import importlib.util
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "check_public_methods.py"
spec = importlib.util.spec_from_file_location("_check_public_methods", SCRIPT)
assert spec is not None and spec.loader is not None
checker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(checker)

BOUND_METHODS = '''
import functools
import typing as t

class Resource:
    enable: t.Callable
    """Enable a thing."""

    def __init__(self, client):
        self._client = client
        self.get = self._client.things.retrieve
        self.disable = functools.partial(self._client.things.update, enabled=False)
        self.label = lambda thing: thing.name
        self.find: t.Callable = self._client.things.search
        self.count: "t.Callable[[], int]"

class Quoted:
    get: "t.Callable[[str], dict]"
'''

ALLOWED = """
import typing as t

class Resource:
    # public-method-check: ignore -- assigned per response
    generate: t.Callable[[str], str]

    def __init__(self, client):
        self._client = client
        self.base_url = self._client.base_url
        self.timeout: float = 30.0
        self.name: "str" = "things"
        self._retrieve = self._client.things.retrieve

    def get(self, nanoid: str):
        return self._client.things.retrieve(nanoid)

class _Internal:
    def __init__(self, client):
        self.get = client.things.retrieve
"""


def test_flags_public_methods_that_are_not_defs():
    errors = checker.check_source(BOUND_METHODS, "resource.py")

    assert [error.split(": ")[1].split(" ")[0] for error in errors] == [
        "Resource.enable",
        "Resource.get",
        "Resource.disable",
        "Resource.label",
        "Resource.find",
        "Resource.count",
        "Quoted.get",
    ]


def test_allows_values_private_members_and_ignored_lines():
    assert checker.check_source(ALLOWED, "resource.py") == []


def test_sdk_source_defines_every_public_method_with_def():
    assert checker.main([]) == 0
