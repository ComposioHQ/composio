---
'@composio/core': minor
'@composio/python-sdk': minor
---

The SDKs now send client observations to the Composio API, attached to your own API requests rather than sent to a separate endpoint. Each observation is a request's method, route with IDs replaced by `:id`, status, outcome (`ok`, `http_error`, `network_error`, `timeout` or `aborted`), duration and `x-request-id`, or the class name of an error raised inside SDK code and the SDK method it escaped. They are kept in memory and attached to the next request to the API origin as the `x-composio-client-telemetry` header, at most 10 observations and 4096 bytes per request. They never contain error messages, stack traces, tool arguments or results, query strings, API keys, or user IDs.

To turn them off, pass `allowTracking: false` (TypeScript) or `allow_tracking=False` (Python), or set `COMPOSIO_DISABLE_TELEMETRY`, `DO_NOT_TRACK` or `TELEMETRY_DISABLED` to `1`, `true` or `yes`. In Python, the `composio.core.models.base.allow_tracking` context variable set to `False` also turns them off, and a client given its own `http_client` sends none.

In TypeScript, every async method of `tools`, `toolkits`, `triggers`, `connectedAccounts`, `authConfigs`, `sessions`, `files` and `mcp`, and the provider's `wrapTool`, `wrapTools` and `executeTool`, is now an own-property wrapper that records the error class before rethrowing it unchanged. In Python, `tools.execute`, `tools.get`, `triggers.subscribe` and session file `upload` and `download` are wrapped the same way.
