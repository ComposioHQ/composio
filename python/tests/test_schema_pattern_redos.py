"""Schema-supplied regexes must not stall validation (SEC-1178).

Tool schemas are third-party input, and the strings matched against their
patterns (tool arguments, object keys) are attacker-influenced. Every pattern
runs on pydantic's linear-time Rust regex, or on Python `re` only when a static
check proves it cannot backtrack catastrophically.

None of these tests may compare a catastrophic input against the stock
`jsonschema` oracle: that oracle runs Python `re` and would hang.
"""

import time
import typing as t

import pytest
from composio.exceptions import InvalidSchemaError
from composio.utils import schema_converter
from composio.utils.schema_converter import json_schema_to_pydantic_type
from composio.utils.shared import json_schema_to_model
from jsonschema import Draft201909Validator, Draft202012Validator
from pydantic import TypeAdapter, ValidationError

# Look-around forces the `re` fallback; the nested quantifier is exponential.
LOOKAROUND_CATASTROPHIC = "^(?=a)(a+)+$"
# The Rust engine compiles this, so it must be enforced in linear time.
RUST_CATASTROPHIC = "^(a+)+$"
EVIL = "a" * 40 + "!"
TIME_LIMIT = 1.0


class _Timer:
    def __enter__(self) -> "_Timer":
        self.started = time.perf_counter()
        return self

    def __exit__(self, *_: t.Any) -> None:
        self.elapsed = time.perf_counter() - self.started


def _adapter(schema: t.Dict[str, t.Any]) -> TypeAdapter:
    return TypeAdapter(json_schema_to_pydantic_type(schema))


@pytest.mark.unit
@pytest.mark.schema
@pytest.mark.parametrize("entry_point", ["model", "type"])
def test_rust_supported_pattern_property_routes_keys_in_linear_time(
    entry_point: str,
) -> None:
    schema = {
        "type": "object",
        "title": "Routed",
        "patternProperties": {RUST_CATASTROPHIC: {"type": "integer"}},
        "additionalProperties": {"type": "string"},
    }
    validate: t.Callable[[t.Any], t.Any]
    if entry_point == "model":
        model = json_schema_to_model(schema)
        validate = model.model_validate
    else:
        validate = _adapter(schema).validate_python

    with _Timer() as timer:
        validate({"aaa": 1, EVIL: "routed to additionalProperties"})
        with pytest.raises(ValidationError):
            validate({"aaa": "matching key must be an integer"})
        with pytest.raises(ValidationError):
            validate({EVIL: 1})
    assert timer.elapsed < TIME_LIMIT


@pytest.mark.unit
@pytest.mark.schema
def test_lookaround_catastrophic_pattern_is_rejected_before_matching() -> None:
    schema = {
        "type": "object",
        "properties": {"value": {"type": "string", "pattern": LOOKAROUND_CATASTROPHIC}},
    }
    with _Timer() as timer:
        with pytest.raises(InvalidSchemaError, match="Unsupported JSON Schema pattern"):
            json_schema_to_model(schema)
    assert timer.elapsed < TIME_LIMIT


@pytest.mark.unit
@pytest.mark.schema
def test_forced_fallback_polynomial_pattern_is_rejected_before_matching() -> None:
    pattern = "(?=a).*.*.*.*.*!"
    with _Timer() as timer:
        with pytest.raises(InvalidSchemaError, match="Unsupported JSON Schema pattern"):
            _adapter({"type": "string", "pattern": pattern, "maxLength": 1000})
    assert timer.elapsed < TIME_LIMIT


@pytest.mark.unit
@pytest.mark.schema
@pytest.mark.parametrize(
    "pattern",
    [
        "^(?=a){1000000000}a$",
        "^z|(?=a)" + "(?:a|aa)" * 5 + "a*a*b$",
    ],
)
def test_fixed_repeats_and_unanchored_alternatives_are_rejected(
    pattern: str,
) -> None:
    # Assert rejection before matching, so a regression cannot execute the attack.
    assert not schema_converter._fallback_pattern_is_safe(pattern)
    with pytest.raises(InvalidSchemaError, match="Unsupported JSON Schema pattern"):
        _adapter({"type": "string", "pattern": pattern, "maxLength": 1000})


