import {
  Array as Arr,
  Clock,
  Data,
  Deferred,
  Effect,
  Result,
  Option,
  Predicate,
  Schema,
  Context,
  Layer,
  type Scope,
} from 'effect';
import { leastRecentlyUsedCache } from 'knotkit/cache';
import { JsonRecordSchema } from 'src/effects/json';
import type {
  RealtimeAuthResponse as CliRealtimeAuthResponse,
  RealtimeCredentialsResponse as CliRealtimeCredentialsResponse,
} from '@composio/client/resources/_internal/cli';
import { ComposioClientSingleton, ComposioSessionRepository } from 'src/services/composio-clients';
import { idempotent, validated } from 'src/services/composio-request';

const RawRealtimeEvent = JsonRecordSchema;
type RawRealtimeEvent = typeof RawRealtimeEvent.Type;
const decodeRawRealtimeEvent = Schema.decodeUnknownOption(RawRealtimeEvent);

const ChunkedRealtimeEvent = Schema.Struct({
  id: Schema.String,
  index: Schema.Int,
  chunk: Schema.String,
  final: Schema.Boolean,
});
const decodeChunkedRealtimeEvent = Schema.decodeUnknownOption(ChunkedRealtimeEvent);

export class TriggerRealtimeSubscriptionError extends Data.TaggedError(
  'services/TriggerRealtimeSubscriptionError'
)<{
  readonly message: string;
  readonly cause?: unknown;
}> {}

export interface ListenOptions {
  /**
   * Runs once Pusher confirmed the subscription (`pusher:subscription_succeeded`), in a scope
   * that stays open while it does: the place to register for a cooperative stop
   * (`ShutdownSignal.cooperate`).
   */
  readonly onSubscribed?: Effect.Effect<void, never, Scope.Scope>;
}

const subscriptionError = (message: string) => (cause: unknown) =>
  new TriggerRealtimeSubscriptionError({ message, cause });

type PusherConstructor = (typeof import('pusher-js'))['default'];

const isPusherConstructor = (value: unknown): value is PusherConstructor =>
  Predicate.isFunction(value);

const propertyOf = (value: unknown, property: string): unknown =>
  Predicate.hasProperty(value, property) ? value[property] : undefined;

/**
 * Resolves the Pusher constructor across ESM/CJS interop shapes. pusher-js
 * ships CJS and has changed its export shape across versions: 8.4.x and 8.6.0
 * export the constructor itself (`module.exports = Pusher`), while 8.5.0's
 * Node bundle exports a namespace object (`module.exports = { Pusher }`) — an
 * undocumented upstream packaging regression (pusher/pusher-js#935, fixed by
 * pusher/pusher-js#936, first released in 8.6.0). With 8.5.0,
 * `module.default` stops being callable under both Node and Bun — from source
 * and in compiled binaries alike (issue #3918). The probes cover, in order: a
 * defensively double-wrapped default (`module.default.default`), the direct
 * class export (`module.default`, 8.4.0/8.6.0), a raw CJS module that is
 * itself the constructor, and the named `Pusher` export on either level
 * (`module.default.Pusher` is the 8.5.0 shape that crashed compiled release
 * binaries; runtimes also hoist it to `module.Pusher`).
 *
 * Exported for tests.
 */
export const resolvePusherConstructor = (
  pusherModule: unknown
): Option.Option<PusherConstructor> => {
  const moduleDefault = propertyOf(pusherModule, 'default');

  return Arr.findFirst(
    [
      propertyOf(moduleDefault, 'default'),
      moduleDefault,
      pusherModule,
      propertyOf(moduleDefault, 'Pusher'),
      propertyOf(pusherModule, 'Pusher'),
    ],
    isPusherConstructor
  );
};

const CHUNK_TTL_MS = 60_000;

/**
 * Reassembles `chunked-trigger_to_client` events. Pusher has a 10 KB per-message limit, so the
 * Composio backend splits a larger trigger payload into numbered chunks sent as separate events.
 * Chunks accumulate by event id, and the payload is joined and delivered once the final chunk
 * arrived and every intermediate index is present.
 *
 * Guard-rails:
 *  - Reject chunk indices outside [0, MAX_CHUNK_INDEX] to prevent a single malformed event from
 *    allocating a huge sparse array.
 *  - Stop reading an incomplete entry CHUNK_TTL_MS after its first chunk, so lost chunks never
 *    complete a stale event.
 *  - Cap the in-flight reassemblies at MAX_PENDING_CHUNKS, evicting the least recently used, so
 *    memory stays bounded over long-running sessions even under pathological input.
 */
