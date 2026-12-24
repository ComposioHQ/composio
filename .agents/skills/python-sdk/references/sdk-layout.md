# Python SDK Layout

## Key Areas

- `python/composio/`: core Python SDK.
- `python/tests/`: pytest coverage.
- `python/providers/`: provider packages.
- `python/scripts/`: release and maintenance scripts.
- `python/config/`: Ruff and pytest config.
- `python/ty.toml`: Python type checking config.

## Patterns

- Preserve Python naming conventions.
- Keep provider-specific behavior out of core unless it is part of the shared abstraction.
- Add local types rather than importing churn-prone generated-client internals when a small typed shape is enough.
- Check TypeScript parity for shared SDK concepts.
- Define every public method with `def` (or `async def`), with its own signature and docstring, and delegate to the client inside it. Never bind a public method in `__init__` (`self.get = self._client.x.retrieve`, `self.enable = functools.partial(...)`, a lambda) or declare it as a `Callable` class attribute: the SDK reference generator reads those as attributes and drops them, and IDEs show the generated client's signature instead. `scripts/check_public_methods.py` enforces this in `nox -s chk`; a line that must stay an attribute takes `# public-method-check: ignore -- <reason>`.

## Setup And Checks

Run from `python/`:

```bash
make env
source .venv/bin/activate
make chk
make tst
```
