import { Config, Effect, Layer, Logger, References, type LogLevel } from 'effect';

/**
 * Logging for the CLI's scripts: pretty console logs at `COMPOSIO_LOG_LEVEL`, or
 * `defaultLevel` when it is unset.
 *
 * Keep this module dependency-light so release-only scripts can use it without
 * loading the CLI runtime or requiring built workspace packages.
 */
export const scriptLogging = (defaultLevel: LogLevel.LogLevel = 'Info') =>
  Layer.merge(
    Layer.unwrap(
      Effect.gen(function* () {
        const logLevel = yield* Config.LogLevel('COMPOSIO_LOG_LEVEL').pipe(
          Config.withDefault(defaultLevel)
        );

        return Layer.succeed(References.MinimumLogLevel, logLevel);
      })
    ),
    Logger.layer([Logger.consolePretty()])
  );
