import { describe, expect, it } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import {
  render as renderContractConstants,
  targets as generatedTargets,
} from './fixtures/json-schema/generate-contract-constants.mjs';
import { forEachSchema, UnsupportedDialectError } from './json-schema-oracle';

const root = path.join(import.meta.dir, '..');
const directory = path.join(import.meta.dir, 'fixtures/json-schema');
const read = (name: string) => JSON.parse(readFileSync(path.join(directory, name), 'utf8'));
const caseFiles = ['object', 'semantic', 'reference', 'strict', 'mode', 'rejection', 'official'];

const schema = z.union([z.boolean(), z.record(z.string(), z.unknown())]);
const override = z.object({ accepted: z.boolean().optional(), output: z.unknown().optional() });
const instance = z.object({
  input: z.unknown(),
  accepted: z.boolean(),
  zod: override.optional(),
  effect: override.optional(),
  python: override.optional(),
  ajv: override.optional(),
  divergence: z.object({ reason: z.string().min(1) }).optional(),
});
const entry = z.object({
  id: z.string().min(1),
  schema,
  instances: z.array(instance).optional(),
  unsupportedProviders: z.array(z.string()).optional(),
});
const provider = z.object({
  id: z.string().min(1),
  package: z.string().min(1),
  modes: z.array(z.string()).min(1),
  behavioralTests: z.array(z.string()).min(1),
  sources: z.array(z.string()).min(1),
  upstreamSourceLinks: z.array(z.url()).min(1),
});
const keywordList = z.array(z.string().min(1)).min(1);
const dialect = z.object({ id: z.string().min(1), uris: z.array(z.string().min(1)).min(1) });
const siblings = z.enum(['ignored', 'conjunctive']);
const count = z.number().int().positive();
const contractSchema = z.object({
  contractVersion: count,
  document: z.string(),
  dialects: z.object({
    default: z.string(),
    supported: z.array(dialect.extend({ vocabulary: z.string(), referenceSiblings: siblings })),
    unversioned: z.object({ vocabulary: z.string(), referenceSiblings: siblings }),
    rejected: z.array(dialect),
    unknown: z.literal('reject'),
    rejectionError: z.string(),
    rejectionMessageIncludes: keywordList,
  }),
  keywords: z.object({
    schemaMap: keywordList,
    schemaArray: keywordList,
    schemaValue: keywordList,
    schemaOrSchemaArray: keywordList,
    schemaOrStringArrayMap: keywordList,
    annotation: keywordList,
    literalData: keywordList,
    unsupported: keywordList,
    inactive: z.record(z.string(), keywordList),
  }),
  formats: z.object({
    asserted: keywordList,
    assertedContentEncodings: keywordList,
    unknownFormats: z.literal('annotation'),
    timeRequiresZone: z.literal(true),
    leapSecondsAllowed: z.literal(true),
  }),
  limits: z.record(z.string(), count),
  patterns: z.record(z.string(), count),
  errors: z.record(z.string(), z.string().min(1)),
});

const contract = contractSchema.parse(read('contract.json'));
const supportedUris = new Set(contract.dialects.supported.flatMap(item => item.uris));

const casesIn = (name: string) =>
  z.object({ cases: z.array(entry).min(1) }).parse(read(`${name}-cases.json`)).cases;

/** Every `$schema` value at an active schema position, up to the first unsupported one. */
const declaredDialects = (document: unknown): unknown[] => {
  const found: unknown[] = [];
  try {
    forEachSchema(document, ({ node }) => {
      if ('$schema' in node) found.push(node.$schema);
    });
  } catch (error) {
    if (!(error instanceof UnsupportedDialectError)) throw error;
    found.push(error.dialect);
  }
  return found;
};
const dialectIdOf = (uri: unknown) =>
  contract.dialects.supported.find(item => typeof uri === 'string' && item.uris.includes(uri))?.id;

