import { bindAsyncMethods } from '../utils/bindAsyncMethods';

/**
 * The SDK no longer sends telemetry through this object; client observations
 * (see `allowTracking`) go to the Composio API instead. This no-op object stays
 * exported so packages built against older `@composio/core` versions (for
 * example `@composio/mastra`, which imports `telemetry`) keep loading.
 *
 * @deprecated Every method is a no-op and the export will be removed in a
 * future major release.
 */
export const telemetry = {
  /** @deprecated No-op. */
  setup(_metadata?: unknown): void {},
  /** @deprecated Sends nothing; still binds `instance`'s async methods, as it always did. */
  instrument<T extends object>(instance: T, _fileName?: string): T {
    return bindAsyncMethods(instance);
  },
  /** @deprecated No-op. */
  async sendMetric(_payload?: unknown): Promise<void> {},
  /** @deprecated No-op. */
  async sendErrorTelemetry(_payload?: unknown): Promise<void> {},
  /** @deprecated No-op. */
  async flush(): Promise<void> {},
};
