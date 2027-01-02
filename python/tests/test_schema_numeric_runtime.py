"""Numeric JSON membership rejects nonfinite native runtime values."""

import pytest
from composio.utils.schema_converter import json_schema_to_pydantic_type
from pydantic import TypeAdapter, ValidationError


@pytest.mark.parametrize("value", [float("nan"), float("inf"), float("-inf")])
@pytest.mark.parametrize(
    "schema",
    [
        {"type": "number"},
        {"multipleOf": 2},
        {"type": ["number", "null"]},
        {"type": "object", "properties": {"value": {"type": "number"}}},
    ],
)
def test_numeric_schemas_reject_nonfinite_runtime_values(schema, value):
    adapter = TypeAdapter(json_schema_to_pydantic_type(schema))
    supplied = {"value": value} if schema.get("type") == "object" else value
    with pytest.raises(ValidationError):
        adapter.validate_python(supplied)


def test_integral_float_materializes_as_an_integer():
    annotation = json_schema_to_pydantic_type({"type": "integer"})
    value = TypeAdapter(annotation).validate_python(3.0)
    assert type(value) is int
    assert value == 3
