import { Config } from 'effect';
import * as constants from 'src/constants';
import { developerOverride, optionalString, stringWithDefault, withFallback } from './env';

const API_BASE_URL = 'COMPOSIO_GITHUB_API_BASE_URL';

/** Whether `address` is the official API, however it is spelled (trailing slash, host casing). */
const isGitHubApi = (address: string) =>
  URL.canParse(address) &&
  new URL(address).href === new URL(constants.GITHUB_REPO.API_BASE_URL).href;

export const githubConfig = (isReleaseBuild = constants.IS_RELEASE_BUILD) =>
  Config.all({
    // Point a development build at a stand-in for the GitHub API
    apiBaseUrl: withFallback(
      developerOverride(API_BASE_URL, isReleaseBuild),
      constants.GITHUB_REPO.API_BASE_URL
    ),
    // Pins the release to fetch instead of resolving the latest one
    tag: optionalString('COMPOSIO_GITHUB_TAG'),
    // Avoids GitHub API rate limits during development. A token set next to another API's
    // address belongs to that API, so a release build, which ignores the address, drops it too.
    accessToken: Config.all({
      token: optionalString('COMPOSIO_GITHUB_ACCESS_TOKEN'),
      tokenApi: stringWithDefault(API_BASE_URL, constants.GITHUB_REPO.API_BASE_URL),
    }).pipe(
      Config.map(({ token, tokenApi }) =>
        isReleaseBuild && !isGitHubApi(tokenApi) ? undefined : token
      )
    ),
  });

/**
 * Where `composio upgrade`, `composio setup skill`, the update check, and self-repair of a
 * packaged install fetch releases from.
 */
export const GITHUB_CONFIG = githubConfig();

export type GitHubConfig = Config.Success<typeof GITHUB_CONFIG>;
