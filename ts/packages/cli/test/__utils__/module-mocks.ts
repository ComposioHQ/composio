import { KeyringError } from '@composio/cli-keyring';
import { afterEach, mock, vi } from 'bun:test';
import { Effect, Layer } from 'effect';
import type { ComposioUserContext } from 'src/services/user-context';
import { recordTrackedEvent, trackedEvents } from './tracked-events';

// Each helper replaces a module for the calling test file. Call it with `await` at the top
// level of the file, as `mock.module` itself is called.

/** Records CLI analytics events in `trackedEvents`, emptied after each test, instead of dispatching them. */
export const mockTrackedEventDispatch = async () => {
  afterEach(() => {
    trackedEvents.length = 0;
  });
  const dispatchModule = await import('src/analytics/dispatch');

  await mock.module('src/analytics/dispatch', () => ({
    ...dispatchModule,
    trackCliEventEffect: recordTrackedEvent,
  }));
};

/** Enables analytics identity linking and hands each linked Apollo user id to `link`. */
export const mockApolloIdentityLink = async (
  link: (apolloUserId: string) => Effect.Effect<void, never, ComposioUserContext>
) => {
  const dispatchModule = await import('src/analytics/dispatch');

  await mock.module('src/analytics/dispatch', () => ({
    ...dispatchModule,
    analyticsIdentityLinkingEnabled: Effect.succeed(true),
    linkApolloIdentityForAnalytics:
      link as unknown as typeof dispatchModule.linkApolloIdentityForAnalytics,
  }));
};

/** Resolves real user context and config without opening the OS credential store. */
export const mockKeyringWithoutCredentials = async () => {
  const keyringModule = await import('@composio/cli-keyring/effect');

  await mock.module('@composio/cli-keyring/effect', () => ({
    ...keyringModule,
    KeyringLiveWithBackend: () =>
      Layer.succeed(keyringModule.KeyringService, {
        getPassword: () => Effect.fail(new KeyringError({ kind: 'NoEntry' })),
        getSecret: () => Effect.fail(new KeyringError({ kind: 'NoEntry' })),
        setPassword: () => Effect.die(new Error('Unexpected credential write')),
        setSecret: () => Effect.die(new Error('Unexpected credential write')),
        deleteCredential: () => Effect.die(new Error('Unexpected credential deletion')),
        isAvailable: Effect.succeed(true),
      }),
  }));
};

/** Replaces the `open` package so no test launches a browser. */
export const mockOpen = () =>
  mock.module('open', () => ({ default: vi.fn(async () => undefined) }));

/** Keeps command output independent of the CI runner's redaction setting. */
export const mockRedactPassthrough = () =>
  mock.module('src/ui/redact', () => ({ redact: ({ value }: { value: string }) => value }));

/** Resolves every host to a public address, so SSRF guards accept fixture hosts. */
export const mockPublicDnsLookup = () =>
  mock.module('node:dns/promises', () => ({
    lookup: vi.fn().mockResolvedValue([{ address: '93.184.216.34', family: 4 }]),
  }));
