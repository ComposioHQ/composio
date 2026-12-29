"""Tests for composio.utils.strict_schema and its use by OpenAIResponsesProvider."""

import copy
import json
import time

import pytest

from composio.exceptions import InvalidSchemaError
from composio.utils.strict_schema import omit_null_tool_arguments, to_strict_json_schema


def assert_strict_shape(node, path=""):
    """Structural invariants OpenAI enforces on every node of a strict schema."""
    if isinstance(node, list):
        for index, item in enumerate(node):
            assert_strict_shape(item, f"{path}[{index}]")
        return
    if not isinstance(node, dict):
        return
    if "anyOf" in node:
        assert "type" not in node, f"{path}: type beside anyOf"
    for keyword in ("default", "examples", "oneOf", "patternProperties"):
        assert keyword not in node, f"{path}: {keyword}"
    node_type = node.get("type")
    is_object = node_type == "object" or (
        isinstance(node_type, list) and "object" in node_type
    )
    if is_object or "properties" in node:
        properties = node.get("properties") or {}
        assert node.get("required") == list(properties.keys()), f"{path}: required"
        assert node.get("additionalProperties") is False, (
            f"{path}: additionalProperties"
        )
    for key, child in node.items():
        if key in ("enum", "const"):
            continue
        assert_strict_shape(child, f"{path}.{key}" if path else key)