@pytest.mark.unit
@pytest.mark.schema
@pytest.mark.parametrize("entry_point", ["model", "type"])
@pytest.mark.parametrize("pattern", [LOOKAROUND_CATASTROPHIC, "^(?=a)"])
def test_lookaround_pattern_property_is_rejected_at_conversion(
    entry_point: str,
    pattern: str,
) -> None:
    # Key patterns decide routing, so they are never dropped and never run on
    # Python `re`, even when the static check would accept them.
    schema = {
        "type": "object",
        "title": "Keys",
        "patternProperties": {pattern: {"type": "integer"}},
    }
    convert = json_schema_to_model if entry_point == "model" else _adapter
    with pytest.raises(ValueError, match="Unsupported patternProperties"):
        convert(schema)


@pytest.mark.unit
@pytest.mark.schema
def test_nested_lookaround_pattern_property_is_rejected_at_conversion() -> None:
    schema = {
        "type": "object",
        "title": "Nested",
        "anyOf": [
            {"patternProperties": {LOOKAROUND_CATASTROPHIC: {"type": "integer"}}},
            {"required": ["x"]},
        ],
    }
    with pytest.raises(ValueError, match="Unsupported patternProperties"):
        json_schema_to_model(schema)


@pytest.mark.unit
@pytest.mark.schema
def test_invalid_pattern_property_keeps_invalid_error() -> None:
    schema = {"type": "object", "patternProperties": {"(": {"type": "integer"}}}
    with pytest.raises(ValueError, match="Invalid patternProperties"):
        _adapter(schema)


@pytest.mark.unit
@pytest.mark.schema
def test_safe_lookaround_pattern_is_enforced_on_bounded_input() -> None:
    adapter = _adapter(
        {"type": "string", "pattern": "^(?=.*[a-y])a", "maxLength": 1000}
    )
    assert adapter.validate_python("ab") == "ab"
    with pytest.raises(ValidationError):
        adapter.validate_python("ba")
    with pytest.raises(ValidationError):
        adapter.validate_python("z" * 1000)

    # The declared bound remains an assertion on the exported schema.
    long_value = "z" * 1001
    with pytest.raises(ValidationError):
        adapter.validate_python(long_value)


@pytest.mark.unit
@pytest.mark.schema
def test_typeless_catastrophic_patterns_complete_in_linear_time() -> None:
    enforced = _adapter({"pattern": RUST_CATASTROPHIC, "minLength": 1})
    with pytest.raises(InvalidSchemaError, match="Unsupported JSON Schema pattern"):
        _adapter({"pattern": LOOKAROUND_CATASTROPHIC, "minLength": 1})

    with _Timer() as timer:
        with pytest.raises(ValidationError):
            enforced.validate_python(EVIL)
        assert enforced.validate_python("aaa") == "aaa"
        assert enforced.validate_python(1) == 1
    assert timer.elapsed < TIME_LIMIT


@pytest.mark.unit
@pytest.mark.schema
@pytest.mark.parametrize(
    "dynamic_keyword", ["patternProperties", "additionalProperties"]
)
def test_catastrophic_pattern_inside_dynamic_key_schema(dynamic_keyword: str) -> None:
    def schema_for(pattern: str) -> t.Dict[str, t.Any]:
        value_schema = {"type": "string", "pattern": pattern}
        dynamic: t.Any = (
            {"^k": value_schema}
            if dynamic_keyword == "patternProperties"
            else value_schema
        )
        return {"type": "object", "title": "Dynamic", dynamic_keyword: dynamic}

    enforced = json_schema_to_model(schema_for(RUST_CATASTROPHIC))
    with pytest.raises(InvalidSchemaError, match="Unsupported JSON Schema pattern"):
        json_schema_to_model(schema_for(LOOKAROUND_CATASTROPHIC))

    with _Timer() as timer:
        with pytest.raises(ValidationError):
            enforced.model_validate({"k1": EVIL})
        enforced.model_validate({"k1": "aaa"})
    assert timer.elapsed < TIME_LIMIT


