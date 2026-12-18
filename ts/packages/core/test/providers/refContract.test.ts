/** Provider inventory only; behavior runs inside each native framework package. */
import { describe, it, expect } from 'vitest';
import { readdirSync, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const providersDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../providers'
);
const contracts = new Map(
  Object.entries({
    anthropic: 'test/schema-contract.test.ts',
    'claude-agent-sdk': 'test/schema-contract.test.ts',
    cloudflare: 'test/schema-contract.test.ts',
    eve: 'test/schema-contract.test.ts',
    google: 'test/schema-contract.test.ts',
    'google-adk': 'test/schema-contract.test.ts',
    langchain: 'test/schema-contract.test.ts',
    llamaindex: 'test/schema-contract.test.ts',
    mastra: 'test/schema-contract.test.ts',
    openai: 'test/schema-contract.test.ts',
    'openai-agents': 'test/schema-contract.test.ts',
    'tanstack-ai': 'test/schema-contract.test.ts',
    typesafe: 'test/compile.test.ts',
    vercel: 'test/schema-contract.test.ts',
  })
);

describe('provider schema contract inventory', () => {
  it('requires a contract suite for every distributed provider', () => {
    const discovered = readdirSync(providersDir).filter(
      name =>
        statSync(path.join(providersDir, name)).isDirectory() &&
        existsSync(path.join(providersDir, name, 'package.json')) &&
        existsSync(path.join(providersDir, name, 'src'))
    );

    expect(discovered.sort()).toEqual([...contracts.keys()].sort());

    for (const [provider, suite] of contracts) {
      expect(existsSync(path.join(providersDir, provider, suite)), `${provider}: ${suite}`).toBe(
        true
      );
    }
  });
});
