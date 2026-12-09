import { readFileSync } from 'node:fs';

/**
 * A Bun macro (imported `with { type: 'macro' }`): it runs while Bun transpiles or bundles the
 * importing module, so the call is replaced by the bridge's source as a string literal, in the
 * compiled binary as well as under `bun run` and `bun test`. Never called at run time.
 */
export const readBridgeSource = (): string =>
  readFileSync(new URL('./extension.ts', import.meta.url), 'utf8');
