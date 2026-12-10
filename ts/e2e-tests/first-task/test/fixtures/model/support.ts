/**
 * Shared by the model and AIMock tests: an `Endpoints` that points at a local server, an
 * HTTP client that keeps what was sent, and the layers a replayed conversation needs.
 */
import * as BunFileSystem from '@effect/platform-bun/BunFileSystem';
import * as BunPath from '@effect/platform-bun/BunPath';
import { Effect, Layer } from 'effect';
import { FetchHttpClient, type HttpClient } from 'effect/http';
import { join } from 'node:path';
import {
  firstTaskConfig,
  modelByLabel,
  type ModelConfig,
  type Provider,
} from '../../../src/config';
import type { ToolDefinition } from '../../../src/domain';
import { makeModelClient } from '../../../src/model/client';
import type { TransportPolicy } from '../../../src/model/transport';
import {
  Endpoints,
  HostError,
  type ModelClient,
  type ModelError,
  SdkDriverError,
} from '../../../src/services';

export const FIXTURES = import.meta.dir;

export const fixturesDir = (name: string): string => join(FIXTURES, name);

export const platform = Layer.mergeAll(BunFileSystem.layer, BunPath.layer);

/** The first configured model of a provider that has a catalog ID. */
export const modelOf = (provider: Provider): ModelConfig => {
  const model = firstTaskConfig.models.find(
    candidate => candidate.provider === provider && candidate.catalogId !== null
  );

  if (model === undefined) throw new Error(`no resolvable ${provider} model in the config`);

  return model;
};

export const modelLabelled = (label: string): ModelConfig => {
  const model = modelByLabel(label);

  if (model === undefined) throw new Error(`no model labelled ${label} in the config`);

  return model;
};

export const lookupTool: ToolDefinition = {
  name: 'lookup_story',
  description: 'Returns the Hacker News story at a rank on the front page.',
  inputSchema: {
    type: 'object',
    properties: { rank: { type: 'integer', description: '1 is the top story.' } },
    required: ['rank'],
  },
};

export interface Sent {
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
  // Request bodies are read by tests that know the wire they asserted on.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly body: any;
}

const bodyText = (body: unknown): string => {
  if (typeof body === 'string') return body;

  if (body instanceof Uint8Array) return new TextDecoder().decode(body);

  return '';
};

/** An HTTP client over the real `fetch` that appends every request it sends to `sent`. */
export const capturingHttp = (sent: Array<Sent>): Layer.Layer<HttpClient.HttpClient> => {
  const capture = (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const text = bodyText(init?.body);

    sent.push({
      url: input instanceof Request ? input.url : String(input),
      headers: Object.fromEntries(new Headers(init?.headers).entries()),
      body: text === '' ? undefined : JSON.parse(text),
    });
    return fetch(input, init);
  };

  return FetchHttpClient.layer.pipe(
    Layer.provide(
      Layer.succeed(FetchHttpClient.Fetch, Object.assign(capture, { preconnect: fetch.preconnect }))
    )
  );
};

export interface EndpointSource {
  readonly mode: 'live' | 'record' | 'replay';
  readonly providerBaseUrl: (provider: Provider) => string;
  readonly providerCredential: (provider: Provider) => Effect.Effect<string, ModelError>;
}

export const endpointsOf = (source: EndpointSource): Layer.Layer<Endpoints> =>
  Layer.succeed(
    Endpoints,
    Endpoints.of({
      mode: source.mode,
      composioBaseUrl: firstTaskConfig.environment.composioBaseUrl,
      composioWebUrl: firstTaskConfig.environment.composioWebUrl,
      providerBaseUrl: source.providerBaseUrl,
      providerCredential: source.providerCredential,
      composioProjectKey: Effect.fail(
        new SdkDriverError({
          entryPoint: 'none',
          operation: 'credential',
          message: 'model tests never open an SDK session',
        })
      ),
      composioUserKey: Effect.fail(
        new HostError({
          host: 'none',
          kind: 'missing-credential',
          message: 'model tests never start a host',
        })
      ),
    })
  );

export interface StubRequest {
  readonly method: string;
  readonly path: string;
  readonly search: string;
  readonly headers: Headers;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly body: any;
}

export interface Stub {
  readonly url: string;
  readonly requests: ReadonlyArray<StubRequest>;
  readonly stop: () => Promise<void>;
}

/** A loopback stand-in for a provider. `respond` sees every request, in order. */
export const startStub = (
  respond: (request: StubRequest, index: number) => Response | Promise<Response>
): Stub => {
  const requests: Array<StubRequest> = [];
  const server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch: async incoming => {
      const url = new URL(incoming.url);
      const text = await incoming.text();
      const request: StubRequest = {
        method: incoming.method,
        path: url.pathname,
        search: url.search,
        headers: incoming.headers,
        body: text === '' ? undefined : JSON.parse(text),
      };

      requests.push(request);
      return respond(request, requests.length - 1);
    },
  });

  return {
    url: `http://127.0.0.1:${server.port}`,
    requests,
    stop: () => server.stop(true),
  };
};

export const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

/** An `Endpoints` source that sends every provider to one local origin. */
export const stubSource = (url: string): EndpointSource => ({
  mode: 'live',
  providerBaseUrl: () => url,
  providerCredential: () => Effect.succeed('test-credential'),
});

export interface SseEvent {
  readonly event: string | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly data: any;
}

/** An SSE body as its JSON events. `done` is the Chat Completions terminator. */
export type ParsedSse = { readonly events: ReadonlyArray<SseEvent>; readonly done: boolean };

/** Splits an SSE body into its JSON events. `done` is the Chat Completions terminator. */
export const parseSse = (text: string): ParsedSse => {
  const frames = text
    .split(/\r?\n\r?\n/)
    .map(frame => frame.split(/\r?\n/).filter(line => line !== '' && !line.startsWith(':')))
    .filter(lines => lines.length > 0)
    .map(lines => ({
      event:
        lines
          .find(line => line.startsWith('event:'))
          ?.slice('event:'.length)
          .trim() ?? null,
      data: lines
        .filter(line => line.startsWith('data:'))
        .map(line => line.slice('data:'.length).trim())
        .join('\n'),
    }));

  return {
    done: frames.some(frame => frame.data === '[DONE]'),
    events: frames
      .filter(frame => frame.data !== '' && frame.data !== '[DONE]')
      .map(frame => ({ event: frame.event, data: JSON.parse(frame.data) })),
  };
};

/** A fast policy: tests wait for neither the configured timeout nor a real backoff. */
export const testPolicy: TransportPolicy = {
  requestTimeout: '5 seconds',
  retries: 0,
  retryBase: '10 millis',
};

/** `ModelClient` against `source`, keeping every request in `sent`. */
export const modelClient = (
  source: EndpointSource,
  sent: Array<Sent> = [],
  policy: Partial<TransportPolicy> = {}
): Layer.Layer<ModelClient> =>
  makeModelClient({ ...testPolicy, ...policy }).pipe(
    Layer.provide(Layer.mergeAll(endpointsOf(source), capturingHttp(sent)))
  );
