"""Bounded matchers for schema patterns; unsupported assertions fail closed."""

from __future__ import annotations

import functools
import re
import typing as t

from pydantic_core import SchemaError, SchemaValidator, core_schema

from composio.exceptions import InvalidSchemaError
from composio.utils.schema_contract_constants import (
    FALLBACK_MAX_INPUT_LENGTH,
    MAX_PATTERN_LENGTH,
)
from composio.utils.schema_pattern_translation import (
    UnsupportedPattern,
    UnsupportedProperty,
    translate,
)


# Schema-supplied regular expressions.
#
# Tool schemas are third-party input, and so are the strings matched against
# their patterns: LLM tool arguments, including object keys. Python's `re`
# backtracks, so a schema pattern such as `^(a+)+$` can freeze a worker on a
# short argument. Every schema regex is evaluated through one of two helpers:
#
# - `_linear_pattern_matcher`: pydantic-core's Rust regex engine, which runs in
#   time linear in the input. `patternProperties` keys use only this, because a
#   key pattern decides routing and cannot be dropped.
# - `_string_pattern_matcher`: the same engine, plus a guarded Python `re`
#   fallback for look-around. The fallback runs only when `_fallback_pattern_is_safe`
#   proves the pattern cannot backtrack catastrophically, and only on input of
#   at most `FALLBACK_MAX_INPUT_LENGTH` characters, with that bound
#   explicitly declared by maxLength. Unsupported assertions fail at construction.
#
# A pattern longer than `MAX_PATTERN_LENGTH` fails before either engine runs.
_PATTERN_CACHE_SIZE = 1024


def _pattern_too_long(pattern: t.Any) -> bool:
    # Non-string keys only reach here from Python callers; the compilers below
    # reject them with their own message.
    return isinstance(pattern, str) and len(pattern) > MAX_PATTERN_LENGTH


@functools.lru_cache(maxsize=_PATTERN_CACHE_SIZE)
def _linear_pattern_matcher(pattern: str) -> t.Optional[t.Callable[[str], bool]]:
    """Unanchored (search) matcher on pydantic's linear-time Rust regex, or
    None when that engine cannot compile `pattern`."""
    try:
        rust = translate(pattern)
        adapter = SchemaValidator(
            core_schema.str_schema(
                pattern=rust.source,
                strict=True,
                min_length=rust.minimum,
                max_length=rust.maximum,
            )
        )
    except (ValueError, TypeError):
        return None
    except SchemaError:
        run = rust.run
        if run is None:
            return None
        # The class alone can fit when its counted program is too large.
        try:
            atom = SchemaValidator(
                core_schema.str_schema(pattern=run.atom)
            ).isinstance_python
        except SchemaError:
            return None

        def has_run(value: str) -> bool:
            if run.start:
                value = value[: run.minimum]
            elif run.end:
                value = value[-run.minimum :]
            count = 0
            for char in value:
                count = count + 1 if atom(char) else 0
                if count >= run.minimum:
                    return True
            return False

        return has_run

    return _word_boundaries(pattern, adapter.isinstance_python)


def _word_boundaries(
    pattern: str, matches: t.Callable[[str], bool]
) -> t.Callable[[str], bool]:
    # Both engines use ASCII assertions. Only these two non-ASCII characters
    # fold to ASCII word characters in Unicode mode.
    if pattern.startswith(("(?i)", "(?is)", "(?si)")) and re.search(r"\\[bB]", pattern):
        return lambda value: matches(value.replace("K", "k").replace("ſ", "s"))
    return matches


def _fallback_pattern_is_safe(pattern: str) -> bool:
    """Count authored choices before re can optimize away alternations."""
    try:
        return translate(pattern).safe
    except UnsupportedPattern:
        return False


def _string_pattern_matcher(
    pattern: str, max_length: t.Any = None
) -> t.Callable[[str], bool]:
    """Compile a pattern or reject an assertion that cannot be enforced safely."""
    return _cached_string_pattern_matcher(pattern, _fallback_input_bound(max_length))


