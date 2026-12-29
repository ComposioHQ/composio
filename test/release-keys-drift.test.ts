import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';

// ts/packages/cli/release-keys.pem is the source of truth. The CLI, install.sh and
// install.ps1 each carry a copy, because every one of them must verify releases on its own.
const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

type Roles = Record<string, string>;

const PEM = String.raw`(-----BEGIN PUBLIC KEY-----\n[A-Za-z0-9+/=\n]+?\n-----END PUBLIC KEY-----)`;

const pemRoles = (text: string): Roles =>
  Object.fromEntries(
    [...text.matchAll(new RegExp(`# role ([a-z]+)\\n${PEM}`, 'gu'))].map(m => [m[1], m[2]])
  );

const shellRoles = (text: string): Roles =>
  Object.fromEntries(
    [...text.matchAll(new RegExp(`COMPOSIO_RELEASE_KEY_([A-Z]+)='${PEM}'`, 'gu'))].map(m => [
      m[1]?.toLowerCase(),
      m[2],
    ])
  );

const base64UrlToBase64 = (value: string) => {
  const base64 = value.replaceAll('-', '+').replaceAll('_', '/');

  return base64 + '='.repeat((4 - (base64.length % 4)) % 4);
};

/** The RSA modulus and exponent of a PEM public key, base64 big-endian, as install.ps1 pins them. */
const rsaParameters = async (pem: string) => {
  const body = pem.replace(/-----[A-Z ]+-----/gu, '').replaceAll('\n', '');
  const der = Uint8Array.from(atob(body), char => char.charCodeAt(0));
  const key = await crypto.subtle.importKey(
    'spki',
    der,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    true,
    ['verify']
  );
  const jwk = await crypto.subtle.exportKey('jwk', key);

  return { modulus: base64UrlToBase64(jwk.n ?? ''), exponent: base64UrlToBase64(jwk.e ?? '') };
};

const powershellRoles = (text: string) =>
  Object.fromEntries(
    [
      ...text.matchAll(
        /Role\s*=\s*'([a-z]+)'\s*;\s*Modulus\s*=\s*'([A-Za-z0-9+/=]+)'\s*;\s*Exponent\s*=\s*'([A-Za-z0-9+/=]+)'/gu
      ),
    ].map(m => [m[1], { modulus: m[2], exponent: m[3] }])
  );

const source = pemRoles(read('ts/packages/cli/release-keys.pem'));

describe('pinned release keys', () => {
  it('pins a beta, a stable and a recovery key', () => {
    expect(Object.keys(source).sort()).toEqual(['beta', 'recovery', 'stable']);
  });

  it('matches the CLI copy', () => {
    expect(pemRoles(read('ts/packages/cli/src/release-keys.ts'))).toEqual(source);
  });

  it('matches install.sh', () => {
    expect(shellRoles(read('install.sh'))).toEqual(source);
  });

  it('matches install.ps1', async () => {
    const expected = Object.fromEntries(
      await Promise.all(
        Object.entries(source).map(async ([role, pem]) => [role, await rsaParameters(pem)] as const)
      )
    );

    expect(powershellRoles(read('install.ps1'))).toEqual(expected);
  });
});