class TestToStrictJsonSchema:
    def test_keeps_flat_all_required_object_valid(self):
        schema = {
            "type": "object",
            "properties": {"query": {"type": "string"}},
            "required": ["query"],
            "additionalProperties": False,
        }

        result = to_strict_json_schema(schema)

        assert result.schema == schema
        assert result.changes == []

    def test_keeps_optional_properties_required_and_nullable(self):
        result = to_strict_json_schema(
            {
                "type": "object",
                "properties": {
                    "cfg": {
                        "type": "object",
                        "properties": {
                            "url": {"type": "string"},
                            "note": {"type": "string", "description": "optional note"},
                        },
                        "required": ["url"],
                    }
                },
                "required": ["cfg"],
            }
        )

        assert result.schema == {
            "type": "object",
            "properties": {
                "cfg": {
                    "type": "object",
                    "properties": {
                        "url": {"type": "string"},
                        "note": {
                            "type": ["string", "null"],
                            "description": "optional note",
                        },
                    },
                    "required": ["url", "note"],
                    "additionalProperties": False,
                }
            },
            "required": ["cfg"],
            "additionalProperties": False,
        }
        assert [(c.path, c.reason) for c in result.changes] == [
            ("properties.cfg.properties.note", "optional-property-nullable")
        ]

    def test_requires_and_widens_every_property_when_required_is_missing(self):
        result = to_strict_json_schema(
            {
                "type": "object",
                "properties": {"a": {"type": "string"}, "b": {"type": "number"}},
            }
        )

        assert result.schema == {
            "type": "object",
            "properties": {
                "a": {"type": ["string", "null"]},
                "b": {"type": ["number", "null"]},
            },
            "required": ["a", "b"],
            "additionalProperties": False,
        }

    def test_keeps_nullable_type_arrays_and_closes_nullable_objects(self):
        result = to_strict_json_schema(
            {
                "type": "object",
                "properties": {
                    "id": {"type": ["string", "null"], "description": "identifier"},
                    "cfg": {
                        "type": ["object", "null"],
                        "properties": {"a": {"type": "string"}},
                        "required": ["a"],
                    },
                    "xs": {"type": ["array", "null"], "items": {"type": "string"}},
                },
                "required": ["id", "cfg", "xs"],
            }
        )

        assert result.schema["properties"]["cfg"] == {
            "type": ["object", "null"],
            "properties": {"a": {"type": "string"}},
            "required": ["a"],
            "additionalProperties": False,
        }
        assert result.schema["properties"]["id"] == {
            "type": ["string", "null"],
            "description": "identifier",
        }
        assert result.changes == []
        assert_strict_shape(result.schema)

    def test_widens_composition_and_enum_properties_without_type_beside_any_of(self):
        result = to_strict_json_schema(
            {
                "type": "object",
                "properties": {
                    "value": {"anyOf": [{"type": "string"}, {"type": "number"}]},
                    "already": {"anyOf": [{"type": "string"}, {"type": "null"}]},
                    "choice": {"enum": ["a", "b"], "description": "pick one"},
                    "multi": {"type": ["string", "number"]},
                },
            }
        )

        properties = result.schema["properties"]
        assert properties["value"] == {
            "anyOf": [{"type": "string"}, {"type": "number"}, {"type": "null"}]
        }
        assert properties["already"] == {
            "anyOf": [{"type": "string"}, {"type": "null"}]
        }
        assert properties["choice"] == {
            "description": "pick one",
            "anyOf": [{"enum": ["a", "b"]}, {"type": "null"}],
        }
        assert properties["multi"] == {"type": ["string", "number", "null"]}
        assert_strict_shape(result.schema)

    def test_normalizes_composition_branches_and_array_items_recursively(self):
        result = to_strict_json_schema(
            {
                "type": "object",
                "properties": {
                    "payload": {
                        "anyOf": [
                            {
                                "type": "object",
                                "properties": {
                                    "inner": {"type": "string"},
                                    "extra": {"type": "string"},
                                },
                                "required": ["inner"],
                            },
                            {"type": "null"},
                        ]
                    },
                    "rows": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {
                                "id": {"type": "string"},
                                "tag": {"type": "string"},
                            },
                            "required": ["id"],
                        },
                    },
                    "either": {"oneOf": [{"type": "string"}, {"type": "number"}]},
                },
                "required": ["payload", "rows", "either"],
            }
        )

        assert result.schema["properties"]["payload"]["anyOf"][0] == {
            "type": "object",
            "properties": {
                "inner": {"type": "string"},
                "extra": {"type": ["string", "null"]},
            },
            "required": ["inner", "extra"],
            "additionalProperties": False,
        }
        assert result.schema["properties"]["rows"]["items"]["required"] == ["id", "tag"]
        assert result.schema["properties"]["either"] == {
            "anyOf": [{"type": "string"}, {"type": "number"}]
        }
        assert "one-of-converted" in {c.reason for c in result.changes}
        assert_strict_shape(result.schema)

    def test_reports_dynamic_key_and_free_form_objects_as_unsupported(self):
        result = to_strict_json_schema(
            {
                "type": "object",
                "properties": {
                    "headers": {
                        "type": "object",
                        "additionalProperties": {"type": "string"},
                    },
                    "meta": {"type": "object", "description": "any json"},
                    "tagged": {
                        "type": "object",
                        "patternProperties": {"^x-": {"type": "string"}},
                    },
                    "open": {"type": "object", "additionalProperties": True},
                },
                "required": ["headers", "meta", "tagged", "open"],
            }
        )

        assert [(e.path, e.keyword) for e in result.unsupported] == [
            ("properties.headers", "additionalProperties"),
            ("properties.meta", "properties"),
            ("properties.tagged", "patternProperties"),
            ("properties.open", "additionalProperties"),
        ]
        # The schema-valued additionalProperties is preserved, not overwritten.
        assert result.schema["properties"]["headers"]["additionalProperties"] == {
            "type": "string"
        }
        assert "patternProperties" in result.schema["properties"]["tagged"]

    def test_strips_annotation_keywords_and_reports_keywords_it_cannot_rewrite(self):
        result = to_strict_json_schema(
            {
                "type": "object",
                "properties": {
                    "name": {"type": "string", "examples": ["a"], "default": "x"},
                    "pair": {"type": "array", "prefixItems": [{"type": "number"}]},
                    "all": {"allOf": [{"type": "string"}]},
                },
                "required": ["name", "pair", "all"],
            }
        )

        assert result.schema["properties"]["name"] == {"type": "string"}
        reasons = [c.reason for c in result.changes]
        assert reasons.count("unsupported-keyword-stripped") == 2
        assert [(e.path, e.keyword) for e in result.unsupported] == [
            ("properties.pair", "prefixItems"),
            ("properties.all", "allOf"),
        ]

    def test_keeps_defs_and_refs_and_reports_dangling_refs(self):
        result = to_strict_json_schema(
            {
                "type": "object",
                "properties": {
                    "cfg": {"$ref": "#/$defs/Config"},
                    "optionalCfg": {
                        "$ref": "#/$defs/Config",
                        "description": "optional",
                    },
                    "missing": {"$ref": "#/$defs/Nope"},
                    "external": {"$ref": "https://example.com/schema.json"},
                },
                "required": ["cfg", "cfg", "missing", "external"],
                "$defs": {
                    "Config": {
                        "type": "object",
                        "properties": {
                            "url": {"type": "string"},
                            "note": {"type": "string"},
                        },
                        "required": ["url"],
                    }
                },
            }
        )

        assert result.schema["properties"]["cfg"] == {"$ref": "#/$defs/Config"}
        assert result.schema["properties"]["optionalCfg"] == {
            "description": "optional",
            "anyOf": [{"$ref": "#/$defs/Config"}, {"type": "null"}],
        }
        assert result.schema["$defs"] == {
            "Config": {
                "type": "object",
                "properties": {
                    "url": {"type": "string"},
                    "note": {"type": ["string", "null"]},
                },
                "required": ["url", "note"],
                "additionalProperties": False,
            }
        }
        assert result.schema["required"] == [
            "cfg",
            "optionalCfg",
            "missing",
            "external",
        ]
        assert [(e.path, e.keyword) for e in result.unsupported] == [
            ("properties.missing", "$ref"),
            ("properties.external", "$ref"),
        ]
        assert ("$defs.Config.properties.note", "optional-property-nullable") in [
            (c.path, c.reason) for c in result.changes
        ]

    def test_caps_the_change_log_without_losing_properties(self):
        properties = {f"p{i}": {"type": "string"} for i in range(60)}

        result = to_strict_json_schema(
            {"type": "object", "properties": properties, "required": ["p0"]}
        )

        assert len(result.schema["properties"]) == 60
        assert len(result.changes) == 50
        assert result.total_changes == 59

    def test_does_not_mutate_input(self):
        schema = {
            "type": "object",
            "properties": {
                "cfg": {
                    "type": "object",
                    "properties": {"opt": {"type": "string", "default": 1}},
                }
            },
            "required": ["cfg"],
        }
        snapshot = copy.deepcopy(schema)

        to_strict_json_schema(schema)

        assert schema == snapshot

    def test_is_idempotent(self):
        once = to_strict_json_schema(
            {
                "type": "object",
                "properties": {
                    "cfg": {"$ref": "#/$defs/Config"},
                    "id": {"type": ["string", "null"]},
                },
                "$defs": {
                    "Config": {
                        "type": "object",
                        "properties": {
                            "url": {"type": "string"},
                            "note": {"type": "string"},
                        },
                        "required": ["url"],
                    }
                },
            }
        ).schema

        twice = to_strict_json_schema(once)

        assert twice.schema == once
        assert twice.changes == []
        assert twice.unsupported == []

    def test_reports_non_object_roots_as_unsupported_and_keeps_recursive_defs(self):
        assert [
            (e.path, e.keyword)
            for e in to_strict_json_schema({"type": "string"}).unsupported
        ] == [("", "type")]
        nullable_root = to_strict_json_schema(
            {"type": ["object", "null"], "properties": {"a": {"type": "string"}}}
        )
        assert ("", "type") in [(e.path, e.keyword) for e in nullable_root.unsupported]

        cyclic = to_strict_json_schema(
            {
                "type": "object",
                "properties": {"node": {"$ref": "#/$defs/Node"}},
                "required": ["node"],
                "$defs": {
                    "Node": {
                        "type": "object",
                        "properties": {
                            "child": {"$ref": "#/$defs/Node"},
                            "label": {"type": "string"},
                        },
                        "required": ["label"],
                    }
                },
            }
        )
        # Recursion through $defs is representable in strict mode.
        assert cyclic.unsupported == []
        assert cyclic.schema["$defs"]["Node"] == {
            "type": "object",
            "properties": {
                "child": {"anyOf": [{"$ref": "#/$defs/Node"}, {"type": "null"}]},
                "label": {"type": "string"},
            },
            "required": ["child", "label"],
            "additionalProperties": False,
        }

    def test_raises_past_maximum_depth(self):
        deep = {"type": "string"}
        for _ in range(600):
            deep = {
                "type": "object",
                "properties": {"nest": deep},
                "required": ["nest"],
            }

        with pytest.raises(Exception, match="depth"):
            to_strict_json_schema(deep)


