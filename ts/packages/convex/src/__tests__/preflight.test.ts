// @vitest-environment node
import { build } from 'esbuild';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { z } from 'zod';

const componentDir = join(dirname(fileURLToPath(import.meta.url)), '../component');

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);

    if (entry.isDirectory()) return sourceFiles(path);

    return entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts') ? [path] : [];
  });

const files = sourceFiles(componentDir);
const handWritten = files.filter(file => !file.includes('/_generated/'));
const read = (file: string) => readFileSync(file, 'utf8');

describe('Convex component preflight', () => {
  test('runs in the default V8 runtime: no "use node", ctx.auth, or process.env', () => {
    for (const file of files) {
      expect(read(file), relative(componentDir, file)).not.toMatch(/^\s*["']use node["']/m);
      expect(read(file), relative(componentDir, file)).not.toMatch(/ctx\.auth\b/);
    }

    for (const file of handWritten) {
      expect(read(file), relative(componentDir, file)).not.toMatch(/process\.env/);
    }
  });

  test('builds functions only from ./_generated/server.js', () => {
    for (const file of handWritten) {
      expect(read(file), relative(componentDir, file)).not.toMatch(
        /\b(query|mutation|action|internalQuery|internalMutation|internalAction)Generic\b/
      );
    }
  });

  test('every function declares args and returns validators', async () => {
    const modules = import.meta.glob(['../component/*.ts', '!../component/*.test.ts']);

    let checked = 0;

    for (const [path, load] of Object.entries(modules)) {
      const exports = Object.entries(Object(await load()));

      for (const [name, value] of exports) {
        const exportArgs: unknown = Reflect.get(Object(value), 'exportArgs');
        const exportReturns: unknown = Reflect.get(Object(value), 'exportReturns');

        if (typeof exportArgs !== 'function' || typeof exportReturns !== 'function') continue;

        checked++;
        const rawArgs = z.string().parse(Reflect.apply(exportArgs, value, []));
        const rawReturns = z.string().parse(Reflect.apply(exportReturns, value, []));

        expect(JSON.parse(rawArgs), `${path} ${name} args`).not.toEqual({ type: 'any' });
        expect(JSON.parse(rawReturns), `${path} ${name} returns`).not.toBeNull();
      }
    }

    expect(checked).toBeGreaterThan(20);
  });

  test('bundles for the Convex V8 runtime without Node built-ins', async () => {
    const result = await build({
      entryPoints: files,
      bundle: true,
      write: false,
      outdir: 'out',
      format: 'esm',
      platform: 'browser',
      conditions: ['convex', 'browser', 'default'],
      metafile: true,
      logLevel: 'silent',
    });

    expect(result.errors).toEqual([]);
    const inputs = Object.keys(result.metafile.inputs);

    expect(inputs.filter(input => input.startsWith('node:'))).toEqual([]);

    for (const output of result.outputFiles) {
      expect(output.text).not.toMatch(/\bfrom ["']node:|require\(["']node:/);
    }
  });
});
