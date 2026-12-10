/**
 * Where a run reaches the Composio backend and the model providers, in its three modes.
 *
 * LIVE: the real provider base URLs and the keys the process environment holds under the
 * names the config gives. A key that is absent fails only the request that needs it. The
 * project key is handed out only after the configured Composio origin answered a keyless
 * request itself, without redirecting elsewhere.
 *
 * RECORD: subject model traffic goes through one AIMock recorder, judge traffic through a
 * second one and Composio traffic through the backend recorder, so the three recordings
 * stay distinct. The real keys live inside the recorders; every caller holds a placeholder.
 *
 * REPLAY: both AIMocks replay strictly and the backend replays a cassette. No key exists,
 * every URL handed out is on the loopback interface, and `LoopbackOnlyHttpClient` refuses
 * any other host.
 *
 * Redirects. A credential is bound to the origin it was addressed to: `LiveHttpClient`
 * sends a request that carries one without following redirects and fails it on a 3xx, and
 * `LoopbackOnlyHttpClient` follows no redirect at all, so neither a key nor a replay can be
 * carried to another host by a `Location` header.
 */
import type { FileSystem } from 'effect';
import { Context, Data, Effect, Layer, Path, Schema, type Scope } from 'effect';
import {
  FetchHttpClient,
  HttpClient,
  HttpClientError,
  HttpClientRequest,
  type HttpClientResponse,
} from 'effect/http';
import {
  startBackendRecorder,
  type BodySanitizer,
  type Cassette,
  type RecorderReport,
} from './backend/recorder';
import { firstTaskConfig, type Provider } from './config';
import {
  startRecording,
  startReplay,
  type RecordingSummary,
  type ReplayReport as AimockReplayReport,
} from './llm/aimock';
import { localProxyKey } from './process';
import { scanFindings, restoreIdentities, scrub, scrubJson, SENSITIVE_HEADERS } from './scan/index';
import { Endpoints, HostError, ModelError, SdkDriverError, type EndpointsShape } from './services';

/** Where the judge model is reached. Kept apart from `Endpoints` so verdict traffic is recorded on its own. */
export class JudgeEndpoints extends Context.Service<JudgeEndpoints, EndpointsShape>()(
  'first-task/JudgeEndpoints'
) {}

export class EndpointsError extends Data.TaggedError('first-task/EndpointsError')<{
  readonly operation: 'prove-origin' | 'start-recorders' | 'start-replay' | 'finish';
  readonly message: string;
  readonly cause?: unknown;
}> {}

/** What a run's recorders or replayers saw, read once the subjects have stopped. */
export type Captured =
  | { readonly mode: 'live' }
  | {
      readonly mode: 'record';
      /** Null when no model request was made (a model-less variant, or no rubric was asked). */
      readonly llm: RecordingSummary | null;
      readonly judge: RecordingSummary | null;
      readonly backend: RecorderReport;
    }
  | {
      readonly mode: 'replay';
      readonly llm: AimockReplayReport;
      readonly judge: AimockReplayReport;
      readonly backend: RecorderReport;
    }
  /** The recorders or replayers could not report. The run itself still stands. */
  | { readonly mode: 'unfinished'; readonly message: string };

export interface CaptureShape {
  /** Call once, after every SDK process of the run has exited. */
  readonly finish: Effect.Effect<Captured, EndpointsError>;
}

export class Capture extends Context.Service<Capture, CaptureShape>()('first-task/Capture') {}

/** What a subject sends as its Composio key when a recorder or a replayer stands in for the backend. */
export const PLACEHOLDER_PROJECT_KEY = 'first-task-replay-placeholder';

const fromEnv = (name: string): string | null => {
  const value = process.env[name];

  return value === undefined || value === '' ? null : value;
};

const missingProviderKey = (provider: Provider): ModelError =>
  new ModelError({
    kind: 'missing-credential',
    model: provider,
    status: null,
    message: `${firstTaskConfig.providers[provider].credentialEnv} is not set`,
  });

const noUserKey = (why: string): HostError =>
  new HostError({
    host: 'composio-cli',
    kind: 'missing-credential',
    message: `${firstTaskConfig.environment.userKeyEnv} ${why}`,
  });

const noProjectKey = (message: string, cause?: unknown): SdkDriverError =>
  new SdkDriverError({ entryPoint: 'endpoints', operation: 'credential', message, cause });

