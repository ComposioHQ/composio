"""The ECMA-262 pattern contract shared with the TypeScript SDK."""

import json
from pathlib import Path

import pytest
from composio.exceptions import InvalidSchemaError
from composio.utils.schema_patterns import (
    _compile_pattern_property,
    _string_pattern_matcher,
)

_CASES = json.loads(
    (
        Path(__file__).parents[2] / "test/fixtures/json-schema/pattern-cases.json"
    ).read_text()
)


@pytest.mark.unit
@pytest.mark.schema
@pytest.mark.parametrize("case", _CASES, ids=lambda row: row["id"])
def test_pattern_contract(case: dict) -> None:
    pattern = case["pattern"]
    if case.get("unsupported"):
        with pytest.raises(InvalidSchemaError):
            _string_pattern_matcher(pattern, 1000)
        with pytest.raises(ValueError):
            _compile_pattern_property(pattern)
        return
    matchers = [_string_pattern_matcher(pattern, 1000)]
    if "(?=" in pattern:
        with pytest.raises(ValueError):
            _compile_pattern_property(pattern)
    else:
        matchers.append(_compile_pattern_property(pattern))
    for matches in matchers:
        for value in case["accepted"]:
            assert matches(value), repr(value)
        for value in case["rejected"]:
            assert not matches(value), repr(value)


@pytest.mark.unit
@pytest.mark.schema
@pytest.mark.parametrize(
    "pattern",
    [
        "a\\",
        "[",
        ")",
        "(?<1>a)",
        "(?<a>a)(?<a>b)",
        r"(?<a>.)\k<a>",
        "a{2,1}",
        "a{1025}",
        "(?=x)a{65}",
    ],
)
def test_nonportable_syntax(pattern: str) -> None:
    with pytest.raises(InvalidSchemaError):
        _string_pattern_matcher(pattern, 1000)


@pytest.mark.unit
@pytest.mark.schema
@pytest.mark.parametrize(
    ("pattern", "value"),
    [
        (r"^\P{Cs}$", "x"),
        (r"^\p{gc=LC}$", "É"),
        (r"^\p{Cn}$", "\u0378"),
        (r"^\c$", "\\c"),
        (r"^\u{fffffff}$", "u{fffffff}"),
        (r"(?i)^(?=a)aİ\x69+?$", "AİI"),
        (r"^\k$", "k"),
    ],
)
def test_pattern_escape_boundaries(pattern: str, value: str) -> None:
    assert _string_pattern_matcher(pattern, 1000)(value)


@pytest.mark.unit
@pytest.mark.schema
def test_pattern_limits() -> None:
    from composio.utils.schema_patterns import assert_schema_patterns

    with pytest.raises(InvalidSchemaError, match="must be a string"):
        assert_schema_patterns({"pattern": None})
    with pytest.raises(InvalidSchemaError, match="exceeds"):
        _string_pattern_matcher("x" * 1025)
    with pytest.raises(ValueError, match="exceeds"):
        _compile_pattern_property("x" * 1025)


@pytest.mark.unit
@pytest.mark.schema
def test_repeated_unicode_class_is_linear_and_counts_scalars() -> None:
    for pattern in (r"^\p{L}{300}$", r"(?i)^[\p{L}]{300,301}$"):
        matches = _compile_pattern_property(pattern)
        assert matches("𐐀" * 300)
        assert not matches("𐐀" * 299)
        assert not matches("𐐀" * 302)
        assert not matches("x" * 299 + "3")


@pytest.mark.unit
@pytest.mark.schema
def test_large_minimum_run_stays_linear() -> None:
    for pattern in [r"\p{L}{300}", r"^\p{L}{300}", r"\p{L}{300}$"]:
        match = _compile_pattern_property(pattern)
        assert match("É" * 300)
        assert not match("É" * 200 + "3" + "a" * 100)
        assert match("1" + "a" * 300) == (not pattern.startswith("^"))
        assert match("a" * 300 + "1") == (not pattern.endswith("$"))
    with pytest.raises(ValueError):
        _compile_pattern_property("[z-a]{2}")
