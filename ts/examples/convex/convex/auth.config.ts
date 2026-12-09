import type { AuthConfig } from 'convex/server';

// Trust JWTs from your OpenID Connect provider (Clerk, Auth0, WorkOS, or
// Convex Auth). Its tokens must carry `aud: "convex"`.
export default {
  providers: [{ domain: process.env.AUTH_ISSUER_URL!, applicationID: 'convex' }],
} satisfies AuthConfig;