export const makeChunkedEventAssembler = (
  onEvent: (data: RawRealtimeEvent) => void,
  clock: () => number
) => {
  const MAX_CHUNK_INDEX = 1_000;
  const MAX_PENDING_CHUNKS = 100;

  type PendingChunkedEvent = {
    chunks: string[];
    receivedCount: number;
    receivedFinal: boolean;
  };

  const chunkedEvents = leastRecentlyUsedCache<string, PendingChunkedEvent>({
    capacity: MAX_PENDING_CHUNKS,
    timeToLive: CHUNK_TTL_MS,
    clock,
  });

  const receive = (data: unknown): void => {
    const decoded = decodeChunkedRealtimeEvent(data);

    if (Option.isNone(decoded)) {
      return;
    }

    const typed = decoded.value;

    if (!Number.isInteger(typed.index) || typed.index < 0 || typed.index > MAX_CHUNK_INDEX) {
      return;
    }

    let current = chunkedEvents.get(typed.id);

    if (current === undefined) {
      current = { chunks: [], receivedCount: 0, receivedFinal: false };
      chunkedEvents.set(typed.id, current);
    }

    if (!Object.hasOwn(current.chunks, typed.index)) {
      current.receivedCount += 1;
    }

    current.chunks[typed.index] = typed.chunk;

    if (typed.final) {
      current.receivedFinal = true;
    }

    // The array is complete when all indices through its highest index have arrived.
    if (current.receivedFinal && current.chunks.length === current.receivedCount) {
      const reassembled = current.chunks.join('');

      chunkedEvents.delete(typed.id);
      // Silently discard events that fail to parse after chunk reassembly; the buffer entry is
      // already cleared either way.
      const parsed = Result.try((): unknown => JSON.parse(reassembled)).pipe(
        Result.getSuccess,
        Option.flatMap(decodeRawRealtimeEvent)
      );

      if (Option.isSome(parsed)) {
        onEvent(parsed.value);
      }
    }
  };

  return { receive, deleteExpired: chunkedEvents.deleteExpired };
};

/**
 * Service for listening to trigger events over Composio CLI realtime channels.
 * Uses:
 * - `cli.realtime.credentials` to fetch Pusher credentials + project nano id
 * - `cli.realtime.auth` for private channel auth callbacks
 */
