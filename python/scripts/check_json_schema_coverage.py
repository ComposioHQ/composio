"""Require every schema runtime module to cover all lines and branches.

Run from python/ after pytest --cov --cov-config=config/coverage-json-schema.toml
--cov-report=json:<report>.json, then pass that report to this script.
"""

import json
import sys
from pathlib import Path

MODULES = {
    "json_schema.py",
    "schema_contract_constants.py",
    "schema_converter.py",
    "schema_defaults.py",
    "schema_extensions.py",
    "schema_formats.py",
    "schema_patterns.py",
    "schema_pattern_translation.py",
    "schema_policy.py",
    "schema_positions.py",
    "schema_references.py",
    "schema_shapes.py",
    "shared.py",
    "strict_schema.py",
}


def main(report: Path) -> int:
    files = json.loads(report.read_text())["files"]
    missing = set(MODULES)
    failures = []
    for name, data in files.items():
        module = Path(name).name
        if module not in MODULES:
            continue
        missing.discard(module)
        summary = data["summary"]
        if summary["missing_lines"] or summary["missing_branches"]:
            failures.append(
                f"{module}: {summary['missing_lines']} lines and {summary['missing_branches']} branches uncovered"
            )
    failures.extend(
        f"{module}: absent from coverage report" for module in sorted(missing)
    )
    for failure in failures:
        print(failure, file=sys.stderr)
    return int(bool(failures))


if __name__ == "__main__":
    raise SystemExit(main(Path(sys.argv[1])))