export interface OriginProof {
  readonly origin: string;
  readonly proven: boolean;
  readonly status: number | null;
  readonly detail: string;
}

/** A path that exists on the backend and answers 401 without a key. */
const KEYLESS_PROBE_PATH = '/api/v3/toolkits/hackernews';

/**
 * Asks the configured Composio origin one question with no key attached. The origin is
 * proven when it answers itself: any status below 500 that is not a redirect. A redirect
 * could carry a key to another host, so it does not count.
 */
export const proveComposioOrigin: Effect.Effect<OriginProof, never, HttpClient.HttpClient> =
  Effect.gen(function* () {
    const origin = new URL(firstTaskConfig.environment.composioBaseUrl).origin;
    const client = yield* HttpClient.HttpClient;
    const answered = yield* client
      .execute(HttpClientRequest.get(`${origin}${KEYLESS_PROBE_PATH}`))
      .pipe(
        Effect.map((response: HttpClientResponse.HttpClientResponse) => response.status),
        Effect.timeoutOrElse({
          duration: '30 seconds',
          orElse: () => Effect.fail('no answer within 30 seconds' as const),
        }),
        Effect.result
      );

    if (answered._tag === 'Failure') {
      return {
        origin,
        proven: false,
        status: null,
        detail: `GET ${origin}${KEYLESS_PROBE_PATH} without a key got no answer: ${String(answered.failure)}`,
      };
    }

    const status = answered.success;
    const redirected = status >= 300 && status < 400;

    return {
      origin,
      proven: status < 500 && !redirected,
      status,
      detail: `GET ${origin}${KEYLESS_PROBE_PATH} without a key answered HTTP ${status}${
        redirected ? ', a redirect: no key is sent to an origin that points elsewhere' : ''
      }`,
    };
  }).pipe(Effect.provideService(FetchHttpClient.RequestInit, { redirect: 'manual' }));

const liveShape = (proof: Effect.Effect<OriginProof>): EndpointsShape => ({
  mode: 'live',
  composioBaseUrl: firstTaskConfig.environment.composioBaseUrl,
  composioWebUrl: firstTaskConfig.environment.composioWebUrl,
  providerBaseUrl: provider => firstTaskConfig.providers[provider].baseUrl,
  providerCredential: provider =>
    Effect.suspend(() => {
      const value = fromEnv(firstTaskConfig.providers[provider].credentialEnv);

      return value === null ? Effect.fail(missingProviderKey(provider)) : Effect.succeed(value);
    }),
  composioProjectKey: Effect.gen(function* () {
    const name = firstTaskConfig.environment.projectKeyEnv;
    const value = fromEnv(name);

    if (value === null) return yield* noProjectKey(`${name} is not set`);

    const proved = yield* proof;

    if (!proved.proven) {
      return yield* noProjectKey(
        `the Composio origin is not proven, so ${name} is not sent: ${proved.detail}`
      );
    }

    return value;
  }),
  composioUserKey: Effect.suspend(() => {
    const value = fromEnv(firstTaskConfig.environment.userKeyEnv);

    return value === null ? Effect.fail(noUserKey('is not set')) : Effect.succeed(value);
  }),
});

const liveCapture = Capture.of({ finish: Effect.succeed({ mode: 'live' }) });

/** LIVE. The origin proof runs once, on the first request for the project key. */
export const EndpointsLive: Layer.Layer<
  Endpoints | JudgeEndpoints | Capture,
  never,
  HttpClient.HttpClient
> = Layer.effectContext(
  Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient;
    const proof = yield* Effect.cached(
      proveComposioOrigin.pipe(Effect.provideService(HttpClient.HttpClient, client))
    );
    const shape = liveShape(proof);

    return Context.make(Endpoints, shape).pipe(
      Context.add(JudgeEndpoints, shape),
      Context.add(Capture, liveCapture)
    );
  })
);

/**
 * The suite's scanner as the backend recorder's second scrub, and as its gate: a cassette
 * the scanner still has a finding in is not written.
 */
export const cassetteSanitizer: BodySanitizer = {
  json: value => scrubJson(value),
  text: text => scrub(text),
  refuse: text => {
    const found = scanFindings(text);

    return found.length === 0
      ? null
      : `${found.length} unscrubbed value(s): ${[...new Set(found.map(finding => finding.rule))].join(', ')}`;
  },
  restore: text => restoreIdentities(text),
};