_OMIT_SCHEMA = {
    "type": "object",
    "properties": {
        "cfg": {
            "type": "object",
            "properties": {"url": {"type": "string"}, "note": {"type": "string"}},
            "required": ["url"],
        },
        "label": {"type": "string"},
        "clearable": {"type": ["string", "null"]},
        "choice": {"anyOf": [{"enum": ["a"]}, {"type": "null"}]},
        "rows": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {"id": {"type": "string"}, "tag": {"type": "string"}},
            },
        },
        "refd": {"$ref": "#/$defs/Str"},
        "refdNullable": {"$ref": "#/$defs/NullableStr"},
    },
    "$defs": {"Str": {"type": "string"}, "NullableStr": {"type": ["string", "null"]}},
}


class TestOmitNullToolArguments:
    def test_drops_nulls_the_schema_rejects_and_keeps_the_ones_it_accepts(self):
        arguments = {
            "cfg": {"url": "https://example.com", "note": None},
            "label": None,
            "clearable": None,
            "choice": None,
            "unknown": None,
            "rows": [{"id": "1", "tag": None}, None],
            "refd": None,
            "refdNullable": None,
        }
        snapshot = copy.deepcopy(arguments)

        assert omit_null_tool_arguments(arguments, _OMIT_SCHEMA) == {
            "cfg": {"url": "https://example.com"},
            "clearable": None,
            "choice": None,
            "unknown": None,
            "rows": [{"id": "1"}, None],
            "refdNullable": None,
        }
        assert arguments == snapshot


