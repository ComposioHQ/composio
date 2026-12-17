import { describe, it } from '@voila.dev/effect-bun-test';
import { deepStrictEqual } from '@voila.dev/effect-bun-test/utils';
import { Effect, Option } from 'effect';
import { type EnvBackend, resolveBackend } from 'src/config/backend';
import * as constants from 'src/constants';

const noEnv: EnvBackend = {
  baseURL: constants.DEFAULT_BASE_URL,
  webURL: constants.DEFAULT_WEB_URL,
  selectedBy: Option.none(),
  webURLSet: false,
};

const stored = (baseURL: string, webURL: string) =>
  Option.some({ baseURL, webURL: Option.some(webURL) });

describe('resolveBackend', () => {
  it.effect(
    '[Given] an EU login stored with the production Dashboard [Then] it uses the EU Dashboard',
    () =>
      Effect.sync(() => {
        deepStrictEqual(
          resolveBackend(noEnv, stored(constants.EU_BASE_URL, constants.DEFAULT_WEB_URL)),
          { baseURL: constants.EU_BASE_URL, webURL: constants.EU_WEB_URL }
        );
        deepStrictEqual(
          resolveBackend(
            noEnv,
            stored(constants.EU_STAGING_BASE_URL, 'HTTPS://Staging-Dashboard.composio.dev')
          ),
          { baseURL: constants.EU_STAGING_BASE_URL, webURL: constants.EU_STAGING_WEB_URL }
        );
      })
  );

  it.effect('[Given] a stored custom Dashboard [Then] it is kept', () =>
    Effect.sync(() => {
      deepStrictEqual(
        resolveBackend(noEnv, stored(constants.EU_BASE_URL, 'https://web.localhost')),
        { baseURL: constants.EU_BASE_URL, webURL: 'https://web.localhost' }
      );
      deepStrictEqual(
        resolveBackend(noEnv, stored('https://backend.localhost', constants.DEFAULT_WEB_URL)),
        { baseURL: 'https://backend.localhost', webURL: constants.DEFAULT_WEB_URL }
      );
    })
  );

  it.effect('[Given] COMPOSIO_WEB_URL [Then] it beats the stored login', () =>
    Effect.sync(() => {
      deepStrictEqual(
        resolveBackend(
          { ...noEnv, webURL: 'https://web.localhost', webURLSet: true },
          stored(constants.EU_BASE_URL, constants.DEFAULT_WEB_URL)
        ),
        { baseURL: constants.EU_BASE_URL, webURL: 'https://web.localhost' }
      );
    })
  );
});
