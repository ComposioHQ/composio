/**
 * The JSON Pointer a URI fragment spells (RFC 6901 §6): percent-decode the
 * whole fragment, split it at `/`, then unescape `~1` before `~0`. `fragment`
 * excludes the `#`. Returns `undefined` for a fragment that is not a pointer:
 * one that does not start with `/`, has invalid percent-encoding, or has a `~`
 * not followed by `0` or `1`. The empty fragment is the root, `[]`.
 */
export const decodeJsonPointer = (fragment: string): string[] | undefined => {
  if (fragment === '') return [];

  let pointer: string;

  try {
    pointer = decodeURIComponent(fragment);
  } catch {
    return undefined;
  }

  if (!pointer.startsWith('/') || /~(?:[^01]|$)/.test(pointer)) return undefined;

  return pointer
    .slice(1)
    .split('/')
    .map(token => token.replace(/~1/g, '/').replace(/~0/g, '~'));
};

/** One reference token escaped for a JSON Pointer (`~` then `/`). */
export const escapeJsonPointerToken = (token: string): string =>
  token.replace(/~/g, '~0').replace(/\//g, '~1');
