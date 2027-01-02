---
'@composio/python-sdk': minor
---

Converted tool schemas now validate against the JSON Schema document itself instead of a translation into Pydantic constraints.

- `json_schema_to_pydantic_type()` still returns a `BaseModel` for object schemas with named properties. Objects inside arrays and unions now validate to plain dictionaries instead of generated models, so read them with `value["field"]`.
- Annotations for other schemas carry a plain Python type such as `str` or `List` for introspection. Read constraints from `json_schema_from_pydantic_type()` instead of the annotation's Pydantic metadata.
- `json_schema_to_model()` accepts properties whose names Pydantic reserves, such as `model_config`.
