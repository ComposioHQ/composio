// Node loads this module too, through trace/register.mjs, so it uses only TypeScript that Node's
// type stripping can erase and reaches no platform API.

export const STAGING_BASE_URL = 'https://staging-backend.composio.dev';

// Resolves the backend the examples run against: the COMPOSIO_BASE_URL value the caller passes,
// defaulting to staging. The structural checks are not about which backend it is — a base URL
// carrying a path, query, fragment, or embedded credentials means the caller meant something
// else, and the origin normalisation below only holds for a bare root.
export const resolveBackendBaseUrl = (value: string = STAGING_BASE_URL): string => {
  if (!URL.canParse(value)) throw new Error(`refusing invalid COMPOSIO_BASE_URL: ${value}`);

  const url = new URL(value);
  const isBareHttpsRoot =
    url.protocol === 'https:' &&
    url.pathname === '/' &&
    !url.search &&
    !url.hash &&
    !url.username &&
    !url.password;

  if (!isBareHttpsRoot) throw new Error(`refusing malformed COMPOSIO_BASE_URL: ${value}`);

  return url.origin;
};
