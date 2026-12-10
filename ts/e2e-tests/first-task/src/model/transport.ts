/**
 * The one HTTP path every wire adapter and catalog lookup goes through: a JSON request, a
 * per-attempt timeout, typed failures, backoff on infrastructure errors, and a Schema at
 * the response boundary.
 */
import { Duration, Effect, Schedule, Schema } from 'effect';
import { type HttpClient, HttpClientRequest } from 'effect/http';
import { firstTaskConfig } from '../config';
import { ModelError } from '../services';
import { classifyFailure, isRetryable } from './errors';

export interface TransportPolicy {
  /** One attempt may take this long before it fails as `timeout`. */
  readonly requestTimeout: Duration.Input;
  /** Extra attempts after an infrastructure failure. A timeout is never retried. */
  readonly retries: number;
  /** First backoff delay; it doubles per retry. */
  readonly retryBase: Duration.Input;
}

export const policyFromConfig = (): TransportPolicy => ({
  requestTimeout: Duration.seconds(firstTaskConfig.budget.modelRequestTimeoutSeconds),
  retries: firstTaskConfig.budget.infraRetries,
  retryBase: Duration.seconds(1),
});

export interface JsonRequest {
  readonly method: 'GET' | 'POST';
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body?: unknown;
}

/** A schema whose decoding needs no services, which is every schema in this package. */
export type BodySchema<A> = Schema.Codec<A, unknown, never, unknown>;

export interface Transport {
  readonly httpClient: HttpClient.HttpClient;
  readonly policy: TransportPolicy;
  /** Sends the request and decodes a 2xx body. `model` only labels the error. */
  readonly json: <A>(
    request: JsonRequest,
    schema: BodySchema<A>,
    model: string
  ) => Effect.Effect<A, ModelError>;
}

const describeSchemaError = (error: Schema.SchemaError): string => {
  const text = String(error);

  return text.length > 400 ? `${text.slice(0, 400)}…` : text;
};

export const makeTransport = (
  client: HttpClient.HttpClient,
  policy: TransportPolicy
): Transport => ({
  httpClient: client,
  policy,
  json: (request, schema, model) => {
    const decodeBody = Schema.decodeUnknownEffect(Schema.fromJsonString(schema));
    const prepared = (
      request.method === 'GET'
        ? HttpClientRequest.get(request.url)
        : HttpClientRequest.post(request.url)
    ).pipe(
      HttpClientRequest.setHeaders(request.headers),
      HttpClientRequest.acceptJson,
      request.body === undefined ? self => self : HttpClientRequest.bodyJsonUnsafe(request.body)
    );
    const attempt = Effect.gen(function* () {
      const response = yield* client.execute(prepared);
      const text = yield* response.text;

      return { status: response.status, text };
    }).pipe(
      Effect.mapError(
        cause =>
          new ModelError({
            kind: 'provider-error',
            model,
            status: null,
            message: `no response: ${cause.message}`,
            cause,
          })
      ),
      Effect.timeoutOrElse({
        duration: policy.requestTimeout,
        orElse: () =>
          Effect.fail(
            new ModelError({
              kind: 'timeout',
              model,
              status: null,
              message: `no complete response within ${Duration.format(Duration.fromInputUnsafe(policy.requestTimeout))}`,
            })
          ),
      }),
      Effect.flatMap(({ status, text }) =>
        status >= 200 && status < 300
          ? decodeBody(text).pipe(
              Effect.mapError(
                cause =>
                  new ModelError({
                    kind: 'malformed-response',
                    model,
                    status,
                    message: `the response body did not decode: ${describeSchemaError(cause)}`,
                    cause,
                  })
              )
            )
          : Effect.fail(classifyFailure(model, status, text))
      )
    );

    return attempt.pipe(
      Effect.retry({
        schedule: Schedule.exponential(policy.retryBase),
        times: policy.retries,
        while: isRetryable,
      })
    );
  },
});
