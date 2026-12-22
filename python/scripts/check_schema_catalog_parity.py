#!/usr/bin/env python3
"""Evaluate Composio tool input_parameters schemas with the Python SDK.

Emits one canonical JSON object per unique tool slug so the TypeScript parity
checker can compare ``prepare_json_schema_object_policy`` and
``to_strict_json_schema`` outputs byte for byte.
"""

from __future__ import annotations

import argparse
import gzip
import json
import sys
import typing as t
from pathlib import Path

from composio.utils.schema_policy import prepare_json_schema_object_policy
from composio.utils.strict_schema import to_strict_json_schema


def _open_catalog(path: Path) -> t.TextIO:
    if path.suffix == ".gz":
        return gzip.open(path, "rt", encoding="utf-8")
    return path.open("r", encoding="utf-8")


def _evaluate_policy(schema: t.Any) -> dict[str, t.Any]:
    try:
        prepared = prepare_json_schema_object_policy(schema)
    except Exception as exc:  # noqa: BLE001 - parity captures any construction failure
        return {
            "ok": False,
            "code": getattr(exc, "code", None),
            "error": type(exc).__name__,
        }
    return {"ok": True, "schema": prepared}


def _evaluate_strict(schema: t.Any) -> dict[str, t.Any]:
    try:
        result = to_strict_json_schema(schema)
    except Exception as exc:  # noqa: BLE001 - parity captures any projection failure
        return {
            "ok": False,
            "code": getattr(exc, "code", None),
            "error": type(exc).__name__,
        }
    return {
        "ok": True,
        "schema": result.schema,
        "unsupported": [[item.path, item.keyword] for item in result.unsupported],
        "changes": [[item.path, item.reason] for item in result.changes],
        "plan": {
            "placeholders": {
                pointer: list(names)
                for pointer, names in result.plan.placeholders.items()
            },
            "owners": {
                pointer: dict(owner) for pointer, owner in result.plan.owners.items()
            },
        },
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Evaluate a JSONL/JSONL.GZ tool catalog with the Python SDK."
    )
    parser.add_argument("--catalog", required=True, help="Path to tools.jsonl(.gz)")
    parser.add_argument("--offset", type=int, default=0, help="Unique tools to skip")
    parser.add_argument(
        "--limit",
        type=int,
        default=0,
        help="Maximum unique tools to evaluate (0 = all)",
    )
    parser.add_argument("--out", default="", help="Optional output file path")
    args = parser.parse_args(argv)

    catalog_path = Path(args.catalog)
    seen: set[str] = set()
    index = 0
    written = 0

    out_fh: t.TextIO = (
        Path(args.out).open("w", encoding="utf-8") if args.out else sys.stdout
    )
    try:
        with _open_catalog(catalog_path) as fh:
            for raw_line in fh:
                line = raw_line.strip()
                if not line:
                    continue
                row = json.loads(line)
                slug = str(row.get("slug", f"row-{index}"))
                if slug in seen:
                    continue
                seen.add(slug)
                if index < args.offset:
                    index += 1
                    continue
                index += 1
                schema = row.get("input_parameters")
                record = {
                    "slug": slug,
                    "policy": _evaluate_policy(schema),
                    "strict": _evaluate_strict(schema),
                }
                out_fh.write(
                    json.dumps(
                        record,
                        sort_keys=True,
                        separators=(",", ":"),
                        ensure_ascii=False,
                    )
                    + "\n"
                )
                written += 1
                if args.limit > 0 and written >= args.limit:
                    break
    finally:
        if args.out:
            out_fh.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