class TestOpenAIResponsesProviderStrict:
    def _tool(self, input_parameters):
        from tests.test_provider import create_mock_tool

        tool = create_mock_tool("TEST_TOOL", "composio")
        tool.input_parameters = input_parameters
        return tool

    def test_wrap_tool_passes_parameters_through_by_default(self):
        from composio.core.provider._openai_responses import OpenAIResponsesProvider

        provider = OpenAIResponsesProvider()
        wrapped = provider.wrap_tool(self._tool({"type": "object", "properties": {}}))

        assert wrapped["parameters"] == {"type": "object", "properties": {}}
        assert wrapped["strict"] is False

    def test_constructor_keeps_base_provider_config(self):
        from composio.core.provider._openai_responses import OpenAIResponsesProvider

        provider = OpenAIResponsesProvider(
            strict=True, schema_config={"skip_defaults": True}
        )

        assert provider.strict is True
        assert provider.skip_default is True

    def test_wrap_tool_emits_strict_and_normalizes_complex_schemas(self):
        from composio.core.provider._openai_responses import OpenAIResponsesProvider

        provider = OpenAIResponsesProvider(strict=True)
        wrapped = provider.wrap_tool(
            self._tool(
                {
                    "type": "object",
                    "properties": {
                        "cfg": {"$ref": "#/$defs/Config"},
                        "id": {"type": ["string", "null"]},
                        "label": {"type": "string"},
                    },
                    "required": ["cfg", "id"],
                    "$defs": {
                        "Config": {
                            "type": "object",
                            "properties": {
                                "url": {"type": "string"},
                                "note": {"type": "string"},
                            },
                            "required": ["url"],
                        }
                    },
                }
            )
        )

        assert wrapped["strict"] is True
        assert wrapped["parameters"] == {
            "type": "object",
            "properties": {
                "cfg": {"$ref": "#/$defs/Config"},
                "id": {"type": ["string", "null"]},
                "label": {"type": ["string", "null"]},
            },
            "required": ["cfg", "id", "label"],
            "additionalProperties": False,
            "$defs": {
                "Config": {
                    "type": "object",
                    "properties": {
                        "url": {"type": "string"},
                        "note": {"type": ["string", "null"]},
                    },
                    "required": ["url", "note"],
                    "additionalProperties": False,
                }
            },
        }

    def test_wrap_tool_sends_unsupported_schemas_without_strict(self):
        from composio.core.provider._openai_responses import OpenAIResponsesProvider

        provider = OpenAIResponsesProvider(strict=True)
        input_parameters = {
            "type": "object",
            "properties": {
                "headers": {
                    "type": "object",
                    "additionalProperties": {"type": "string"},
                },
                "name": {"type": "string"},
            },
            "required": ["headers"],
        }
        wrapped = provider.wrap_tool(self._tool(input_parameters))

        assert wrapped["strict"] is False
        assert wrapped["parameters"] == {
            **input_parameters,
            "additionalProperties": False,
        }

    def test_wrap_tool_emits_empty_closed_object_without_parameters(self):
        from composio.core.provider._openai_responses import OpenAIResponsesProvider

        provider = OpenAIResponsesProvider(strict=True)
        wrapped = provider.wrap_tool(self._tool(None))

        assert wrapped["strict"] is True
        assert wrapped["parameters"] == {
            "type": "object",
            "properties": {},
            "required": [],
            "additionalProperties": False,
        }

    def test_wrap_tool_keeps_explicit_empty_schema_without_strict(self):
        from composio.core.provider._openai_responses import OpenAIResponsesProvider

        provider = OpenAIResponsesProvider(strict=True)
        wrapped = provider.wrap_tool(self._tool({}))

        assert wrapped["strict"] is False
        assert wrapped["parameters"] == {}

    def test_execute_tool_call_omits_null_arguments_in_strict_mode(self):
        from openai.types.responses.response_output_item import ResponseFunctionToolCall

        from composio.core.provider._openai_responses import OpenAIResponsesProvider

        received = {}

        def execute_tool(slug, arguments, modifiers=None, **kwargs):
            received["slug"] = slug
            received["arguments"] = arguments
            return {"data": {}, "error": None, "successful": True}

        provider = OpenAIResponsesProvider(strict=True)
        provider.set_execute_tool_fn(execute_tool)
        provider.wrap_tool(
            self._tool(
                {
                    "type": "object",
                    "properties": {
                        "cfg": {
                            "type": "object",
                            "properties": {
                                "url": {"type": "string"},
                                "note": {"type": "string"},
                            },
                            "required": ["url"],
                        },
                        "label": {"type": "string"},
                        "clearable": {"type": ["string", "null"]},
                    },
                    "required": ["cfg"],
                }
            )
        )
        provider.execute_tool_call(
            user_id="user",
            tool_call=ResponseFunctionToolCall(
                type="function_call",
                call_id="call_1",
                name="TEST_TOOL",
                arguments=json.dumps(
                    {
                        "cfg": {"url": "u", "note": None},
                        "label": None,
                        "clearable": None,
                    }
                ),
            ),
        )

        assert received["slug"] == "TEST_TOOL"
        assert received["arguments"] == {"cfg": {"url": "u"}, "clearable": None}

    @pytest.mark.parametrize("session_call", [False, True])
    def test_call_uses_its_original_strict_declaration(self, session_call):
        from types import SimpleNamespace
        from unittest.mock import Mock

        from openai.types.responses.response import Response
        from openai.types.responses.response_output_item import ResponseFunctionToolCall

        from composio.core.provider._openai_responses import OpenAIResponsesProvider

        provider = OpenAIResponsesProvider(strict=True)
        source = self._tool(
            {"type": "object", "properties": {"label": {"type": "string"}}}
        )
        original = provider.wrap_tools([source])
        repeated = provider.wrap_tools([copy.deepcopy(source)])
        assert original == repeated
        direct = Mock(return_value={"data": {}, "error": None, "successful": True})
        provider.set_execute_tool_fn(direct)
        session = Mock()
        session.execute.return_value = SimpleNamespace(
            data={}, error=None, log_id="test", result_type="completed"
        )
        response = Response.model_construct(
            output=[
                ResponseFunctionToolCall(
                    type="function_call",
                    call_id="call_1",
                    name="TEST_TOOL",
                    arguments='{"label": null}',
                )
            ],
        )

        def invoke(**kwargs):
            if session_call:
                return provider.handle_tool_calls(
                    response=response, session=session, **kwargs
                )
            return provider.handle_tool_calls(
                response=response, user_id="user", **kwargs
            )

        executor = session.execute if session_call else direct
        invoke()
        assert executor.call_args.kwargs["arguments"] == {}

        source.input_parameters["properties"]["label"]["type"] = ["string", "null"]
        updated = provider.wrap_tools([source])
        # The original schemas disagree about null even though the wire declarations match.
        assert json.loads(json.dumps(original)) == json.loads(json.dumps(updated))
        executor.reset_mock()
        with pytest.raises(ValueError, match="tools="):
            invoke()
        with pytest.raises(ValueError, match="original tool declaration"):
            invoke(tools=[dict(original[0])])
        executor.assert_not_called()

        invoke(tools=original)
        assert executor.call_args.kwargs["arguments"] == {}
        invoke(tools=updated)
        assert executor.call_args.kwargs["arguments"] == {"label": None}

    def test_nonstrict_declaration_bypasses_strict_argument_restoration(self):
        from unittest.mock import Mock

        from openai.types.responses.response_output_item import ResponseFunctionToolCall

        from composio.core.provider._openai_responses import OpenAIResponsesProvider

        provider = OpenAIResponsesProvider(strict=True)
        executor = Mock(return_value={"data": {}, "error": None, "successful": True})
        provider.set_execute_tool_fn(executor)
        strict = provider.wrap_tools(
            [
                self._tool(
                    {"type": "object", "properties": {"label": {"type": "string"}}}
                )
            ]
        )
        loose = provider.wrap_tools(
            [self._tool({"type": "object", "additionalProperties": True})]
        )
        assert loose[0]["strict"] is False
        call = ResponseFunctionToolCall(
            type="function_call",
            call_id="call_1",
            name="TEST_TOOL",
            arguments='{"label": null}',
        )
        with pytest.raises(ValueError, match="tools="):
            provider.execute_tool_call(user_id="user", tool_call=call)
        with pytest.raises(ValueError, match="original tool declaration"):
            provider.execute_tool_call(
                user_id="user", tool_call=call, tools=[dict(loose[0])]
            )
        executor.assert_not_called()

        # Argument restoration uses the original declaration's binding.
        loose[0]["strict"] = True
        strict[0]["strict"] = False
        provider.execute_tool_call(user_id="user", tool_call=call, tools=loose)
        assert executor.call_args.kwargs["arguments"] == {"label": None}
        provider.execute_tool_call(user_id="user", tool_call=call, tools=strict)
        assert executor.call_args.kwargs["arguments"] == {}

    def test_nonstrict_tools_require_matching_original_declarations(self):
        from unittest.mock import Mock

        from openai.types.responses.response_output_item import ResponseFunctionToolCall

        from composio.core.provider._openai_responses import OpenAIResponsesProvider

        provider = OpenAIResponsesProvider()
        foreign_provider = OpenAIResponsesProvider()
        source = self._tool({"type": "object"})
        original = provider.wrap_tool(source)
        foreign = foreign_provider.wrap_tool(source)
        executor = Mock(return_value={"data": {}, "error": None, "successful": True})
        provider.set_execute_tool_fn(executor)
        call = ResponseFunctionToolCall(
            type="function_call",
            call_id="call_1",
            name="TEST_TOOL",
            arguments="{}",
        )
        with pytest.raises(ValueError, match="exactly one"):
            provider.execute_tool_call(user_id="user", tool_call=call, tools=[])
        with pytest.raises(ValueError, match="original tool declaration"):
            provider.execute_tool_call(
                user_id="user", tool_call=call, tools=[dict(original)]
            )
        executor.assert_not_called()
        # Declarations carry their own binding, so any instance's are accepted.
        provider.execute_tool_call(user_id="user", tool_call=call, tools=[foreign])
        provider.execute_tool_call(user_id="user", tool_call=call, tools=[original])
        assert executor.call_count == 2

        original["name"] = "RENAMED_TOOL"
        renamed = call.model_copy(update={"name": "RENAMED_TOOL"})
        with pytest.raises(ValueError, match="original tool declaration"):
            provider.execute_tool_call(
                user_id="user", tool_call=renamed, tools=[original]
            )
        assert executor.call_count == 2


NULL_BRANCH = {"type": "null"}
DIRECTION = {"enum": ["asc", None]}


def _wrapped(schema):
    return {"anyOf": [schema, NULL_BRANCH]}


