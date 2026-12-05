/**
 * Reo.Dev pilot: a two-week trial of Reo's tracking beacon on
 * docs.composio.dev. To turn tracking off after the pilot, remove the
 * `<ReoTracking />` mount from `app/layout.tsx` and delete this file and
 * `components/reo-tracking.tsx` (or revert the PR that added them).
 *
 * The client ID is public; it ships in the page source on every Reo site.
 */
export const REO_CLIENT_ID = 'e1b610a0d85ef86';

export const REO_SCRIPT_URL = `https://static.reo.dev/${REO_CLIENT_ID}/reo.js`;

/**
 * Production and Vercel previews only, never local dev or tests. Previews load
 * the tag so the copy event can be checked before merge; Reo's CDN only serves
 * reo.js to the origins allowlisted for this client ID, so preview visits
 * aren't tracked unless a preview origin is added in Reo.
 */
export function shouldLoadReoTracking(vercelEnv: string | undefined): boolean {
  return vercelEnv === 'production' || vercelEnv === 'preview';
}
