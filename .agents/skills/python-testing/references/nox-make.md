# Python Verification

## Setup

From `python/`:

```bash
mise install ty
make env
source .venv/bin/activate
```

## Make Targets

```bash
make fmt
make chk
make tst
make snt
make type_inference
make build
```

Friendly aliases exist for the short names: `make format` (fmt), `make check` (chk), `make test` (tst), `make sanity` (snt).

## Nox Sessions

Current sessions include:

- `fmt`: Ruff import fixes and formatting.
- `chk`: Ruff check and ty.
- `chk_examples`: type-check example scripts against the local SDK.
- `fix`: Ruff automatic fixes.
- `type_inference`: provider return-type inference checks.
- `tst`: pytest test suite, plus the `openai_agents` and `claude_agent_sdk` provider package tests.
- `tst_autogen`: Autogen regressions in an isolated protobuf-compatible environment.
- `snt`: sanity tests.

When adding or renaming provider packages, inspect the explicit provider install lists in the `tst` and `type_inference` sessions (and `.github/workflows/py.test.yml`), and the `type_inference` checked test-file list.

Use rule-specific `# ty: ignore[rule]` comments to suppress known diagnostics
on the affected lines.

## Test Placement

- Core tests live under `python/tests/`.
- Use existing fixtures from `python/tests/conftest.py`.
- Provider behavior should include provider-specific tests when applicable.

For SDK or provider changes affecting Python I/O, cover both clients and their actual framework invocation or transport boundaries.