class TestNullAcceptance:
    """Null widening and null omission decide with every keyword, not the first."""

    @pytest.mark.parametrize(
        "property_schema, expected",
        [
            (
                {"type": "string", "enum": ["asc", "desc"]},
                _wrapped({"type": "string", "enum": ["asc", "desc"]}),
            ),
            (
                {"type": ["string", "null"], "enum": ["asc", "desc"]},
                _wrapped({"type": ["string", "null"], "enum": ["asc", "desc"]}),
            ),
            (
                {"type": "string", "const": "asc"},
                _wrapped({"type": "string", "const": "asc"}),
            ),
            (
                {"type": "integer", "enum": [1, 2], "description": "page size"},
                {
                    "description": "page size",
                    **_wrapped({"type": "integer", "enum": [1, 2]}),
                },
            ),
            (
                {"type": "string", "anyOf": [{"minLength": 1}]},
                _wrapped({"type": "string", "anyOf": [{"minLength": 1}]}),
            ),
            (
                {"enum": ["asc"], "anyOf": [{"type": "string"}, NULL_BRANCH]},
                _wrapped({"enum": ["asc"], "anyOf": [{"type": "string"}, NULL_BRANCH]}),
            ),
            (
                {"$ref": "#/$defs/Direction", "type": "string"},
                _wrapped({"$ref": "#/$defs/Direction", "type": "string"}),
            ),
            # Already nullable: left alone.
            (
                {"type": ["string", "null"], "enum": ["asc", None]},
                {"type": ["string", "null"], "enum": ["asc", None]},
            ),
            ({"$ref": "#/$defs/Direction"}, {"$ref": "#/$defs/Direction"}),
            (
                {"anyOf": [{"type": ["string", "null"]}]},
                {"anyOf": [{"type": ["string", "null"]}]},
            ),
            # `type` or `anyOf` as the only obstacle: widened in place.
            (
                {"type": "string", "minLength": 1},
                {"type": ["string", "null"], "minLength": 1},
            ),
            (
                {"anyOf": [{"type": "string"}], "description": "d"},
                {"anyOf": [{"type": "string"}, NULL_BRANCH], "description": "d"},
            ),
        ],
    )
    def test_widening_keeps_every_constraint(self, property_schema, expected):
        source = {
            "type": "object",
            "properties": {"value": property_schema},
            "$defs": {"Direction": DIRECTION},
        }
        snapshot = copy.deepcopy(source)
        result = to_strict_json_schema(source)

        assert result.unsupported == []
        assert result.schema["properties"]["value"] == expected
        assert result.schema["required"] == ["value"]
        assert source == snapshot
        again = to_strict_json_schema(result.schema)
        assert again.schema == result.schema
        assert again.changes == []

    @pytest.mark.parametrize(
        "property_schema, kept",
        [
            ({"type": ["string", "null"], "enum": ["asc", "desc"]}, False),
            ({"type": ["string", "null"], "const": "asc"}, False),
            ({"type": ["string", "null"], "enum": ["asc", None]}, True),
            ({"type": ["string", "null"], "const": None}, True),
            ({"$ref": "#/$defs/Direction"}, True),
            ({"$ref": "#/$defs/Direction", "type": "string"}, False),
            ({"$ref": "#/$defs/Direction", "enum": ["asc"]}, False),
            ({"$ref": "#/$defs/Missing"}, False),
            ({"$ref": 1}, False),
            ({"allOf": [{"type": ["string", "null"]}, {"enum": ["asc"]}]}, False),
            ({"allOf": [{"type": ["string", "null"]}, DIRECTION]}, True),
            ({"oneOf": [NULL_BRANCH, {"type": "string"}]}, True),
            ({"oneOf": [NULL_BRANCH, {"enum": [None]}]}, False),
            ({"not": NULL_BRANCH}, False),
            ({"not": {"type": "string"}}, True),
            ({"if": NULL_BRANCH, "then": {"type": "string"}}, False),
            ({"if": {"type": "string"}, "then": {"type": "string"}}, True),
            ({"if": {"type": "string"}, "else": {"type": "string"}}, False),
            (True, True),
            (False, False),
        ],
    )
    def test_null_is_kept_only_when_every_keyword_accepts_it(
        self, property_schema, kept
    ):
        schema = {
            "type": "object",
            "properties": {"value": property_schema},
            "$defs": {"Direction": DIRECTION},
        }
        arguments = {"value": None}
        expected = {"value": None} if kept else {}
        assert omit_null_tool_arguments(arguments, schema) == expected
        assert arguments == {"value": None}

    @pytest.mark.parametrize(
        "definitions, kept",
        [
            ({"a": {"$ref": "#/$defs/a"}}, False),
            ({"a": {"$ref": "#/$defs/b"}, "b": {"$ref": "#/$defs/a"}}, False),
            ({"a": {"anyOf": [{"$ref": "#/$defs/a"}]}}, False),
            ({"a": {"type": "null", "oneOf": [{"$ref": "#/$defs/a"}]}}, False),
            (
                {
                    "a": {"anyOf": [{"$ref": "#/$defs/b"}]},
                    "b": {"anyOf": [{"$ref": "#/$defs/a"}]},
                },
                False,
            ),
            ({"a": {"anyOf": [{"$ref": "#/$defs/a"}, NULL_BRANCH]}}, True),
            ({"a": {"oneOf": [{"$ref": "#/$defs/a"}, NULL_BRANCH]}}, True),
        ],
    )
    def test_reference_cycles_terminate(self, definitions, kept):
        schema = {
            "type": "object",
            "properties": {"value": {"$ref": "#/$defs/a"}},
            "$defs": definitions,
        }
        expected = {"value": None} if kept else {}
        assert omit_null_tool_arguments({"value": None}, schema) == expected
        assert to_strict_json_schema(schema).unsupported == []

    def test_a_node_reached_twice_outside_a_cycle_is_checked_each_time(self):
        shared = {"anyOf": [NULL_BRANCH]}
        schema = {
            "type": "object",
            "properties": {"value": {"allOf": [shared, shared]}},
        }
        assert omit_null_tool_arguments({"value": None}, schema) == {"value": None}

    @staticmethod
    def _diamond(levels, keyword, leaf):
        """``a0`` is the leaf; every ``a(i)`` references ``a(i-1)`` twice."""
        definitions = {"a0": leaf}
        for i in range(1, levels + 1):
            ref = {"$ref": f"#/$defs/a{i - 1}"}
            definitions[f"a{i}"] = {keyword: [ref, ref]}
        return {
            "type": "object",
            "properties": {"value": {"$ref": f"#/$defs/a{levels}"}},
            "$defs": definitions,
        }

    def test_a_definition_shared_by_many_branches_is_evaluated_once(self):
        rejecting = self._diamond(20, "anyOf", {"type": "string"})
        strict = to_strict_json_schema(rejecting).schema
        assert strict["properties"]["value"] == _wrapped({"$ref": "#/$defs/a20"})
        assert omit_null_tool_arguments({"value": None}, rejecting) == {}

        accepting = self._diamond(20, "allOf", NULL_BRANCH)
        assert omit_null_tool_arguments({"value": None}, accepting) == {"value": None}

    def test_stays_bounded_when_cycles_keep_answers_from_being_remembered(self):
        # Every level also points back at the top, so no answer below it is final.
        levels = 20
        top = {"$ref": f"#/$defs/a{levels}"}
        definitions = {"a0": {"type": "string"}}
        for i in range(1, levels + 1):
            ref = {"$ref": f"#/$defs/a{i - 1}"}
            definitions[f"a{i}"] = {"anyOf": [ref, ref, top]}
        schema = {"type": "object", "properties": {"value": top}, "$defs": definitions}
        assert omit_null_tool_arguments({"value": None}, schema) == {}
        strict = to_strict_json_schema(schema).schema
        assert strict["properties"]["value"] == _wrapped(top)

    def test_null_is_not_proven_through_a_reference_chain_past_the_depth_bound(self):
        definitions = {"a0": NULL_BRANCH}
        for i in range(1, 101):
            definitions[f"a{i}"] = {"$ref": f"#/$defs/a{i - 1}"}

        def schema(name):
            return {
                "type": "object",
                "properties": {"value": {"$ref": f"#/$defs/{name}"}},
                "$defs": definitions,
            }

        assert omit_null_tool_arguments({"value": None}, schema("a100")) == {}
        assert omit_null_tool_arguments({"value": None}, schema("a10")) == {
            "value": None
        }

    def test_ref_to_a_target_the_rewrite_types_as_an_object_gets_a_null_branch(self):
        source = {
            "type": "object",
            "properties": {"node": {"$ref": "#/$defs/Node"}},
            "$defs": {
                "Node": {
                    "properties": {
                        "label": {"type": "string"},
                        "child": {"$ref": "#/$defs/Node"},
                    }
                }
            },
        }
        result = to_strict_json_schema(source)
        node = result.schema["$defs"]["Node"]

        assert result.unsupported == []
        assert result.schema["properties"]["node"] == _wrapped({"$ref": "#/$defs/Node"})
        assert node["type"] == "object"
        assert node["properties"]["child"] == _wrapped({"$ref": "#/$defs/Node"})
        # The tool's own schema accepts the null, so it is forwarded.
        assert omit_null_tool_arguments({"node": None}, source) == {"node": None}

    def test_ref_into_a_property_that_wrapping_moved_is_reported(self):
        result = to_strict_json_schema(
            {
                "type": "object",
                "properties": {
                    "value": {
                        "type": "string",
                        "enum": ["asc"],
                        "$defs": {"Text": {"type": "string"}},
                    },
                    "alias": {"$ref": "#/properties/value/$defs/Text"},
                },
                "required": ["alias"],
            }
        )
        assert [(e.path, e.keyword) for e in result.unsupported] == [
            ("properties.alias", "$ref")
        ]

    def test_many_properties_share_what_was_learned_about_a_cyclic_definition(self):
        levels = 20
        top = f"#/$defs/a{levels}"
        definitions = {"a0": {"type": "string"}}
        for i in range(1, levels + 1):
            lower = f"#/$defs/a{i - 1}"
            definitions[f"a{i}"] = {
                "anyOf": [{"$ref": lower}, {"$ref": lower}, {"$ref": top}]
            }
        names = [f"p{i}" for i in range(400)]
        schema = {
            "type": "object",
            "properties": {name: {"$ref": top} for name in names},
            "$defs": definitions,
        }
        strict = to_strict_json_schema(schema).schema
        assert all(
            strict["properties"][name] == _wrapped({"$ref": top}) for name in names
        )
        assert omit_null_tool_arguments(dict.fromkeys(names), schema) == {}

    def test_a_check_that_runs_out_of_budget_does_not_affect_the_next_one(self):
        schema = {
            "type": "object",
            "properties": {
                "wide": {"anyOf": [{"type": "string"} for _ in range(5000)]},
                "note": {"type": ["string", "null"]},
                "same": {"anyOf": [{"type": "string"}, NULL_BRANCH]},
            },
        }
        arguments = {"wide": None, "note": None, "same": None}
        assert omit_null_tool_arguments(arguments, schema) == {
            "note": None,
            "same": None,
        }
        strict = to_strict_json_schema(schema).schema["properties"]
        assert strict["note"] == {"type": ["string", "null"]}
        assert strict["same"] == {"anyOf": [{"type": "string"}, NULL_BRANCH]}

    def test_a_check_that_meets_a_bound_proves_nothing(self):
        # Both branches accept null, so `oneOf` rejects it; the second is only
        # reachable past the depth bound and must not count as a rejection.
        definitions = {"a0": NULL_BRANCH}
        for i in range(1, 71):
            definitions[f"a{i}"] = {"$ref": f"#/$defs/a{i - 1}"}
        deep = {"$ref": "#/$defs/a70"}
        schema = {
            "type": "object",
            "properties": {
                "one": {"oneOf": [NULL_BRANCH, deep]},
                "negated": {"not": deep},
                "guarded": {"if": deep, "else": NULL_BRANCH},
                # Reaches a node the checks above left unproven.
                "later": {"not": {"$ref": "#/$defs/a69"}},
            },
            "$defs": definitions,
        }
        arguments = dict.fromkeys(schema["properties"])
        assert omit_null_tool_arguments(arguments, schema) == {}

    def test_an_unproven_definition_is_not_evaluated_again_for_each_property(self):
        # `top` is cyclic and wider than the budget, so nothing about it settles.
        definitions = {
            "top": {"anyOf": [{"$ref": f"#/$defs/b{i}"} for i in range(3000)]}
        }
        for i in range(3000):
            definitions[f"b{i}"] = {
                "anyOf": [{"$ref": "#/$defs/top"}, {"type": "string"}]
            }
        names = [f"p{i}" for i in range(2000)]
        schema = {
            "type": "object",
            "properties": {name: {"$ref": "#/$defs/top"} for name in names},
            "$defs": definitions,
        }
        assert omit_null_tool_arguments(dict.fromkeys(names), schema) == {}
        strict = to_strict_json_schema(schema).schema["properties"]
        assert all(strict[name] == _wrapped({"$ref": "#/$defs/top"}) for name in names)


