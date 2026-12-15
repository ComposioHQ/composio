import {
  APIError,
  AuthenticationError,
  BadRequestError,
  ConflictError,
  InternalServerError,
  NotFoundError,
  PermissionDeniedError,
  RateLimitError,
  UnprocessableEntityError,
  type APIErrorFields,
  type APIStatusError,
} from '@composio/client/effect';
import { Schema } from 'effect';

const JsonObject = Schema.Record(Schema.String, Schema.Unknown);

// Fields beyond the named ones (a validation failure's `errors`, say) are kept,
// so the rebuilt `APIError` carries the same body the backend sent.
export const ApiErrorEnvelope = Schema.StructWithRest(
  Schema.Struct({
    message: Schema.String,
    code: Schema.optional(Schema.Number),
    slug: Schema.optional(Schema.String),
    status: Schema.optional(Schema.Number),
    request_id: Schema.optional(Schema.String),
    suggested_fix: Schema.optional(Schema.String),
  }),
  [JsonObject]
);

/**
 * The error `@composio/client` fails with for the same backend response, for a
 * response the CLI received without the client (relayed by the Dashboard, or
 * fetched by `composio run`'s `proxy()`), so error mapping, connection tips,
 * telemetry and the client's own guards need no second code path. The status
 * classes and the message follow the client's own rules.
 */
export const relayedApiError = (
  method: string,
  url: string,
  status: number,
  envelope: Schema.Schema.Type<typeof ApiErrorEnvelope>
): APIStatusError => {
  const body = { error: envelope };
  const fields: APIErrorFields = {
    message: `${status} ${JSON.stringify(body)}`,
    method,
    url,
    status,
    requestId: envelope.request_id,
    details:
      envelope.code !== undefined && envelope.slug !== undefined && envelope.status !== undefined
        ? {
            ...envelope,
            code: envelope.code,
            slug: envelope.slug,
            status: envelope.status,
          }
        : undefined,
    body,
  };

  if (status === 400) return new BadRequestError(fields);

  if (status === 401) return new AuthenticationError(fields);

  if (status === 403) return new PermissionDeniedError(fields);

  if (status === 404) return new NotFoundError(fields);

  if (status === 409) return new ConflictError(fields);

  if (status === 422) return new UnprocessableEntityError(fields);

  if (status === 429) return new RateLimitError(fields);

  if (status >= 500) return new InternalServerError(fields);

  return new APIError(fields);
};
