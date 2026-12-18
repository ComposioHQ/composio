/**
 * Parse a sha256sum-compatible `checksums.txt` ("<hash>  <filename>" per line)
 * into a filename -> expected-hash map. Blank lines are skipped, as is the `*` that
 * `sha256sum --binary` puts before a filename.
 */
export const parseChecksumsText = (text: string): Map<string, string> => {
  const checksums = new Map<string, string>();

  for (const line of text.split('\n')) {
    const trimmed = line.trim();

    if (!trimmed) continue;

    const [hash, fileName] = trimmed.split(/\s+/u);

    if (hash && fileName) {
      checksums.set(fileName.replace(/^\*/u, ''), hash);
    }
  }

  return checksums;
};

/** `value` lowercased when it is a hex SHA-256 digest, else undefined. */
export const readSha256 = (value: string | null | undefined): string | undefined =>
  /^[a-f0-9]{64}$/iu.test(value ?? '') ? value?.toLowerCase() : undefined;

/**
 * The SHA-256 a release publishes for `asset`, or undefined when it has no valid one. A
 * `checksums.txt` decides alone, since it names the assets approved for the release. GitHub's
 * own digest stands in for a release whose `checksums.txt` is unavailable.
 */
export const publishedSha256 = (
  asset: { readonly name: string; readonly digest?: string | null | undefined },
  checksums: ReadonlyMap<string, string> | undefined
): string | undefined =>
  checksums
    ? readSha256(checksums.get(asset.name))
    : readSha256(/^sha256:(.*)$/iu.exec(asset.digest ?? '')?.[1]);

/**
 * SHA-256 digest of `data` as a lowercase hex string. Copies into a fresh
 * ArrayBuffer so views over a SharedArrayBuffer are accepted too.
 */
export const sha256Hex = async (data: Uint8Array): Promise<string> => {
  const buffer = new ArrayBuffer(data.byteLength);

  new Uint8Array(buffer).set(data);
  const digest = await crypto.subtle.digest('SHA-256', buffer);

  return Array.from(new Uint8Array(digest))
    .map(byte => byte.toString(16).padStart(2, '0'))
    .join('');
};