OBJECT_BRANCH = {"type": "object", "properties": {"x": {"type": "string"}}}
UNION_DEFINITIONS = {
    "S": {"type": "string"},
    "Open": {},
    "Yes": True,
    "No": False,
    "Object": {
        "type": "object",
        "properties": {"fixed": {"type": "integer"}},
        "required": ["fixed"],
    },
    "Loop": {"anyOf": [{"$ref": "#/$defs/Loop"}, {"type": "string"}]},
}


def _union_tool(payload, definitions=None):
    return {
        "type": "object",
        "properties": {"payload": payload},
        "required": ["payload"],
        "$defs": UNION_DEFINITIONS if definitions is None else definitions,
    }


def _union_issues(source):
    return [
        issue
        for issue in to_strict_json_schema(source).unsupported
        if issue.detail.startswith("multiple")
    ]


def _omit_both_ways(arguments, source):
    """Replaying the plan, and reading the source schema."""
    plan = to_strict_json_schema(source).plan
    return [
        omit_null_tool_arguments(arguments, source, plan),
        omit_null_tool_arguments(arguments, source),
    ]


class TestStrictUnions:
    """Mirrors ``jsonSchema.strict.unions.test.ts``; keep the cases aligned."""

    @pytest.mark.parametrize(
        "other",
        [
            {"const": {"fixed": 1}},
            {"enum": [{"fixed": 1}]},
            {"enum": ["a", {"fixed": 1}]},
            {"type": ["string", "object"]},
            {"required": ["fixed"]},
            {"description": "anything"},
            {},
            True,
            {"anyOf": [{}]},
            {"anyOf": [True]},
            {"oneOf": [{"type": "string"}, {"required": ["fixed"]}]},
            {"allOf": [{}]},
            {"allOf": [True, {"allOf": [{"required": ["fixed"]}]}]},
            {"$ref": "#/$defs/Open"},
            {"$ref": "#/$defs/Yes"},
            {"$ref": "#/$defs/Object"},
            {"$ref": "#/$defs/Missing"},
            {"$ref": 1},
        ],
        ids=json.dumps,
    )
    def test_reports_a_union_whose_other_branch_can_accept_an_object(self, other):
        source = _union_tool({"anyOf": [OBJECT_BRANCH, other]})

        assert _union_issues(source) == [
            (
                "properties.payload",
                "anyOf",
                "multiple object or array branches in union cannot unambiguously "
                "restore strict null placeholders",
            )
        ]
        # Without a single owner nothing says which branch the null belongs to.
        arguments = {"payload": {"x": None}}
        assert omit_null_tool_arguments(arguments, source) == arguments

    @pytest.mark.parametrize(
        "other",
        [
            {"$ref": "#/$defs/S"},
            {"$ref": "#/$defs/S", "description": "named"},
            {"$ref": "#/$defs/Object", "type": "string"},
            {"$ref": "#/$defs/Loop"},
            {"const": "none"},
            {"const": None},
            {"enum": ["a", "b"]},
            {"type": ["string", "null"]},
            {"anyOf": [{"type": "string"}, {"type": "integer"}]},
            {"allOf": [{"type": "string"}]},
            {"allOf": [{}, {"allOf": [{"enum": ["a"]}]}]},
            {"allOf": [False]},
            {"$ref": "#/$defs/No"},
            False,
        ],
        ids=json.dumps,
    )
    def test_omits_placeholders_when_no_other_branch_can_accept_an_object(self, other):
        source = _union_tool({"anyOf": [other, OBJECT_BRANCH]})
        plan = to_strict_json_schema(source).plan

        assert _union_issues(source) == []
        assert plan.owners["#/properties/payload"] == {"object": 1}
        assert plan.placeholders["#/properties/payload/anyOf/1"] == ("x",)
        for omitted in _omit_both_ways({"payload": {"x": None}}, source):
            assert omitted == {"payload": {}}

    def test_routes_objects_and_arrays_to_their_own_branches(self):
        source = _union_tool(
            {
                "oneOf": [
                    {"type": "string"},
                    {"type": "array", "items": OBJECT_BRANCH},
                    OBJECT_BRANCH,
                ]
            }
        )
        result = to_strict_json_schema(source)

        assert result.unsupported == []
        assert result.plan.owners["#/properties/payload"] == {"array": 1, "object": 2}
        for value, expected in (
            ([{"x": None}, None], [{}, None]),
            ({"x": None}, {}),
            ("text", "text"),
        ):
            for omitted in _omit_both_ways({"payload": value}, source):
                assert omitted == {"payload": expected}

    def test_reports_several_array_branches_with_the_source_keyword(self):
        rows = {"type": "array", "items": {"type": "string"}}
        issues = _union_issues(_union_tool({"oneOf": [rows, rows]}))
        assert [(issue.path, issue.keyword) for issue in issues] == [
            ("properties.payload", "oneOf")
        ]

    @pytest.mark.parametrize("in_all_of", [False, True])
    def test_reads_keywords_beside_ref_as_the_dialect_does(self, in_all_of):
        other = {"$ref": "#/$defs/Object", "type": "string"}
        source = _union_tool(
            {"anyOf": [OBJECT_BRANCH, {"allOf": [other]} if in_all_of else other]}
        )
        draft_7 = {"$schema": "http://json-schema.org/draft-07/schema#", **source}

        assert _union_issues(source) == []
        assert len(_union_issues(draft_7)) == 1

    def test_draft_7_omission_ignores_keywords_beside_ref(self):
        source = {
            "$schema": "http://json-schema.org/draft-07/schema#",
            "properties": {
                "payload": {
                    "$ref": "#/definitions/Base",
                    "properties": {"nullable": {"type": "string"}},
                }
            },
            "definitions": {
                "Base": {
                    "properties": {
                        "inherited": {"type": "string"},
                        "nullable": {"type": ["string", "null"]},
                    }
                }
            },
        }
        arguments = {"payload": {"inherited": None, "nullable": None}}
        assert omit_null_tool_arguments(arguments, source) == {
            "payload": {"nullable": None}
        }

    def test_rejects_an_ambiguous_reference_instead_of_choosing_a_target(self):
        source = _union_tool(
            {"anyOf": [OBJECT_BRANCH, {"$ref": "#twice"}]},
            {
                "A": {"$anchor": "twice", "type": "string"},
                "B": {"$anchor": "twice", "type": "object"},
            },
        )
        with pytest.raises(InvalidSchemaError, match="Ambiguous JSON Schema resource"):
            to_strict_json_schema(source)

    def test_terminates_on_a_clause_that_contains_itself(self, monkeypatch):
        from composio.utils import strict_schema

        monkeypatch.setattr(strict_schema, "MAX_NODE_DEPTH", 32)
        clause: dict[str, object] = {}
        clause["allOf"] = [clause]
        with pytest.raises(ValueError, match="maximum nesting depth"):
            to_strict_json_schema(_union_tool({"anyOf": [clause]}))

    def test_one_answer_in_a_cycle_does_not_settle_another_too_early(self):
        source = {
            "type": "object",
            "properties": {
                "first": {"anyOf": [{"$ref": "#/$defs/Y"}, {"type": "string"}]},
                "second": {"anyOf": [{"$ref": "#/$defs/Y"}, OBJECT_BRANCH]},
                "third": {"anyOf": [{"$ref": "#/$defs/Z"}, OBJECT_BRANCH]},
            },
            # Each reaches the other, and only `Z` names an object.
            "$defs": {
                "Y": {"anyOf": [{"$ref": "#/$defs/Z"}]},
                "Z": {"anyOf": [{"$ref": "#/$defs/Y"}, OBJECT_BRANCH]},
            },
        }
        assert [issue.path for issue in _union_issues(source)] == [
            "properties.second",
            "properties.third",
            "$defs.Z",
        ]