def _fallback_input_bound(max_length: t.Any) -> t.Optional[int]:
    # Normalized before the cache key is hashed, so a malformed keyword such as
    # a list reaches the typed rejection instead of raising TypeError.
    if (
        not isinstance(max_length, (int, float))
        or isinstance(max_length, bool)
        or not 0 <= max_length <= FALLBACK_MAX_INPUT_LENGTH
        or (isinstance(max_length, float) and not max_length.is_integer())
    ):
        return None
    return int(max_length)


@functools.lru_cache(maxsize=_PATTERN_CACHE_SIZE)
def _cached_string_pattern_matcher(
    pattern: str, max_length: t.Optional[int]
) -> t.Callable[[str], bool]:
    if _pattern_too_long(pattern):
        raise InvalidSchemaError(
            f"Unsupported JSON Schema pattern: pattern exceeds {MAX_PATTERN_LENGTH} characters"
        )
    linear = _linear_pattern_matcher(pattern)
    if linear is not None:
        return linear

    if not _fallback_pattern_is_safe(pattern):
        raise InvalidSchemaError(
            f"Unsupported JSON Schema pattern {pattern!r}: no bounded matcher is available"
        )

    if max_length is None:
        raise InvalidSchemaError(
            f"Unsupported JSON Schema pattern {pattern!r}: fallback requires explicit maxLength <= {FALLBACK_MAX_INPUT_LENGTH}"
        )

    try:
        compiled = re.compile(translate(pattern, fallback=True).source)
    except (SchemaError, ValueError, re.error, OverflowError, RecursionError) as exc:
        raise InvalidSchemaError(
            f"Unsupported JSON Schema pattern {pattern!r}"
        ) from exc

    matches = _word_boundaries(
        pattern, lambda value: compiled.search(value) is not None
    )

    def match_with_re(value: str) -> bool:
        if len(value) > FALLBACK_MAX_INPUT_LENGTH:
            raise ValueError(
                f"JSON Schema pattern input exceeds bounded matcher limit ({FALLBACK_MAX_INPUT_LENGTH})"
            )
        return matches(value)

    return match_with_re


def _compile_pattern_property(pattern: str) -> t.Callable[[str], bool]:
    """Compile a `patternProperties` key on the linear-time engine only.

    A key pattern decides which subschema validates a value, so it cannot be
    dropped the way an unenforceable `pattern` constraint is. Patterns that
    engine rejects (look-around, backreferences) fail conversion instead of
    running on Python's backtracking `re` against attacker-chosen keys.
    """
    if _pattern_too_long(pattern):
        raise ValueError(
            "Unsupported patternProperties regular expression: "
            f"pattern exceeds {MAX_PATTERN_LENGTH} characters"
        )
    matcher = _linear_pattern_matcher(pattern)
    if matcher is not None:
        return matcher
    try:
        translate(pattern)
    except UnsupportedProperty as exc:
        raise ValueError(_unsupported_pattern_property_message(pattern)) from exc
    except (UnsupportedPattern, TypeError) as exc:
        raise ValueError(
            f"Invalid patternProperties regular expression: {pattern!r}"
        ) from exc
    raise ValueError(_unsupported_pattern_property_message(pattern))


def _unsupported_pattern_property_message(pattern: t.Any) -> str:
    return (
        f"Unsupported patternProperties regular expression: {pattern!r}; "
        "only patterns the linear-time regex engine accepts are supported "
        "(look-around and backreferences can backtrack catastrophically)"
    )


def assert_schema_patterns(schema: dict) -> None:
    """Preflight patterns before either provider emission or native conversion."""
    if "pattern" in schema:
        if not isinstance(schema["pattern"], str):
            raise InvalidSchemaError("JSON Schema pattern must be a string")
        _string_pattern_matcher(schema["pattern"], schema.get("maxLength"))
    patterns = schema.get("patternProperties")
    if isinstance(patterns, dict):
        for pattern in patterns:
            _compile_pattern_property(pattern)
