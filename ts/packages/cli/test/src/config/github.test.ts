import { describe, it } from '@voila.dev/effect-bun-test';
import { deepStrictEqual } from '@voila.dev/effect-bun-test/utils';
import { ConfigProvider, Effect } from 'effect';
import { GITHUB_CONFIG } from 'src/config';
import { githubConfig } from 'src/config/github';
import * as constants from 'src/constants';

const read = (env: Record<string, string>) =>
  GITHUB_CONFIG.parse(ConfigProvider.fromEnvRecord(env));

describe('GITHUB_CONFIG', () => {
  it.effect('[Given] no settings [Then] releases come from the GitHub API, unpinned', () =>
    Effect.gen(function* () {
      deepStrictEqual(yield* read({}), {
        apiBaseUrl: constants.GITHUB_REPO.API_BASE_URL,
        tag: undefined,
        accessToken: undefined,
      });
    })
  );

  it.effect('[Given] COMPOSIO_GITHUB_* [Then] values are read as written', () =>
    Effect.gen(function* () {
      deepStrictEqual(
        yield* read({
          COMPOSIO_GITHUB_API_BASE_URL: 'https://proxy.test',
          COMPOSIO_GITHUB_TAG: '@composio/cli@1.2.3',
          COMPOSIO_GITHUB_ACCESS_TOKEN: 'ghp_test',
        }),
        { apiBaseUrl: 'https://proxy.test', tag: '@composio/cli@1.2.3', accessToken: 'ghp_test' }
      );
    })
  );

  it.effect("[Given] a release build [Then] another API's address and token are ignored", () =>
    Effect.gen(function* () {
      const readRelease = (env: Record<string, string>) =>
        githubConfig(true).parse(ConfigProvider.fromEnvRecord(env));

      const token = { COMPOSIO_GITHUB_ACCESS_TOKEN: 'ghp_test' };
      const github = { apiBaseUrl: constants.GITHUB_REPO.API_BASE_URL, tag: undefined };

      deepStrictEqual(yield* readRelease(token), { ...github, accessToken: 'ghp_test' });
      deepStrictEqual(
        yield* readRelease({ ...token, COMPOSIO_GITHUB_API_BASE_URL: 'https://API.github.com/' }),
        { ...github, accessToken: 'ghp_test' }
      );
      deepStrictEqual(
        yield* readRelease({ ...token, COMPOSIO_GITHUB_API_BASE_URL: 'https://proxy.test' }),
        { ...github, accessToken: undefined }
      );
    })
  );
});
