"""`format: uri` follows RFC 3986 and agrees with the TypeScript converter."""

import json

import pytest
from composio.utils.schema_converter import json_schema_to_pydantic_type
from composio.utils.schema_formats import (
    ASSERTED_STRING_FORMATS,
    matches_json_schema_format,
)
from pydantic import TypeAdapter, ValidationError

from tests.fixtures.json_schema_conversion_corpus import CORPUS_DIRECTORY

VALID_URIS = [
    "http://example.com",
    "https://example.com/a?b=c#d",
    "HTTP://EXAMPLE.COM",
    "http://[::1]:80/p?q#f",
    "urn:isbn:0451450523",
    "mailto:user@example.com",
    "a:b",
]
INVALID_URIS = [
    "",
    "relative/path",
    "//example.com",
    "1http://example.com",
    " http://example.com",
    "http://exa mple.com",
    "http://example.com/%ZZ",
    "http://[bad",
    "http://example.com#a#b",
    "http://example.com/\\path",
    "http://example.com/{a}",
    "http://example.com|x",
    "http://ex\u00e9mple.com",
]


@pytest.mark.unit
@pytest.mark.schema
@pytest.mark.parametrize("value", VALID_URIS)
def test_uri_format_accepts_rfc3986_uris(value: str) -> None:
    assert matches_json_schema_format("uri", value)
    adapter = TypeAdapter(
        json_schema_to_pydantic_type({"type": "string", "format": "uri"})
    )
    assert adapter.validate_python(value) == value


@pytest.mark.unit
@pytest.mark.schema
@pytest.mark.parametrize("value", INVALID_URIS)
def test_uri_format_rejects_non_uris(value: str) -> None:
    assert not matches_json_schema_format("uri", value)
    adapter = TypeAdapter(
        json_schema_to_pydantic_type({"type": "string", "format": "uri"})
    )
    with pytest.raises(ValidationError):
        adapter.validate_python(value)


_FORMAT_CASES = json.loads((CORPUS_DIRECTORY / "format-cases.json").read_text())


def test_shared_cases_cover_exactly_the_asserted_formats() -> None:
    assert set(_FORMAT_CASES["formats"]) == ASSERTED_STRING_FORMATS


@pytest.mark.parametrize(
    "keyword, name, cases",
    [
        *(("format", *item) for item in _FORMAT_CASES["formats"].items()),
        *(("contentEncoding", *item) for item in _FORMAT_CASES["encodings"].items()),
    ],
)
def test_formats_match_the_shared_cases(keyword: str, name: str, cases: dict) -> None:
    adapter = TypeAdapter(json_schema_to_pydantic_type({keyword: name}))

    def accepts(value: str) -> bool:
        try:
            adapter.validate_python(value)
        except ValidationError:
            return False
        return True

    assert [value for value in cases["accepted"] if not accepts(value)] == []
    assert [value for value in cases["rejected"] if accepts(value)] == []


@pytest.mark.parametrize("name", _FORMAT_CASES["annotations"])
def test_unlisted_formats_assert_nothing(name: str) -> None:
    adapter = TypeAdapter(json_schema_to_pydantic_type({"format": name}))

    assert adapter.validate_python("\u0000 {[") == "\u0000 {["
