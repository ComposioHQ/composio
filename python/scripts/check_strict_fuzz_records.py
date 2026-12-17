"""Replay the TypeScript strict-mode fuzz records through the Python SDK.

Run from python/ on a file that ts/packages/core/scripts/strict-fuzz-records.ts
wrote:

    python scripts/check_strict_fuzz_records.py records.jsonl

Every record must hold in both SDKs: TypeScript accepts the arguments it
restored, Python derives the same strict schema and restores the same
arguments, and Python accepts them too. Exits 1 on any mismatch, on a file it
cannot read, and on a file with no records.
"""

import json
import sys
import typing as t
from pathlib import Path

from composio.utils.schema_converter import _validate_json_schema
from composio.utils.strict_schema import omit_null_tool_arguments, to_strict_json_schema

SHOWN = 5


class Mismatch(t.NamedTuple):
    kind: str
    record: dict[str, t.Any]
    typescript: t.Any
    python: t.Any


def same(left: t.Any, right: t.Any) -> bool:
    # `==` equates True with 1 and False with 0; JSON does not.
    return json.dumps(left, sort_keys=True) == json.dumps(right, sort_keys=True)


def rejection(source: dict[str, t.Any], arguments: t.Any) -> t.Optional[str]:
    """Why the SDK rejects ``arguments`` before execution, or None."""
    try:
        _validate_json_schema(source, source)(arguments)
    except ValueError as error:
        return str(error)
    return None


def check(record: dict[str, t.Any]) -> list[Mismatch]:
    source, restored = record["source"], record["restored"]
    strict = to_strict_json_schema(source)
    python_restored = omit_null_tool_arguments(record["arguments"], strict.source)
    reason = rejection(source, restored)
    mismatches = []
    if record["accepted"] is not True:
        mismatches.append(
            Mismatch("ts-rejects-restored", record, restored, python_restored)
        )
    if strict.unsupported:
        unsupported = [issue._asdict() for issue in strict.unsupported]
        mismatches.append(
            Mismatch("strict-mismatch", record, record["strict"], unsupported)
        )
    elif not same(strict.schema, record["strict"]):
        mismatches.append(
            Mismatch("strict-mismatch", record, record["strict"], strict.schema)
        )
    if not same(python_restored, restored):
        mismatches.append(
            Mismatch("restored-mismatch", record, restored, python_restored)
        )
    if reason is not None:
        mismatches.append(Mismatch("python-rejects-restored", record, restored, reason))
    return mismatches


def compact(value: t.Any) -> str:
    return json.dumps(value, separators=(",", ":"))


def describe(mismatch: Mismatch) -> str:
    record = mismatch.record
    return "\n".join(
        (
            f"{mismatch.kind} seed={record['seed']} index={record['index']}",
            f"  source: {compact(record['source'])}",
            f"  arguments: {compact(record['arguments'])}",
            f"  typescript: {compact(mismatch.typescript)}",
            f"  python: {compact(mismatch.python)}",
        )
    )


def main(path: Path) -> int:
    try:
        lines = path.read_text().splitlines()
        records = [json.loads(line) for line in lines if line.strip()]
    except (OSError, ValueError) as error:
        print(f"cannot read records from {path}: {error}", file=sys.stderr)
        return 1
    if not records:
        print(f"{path} holds no records", file=sys.stderr)
        return 1
    mismatches = [mismatch for record in records for mismatch in check(record)]
    print(f"checked {len(records)} records: {len(mismatches)} mismatches")
    for mismatch in mismatches[:SHOWN]:
        print(describe(mismatch))
    return int(bool(mismatches))


if __name__ == "__main__":
    raise SystemExit(main(Path(sys.argv[1])))
