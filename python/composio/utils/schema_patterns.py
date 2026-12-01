"""Bounded matchers for schema patterns; unsupported assertions fail closed."""

from __future__ import annotations

import functools
import importlib
import re
import typing as t

from pydantic import Field, TypeAdapter, ValidationError

from composio.exceptions import InvalidSchemaError
from composio.utils.schema_contract_constants import (
    FALLBACK_MAX_INPUT_LENGTH,
    LARGE_QUANTIFIER_SPAN,
    MAX_FALLBACK_CHOICES,
    MAX_FALLBACK_DEGREE,
    MAX_FALLBACK_REPEAT_COUNT,
    MAX_PATTERN_LENGTH,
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
#   fallback for the ECMA constructs the Rust engine rejects (look-around,
#   backreferences). The fallback runs only when `_fallback_pattern_is_safe`
#   proves the pattern cannot backtrack catastrophically, and only on input of
#   at most `FALLBACK_MAX_INPUT_LENGTH` characters, with that bound
#   explicitly declared by maxLength. Unsupported assertions fail at construction.
#
# A pattern longer than `MAX_PATTERN_LENGTH` fails before either engine runs.
# The budgets below come from the shared contract (section 8), so the static
# check matches the TypeScript SDK's fallback check:
#
# - FALLBACK_MAX_INPUT_LENGTH: the authored maxLength must bound the quadratic
#   scan over start positions that unanchored fallback search performs.
# - LARGE_QUANTIFIER_SPAN: a quantifier is "large" when it is unbounded or
#   spans more than this many repetitions (`m - n` in `{n,m}`).
# - MAX_FALLBACK_DEGREE: one implicit factor for unanchored search, plus the
#   large quantifiers outside look-around, plus the most in one look-around.
# - MAX_FALLBACK_CHOICES: the product of small quantifier spans and
#   alternation widths.
# - MAX_FALLBACK_REPEAT_COUNT: absolute explicit repeat bounds, which also
#   limit zero-width assertion work.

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
        adapter = TypeAdapter(t.Annotated[str, Field(pattern=pattern)])
    except Exception:  # noqa: BLE001 - pydantic raises SchemaError subclasses
        return None

    def match_with_pydantic(value: str) -> bool:
        try:
            adapter.validate_python(value, strict=True)
        except ValidationError:
            return False
        return True

    return match_with_pydantic


def _pattern_supported_by_pydantic(pattern: str) -> bool:
    return _linear_pattern_matcher(pattern) is not None


def _load_regex_parser() -> t.Tuple[t.Any, t.Any]:
    return (
        importlib.import_module("re._parser"),
        importlib.import_module("re._constants"),
    )


_REGEX_PARSER, _REGEX_CONSTANTS = _load_regex_parser()
_REGEX_REPEATS = frozenset(
    op
    for op in (
        _REGEX_CONSTANTS.MAX_REPEAT,
        _REGEX_CONSTANTS.MIN_REPEAT,
        getattr(_REGEX_CONSTANTS, "POSSESSIVE_REPEAT", None),
    )
    if op is not None
)
_REGEX_LOOKAROUNDS = frozenset({_REGEX_CONSTANTS.ASSERT, _REGEX_CONSTANTS.ASSERT_NOT})
_REGEX_ATOMS = frozenset(
    {
        _REGEX_CONSTANTS.ANY,
        _REGEX_CONSTANTS.AT,
        _REGEX_CONSTANTS.CATEGORY,
        _REGEX_CONSTANTS.IN,
        _REGEX_CONSTANTS.LITERAL,
        _REGEX_CONSTANTS.NOT_LITERAL,
    }
)


class _BacktrackingRisk(Exception):
    """The pattern may backtrack catastrophically under Python `re`."""


class _FallbackPatternCheck:
    """Conservative static check over a `re` parse tree.

    False positives reject unsupported assertions at construction; every
    construct that is not clearly bounded counts as a risk.
    """

    def __init__(self) -> None:
        self.max_large_in_lookaround = 0
        self.choices = 1

    def multiply_choices(self, factor: int) -> None:
        self.choices *= factor
        if self.choices > MAX_FALLBACK_CHOICES:
            raise _BacktrackingRisk("too many backtracking choices")

    def visit(
        self,
        subpattern: t.Any,
        *,
        in_repeat: bool,
        in_lookaround: bool,
    ) -> int:
        """Return the large quantifiers in `subpattern` outside look-around."""
        large = 0
        for op, av in subpattern.data:
            if op in _REGEX_REPEATS:
                if in_repeat:
                    raise _BacktrackingRisk("quantified group contains a quantifier")
                low, high, body = av
                if low > MAX_FALLBACK_REPEAT_COUNT or (
                    high != _REGEX_CONSTANTS.MAXREPEAT
                    and high > MAX_FALLBACK_REPEAT_COUNT
                ):
                    raise _BacktrackingRisk("repeat count exceeds the work budget")
                if high == _REGEX_CONSTANTS.MAXREPEAT or (
                    high - low > LARGE_QUANTIFIER_SPAN
                ):
                    large += 1
                elif high > low:
                    self.multiply_choices(high - low + 1)
                large += self.visit(body, in_repeat=True, in_lookaround=in_lookaround)
            elif op == _REGEX_CONSTANTS.BRANCH:
                if in_repeat:
                    raise _BacktrackingRisk("quantified group contains alternation")
                _, alternatives = av
                self.multiply_choices(len(alternatives))
                for alternative in alternatives:
                    large += self.visit(
                        alternative,
                        in_repeat=in_repeat,
                        in_lookaround=in_lookaround,
                    )
            elif op in _REGEX_LOOKAROUNDS:
                if in_lookaround:
                    raise _BacktrackingRisk("nested look-around")
                _, body = av
                self.max_large_in_lookaround = max(
                    self.max_large_in_lookaround,
                    self.visit(body, in_repeat=in_repeat, in_lookaround=True),
                )
            elif op == _REGEX_CONSTANTS.SUBPATTERN:
                large += self.visit(
                    av[-1], in_repeat=in_repeat, in_lookaround=in_lookaround
                )
            elif op not in _REGEX_ATOMS:
                # Backreferences (GROUPREF, GROUPREF_EXISTS) and anything this
                # check does not model.
                raise _BacktrackingRisk(f"unsupported regex construct {op}")
        return large


def _fallback_pattern_is_safe(pattern: str) -> bool:
    """Whether Python `re` cannot backtrack catastrophically on `pattern`.

    Rejects backreferences, quantified groups (look-around included) that
    contain a quantifier or alternation, excessive explicit repeat bounds,
    nested look-around, more than
    `MAX_FALLBACK_DEGREE` nested polynomial factors, and more than
    `MAX_FALLBACK_CHOICES` combined small-quantifier and alternation choices.

    :raises re.error: `pattern` is not a valid Python regular expression.
    """
    parsed = _REGEX_PARSER.parse(pattern)
    check = _FallbackPatternCheck()
    try:
        large_outside = check.visit(parsed, in_repeat=False, in_lookaround=False)
    except _BacktrackingRisk:
        return False
    anchored = (
        bool(parsed.data)
        and parsed.data[0]
        == (
            _REGEX_CONSTANTS.AT,
            _REGEX_CONSTANTS.AT_BEGINNING,
        )
        and not parsed.state.flags & re.MULTILINE
    )
    degree = (0 if anchored else 1) + large_outside + check.max_large_in_lookaround
    return degree <= MAX_FALLBACK_DEGREE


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

    try:
        safe = _fallback_pattern_is_safe(pattern)
        compiled = re.compile(pattern)
    except (re.error, OverflowError, RecursionError) as exc:
        raise InvalidSchemaError(f"Invalid JSON Schema pattern {pattern!r}") from exc
    if not safe:
        raise InvalidSchemaError(
            f"Unsupported JSON Schema pattern {pattern!r}: no bounded matcher is available"
        )

    if max_length is None:
        raise InvalidSchemaError(
            f"Unsupported JSON Schema pattern {pattern!r}: fallback requires explicit maxLength <= {FALLBACK_MAX_INPUT_LENGTH}"
        )

    def match_with_re(value: str) -> bool:
        if len(value) > FALLBACK_MAX_INPUT_LENGTH:
            raise ValueError(
                f"JSON Schema pattern input exceeds bounded matcher limit ({FALLBACK_MAX_INPUT_LENGTH})"
            )
        return compiled.search(value) is not None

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
        re.compile(pattern)
    except (re.error, OverflowError, RecursionError, TypeError) as exc:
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
