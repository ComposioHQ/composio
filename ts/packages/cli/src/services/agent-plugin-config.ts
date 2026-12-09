import * as FileSystem from 'effect/FileSystem';
import { Effect, Option, Schema } from 'effect';
import { COMPOSIO_AGENT_PLUGIN_ID } from './agent-host';

export const readPluginConfigIfPresent = (file: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    return yield* fs.readFileString(file).pipe(
      Effect.map(Option.some),
      Effect.catchReason('PlatformError', 'NotFound', () => Effect.succeed(Option.none()))
    );
  });

export const decodeClaudePluginSettings = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Struct({
      enabledPlugins: Schema.optionalKey(
        Schema.Struct({ [COMPOSIO_AGENT_PLUGIN_ID]: Schema.optionalKey(Schema.Boolean) })
      ),
    })
  )
);

// An unrecognized registry and an unrecognized entry carry different evidence about installs.
const ClaudePluginInstalls = Schema.NullOr(Schema.Array(Schema.Unknown)).pipe(
  Schema.catchDecoding(() => Effect.succeed(Option.some(null)))
);

export const decodeClaudeInstalledPlugins = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Struct({ plugins: Schema.Record(Schema.String, ClaudePluginInstalls) })
  )
);

const parseToml = Option.liftThrowable(Bun.TOML.parse);
const decodeCodexPlugins = Schema.decodeUnknownOption(
  Schema.Struct({
    plugins: Schema.optionalKey(
      Schema.Struct({
        [COMPOSIO_AGENT_PLUGIN_ID]: Schema.optionalKey(
          Schema.Struct({ enabled: Schema.optionalKey(Schema.Boolean) })
        ),
      })
    ),
  })
);

/** A decoded config may omit the plugin entry. A failed decode leaves its presence unknown. */
export const decodeCodexPluginEntry = (configToml: string) =>
  parseToml(configToml).pipe(
    Option.flatMap(decodeCodexPlugins),
    Option.map(config => config.plugins?.[COMPOSIO_AGENT_PLUGIN_ID])
  );
