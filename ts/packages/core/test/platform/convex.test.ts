import { readFileSync } from 'node:fs';
import { builtinModules } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as z from 'zod';
import { ssrfSafeFetchWhereSupported } from '../../src/utils/ssrfGuard.convex';

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const CONDITION_ORDER = ['workerd', 'edge-light', 'node', 'convex', 'default'];

const TARGETS = [
  {
    specifier: '#platform',
    convex: 'dist/platform/workerd.mjs',
    node: 'dist/platform/node.mjs',
  },
  {
    specifier: '#files',
    convex: 'dist/models/Files.workerd.mjs',
    node: 'dist/models/Files.node.mjs',
  },
  {
    specifier: '#file_tool_modifier',
    convex: 'dist/utils/modifiers/FileToolModifier.workerd.mjs',
    node: 'dist/utils/modifiers/FileToolModifier.node.mjs',
  },
  {
    specifier: '#config_defaults',
    convex: 'dist/utils/config-defaults/ConfigDefaults.workerd.mjs',
    node: 'dist/utils/config-defaults/ConfigDefaults.node.mjs',
  },
  {
    specifier: '#ssrf_guard',
    convex: 'dist/utils/ssrfGuard.convex.mjs',
    node: 'dist/utils/ssrfGuard.node.mjs',
  },
  {
    specifier: '@composio/core/platform',
    convex: 'dist/platform/workerd.mjs',
    node: 'dist/platform/node.mjs',
  },
  {
    specifier: '@composio/core/utils/ssrf-guard',
    convex: 'dist/utils/ssrfGuard.convex.mjs',
    node: 'dist/utils/ssrfGuard.node.mjs',
  },
];

const ManifestSchema = z.object({
  imports: z.record(z.string(), z.unknown()),
  exports: z.record(z.string(), z.unknown()),
});
const ImportConditionsSchema = z.record(z.string(), z.string());
const ExportConditionsSchema = z.record(
  z.string(),
  z.object({ types: z.string(), default: z.string() })
);

const manifest = ManifestSchema.parse(
  JSON.parse(readFileSync(path.join(PACKAGE_ROOT, 'package.json'), 'utf8'))
);

describe('package.json "convex" condition', () => {
  it.each(TARGETS.filter(target => target.specifier.startsWith('#')))(
    'maps $specifier to the Convex build between "node" and "default"',
    ({ specifier, convex }) => {
      const conditions = ImportConditionsSchema.parse(manifest.imports[specifier]);

      expect(Object.keys(conditions)).toEqual(CONDITION_ORDER);
      expect(conditions.convex).toBe(`./${convex}`);
    }
  );

  it.each(TARGETS.filter(target => !target.specifier.startsWith('#')))(
    'maps $specifier to the Convex build between "node" and "default"',
    ({ specifier, convex }) => {
      const subpath = specifier.replace('@composio/core', '.');
      const conditions = ExportConditionsSchema.parse(manifest.exports[subpath]);

      expect(Object.keys(conditions)).toEqual(CONDITION_ORDER);
      expect(conditions.convex).toEqual({
        types: `./${convex.replace(/\.mjs$/, '.d.mts')}`,
        default: `./${convex}`,
      });
    }
  );
});

const NODE_BUILTINS = new Set([...builtinModules, ...builtinModules.map(name => `node:${name}`)]);

/**
 * Bundles the built package the way a consumer's esbuild would, recording
 * which file every import specifier resolved to and which Node built-ins were
 * left unresolved, instead of failing on the first one.
 */
const bundleBuiltPackage = async (options: {
  platform: 'browser' | 'node';
  conditions: string[];
}) => {
  const result = await esbuild.build({
    stdin: {
      contents: [
        "export * from '@composio/core';",
        "export * as platform from '@composio/core/platform';",
        "export * as ssrfGuard from '@composio/core/utils/ssrf-guard';",
      ].join('\n'),
      resolveDir: PACKAGE_ROOT,
      loader: 'js',
    },
    absWorkingDir: PACKAGE_ROOT,
    bundle: true,
    write: false,
    metafile: true,
    format: 'esm',
    logLevel: 'silent',
    platform: options.platform,
    conditions: options.conditions,
    // A consumer reads the package from node_modules, where esbuild ignores the
    // repo tsconfig `paths` that point `#platform` and friends at src/.
    tsconfigRaw: '{}',
    plugins: [
      {
        name: 'record-node-builtins',
        setup(build) {
          build.onResolve({ filter: /.*/ }, args =>
            NODE_BUILTINS.has(args.path) ? { path: args.path, external: true } : undefined
          );
        },
      },
    ],
  });
  const resolved = new Map<string, Set<string>>();
  const unresolvedBuiltins = new Set<string>();

  for (const input of Object.values(result.metafile.inputs)) {
    for (const imported of input.imports) {
      if (imported.external) {
        unresolvedBuiltins.add(imported.path);
        continue;
      }

      const specifier = imported.original ?? imported.path;

      resolved.set(specifier, (resolved.get(specifier) ?? new Set()).add(imported.path));
    }
  }

  return { inputs: Object.keys(result.metafile.inputs), resolved, unresolvedBuiltins };
};

type Bundle = Awaited<ReturnType<typeof bundleBuiltPackage>>;

describe('bundling the built package under Convex conditions', () => {
  describe('V8 isolate actions', () => {
    let bundle: Bundle;
    beforeAll(async () => {
      bundle = await bundleBuiltPackage({
        platform: 'browser',
        conditions: ['convex', 'module'],
      });
    });

    it('leaves no Node built-in unresolved', () => {
      expect([...bundle.unresolvedBuiltins]).toEqual([]);
    });

    it.each(TARGETS)('resolves $specifier to $convex', ({ specifier, convex }) => {
      expect([...(bundle.resolved.get(specifier) ?? [])]).toEqual([convex]);
    });

    it('bundles none of the node builds', () => {
      const nodeBuilds = TARGETS.map(target => target.node);

      expect(bundle.inputs.filter(input => nodeBuilds.includes(input))).toEqual([]);
    });
  });

  describe('"use node" actions', () => {
    let bundle: Bundle;
    beforeAll(async () => {
      bundle = await bundleBuiltPackage({
        platform: 'node',
        conditions: ['convex', 'module'],
      });
    });

    it.each(TARGETS)('resolves $specifier to $node', ({ specifier, node }) => {
      expect([...(bundle.resolved.get(specifier) ?? [])]).toEqual([node]);
    });

    it('bundles none of the Convex builds', () => {
      const convexBuilds = TARGETS.map(target => target.convex);

      expect(bundle.inputs.filter(input => convexBuilds.includes(input))).toEqual([]);
    });
  });
});

it('rejects file transfers in the default Convex runtime before fetching', async () => {
  const fetch = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('unexpected fetch'));

  try {
    await expect(ssrfSafeFetchWhereSupported('https://example.com/file')).rejects.toMatchObject({
      code: 'TS-SDK::BLOCKED_INTERNAL_URL',
      possibleFixes: ['Run the file transfer in a Convex action with "use node"'],
    });
    expect(fetch).not.toHaveBeenCalled();
  } finally {
    fetch.mockRestore();
  }
});