const standInShape = (params: {
  readonly mode: 'record' | 'replay';
  readonly composioBaseUrl: string;
  readonly providerBaseUrl: (provider: Provider) => string;
  readonly providerCredential: EndpointsShape['providerCredential'];
}): EndpointsShape => ({
  mode: params.mode,
  composioBaseUrl: params.composioBaseUrl,
  composioWebUrl: firstTaskConfig.environment.composioWebUrl,
  providerBaseUrl: params.providerBaseUrl,
  providerCredential: params.providerCredential,
  composioProjectKey: Effect.succeed(PLACEHOLDER_PROJECT_KEY),
  composioUserKey: Effect.fail(
    noUserKey(`is not handed out in ${params.mode} mode: host traffic is not recorded`)
  ),
});

const PROVIDERS: ReadonlyArray<Provider> = ['anthropic', 'openai', 'gemini', 'openrouter'];

export interface RecordEndpointsOptions {
  /**
   * Where the three recordings are written: `llm/recording.json`, `judge/recording.json` and
   * `backend.cassette.json`.
   */
  readonly directory: string;
  readonly meta?: Readonly<Record<string, string>>;
}

export const RECORDING_FILE = 'recording.json';
export const CASSETTE_FILE = 'backend.cassette.json';

/**
 * RECORD. Fails to build when the project key is absent or the origin is not proven: a
 * recording can only be taken from the real backend.
 */
export const endpointsRecord = (
  options: RecordEndpointsOptions
): Layer.Layer<
  Endpoints | JudgeEndpoints | Capture,
  EndpointsError,
  FileSystem.FileSystem | Path.Path | HttpClient.HttpClient
> =>
  Layer.effectContext(
    Effect.gen(function* () {
      const path = yield* Path.Path;
      const projectKeyName = firstTaskConfig.environment.projectKeyEnv;
      const projectKey = fromEnv(projectKeyName);

      if (projectKey === null) {
        return yield* new EndpointsError({
          operation: 'start-recorders',
          message: `${projectKeyName} is not set`,
        });
      }

      const proof = yield* proveComposioOrigin;

      if (!proof.proven) {
        return yield* new EndpointsError({ operation: 'prove-origin', message: proof.detail });
      }

      const providerKeys = Object.fromEntries(
        PROVIDERS.flatMap(provider => {
          const value = fromEnv(firstTaskConfig.providers[provider].credentialEnv);

          return value === null ? [] : [[provider, value] as const];
        })
      );

      const starting = (cause: { readonly message: string }) =>
        new EndpointsError({ operation: 'start-recorders', message: cause.message, cause });

      const clientApiKey = localProxyKey('sk-aimock-');
      const clientProjectKey = localProxyKey('ak_firsttask_');
      const llm = yield* startRecording({
        fixturesDir: path.join(options.directory, 'llm'),
        providerKeys,
        clientApiKey,
        fileName: RECORDING_FILE,
      }).pipe(Effect.mapError(starting));
      const judge = yield* startRecording({
        fixturesDir: path.join(options.directory, 'judge'),
        providerKeys,
        clientApiKey,
        fileName: RECORDING_FILE,
      }).pipe(Effect.mapError(starting));
      const backend = yield* startBackendRecorder({
        mode: 'record',
        cassettePath: path.join(options.directory, CASSETTE_FILE),
        projectCredentials: { clientKey: clientProjectKey, upstreamKey: projectKey },
        sanitize: cassetteSanitizer,
        ...(options.meta === undefined ? {} : { meta: options.meta }),
      }).pipe(Effect.mapError(starting));

      // The placeholder is handed out only for a provider whose real key the recorder holds,
      // so a missing key blocks the variant here exactly as it does live.
      const credential = (provider: Provider) =>
        provider in providerKeys
          ? llm.providerCredential(provider)
          : Effect.fail(missingProviderKey(provider));

      const subject = {
        ...standInShape({
          mode: 'record',
          composioBaseUrl: backend.baseUrl,
          providerBaseUrl: llm.providerBaseUrl,
          providerCredential: credential,
        }),
        composioProjectKey: Effect.succeed(clientProjectKey),
      };
      const judgeShape: EndpointsShape = {
        ...subject,
        providerBaseUrl: judge.providerBaseUrl,
      };

      const finishing = (cause: { readonly message: string }) =>
        new EndpointsError({ operation: 'finish', message: cause.message, cause });

      /** A recorder that proxied nothing has nothing to write; that is not a failure here. */
      const summaryOf = (channel: string, finish: typeof llm.finish) =>
        finish.pipe(
          Effect.map((summary): RecordingSummary | null => summary),
          Effect.catchIf(
            error => error.message === 'no successful model response was recorded',
            () => Effect.succeed(null)
          ),
          Effect.mapError(error => finishing({ message: `${channel} recorder: ${error.message}` }))
        );

      const finish = Effect.gen(function* () {
        const report = yield* backend.finish().pipe(Effect.mapError(finishing));

        return {
          mode: 'record',
          llm: yield* summaryOf('subject', llm.finish),
          judge: yield* summaryOf('judge', judge.finish),
          backend: report,
        } as const;
      });

      return Context.make(Endpoints, subject).pipe(
        Context.add(JudgeEndpoints, judgeShape),
        Context.add(Capture, Capture.of({ finish }))
      );
    })
  );

