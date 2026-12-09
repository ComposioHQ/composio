import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

describe('@composio/tanstack-ai/client', () => {
  it('imports nothing from @composio/core or Node built-ins', async () => {
    const sources = await Promise.all(
      ['client.ts', 'wire.ts'].map(name =>
        readFile(new URL(`../src/${name}`, import.meta.url), 'utf8')
      )
    );
    const imports = sources.flatMap(source =>
      [...source.matchAll(/from '([^']+)'/g)].map(match => match[1])
    );

    expect(imports.filter(specifier => !['./wire', 'zod/mini'].includes(specifier))).toEqual([]);
  });
});