@pytest.mark.unit
@pytest.mark.schema
def test_catastrophic_pattern_inside_any_of_branch() -> None:
    def schema_for(pattern: str) -> t.Dict[str, t.Any]:
        return {
            "type": "object",
            "properties": {
                "value": {
                    "anyOf": [
                        {"type": "string", "pattern": pattern},
                        {"type": "integer"},
                    ]
                }
            },
        }

    enforced = json_schema_to_model(schema_for(RUST_CATASTROPHIC))
    with pytest.raises(InvalidSchemaError, match="Unsupported JSON Schema pattern"):
        json_schema_to_model(schema_for(LOOKAROUND_CATASTROPHIC))

    with _Timer() as timer:
        with pytest.raises(ValidationError):
            enforced.model_validate({"value": EVIL})
        enforced.model_validate({"value": "aaa"})
        enforced.model_validate({"value": 1})
    assert timer.elapsed < TIME_LIMIT


@pytest.mark.unit
@pytest.mark.schema
@pytest.mark.parametrize(
    ("validator_class", "dialect"),
    [
        (Draft201909Validator, "https://json-schema.org/draft/2019-09/schema"),
        (Draft202012Validator, "https://json-schema.org/draft/2020-12/schema"),
    ],
)
def test_unevaluated_properties_match_keys_in_linear_time(
    validator_class: t.Any,
    dialect: str,
) -> None:
    keyword = schema_converter._with_safe_regex_keywords(validator_class).VALIDATORS[
        "unevaluatedProperties"
    ]
    # Fails if a jsonschema upgrade stops the key matching from being rebound.
    assert keyword is not schema_converter._unsupported_unevaluated_properties

    schema = {
        "$schema": dialect,
        "type": "object",
        "additionalProperties": {
            "type": "object",
            "patternProperties": {RUST_CATASTROPHIC: {"type": "integer"}},
            "unevaluatedProperties": False,
        },
    }
    adapter = _adapter(schema)
    with _Timer() as timer:
        adapter.validate_python({"x": {"aaa": 1}})
        with pytest.raises(ValidationError):
            adapter.validate_python({"x": {EVIL: 1}})
    assert timer.elapsed < TIME_LIMIT


@pytest.mark.unit
@pytest.mark.schema
def test_subschema_dialect_switch_keeps_linear_regex() -> None:
    # jsonschema switches to its stock validator class for any subschema that
    # declares `$schema`; the regex overrides must survive that switch.
    schema = {
        "type": "object",
        "title": "DialectSwitch",
        "$schema": "https://json-schema.org/draft-07/schema",
        "properties": {
            "value": {
                "$schema": "http://json-schema.org/draft-07/schema#",
                "type": "object",
                "properties": {
                    "text": {"type": "string", "pattern": RUST_CATASTROPHIC}
                },
                "patternProperties": {RUST_CATASTROPHIC: {"type": "integer"}},
                "additionalProperties": False,
            }
        },
    }
    model = json_schema_to_model(schema)
    with _Timer() as timer:
        model.model_validate({"value": {"aaa": 1, "text": "aaa"}})
        with pytest.raises(ValidationError):
            model.model_validate({"value": {EVIL: 1}})
        with pytest.raises(ValidationError):
            model.model_validate({"value": {"text": EVIL}})
    assert timer.elapsed < TIME_LIMIT


@pytest.mark.unit
@pytest.mark.schema
@pytest.mark.parametrize("entry_point", ["model", "type"])
@pytest.mark.parametrize(
    ("draft", "keyword"),
    [
        (draft, keyword)
        for draft in ["2019-09", "2020-12"]
        for keyword in [
            "dependentSchemas",
            "unevaluatedProperties",
            "unevaluatedItems",
            "prefixItems",
        ]
        if keyword != "prefixItems" or draft == "2020-12"
    ],
)
def test_switched_dialect_rejects_unsupported_key_patterns_at_conversion(
    entry_point: str,
    draft: str,
    keyword: str,
) -> None:
    unsupported = {
        "type": "object",
        "patternProperties": {"^(?=a)": {"type": "integer"}},
    }
    value: t.Any = unsupported
    if keyword == "dependentSchemas":
        value = {"trigger": unsupported}
    elif keyword == "prefixItems":
        value = [unsupported]
    schema = {
        "type": "object",
        "properties": {
            "value": {
                "$schema": f"https://json-schema.org/draft/{draft}/schema",
                "type": "array"
                if keyword in {"prefixItems", "unevaluatedItems"}
                else "object",
                keyword: value,
            }
        },
    }
    convert = json_schema_to_model if entry_point == "model" else _adapter
    with pytest.raises(ValueError, match="Unsupported patternProperties"):
        convert(schema)


