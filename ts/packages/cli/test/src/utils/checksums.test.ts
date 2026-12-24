import { describe, expect, it } from '@voila.dev/effect-bun-test';
import { parseChecksumsText, publishedSha256 } from 'src/utils/checksums';

const HASH = 'a'.repeat(64);
const OTHER_HASH = 'b'.repeat(64);
const ARCHIVE = { name: 'composio-linux-x64.zip', digest: `sha256:${OTHER_HASH}` };

describe('publishedSha256', () => {
  it.each([
    { format: 'text', line: `${HASH}  ${ARCHIVE.name}\n` },
    { format: 'binary', line: `${HASH} *${ARCHIVE.name}\n` },
  ])('prefers a checksums.txt entry in $format mode over the digest', ({ line }) => {
    expect(publishedSha256(ARCHIVE, parseChecksumsText(line))).toBe(HASH);
  });

  it('ignores the digest when checksums.txt does not list the asset', () => {
    expect(publishedSha256(ARCHIVE, new Map())).toBeUndefined();
  });

  it.each(['sha256', 'SHA256'])('reads a %s digest without a checksums.txt', algorithm => {
    const asset = { ...ARCHIVE, digest: `${algorithm}:${OTHER_HASH}` };

    expect(publishedSha256(asset, undefined)).toBe(OTHER_HASH);
  });

  it.each([null, undefined, `sha512:${HASH}`, 'sha256:short'])('rejects the digest %s', digest => {
    expect(publishedSha256({ name: ARCHIVE.name, digest }, undefined)).toBeUndefined();
  });
});