const makeTriggersRealtime = Effect.gen(function* () {
  const sessionRepo = yield* ComposioSessionRepository;
  const clientSingleton = yield* ComposioClientSingleton;
  const services = yield* Effect.context<never>();

  const listenWith = (params: {
    getRealtimeCredentials: () => Effect.Effect<
      CliRealtimeCredentialsResponse,
      TriggerRealtimeSubscriptionError
    >;
    authRealtimeChannel: (params: {
      channel_name: string;
      socket_id: string;
    }) => Effect.Effect<CliRealtimeAuthResponse, TriggerRealtimeSubscriptionError>;
    onEvent: (data: RawRealtimeEvent) => void;
    options?: ListenOptions;
  }) =>
    Effect.acquireUseRelease(
      Effect.gen(function* () {
        const creds = yield* params.getRealtimeCredentials();
        const channelName = `private-cli-${creds.project_id}`;
        const pusherModule = yield* Effect.tryPromise({
          try: () => import('pusher-js'),
          catch: subscriptionError('Failed to load the realtime client'),
        });
        const Pusher = yield* Effect.fromOption(resolvePusherConstructor(pusherModule)).pipe(
          Effect.mapError(subscriptionError('Realtime client module does not expose a constructor'))
        );
        const pusher = yield* Effect.try({
          try: () =>
            new Pusher(creds.pusher_key, {
              cluster: creds.pusher_cluster,
              channelAuthorization: {
                customHandler: (authOptions, callback) => {
                  const channel_name = authOptions.channelName;
                  const socket_id = authOptions.socketId;

                  const doAuth = async () => {
                    const response = await Effect.runPromiseWith(services)(
                      params.authRealtimeChannel({
                        channel_name,
                        socket_id,
                      })
                    );
                    // Pusher private channels verify signatures without channel_data.
                    // Some auth endpoints may still return channel_data, which can cause
                    // "Invalid signature" if included in the verification input.
                    const normalizedResponse = channel_name.startsWith('private-')
                      ? { auth: response.auth }
                      : response;

                    return normalizedResponse;
                  };

                  void doAuth()
                    .then(data => callback(null, data))
                    .catch(cause =>
                      callback(cause instanceof Error ? cause : new Error(String(cause)), null)
                    );
                },
              },
            }),
          catch: subscriptionError('Failed to construct the realtime client'),
        });
        const channel = pusher.subscribe(channelName);
        // Pusher confirms or rejects the subscription later, once the socket is connected and the
        // channel is authorized. pusher-js does not catch listener exceptions, so these callbacks
        // only complete the Deferred and never throw.
        const subscribed = Deferred.makeUnsafe<void, TriggerRealtimeSubscriptionError>();

        channel.bind('pusher:subscription_succeeded', () => {
          Deferred.doneUnsafe(subscribed, Effect.void);
        });
        channel.bind('pusher:subscription_error', (status: unknown) => {
          Deferred.doneUnsafe(
            subscribed,
            Effect.fail(subscriptionError('Failed to subscribe to realtime trigger events')(status))
          );
        });

        channel.bind('trigger_to_client', (eventData: unknown) => {
          params.onEvent(Option.getOrElse(decodeRawRealtimeEvent(eventData), () => ({})));
        });

        const clock = yield* Clock.Clock;
        const chunkedEvents = makeChunkedEventAssembler(params.onEvent, () =>
          clock.currentTimeMillisUnsafe()
        );

        channel.bind('chunked-trigger_to_client', chunkedEvents.receive);

        return {
          subscribed: Deferred.await(subscribed),
          deleteExpiredChunks: chunkedEvents.deleteExpired,
          shutdown: async () => {
            channel.unbind_all?.();
            pusher.unsubscribe(channelName);
            pusher.disconnect();
          },
        };
      }),
      resource =>
        Effect.gen(function* () {
          // Cache reads expire entries lazily. Sweep during idle periods too.
          yield* Effect.forkScoped(
            Effect.sleep(CHUNK_TTL_MS).pipe(
              Effect.andThen(Effect.sync(resource.deleteExpiredChunks)),
              Effect.forever
            )
          );
          yield* Effect.andThen(resource.subscribed, params.options?.onSubscribed ?? Effect.void);
          return yield* Effect.never;
        }).pipe(Effect.scoped),
      resource =>
        Effect.tryPromise({
          try: () => resource.shutdown(),
          catch: subscriptionError('Failed to shut down the realtime subscription'),
        }).pipe(Effect.catch(() => Effect.void))
    );

  const listen = (onEvent: (data: RawRealtimeEvent) => void, options?: ListenOptions) =>
    listenWith({
      getRealtimeCredentials: () =>
        sessionRepo
          .getRealtimeCredentials()
          .pipe(Effect.mapError(subscriptionError('Failed to fetch realtime credentials'))),
      authRealtimeChannel: params =>
        sessionRepo
          .authRealtimeChannel(params)
          .pipe(Effect.mapError(subscriptionError('Failed to authorize the realtime channel'))),
      onEvent,
      options,
    });

  const listenInProject = (
    scope: { orgId: string; projectId: string },
    onEvent: (data: RawRealtimeEvent) => void,
    options?: ListenOptions
  ) =>
    Effect.gen(function* () {
      const client = yield* clientSingleton.getFor({
        orgId: scope.orgId,
        projectId: scope.projectId,
      });

      return yield* listenWith({
        getRealtimeCredentials: () =>
          client._internal.cli.realtime
            .credentials({ ...idempotent, ...validated })
            .pipe(Effect.mapError(subscriptionError('Failed to fetch realtime credentials'))),
        authRealtimeChannel: params =>
          client._internal.cli.realtime
            .auth(params, idempotent)
            .pipe(Effect.mapError(subscriptionError('Failed to authorize the realtime channel'))),
        onEvent,
        options,
      });
    });

  return { listen, listenInProject };
});

export type TriggersRealtimeShape = Effect.Success<typeof makeTriggersRealtime>;

export class TriggersRealtime extends Context.Service<TriggersRealtime, TriggersRealtimeShape>()(
  'services/TriggersRealtime'
) {
  static readonly Default = Layer.effect(TriggersRealtime, makeTriggersRealtime).pipe(
    Layer.provide(
      Layer.mergeAll(ComposioSessionRepository.Default, ComposioClientSingleton.Default)
    )
  );
}
