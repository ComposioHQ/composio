"""Answer schema questions with the Python SDK, for ``check-sdk-parity.ts``.

Reads one ``{"schema": ..., "instances": [...]}`` document per line and writes
one answer per line: ``"rejected"`` when construction refuses the schema, or a
list of booleans. Anything else the SDK does is reported as a crash.
"""

import json
import sys
import typing as t

from composio.exceptions import ComposioError
from composio.utils.schema_converter import json_schema_to_pydantic_type
from pydantic import TypeAdapter, ValidationError


def _as_floats(value: t.Any) -> t.Any:
    """``value`` with every integer spelled as a float, which JSON cannot tell apart."""
    if isinstance(value, int) and not isinstance(value, bool):
        return float(value)
    if isinstance(value, list):
        return [_as_floats(item) for item in value]
    if isinstance(value, dict):
        return {key: _as_floats(item) for key, item in value.items()}
    return value


def _answer(question: t.Dict[str, t.Any]) -> t.Any:
    try:
        adapter = TypeAdapter(json_schema_to_pydantic_type(question["schema"]))
    except (ComposioError, ValueError):
        return "rejected"
    except Exception as error:
        return f"crash: {error!r}"

    def accepts(value: t.Any) -> bool:
        try:
            adapter.validate_python(value)
        except ValidationError:
            return False
        return True

    answers = []
    for instance in question["instances"]:
        try:
            accepted = accepts(instance)
            if accepts(_as_floats(instance)) != accepted:
                return f"crash: 1 and 1.0 differ in {json.dumps(instance)}"
        except Exception as error:
            return f"crash: {error!r}"
        answers.append(accepted)
    return answers


for line in sys.stdin:
    print(json.dumps(_answer(json.loads(line))))
