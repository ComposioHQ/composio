# What the SDK sends

`@composio/core` talks to one service: the Composio API at the `baseURL` you configure. Besides the request itself, it sends two kinds of metadata there.

## Identity headers

Every request to the API carries headers that describe the SDK, not you or your users:

| Header                | Value                                                                  |
| --------------------- | ---------------------------------------------------------------------- |
| `x-client-provenance` | `@composio/core`                                                       |
| `x-client-version`    | The `@composio/core` version                                           |
| `x-sdk-version`       | The `@composio/core` version                                           |
| `x-source`            | `TYPESCRIPT_SDK`                                                       |
| `x-framework`         | The provider's `name`, such as `openai`, or `unknown`                  |
| `x-runtime`           | The detected runtime environment                                       |
| `x-runtime-version`   | The runtime version, when the runtime reports one (Node.js, Bun, Deno) |

The underlying `@composio/client` also sends `x-client-library`, `x-client-library-version`, `x-client-language` and `x-client-runtime`. None of these headers go to any other origin, such as a presigned file-storage URL.

## Client observations

The SDK also reports what the API cannot see from its side: how long requests took as seen by your process, requests that never reached the API (DNS, TLS, connection resets, timeouts), and errors raised inside SDK code, such as a custom tool or a modifier that throws.

These observations are kept in memory and attached to the next request to the API as the `x-composio-client-telemetry` header. There is no separate endpoint and nothing is sent in the background. Observations still buffered when the process exits are discarded.

The header value is JSON of at most 4096 bytes holding up to 10 observations. The SDK buffers at most 50; when the buffer is full it drops the oldest and counts it in `dropped`.

```json
{
  "v": 1,
  "dropped": 0,
  "observations": [
    {
      "kind": "request",
      "method": "POST",
      "route": "/api/v3/tools/execute/:id",
      "request_id": "<x-request-id of the response>",
      "duration_ms": 812,
      "outcome": "ok",
      "http_status": 200,
      "attempts": 1,
      "age_ms": 1500
    },
    {
      "kind": "local",
      "operation": "tools.execute",
      "outcome": "local_error",
      "error_class": "ComposioToolExecutionError",
      "duration_ms": 3,
      "age_ms": 200
    }
  ]
}
```

| Field         | Meaning                                                                                                                                                                         |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `kind`        | `request` for an HTTP request to the API, `local` for an error raised inside SDK code                                                                                           |
| `method`      | HTTP method (`request` only)                                                                                                                                                    |
| `route`       | URL path without the query; each segment that is not a version or a lowercase resource name is replaced with `:id` (`request` only)                                             |
| `request_id`  | The response's `x-request-id`, when there is one (`request` only)                                                                                                               |
| `operation`   | The SDK method the error escaped, such as `tools.execute` (`local` only)                                                                                                        |
| `duration_ms` | Wall time of the request or the SDK call                                                                                                                                        |
| `outcome`     | `ok` (status below 400), `http_error` (400 or above), `network_error` (no response), `timeout` (the client's timeout fired), `aborted` (the caller cancelled), or `local_error` |
| `http_status` | Response status, when a response arrived                                                                                                                                        |
| `error_class` | The error's class name, such as `TypeError`, or `unknown`                                                                                                                       |
| `attempts`    | Always `1`: each retry of a request is its own observation                                                                                                                      |
| `age_ms`      | Milliseconds between the end of the observed call and sending the header                                                                                                        |

A local error is recorded once, under the outermost SDK method it escaped, and only when it did not come from an API response or a failed request, which the request observation already covers.

Observations never contain error messages, stack traces, tool arguments or results, query strings, identifiers from URL paths, API keys, or user IDs. Composio keeps them for 90 days and deletes them with your organization.

## Turning observations off

Pass `allowTracking: false`:

```typescript
import { Composio } from '@composio/core';

const composio = new Composio({ allowTracking: false });
```

Or set any of `COMPOSIO_DISABLE_TELEMETRY`, `DO_NOT_TRACK` or `TELEMETRY_DISABLED` to `1`, `true` or `yes`. The SDK reads the option and the environment once, when the `Composio` instance is constructed. Turning observations off does not change the identity headers.
