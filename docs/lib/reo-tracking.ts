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

/**
 * Copies text without Reo seeing it. reo.js replaces `navigator.clipboard.writeText`
 * on the instance and sends every copied string to Reo, so this calls the native
 * `Clipboard.prototype.writeText` directly. Use it for copy buttons on content
 * that isn't public docs, such as Ask AI replies, which can contain a visitor's
 * own code or URLs.
 */
export function writeTextWithoutReoTracking(text: string): Promise<void> {
  return Clipboard.prototype.writeText.call(navigator.clipboard, text);
}

/**
 * Keeps text copied inside `element` away from Reo. reo.js listens for `copy`
 * on `document` and sends the selected text to Reo. React's `onCopy` can't
 * block that, because App Router mounts React on `document` itself, so its
 * handler runs on the same node as Reo's. A native listener on the element
 * stops the event before it bubbles to `document`. Returns the cleanup.
 */
export function stopCopyEventsReachingReo(element: HTMLElement): () => void {
  const stop = (event: Event) => event.stopPropagation();
  element.addEventListener('copy', stop);
  return () => element.removeEventListener('copy', stop);
}
