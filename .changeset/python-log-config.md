---
'@composio/python-sdk': patch
---

Fix crashes caused by logging configuration. An empty or invalid `COMPOSIO_LOG_VERBOSITY` no longer breaks `import composio`, out-of-range verbosity values use the nearest valid level, and `Composio(logger=...)` accepts loggers with any numeric level.