class TestStrictOmissionPlan:
    def test_drops_only_the_nulls_the_projection_added(self):
        source = {
            "type": "object",
            "properties": {
                "required": {"type": "string"},
                "optional": {"type": "string"},
                "nullable": {"type": ["string", "null"]},
            },
            "required": ["required"],
        }
        plan = to_strict_json_schema(source).plan
        arguments = dict.fromkeys(("required", "optional", "nullable", "unknown"))

        assert plan.placeholders == {"#": ("optional",)}
        assert plan.owners == {}
        # The model was never offered null for `required`, so its null is an
        # error to report.
        assert omit_null_tool_arguments(arguments, source, plan) == dict.fromkeys(
            ("required", "nullable", "unknown")
        )
        assert omit_null_tool_arguments(arguments, source) == dict.fromkeys(
            ("nullable", "unknown")
        )

    def test_records_a_placeholder_only_the_one_of_conversion_made_acceptable(self):
        source = {
            "type": "object",
            "properties": {"value": {"oneOf": [{"type": "null"}, {"enum": [None]}]}},
        }
        assert _omit_both_ways({"value": None}, source) == [{}, {}]

    def test_is_not_capped_like_the_change_log(self):
        names = [f"p{index}" for index in range(80)]
        source = {
            "type": "object",
            "properties": {name: {"type": "string"} for name in names},
        }
        result = to_strict_json_schema(source)

        assert len(result.changes) == 50
        assert result.plan.placeholders["#"] == tuple(names)
        arguments = dict.fromkeys(names)
        assert omit_null_tool_arguments(arguments, source, result.plan) == {}

    def test_applies_to_a_copy_and_escapes_names_in_its_pointers(self):
        source = {
            "type": "object",
            "properties": {"a/b~c": OBJECT_BRANCH, "ref": {"$ref": "#/$defs/d%20e"}},
            "$defs": {"d e": OBJECT_BRANCH},
        }
        # Give every position its own node, as a parsed document has.
        source = json.loads(json.dumps(source))
        result = to_strict_json_schema(source)

        assert result.unsupported == []
        assert sorted(result.plan.placeholders) == [
            "#",
            "#/$defs/d e",
            "#/properties/a~1b~0c",
        ]
        arguments = {"a/b~c": {"x": None}, "ref": {"x": None}}
        assert omit_null_tool_arguments(
            arguments, copy.deepcopy(source), result.plan
        ) == {"a/b~c": {}, "ref": {}}

    def test_keeps_nulls_under_a_definition_the_projection_did_not_rewrite(self):
        source = {
            "type": "object",
            "properties": {"payload": {"$ref": "#/x-shapes/Union"}},
            "x-shapes": {"Union": {"anyOf": [OBJECT_BRANCH, {"type": "string"}]}},
        }
        arguments = {"payload": {"x": None}}
        plan = to_strict_json_schema(source).plan
        assert omit_null_tool_arguments(arguments, source, plan) == arguments