export interface ReplayEndpointsOptions {
  /** Directory holding the subject's AIMock fixture files. */
  readonly llmDirectory: string;
  /** Directory holding the judge's AIMock fixture files. */
  readonly judgeDirectory: string;
  readonly cassette: Cassette;
}

/** The judge of a replay: where it is reached, and what its replayer served. */
export interface JudgeReplay {
  readonly endpoints: EndpointsShape;
  readonly report: Effect.Effect<AimockReplayReport>;
}

/**
 * The judge alone, replayed strictly from the fixture files in `judgeDirectory`. A replayed
 * variant uses it beside its model and backend replayers; a regrade uses nothing else, since
 * grading a stored trace reaches no model and no backend. A question no recorded exchange
 * answers is refused and listed in the report, never passed on to a provider.
 */
export const startJudgeReplay = (
  judgeDirectory: string
): Effect.Effect<JudgeReplay, EndpointsError, Scope.Scope | FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const judge = yield* startReplay({ fixturesDir: judgeDirectory }).pipe(
      Effect.mapError(
        cause => new EndpointsError({ operation: 'start-replay', message: cause.message, cause })
      )
    );

    return {
      endpoints: standInShape({
        mode: 'replay',
        // A judge has no Composio backend. Its own replayer stands in: it answers no such request.
        composioBaseUrl: judge.url,
        providerBaseUrl: judge.providerBaseUrl,
        providerCredential: judge.providerCredential,
      }),
      report: judge.report,
    };
  });

/** REPLAY. Needs no key and no network; everything it hands out is a loopback URL. */
export const endpointsReplay = (
  options: ReplayEndpointsOptions
): Layer.Layer<
  Endpoints | JudgeEndpoints | Capture,
  EndpointsError,
  FileSystem.FileSystem | Path.Path
> =>
  Layer.effectContext(
    Effect.gen(function* () {
      const starting = (cause: { readonly message: string }) =>
        new EndpointsError({ operation: 'start-replay', message: cause.message, cause });

      const llm = yield* startReplay({ fixturesDir: options.llmDirectory }).pipe(
        Effect.mapError(starting)
      );
      const judge = yield* startJudgeReplay(options.judgeDirectory);
      const backend = yield* startBackendRecorder({
        mode: 'replay',
        cassette: options.cassette,
        sanitize: cassetteSanitizer,
      }).pipe(Effect.mapError(starting));
      const subject = standInShape({
        mode: 'replay',
        composioBaseUrl: backend.baseUrl,
        providerBaseUrl: llm.providerBaseUrl,
        providerCredential: llm.providerCredential,
      });
      const judgeShape: EndpointsShape = {
        ...subject,
        providerBaseUrl: judge.endpoints.providerBaseUrl,
      };
      const finish = Effect.gen(function* () {
        return {
          mode: 'replay',
          llm: yield* llm.report,
          judge: yield* judge.report,
          backend: yield* backend
            .finish()
            .pipe(
              Effect.mapError(
                cause => new EndpointsError({ operation: 'finish', message: cause.message, cause })
              )
            ),
        } as const;
      });

      return Context.make(Endpoints, subject).pipe(
        Context.add(JudgeEndpoints, judgeShape),
        Context.add(Capture, Capture.of({ finish }))
      );
    })
  );

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

