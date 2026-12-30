import { Schema } from 'effect';

/** The HTTP methods a proxied call can use. */
export const PROXY_METHODS = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'] as const;

/**
 * What `proxy()` in a `composio run` script writes to the stdin of `composio internal proxy` for
 * each request. Both ends come from the same CLI release, so it can change between releases.
 */
export const RunProxyRequest = Schema.Struct({
  toolkit: Schema.NonEmptyString,
  /** Connected account alias, word_id, or id; absent for the toolkit's default account. */
  account: Schema.optional(Schema.NonEmptyString),
  endpoint: Schema.NonEmptyString,
  method: Schema.Literals(PROXY_METHODS),
  parameters: Schema.Array(
    Schema.Struct({ name: Schema.String, type: Schema.Literal('header'), value: Schema.String })
  ),
  body: Schema.optional(Schema.Unknown),
});
export type RunProxyRequest = typeof RunProxyRequest.Type;

/** What that command prints for a call that got a response, whatever its status. */
export const RunProxyResponse = Schema.Struct({
  successful: Schema.Literal(true),
  headers: Schema.optional(Schema.Record(Schema.String, Schema.String)),
  binary_data: Schema.optional(Schema.Struct({ url: Schema.optional(Schema.String) })),
  data: Schema.optional(Schema.Unknown),
  status: Schema.optional(Schema.Number),
});
export type RunProxyResponse = typeof RunProxyResponse.Type;
