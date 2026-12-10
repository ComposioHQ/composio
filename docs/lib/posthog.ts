/**
 * Kill switch for the docs site's PostHog analytics. While `false`, the site
 * initializes no PostHog client and sends nothing to PostHog: no pageviews, no
 * sidebar clicks, and no knowledge-search events, whatever
 * `NEXT_PUBLIC_POSTHOG_KEY` or `POSTHOG_PROJECT_KEY` hold. Set it to `true` to
 * re-enable analytics; the environment keys then apply as before.
 */
export const POSTHOG_ENABLED: boolean = false;