const parseUrl = Schema.decodeUnknownOption(Schema.URLFromString);

/** True for a URL on the loopback interface. Anything unparseable is not. */
export const isLoopbackUrl = (url: string): boolean => {
  const parsed = parseUrl(url);

  return parsed._tag === 'Some' && LOOPBACK_HOSTS.has(parsed.value.hostname);
};

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

/** True for a request with a header whose value is a credential. */
export const carriesCredential = (request: HttpClientRequest.HttpClientRequest): boolean =>
  SENSITIVE_HEADERS.some(name => request.headers[name] !== undefined);

/**
 * Sends the requests `bound` selects without following redirects, and fails one that is
 * answered with a redirect. `fetch` would otherwise follow it with every header attached.
 */
const refuseRedirects = (
  client: HttpClient.HttpClient,
  bound: (request: HttpClientRequest.HttpClientRequest) => boolean,
  why: string
): HttpClient.HttpClient =>
  HttpClient.transform(client, (effect, request) =>
    bound(request)
      ? effect.pipe(
          Effect.provideService(FetchHttpClient.RequestInit, { redirect: 'manual' }),
          Effect.flatMap(response =>
            REDIRECT_STATUSES.has(response.status)
              ? Effect.fail(
                  new HttpClientError.HttpClientError({
                    reason: new HttpClientError.StatusCodeError({
                      request,
                      response,
                      description: why,
                    }),
                  })
                )
              : Effect.succeed(response)
          )
        )
      : effect
  );

const KEYED_REDIRECT = 'a request that carries a credential is not redirected';

/** A client whose requests with a credential header are never redirected, whatever it wraps. */
export const credentialBound = (client: HttpClient.HttpClient): HttpClient.HttpClient =>
  refuseRedirects(client, carriesCredential, KEYED_REDIRECT);

/**
 * The HTTP client of every live path. A request that carries a credential header is never
 * redirected: a 3xx answer to it is a failure, and the key stays with the origin it was
 * sent to. Requests without one (release downloads, registries) follow redirects as usual.
 */
export const LiveHttpClient: Layer.Layer<HttpClient.HttpClient> = Layer.effect(
  HttpClient.HttpClient,
  Effect.gen(function* () {
    return credentialBound(yield* HttpClient.HttpClient);
  })
).pipe(Layer.provide(FetchHttpClient.layer));

/**
 * `Endpoints` whose project key is handed out only after the configured Composio origin
 * answered a keyless request itself, for endpoints built without that proof.
 */
export const ProvenOrigin: Layer.Layer<Endpoints, never, Endpoints | HttpClient.HttpClient> =
  Layer.effect(
    Endpoints,
    Effect.gen(function* () {
      const inner = yield* Endpoints;
      const client = yield* HttpClient.HttpClient;
      const proof = yield* Effect.cached(
        proveComposioOrigin.pipe(Effect.provideService(HttpClient.HttpClient, client))
      );

      return Endpoints.of({
        ...inner,
        composioProjectKey: Effect.gen(function* () {
          const key = yield* inner.composioProjectKey;
          const proved = yield* proof;

          if (!proved.proven) {
            return yield* noProjectKey(
              `the Composio origin is not proven, so ${firstTaskConfig.environment.projectKeyEnv} is not sent: ${proved.detail}`
            );
          }

          return key;
        }),
      });
    })
  );

/**
 * The HTTP client of a replay: a request to any host but the loopback interface fails
 * before a connection is opened, and no redirect is followed, so a replay that tries to
 * reach a provider or the backend is an error and never a quiet passthrough.
 */
export const LoopbackOnlyHttpClient: Layer.Layer<HttpClient.HttpClient> = Layer.effect(
  HttpClient.HttpClient,
  Effect.gen(function* () {
    const client = refuseRedirects(
      yield* HttpClient.HttpClient,
      () => true,
      'replay follows no redirect'
    );

    return HttpClient.mapRequestEffect(client, request =>
      isLoopbackUrl(request.url)
        ? Effect.succeed(request)
        : Effect.fail(
            new HttpClientError.HttpClientError({
              reason: new HttpClientError.TransportError({
                request,
                description: 'replay refuses every host but the loopback interface',
              }),
            })
          )
    );
  })
).pipe(Layer.provide(FetchHttpClient.layer));
