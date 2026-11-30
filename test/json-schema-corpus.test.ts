import { describe, expect, it } from 'bun:test';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';

const directory = path.join(import.meta.dir, 'fixtures/json-schema');
const read = async (name: string) => JSON.parse(await readFile(path.join(directory, name), 'utf8'));
const entry = z.object({ id: z.string().min(1), schema: z.union([z.boolean(), z.record(z.string(), z.unknown())]),
  unsupportedProviders: z.array(z.string()).optional() });
const provider = z.object({ id: z.string().min(1), package: z.string().min(1), modes: z.array(z.string()).min(1),
  behavioralTests: z.array(z.string()).min(1), sources: z.array(z.string()).min(1), upstreamSourceLinks: z.array(z.url()).min(1) });

describe('shared JSON Schema data contracts', () => {
  it('records every independently distributed provider and a real test boundary', async () => {
    const manifest = z.object({ providers: z.array(provider) }).parse(await read('provider-contracts.json'));
    const expected = new Set<string>();
    for await (const filename of new Bun.Glob('ts/packages/providers/*/package.json').scan({ cwd: path.join(import.meta.dir, '..') })) {
      const pkg = JSON.parse(await readFile(path.join(import.meta.dir, '..', filename), 'utf8'));
      expected.add(pkg.name);
    }
    for await (const filename of new Bun.Glob('python/providers/*/pyproject.toml').scan({ cwd: path.join(import.meta.dir, '..') })) {
      const source = await readFile(path.join(import.meta.dir, '..', filename), 'utf8');
      const name = /^name = "([^"]+)"$/m.exec(source)?.[1];
      expect(name).toBeDefined();
      expected.add(name!);
    }
    expect(new Set(manifest.providers.map(item => item.package))).toEqual(expected);
    expect(new Set(manifest.providers.map(item => item.id)).size).toBe(manifest.providers.length);
    for (const item of manifest.providers) {
      expect(new Set(item.modes).size).toBe(item.modes.length);
      for (const filename of [...item.behavioralTests, ...item.sources]) {
        expect(existsSync(path.join(import.meta.dir, '..', filename)), `${item.id}: ${filename}`).toBe(true);
      }
    }
  });

  it('keeps case identities unique and unsupported outcomes tied to an inventoried provider', async () => {
    const { providers } = z.object({ providers: z.array(provider) }).parse(await read('provider-contracts.json'));
    const names = new Set(providers.map(item => item.id));
    for (const name of ['object', 'semantic', 'reference', 'strict', 'mode', 'rejection', 'official']) {
      const { cases } = z.object({ cases: z.array(entry).min(1) }).parse(await read(`${name}-cases.json`));
      expect(new Set(cases.map(item => item.id)).size, name).toBe(cases.length);
      for (const item of cases) for (const unsupported of item.unsupportedProviders ?? []) {
        expect(names.has(unsupported), `${name}/${item.id}: ${unsupported}`).toBe(true);
      }
    }
  });

  it('keeps every Python schema utility in the line and branch gate', async () => {
    const root = path.join(import.meta.dir, '..');
    const config = await readFile(path.join(root, 'python/config/coverage-json-schema.toml'), 'utf8');
    for await (const filename of new Bun.Glob('python/composio/utils/schema*.py').scan({ cwd: root })) {
      const moduleName = filename.replace(/^python\//, '').replace(/\.py$/, '').replaceAll('/', '.');
      expect(config, moduleName).toContain(`"${moduleName}"`);
    }
    for (const name of ['json_schema', 'shared', 'strict_schema']) {
      expect(config).toContain(`"composio.utils.${name}"`);
    }
    expect(config).toContain('branch = true');
    expect(config).toContain('fail_under = 100');
    expect(config).toContain('exclude_lines = []');
  });

  it('pins upstream test provenance and retains both acceptance outcomes', async () => {
    const upstream = z.object({
      upstream: z.object({ revision: z.string().regex(/^[0-9a-f]{40}$/), selection: z.array(z.object({ id: z.string(), path: z.string(), groupIndex: z.number().int().nonnegative(), description: z.string() })) }),
      cases: z.array(entry.extend({ instances: z.array(z.object({ accepted: z.boolean() })).min(1) })),
    }).parse(await read('official-cases.json'));
    expect(upstream.upstream.selection.map(item => item.id)).toEqual(upstream.cases.map(item => item.id));
    expect(new Set(upstream.cases.flatMap(item => item.instances.map(instance => instance.accepted)))).toEqual(new Set([true, false]));
    expect(await readFile(path.join(directory, 'OFFICIAL-SUITE-LICENSE'), 'utf8')).toContain('Permission is hereby granted');
  });
});
