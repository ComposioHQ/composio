import {
  // eslint-disable-next-line no-restricted-imports -- this module is the one place the client is built
  make as makeComposioClient,
  type ComposioClientOptions,
  type ComposioClientShape,
} from '@composio/client/effect';
import { HttpClient, HttpClientRequest } from 'effect/http';
import { cliClientIdentity } from './client-provenance';

/**
 * A client from `@composio/client/effect` as the CLI builds every one: with the CLI's identity,
 * no retry unless a call asks for one, and the agent session headers sent to `baseURL`'s origin
 * only. `ComposioClientSingleton` builds the CLI's clients with it, and `composio run`'s companion
 * runtime, which has no CLI services, builds its own. Throws the client's `ConfigurationError` for
 * a base URL or header it refuses.
 */
export const buildCliComposioClient = (params: {
  readonly auth: ComposioClientOptions['auth'];
  readonly scope?: ComposioClientOptions['scope'];
  readonly baseURL: string;
  readonly defaultHeaders?: Readonly<Record<string, string>>;
  readonly agentSessionHeaders?: Readonly<Record<string, string>>;
  readonly schemas?: ComposioClientOptions['schemas'];
  readonly httpClient: HttpClient.HttpClient;
}): ComposioClientShape => {
  const sessionHeaders = params.agentSessionHeaders ?? {};
  const sessionHeaderNames = Object.keys(sessionHeaders);
  const origin = URL.parse(params.baseURL)?.origin;
  // The client rebuilds default headers on each redirect hop. Scope the session headers where
  // each request is handed to the transport.
  const transport = HttpClient.mapRequest(params.httpClient, request =>
    sessionHeaderNames.length === 0 || URL.parse(request.url, params.baseURL)?.origin === origin
      ? request
      : sessionHeaderNames.reduce(HttpClientRequest.removeHeader, request)
  );

  return makeComposioClient(
    {
      auth: params.auth,
      scope: params.scope,
      baseURL: params.baseURL,
      // Preserve support for explicitly configured HTTP backends.
      allowInsecureHTTP: true,
      // The identity headers come from here; the client refuses them in `defaultHeaders`.
      identity: cliClientIdentity(),
      defaultHeaders: { ...params.defaultHeaders, ...sessionHeaders },
      // Only a call that passes `idempotent` is retried.
      maxRetries: 0,
      ...(params.schemas === undefined ? {} : { schemas: params.schemas }),
    },
    transport
  );
};
