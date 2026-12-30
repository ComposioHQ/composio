import { describe, it } from '@voila.dev/effect-bun-test';
import { deepStrictEqual } from '@voila.dev/effect-bun-test/utils';
import { Config, ConfigProvider, Effect } from 'effect';
import { TELEMETRY_CONFIG } from 'src/config';
import * as constants from 'src/constants';

const read = (env: Record<string, string>) =>
  Config.all(TELEMETRY_CONFIG).parse(ConfigProvider.fromEnvRecord(env));

describe('TELEMETRY_CONFIG', () => {
  it.effect('[Given] an empty environment [Then] telemetry is on and targets PostHog', () =>
    Effect.gen(function* () {
      deepStrictEqual(yield* read({}), {
        DISABLED: false,
        ACTIVE_OPT_OUTS: [],
        POSTHOG_INGEST_URL: constants.COMPOSIO_POSTHOG_INGEST_URL,
        POSTHOG_PROJECT_API_KEY: constants.COMPOSIO_POSTHOG_PROJECT_API_KEY,
      });
    })
  );

  it.effect.each([
    {
      name: 'COMPOSIO_CLI_TELEMETRY_DISABLED',
      value: 'yes',
      optOut: 'COMPOSIO_CLI_TELEMETRY_DISABLED',
    },
    { name: 'COMPOSIO_DISABLE_TELEMETRY', value: 'true', optOut: 'COMPOSIO_DISABLE_TELEMETRY' },
    { name: 'TELEMETRY_DISABLED', value: '1', optOut: 'TELEMETRY_DISABLED' },
    { name: 'CI', value: 'true', optOut: 'CI' },
    { name: 'NODE_ENV', value: 'test', optOut: 'NODE_ENV=test' },
  ])(
    '[Given] an opt-out, CI, or a test run ($name=$value) [Then] telemetry is disabled and names it',
    ({ name, value, optOut }) =>
      Effect.gen(function* () {
        const config = yield* read({ [name]: value });

        deepStrictEqual(config.DISABLED, true);
        deepStrictEqual(config.ACTIVE_OPT_OUTS, [optOut]);
      })
  );

  it.effect('[Given] CI off outside a test run [Then] telemetry stays on', () =>
    Effect.gen(function* () {
      deepStrictEqual((yield* read({ CI: 'false', NODE_ENV: 'development' })).DISABLED, false);
    })
  );

  it.effect('[Given] a PostHog override [Then] it replaces the baked target', () =>
    Effect.gen(function* () {
      const actual = yield* read({
        COMPOSIO_POSTHOG_INGEST_URL: 'https://posthog.example.test/i/v0/e/',
        COMPOSIO_POSTHOG_PROJECT_API_KEY: ' phc_test ',
      });

      deepStrictEqual(actual.POSTHOG_INGEST_URL, 'https://posthog.example.test/i/v0/e/');
      deepStrictEqual(actual.POSTHOG_PROJECT_API_KEY, 'phc_test');
    })
  );
});
