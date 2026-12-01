import type { AuthConfig } from 'convex/server';

// No identity provider: browser-callable `api()` functions must reject every
// caller that does not present a verified identity.
export default {
  providers: [],
} satisfies AuthConfig;