@pytest.mark.unit
@pytest.mark.schema
def test_draft7_keeps_unsupported_dialect_keywords_as_annotations() -> None:
    schema = {
        "type": "object",
        "dependentSchemas": {
            "trigger": {"patternProperties": {"^(?=a)": {"type": "integer"}}}
        },
    }
    assert _adapter(schema).validate_python({"trigger": "annotation"}) == {
        "trigger": "annotation"
    }


@pytest.mark.unit
@pytest.mark.schema
def test_shared_reference_with_mixed_dialects_rejects_at_construction() -> None:
    schema = {
        "type": "object",
        "properties": {
            "old": {"$ref": "#/x"},
            "new": {
                "$schema": "https://json-schema.org/draft/2020-12/schema",
                "$ref": "#/x",
            },
        },
        "x": {
            "type": "object",
            "dependentSchemas": {
                "trigger": {"patternProperties": {"^(?=a)": {"type": "integer"}}}
            },
        },
    }
    with pytest.raises(
        InvalidSchemaError, match="mixed resource dialects are not supported"
    ):
        _adapter(schema)


@pytest.mark.unit
@pytest.mark.schema
@pytest.mark.parametrize(
    "pattern",
    [
        "^(?=.*[a-y])a",
        "^(?=a){2}ab$",
        "(?<=a)b",
        r"^(?=.*[a-z])(?=.*\d)[A-Za-z\d]{8,}$",
        "^(?=x)(jpg|png|gif)$",
    ],
)
def test_static_check_accepts_bounded_patterns(pattern: str) -> None:
    assert schema_converter._fallback_pattern_is_safe(pattern)


@pytest.mark.unit
@pytest.mark.schema
@pytest.mark.parametrize(
    "pattern",
    [
        "(a+)+",
        "(?=(a+)+)",
        # sre folds `(a|b)` into a character class, which is linear; a
        # multi-character alternation stays an alternation.
        "(a|bc)*",
        r"(a)\1",
        "(?P<x>a)(?P=x)",
        "(a)?(?(1)b|c)",
        "(?=(?=a))",
        ".*.*x",
        "(?=.*a.*b)x",
        "(?=a).*.*.*.*.*!",
        "(?=a)" + "a?" * 7,
        "(?<=)" + "(?:a|aa)" * 7 + "b",
        "^(?=a){1000000000}a$",
        "^(?=a)a{1000000000}$",
        "^(?=a)a{1,1000000000}$",
        "^(?=a)a{1000000000,}$",
        "^((?=a){64}){64}a$",
        "^(?=a)b|b+b+c",
        "^z|(?=a)" + "(?:a|aa)" * 5 + "a*a*b$",
        "(?m)^a*a*(?=b)b$",
    ],
)
def test_static_check_rejects_backtracking_patterns(pattern: str) -> None:
    assert not schema_converter._fallback_pattern_is_safe(pattern)


@pytest.mark.unit
@pytest.mark.schema
@pytest.mark.parametrize("bound", [None, 1001, True, -1])
def test_lookaround_requires_explicit_supported_length_bound(bound: t.Any) -> None:
    schema = {"type": "string", "pattern": "(?<=a)b"}
    if bound is not None:
        schema["maxLength"] = bound
    with pytest.raises(InvalidSchemaError, match="requires explicit maxLength"):
        _adapter(schema)


@pytest.mark.unit
@pytest.mark.schema
def test_linear_pattern_does_not_require_fallback_bound() -> None:
    value = "a" * 10001
    assert (
        _adapter({"type": "string", "pattern": "^a+$"}).validate_python(value) == value
    )
