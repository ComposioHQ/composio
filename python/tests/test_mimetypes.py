"""Tests for the mimetypes utility module."""

import json
from pathlib import Path

import pytest

from composio.utils._mime_tables import (
    DEFAULT_MIME_TYPE,
    EXTENSION_BY_MIME_TYPE,
    MIME_TYPE_BY_EXTENSION,
)
from composio.utils.mimetypes import get_extension_from_mime_type, guess

# The TypeScript SDK's test/utils/mime.test.ts reads the same files.
FIXTURES = Path(__file__).resolve().parents[2] / "test/fixtures/mime"
CONTRACT = json.loads((FIXTURES / "contract.json").read_text())
CASES = json.loads((FIXTURES / "cases.json").read_text())


def test_generated_tables_match_the_shared_contract() -> None:
    """Rerun test/fixtures/mime/generate-mime-tables.mjs after editing contract.json."""
    assert {
        "defaultMimeType": DEFAULT_MIME_TYPE,
        "extensionByMimeType": EXTENSION_BY_MIME_TYPE,
        "mimeTypeByExtension": MIME_TYPE_BY_EXTENSION,
    } == CONTRACT


@pytest.mark.parametrize(
    ("mime_type", "extension"),
    [(case["mimeType"], case["extension"]) for case in CASES["extensionFromMimeType"]],
)
def test_get_extension_from_mime_type(mime_type: str, extension: str) -> None:
    assert get_extension_from_mime_type(mime_type) == extension


@pytest.mark.parametrize(
    ("file_name", "mime_type"),
    [(case["fileName"], case["mimeType"]) for case in CASES["mimeTypeFromFileName"]],
)
def test_guess(file_name: str, mime_type: str) -> None:
    assert guess(file_name) == mime_type


def test_guess_accepts_path_objects() -> None:
    assert guess(Path("dir/sub/a.png")) == "image/png"
