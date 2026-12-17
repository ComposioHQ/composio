import { Config } from 'effect';
import * as constants from 'src/constants';
import { optionalString, stringWithDefault } from './env';

/**
 * Where `composio upgrade`, `composio setup skill`, the update check, and self-repair of a
 * packaged install fetch releases from. The README documents these variables.
 */
export const GITHUB_CONFIG = Config.all({
  apiBaseUrl: stringWithDefault('COMPOSIO_GITHUB_API_BASE_URL', constants.GITHUB_REPO.API_BASE_URL),
  // Pins the release to fetch instead of resolving the latest one
  tag: optionalString('COMPOSIO_GITHUB_TAG'),
  // Avoids GitHub API rate limits during development
  accessToken: optionalString('COMPOSIO_GITHUB_ACCESS_TOKEN'),
});

export type GitHubConfig = Config.Success<typeof GITHUB_CONFIG>;