def _reference_chain(length, link, last):
    definitions = {
        f"B{index}": link({"$ref": f"#/$defs/B{index + 1}"})
        for index in range(length - 1)
    }
    return {**definitions, f"B{length - 1}": last}


class TestStrictUnionsAtScale:
    @pytest.mark.parametrize(
        ("entry", "definitions"),
        [
            pytest.param(
                "B0",
                _reference_chain(
                    50, lambda ref: {"anyOf": [ref, dict(ref)]}, {"type": "string"}
                ),
                id="50-level-diamond",
            ),
            pytest.param(
                "B0",
                _reference_chain(450, lambda ref: {"anyOf": [ref]}, {"type": "string"}),
                id="450-link-chain",
            ),
            pytest.param(
                "top",
                {
                    "top": {"anyOf": [{"$ref": f"#/$defs/b{i}"} for i in range(3000)]},
                    **{
                        f"b{i}": {
                            "anyOf": [{"$ref": "#/$defs/top"}, {"type": "string"}]
                        }
                        for i in range(3000)
                    },
                },
                id="3000-branch-cycle",
            ),
        ],
    )
    def test_classifies_in_linear_time(self, entry, definitions):
        source = _union_tool(
            {"anyOf": [OBJECT_BRANCH, {"$ref": f"#/$defs/{entry}"}]}, definitions
        )
        # CPU time, so other work on a busy machine does not count.
        start = time.process_time()
        assert to_strict_json_schema(source).unsupported == []
        elapsed = time.process_time() - start

        for omitted in _omit_both_ways({"payload": {"x": None}}, source):
            assert omitted == {"payload": {}}
        # Coverage makes the largest case take about a second, and a quadratic
        # classifier takes minutes, so the bound sits well clear of both.
        assert elapsed < 5

    def test_finds_an_object_at_the_end_of_a_long_chain(self):
        definitions = _reference_chain(450, lambda ref: {"anyOf": [ref]}, OBJECT_BRANCH)
        source = _union_tool(
            {"anyOf": [OBJECT_BRANCH, {"$ref": "#/$defs/B0"}]}, definitions
        )
        assert len(_union_issues(source)) == 1
