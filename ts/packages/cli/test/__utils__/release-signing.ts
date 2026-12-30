import type { KeyRole, PinnedKey } from 'src/services/release-signature';

const RSA = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' } as const;

export interface TestSigningKey {
  readonly pinned: PinnedKey;
  readonly sign: (data: Uint8Array | string) => Promise<Uint8Array>;
  /** The public key as a PEM block, for installers and key files. */
  readonly pem: string;
}

const bytesOf = (data: Uint8Array | string) =>
  typeof data === 'string' ? new TextEncoder().encode(data) : data;

const toBuffer = (bytes: Uint8Array) => {
  const buffer = new ArrayBuffer(bytes.byteLength);

  new Uint8Array(buffer).set(bytes);
  return buffer;
};

export const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));

/** A throwaway RSA key pair. 2048 bits keeps the suite fast; release keys are 3072. */
export const makeTestKey = async (role: KeyRole): Promise<TestSigningKey> => {
  const pair = await crypto.subtle.generateKey(
    { ...RSA, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) },
    true,
    ['sign', 'verify']
  );
  const spki = new Uint8Array(await crypto.subtle.exportKey('spki', pair.publicKey));
  const body =
    toBase64(spki)
      .match(/.{1,64}/gu)
      ?.join('\n') ?? '';

  return {
    pinned: { role, spki },
    sign: async data =>
      new Uint8Array(await crypto.subtle.sign(RSA.name, pair.privateKey, toBuffer(bytesOf(data)))),
    pem: `-----BEGIN PUBLIC KEY-----\n${body}\n-----END PUBLIC KEY-----\n`,
  };
};

export interface ManifestFields {
  readonly product?: string;
  readonly version: string;
  readonly channel: 'stable' | 'beta';
  readonly releasedAt?: string;
  readonly soakHours?: number;
  readonly files: ReadonlyArray<readonly [name: string, sha256: string, size: number]>;
  readonly extraLines?: ReadonlyArray<string>;
}

export const manifestText = ({
  product = 'composio-cli',
  version,
  channel,
  releasedAt = '2026-12-01T00:00:00Z',
  soakHours = 48,
  files,
  extraLines = [],
}: ManifestFields) =>
  [
    'composio-cli release manifest v1',
    `product ${product}`,
    `version ${version}`,
    `channel ${channel}`,
    `released_at ${releasedAt}`,
    `soak_hours ${soakHours}`,
    ...files.map(([name, sha256, size]) => `file ${name} ${sha256} ${size}`),
    ...extraLines,
  ].join('\n') + '\n';

export const stableIndexText = (sequence: number, releases: ReadonlyArray<string>) =>
  [
    'composio-cli stable index v1',
    `sequence ${sequence}`,
    'signed_at 2026-12-01T00:00:00Z',
    ...releases.map(version => `release ${version}`),
  ].join('\n') + '\n';

export const keyListText = (sequence: number, keys: ReadonlyArray<PinnedKey>) =>
  [
    'composio-cli release keys v1',
    `sequence ${sequence}`,
    ...keys.map(key => `key ${key.role} ${toBase64(key.spki)}`),
  ].join('\n') + '\n';

export const encode = (text: string) => new TextEncoder().encode(text);