describe('JSON Schema contract artifact', () => {
  it('names supported, default, and rejected dialects without overlap', () => {
    const { dialects } = contract;
    const ids = [...dialects.supported, ...dialects.rejected].map(item => item.id);
    expect(new Set(ids).size).toBe(ids.length);
    const uris = [...dialects.supported, ...dialects.rejected].flatMap(item => item.uris);
    expect(new Set(uris).size).toBe(uris.length);
    expect(dialects.supported.map(item => item.id)).toContain(dialects.default);
    expect(dialects.supported.map(item => item.id)).toContain(dialects.unversioned.vocabulary);
    for (const item of dialects.supported) expect(item.vocabulary).toBe(item.id);
    expect(dialects.supported.map(item => item.id).sort()).toEqual(['2020-12', 'draft-07']);
    expect(Object.keys(contract.errors)).toContain(dialects.rejectionError);
    for (const uri of dialects.supported.map(item => item.uris[0]!))
      expect(dialects.rejectionMessageIncludes).toContain(uri);
  });

  it('keeps schema-position keyword families disjoint from each other and from literal data', () => {
    const { keywords } = contract;
    const positions = [
      keywords.schemaMap,
      keywords.schemaArray,
      keywords.schemaValue,
      keywords.schemaOrSchemaArray,
      keywords.schemaOrStringArrayMap,
    ].flat();
    expect(new Set(positions).size).toBe(positions.length);
    for (const keyword of [...keywords.literalData, ...keywords.unsupported])
      expect(positions, keyword).not.toContain(keyword);
    expect(Object.keys(keywords.inactive).sort()).toEqual(
      contract.dialects.supported.map(item => item.id).sort()
    );
    for (const inactive of Object.values(keywords.inactive))
      for (const keyword of inactive) expect(keywords.unsupported).not.toContain(keyword);
  });

  it('keeps the pattern fallback bound below the pattern length limit', () => {
    expect(contract.patterns.fallbackMaxInputLength).toBeLessThan(
      contract.patterns.maxPatternLength!
    );
    expect(contract.limits.maxNullCheckDepth).toBeLessThan(contract.limits.maxNodeDepth!);
  });

  it('matches the contract document version and error table', () => {
    const document = readFileSync(path.join(root, contract.document), 'utf8');
    expect(document).toContain(`Contract version: ${contract.contractVersion}`);
    for (const code of Object.keys(contract.errors)) expect(document).toContain(`\`${code}\``);
  });

  it('keeps the generated constant modules in sync and deterministic', () => {
    const first = renderContractConstants(contract);
    expect(renderContractConstants(structuredClone(contract))).toEqual(first);
    expect(Object.keys(first).sort()).toEqual(generatedTargets.map(target => target.id).sort());
    for (const target of generatedTargets)
      expect(readFileSync(target.file, 'utf8'), target.id).toBe(first[target.id]);
  });
});

