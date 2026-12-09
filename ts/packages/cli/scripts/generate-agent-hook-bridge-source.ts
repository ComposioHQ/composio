/**
 * Writes `src/generated/agent-hook-bridge-source.ts`: the Pi and OpenCode bridge
 * (`agent-hook-bridge/extension.ts`) as a string the CLI writes into the host's config.
 *
 * A plain checked-in module works in every way the CLI is built and run (`bun build --compile`,
 * tsdown's `dist/bin.mjs`, `bun run`, `bun test`), which a Bun macro or text import does not.
 * `test/src/services/agent-hook-bridge.test.ts` fails while the generated file is stale.
 */
import { readFileSync, writeFileSync } from 'node:fs';

const source = readFileSync(new URL('../agent-hook-bridge/extension.ts', import.meta.url), 'utf8');
writeFileSync(
  new URL('../src/generated/agent-hook-bridge-source.ts', import.meta.url),
  `// Generated from agent-hook-bridge/extension.ts by \`pnpm --filter @composio/cli run bridge:source\`. Do not edit.\nexport const BRIDGE_SOURCE = ${JSON.stringify(source)};\n`
);
