/**
 * The HTTP server behind the mock Composio APIs that the CLI e2e suites start
 * on the host and point the containerised binary at.
 *
 * Each mock answers with a plain Effect handler; this module runs it on Bun's
 * HTTP server and hands the suites a Promise API, since `bun:test` hooks drive
 * them.
 */

import * as BunHttpServer from '@effect/platform-bun/BunHttpServer';
import { Effect, Exit, Scope } from 'effect';
import { HttpServerRequest, HttpServerResponse } from 'effect/http';
import { NetAddress } from 'effect/net';

export interface MockServer {
  readonly hostBaseUrl: string;
  readonly dockerBaseUrl: string;
  readonly close: () => Promise<void>;
}

export interface MockServerOptions {
  readonly host?: string;
  readonly port?: number;
}

/** A JSON answer; a 204 carries the content type and no body. */
export const sendJson = (status: number, body: unknown) =>
  status === 204
    ? HttpServerResponse.empty({ status, headers: { 'content-type': 'application/json' } })
    : HttpServerResponse.jsonUnsafe(body, { status });

/** The request's path and query, against a placeholder origin. */
export const requestUrl = (request: HttpServerRequest.HttpServerRequest) =>
  new URL(request.url, 'http://127.0.0.1');

/**
 * Listens on `options.host` (all interfaces by default) and `options.port`
 * (a free one by default) and answers every request with `handle`. `name`
 * names the server in a bind failure.
 */
export const startMockServer = (
  name: string,
  handle: (
    request: HttpServerRequest.HttpServerRequest
  ) => Effect.Effect<HttpServerResponse.HttpServerResponse>,
  options: MockServerOptions = {}
): Promise<MockServer> =>
  Effect.runPromise(
    Effect.gen(function* () {
      const scope = yield* Scope.make();
      const address = yield* Effect.gen(function* () {
        const server = yield* BunHttpServer.make({
          hostname: options.host ?? '0.0.0.0',
          port: options.port ?? 0,
        });

        yield* server.serve(Effect.flatMap(HttpServerRequest.HttpServerRequest, handle));
        return server.address;
      }).pipe(
        Scope.provide(scope),
        Effect.onError(() => Scope.close(scope, Exit.void))
      );

      if (!NetAddress.isInetAddress(address)) {
        yield* Scope.close(scope, Exit.void);
        return yield* Effect.fail(new Error(`Failed to bind ${name} to a TCP port`));
      }

      return {
        hostBaseUrl: `http://127.0.0.1:${address.port}`,
        dockerBaseUrl: `http://host.docker.internal:${address.port}`,
        close: () => Effect.runPromise(Scope.close(scope, Exit.void)),
      };
    })
  );
