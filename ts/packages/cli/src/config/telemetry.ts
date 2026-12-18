import { Config, Effect } from 'effect';
import * as constants from 'src/constants';
import { flag, optionalString, stringWithDefault } from './env';

// Any opt-out spelling, a test run, or CI silences telemetry entirely
const OPT_OUTS = Config.all({
  COMPOSIO_CLI_TELEMETRY_DISABLED: flag('COMPOSIO_CLI_TELEMETRY_DISABLED'),
  COMPOSIO_DISABLE_TELEMETRY: flag('COMPOSIO_DISABLE_TELEMETRY'),
  TELEMETRY_DISABLED: flag('TELEMETRY_DISABLED'),
  CI: flag('CI'),
  'NODE_ENV=test': optionalString('NODE_ENV').pipe(Config.map(nodeEnv => nodeEnv === 'test')),
});

/** Opt-out switches and the PostHog target for CLI telemetry. */
export const TELEMETRY_CONFIG = {
  DISABLED: OPT_OUTS.pipe(Config.map(optOuts => Object.values(optOuts).some(Boolean))),
  /** The opt-outs that are on, by the variable that sets each. */
  ACTIVE_OPT_OUTS: OPT_OUTS.pipe(
    Config.map(optOuts => Object.entries(optOuts).flatMap(([name, on]) => (on ? [name] : [])))
  ),

  // PostHog capture endpoint and public project key (the key is baked at build time)
  POSTHOG_INGEST_URL: stringWithDefault(
    'COMPOSIO_POSTHOG_INGEST_URL',
    constants.COMPOSIO_POSTHOG_INGEST_URL
  ),
  POSTHOG_PROJECT_API_KEY: stringWithDefault(
    'COMPOSIO_POSTHOG_PROJECT_API_KEY',
    constants.COMPOSIO_POSTHOG_PROJECT_API_KEY
  ),
};

/** Whether any opt-out spelling, a test run, or CI turns telemetry off. */
export const telemetryDisabled: Effect.Effect<boolean> = Effect.orDie(TELEMETRY_CONFIG.DISABLED);
