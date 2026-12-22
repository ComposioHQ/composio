---
name: python-sdk
description: Implement or modify Python SDK behavior under python/composio, including tools, toolkits, sessions, auth configs, connected accounts, client integration, and shared Python models. Use for Python core runtime/API work; pair with python-testing and cross-sdk-parity when TypeScript must match.
---

# Python SDK

Use this skill for Python SDK implementation work.

Read `references/sdk-layout.md` before editing `python/composio`.

Define every public method with `def` or `async def` that delegates to the client. Don't bind one in `__init__` or declare it as a `Callable` attribute; `scripts/check_public_methods.py` fails the lint check on both.