describe('shared JSON Schema data contracts', () => {
  it('records every independently distributed provider and its sources', async () => {
    const manifest = z
      .object({ providers: z.array(provider) })
      .parse(read('provider-contracts.json'));
    const expected = new Set<string>();
    for await (const filename of new Bun.Glob('ts/packages/providers/*/package.json').scan({
      cwd: root,
    })) {
      expected.add(JSON.parse(readFileSync(path.join(root, filename), 'utf8')).name);
    }
    for await (const filename of new Bun.Glob('python/providers/*/pyproject.toml').scan({
      cwd: root,
    })) {
      const name = /^name = "([^"]+)"$/m.exec(readFileSync(path.join(root, filename), 'utf8'))?.[1];
      expect(name).toBeDefined();
      expected.add(name!);
    }
    expect(new Set(manifest.providers.map(item => item.package))).toEqual(expected);
    expect(new Set(manifest.providers.map(item => item.id)).size).toBe(manifest.providers.length);
    for (const item of manifest.providers) {
      expect(new Set(item.modes).size).toBe(item.modes.length);
      for (const filename of [...item.behavioralTests, ...item.sources]) {
        expect(existsSync(path.join(root, filename)), `${item.id}: ${filename}`).toBe(true);
      }
    }
  });

  it('keeps every Python schema module in the line and branch gate', async () => {
    const config = readFileSync(path.join(root, 'python/config/coverage-json-schema.toml'), 'utf8');
    const modules = [
      'composio.utils.json_schema',
      'composio.utils.shared',
      'composio.utils.strict_schema',
    ];
    for await (const filename of new Bun.Glob('python/composio/utils/schema*.py').scan({
      cwd: root,
    }))
      modules.push(
        filename
          .replace(/^python\//, '')
          .replace(/\.py$/, '')
          .replaceAll('/', '.')
      );
    for (const name of modules) expect(config, name).toContain(`"${name}"`);
    expect(config).toContain('branch = true');
    expect(config).toContain('fail_under = 100');
    expect(config).toContain('exclude_lines = []');
  });

  it('keeps case identities unique and unsupported outcomes tied to an inventoried provider', () => {
    const { providers } = z
      .object({ providers: z.array(provider) })
      .parse(read('provider-contracts.json'));
    const names = new Set(providers.map(item => item.id));
    for (const name of caseFiles) {
      const cases = casesIn(name);
      expect(new Set(cases.map(item => item.id)).size, name).toBe(cases.length);
      for (const item of cases)
        for (const unsupported of item.unsupportedProviders ?? [])
          expect(names.has(unsupported), `${name}/${item.id}: ${unsupported}`).toBe(true);
    }
  });

  it('requires a reason wherever a language or the oracle disagrees with the shared answer', () => {
    for (const name of caseFiles) {
      for (const item of casesIn(name)) {
        for (const [index, value] of (item.instances ?? []).entries()) {
          for (const language of ['zod', 'effect', 'python', 'ajv'] as const) {
            const accepted = value[language]?.accepted;
            if (accepted !== undefined && accepted !== value.accepted)
              expect(value.divergence, `${name}/${item.id}/${index}: ${language}`).toBeDefined();
          }
        }
      }
    }
  });

  it('declares only supported dialects outside explicit dialect rejections', () => {
    const rejections = z
      .object({ cases: z.array(entry.extend({ error: z.string(), keyword: z.string() })) })
      .parse(read('rejection-cases.json')).cases;
    for (const item of rejections) {
      expect(Object.keys(contract.errors), item.id).toContain(item.error);
      const declared = declaredDialects(item.schema);
      const unsupported = declared.filter(
        value => typeof value !== 'string' || !supportedUris.has(value)
      );
      if (item.error === contract.dialects.rejectionError) {
        expect(item.keyword, item.id).toBe('$schema');
        expect(unsupported.length, item.id).toBeGreaterThan(0);
      } else {
        expect(unsupported, item.id).toEqual([]);
      }
    }
    for (const name of caseFiles.filter(name => name !== 'rejection')) {
      for (const item of casesIn(name)) {
        const declared = declaredDialects(item.schema);
        expect(
          declared.filter(value => typeof value !== 'string' || !supportedUris.has(value)),
          `${name}/${item.id}`
        ).toEqual([]);
        expect(new Set(declared.map(dialectIdOf)).size, `${name}/${item.id}`).toBeLessThanOrEqual(
          1
        );
      }
    }
    for (const rejected of contract.dialects.rejected) {
      const [uri] = rejected.uris;
      const covered = rejections.some(item => declaredDialects(item.schema).includes(uri));
      expect(covered, `${rejected.id} has a rejection row`).toBe(true);
    }
  });

  it('uses unsupported vocabulary only in rows that expect its rejection', () => {
    const unsupported = new Set(contract.keywords.unsupported);
    const activeUnsupported = (document: unknown) => {
      const found: string[] = [];
      try {
        forEachSchema(document, ({ node }) => {
          for (const key of Object.keys(node)) if (unsupported.has(key)) found.push(key);
        });
      } catch (error) {
        if (!(error instanceof UnsupportedDialectError)) throw error;
      }
      return found;
    };
    for (const item of z
      .object({ cases: z.array(entry.extend({ error: z.string(), keyword: z.string() })) })
      .parse(read('rejection-cases.json')).cases) {
      if (unsupported.has(item.keyword))
        expect(activeUnsupported(item.schema), item.id).toContain(item.keyword);
    }
    for (const name of caseFiles.filter(name => name !== 'rejection'))
      for (const item of casesIn(name))
        expect(activeUnsupported(item.schema), `${name}/${item.id}`).toEqual([]);
  });

  it('pins upstream test provenance and retains both acceptance outcomes', () => {
    const upstream = z
      .object({
        upstream: z.object({
          repository: z.url(),
          revision: z.string().regex(/^[0-9a-f]{40}$/),
          selection: z.array(
            z.object({
              id: z.string(),
              path: z.string(),
              groupIndex: z.number().int().nonnegative(),
              description: z.string(),
            })
          ),
        }),
        cases: z.array(
          entry.extend({ instances: z.array(z.object({ accepted: z.boolean() })).min(1) })
        ),
      })
      .parse(read('official-cases.json'));
    expect(upstream.upstream.selection.map(item => item.id)).toEqual(
      upstream.cases.map(item => item.id)
    );
    expect(
      new Set(upstream.cases.flatMap(item => item.instances.map(value => value.accepted)))
    ).toEqual(new Set([true, false]));
    expect(readFileSync(path.join(directory, 'OFFICIAL-SUITE-LICENSE'), 'utf8')).toContain(
      'Permission is hereby granted'
    );
  });
});
