import { type Duration, Effect } from 'effect';
import { FetchHttpClient, HttpClient, type Headers, type HttpClientRequest } from 'effect/http';

/** A response's status and headers with its whole body. */
export interface Answer {
  readonly status: number;
  readonly headers: Headers.Headers;
  readonly text: string;
}

/**
 * Sends `request` and reads its whole body within `timeout`, so a response that stalls after its
 * headers times out too. Redirects fail instead of being followed, so a 3xx cannot carry the
 * request's credentials to the host its Location names.
 */
export const fetchText = (request: HttpClientRequest.HttpClientRequest, timeout: Duration.Input) =>
  Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient;
    const response = yield* client.execute(request);

    return {
      status: response.status,
      headers: response.headers,
      text: yield* response.text,
    } satisfies Answer;
  }).pipe(
    Effect.provideService(FetchHttpClient.RequestInit, { redirect: 'error' }),
    Effect.timeout(timeout)
  );
