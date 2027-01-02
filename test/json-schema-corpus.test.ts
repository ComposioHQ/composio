import { describe, expect, it } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import {
  render as renderContractConstants,
  targets as generatedTargets,
} from './fixtures/json-schema/generate-contract-constants';
import {
  assertPinnedUpstream,
  OFFICIAL_SUITE_REPOSITORY,
  pinnedUpstream,
} from './fixtures/json-schema/run-official-suite';
import { disagreement, verdict } from './fixtures/json-schema/check-sdk-parity';
import {
  generatedSchemas,
  generatedFormats,
  generatedPatterns,
} from './fixtures/json-schema/generate-parity-cases';
import { forEachSchema, UnsupportedDialectError } from './json-schema-oracle';

const root = path.join(import.meta.dir, '..');
const directory = path.join(import.meta.dir, 'fixtures/json-schema');
const read = (name: string) => JSON.parse(readFileSync(path.join(directory, name), 'utf8'));
const caseFiles = ['object', 'semantic', 'reference', 'strict', 'mode', 'rejection', 'official'];

const schema = z.union([z.boolean(), z.record(z.string(), z.unknown())]);
const override = z.strictObject({
  accepted: z.boolean().optional(),
  output: z.unknown().optional(),
});
const instance = z.object({
  input: z.unknown(),
  accepted: z.boolean(),
  zod: override.optional(),
  effect: override.optional(),
  python: override.optional(),
  ajv: override.optional(),
  divergence: z.object({ reason: z.string().min(1) }).optional(),
});
/** What every case file shares; the checks that span files read this view. */
const entry = z.object({
  id: z.string().min(1),
  schema,
  expected: schema.optional(),
  strict: z.object({ schema: schema.optional() }).optional(),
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
    valueShapes: z.record(z.string(), keywordList),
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
  categories: z.record(z.string(), z.string()),
  scripts: z.record(z.string(), z.string()),
  patterns: z.record(z.string(), count),
  errors: z.record(z.string(), z.string().min(1)),
});

const contract = contractSchema.parse(read('contract.json'));
const supportedUris = new Set(contract.dialects.supported.flatMap(item => item.uris));

const casesIn = (name: string) =>
  z.object({ cases: z.array(entry).min(1) }).parse(read(`${name}-cases.json`)).cases;

const errorCode = z.enum(Object.keys(contract.errors) as [string, ...string[]]);
const pointer = z.string().regex(/^(\/[^/]*)*$/);
const strictInstance = z.strictObject({
  input: z.unknown(),
  accepted: z.boolean(),
  zod: override.optional(),
  effect: override.optional(),
  python: override.optional(),
  ajv: override.optional(),
  divergence: z.strictObject({ reason: z.string().min(1) }).optional(),
  providerInputs: z.unknown().optional(),
});
const withInstances = z.array(strictInstance).min(1);
const modeProfiles = Object.keys(read('mode-cases.json').profiles);
const changeReason = z.enum([
  'optional-property-nullable',
  'one-of-converted',
  'unsupported-keyword-stripped',
  'nullable-converted',
]);
/**
 * The exact answer shape of each case file. Strict objects make a deleted,
 * renamed, or misspelled answer field fail here instead of silently dropping
 * out of every later check.
 */
const answerShapes = {
  object: z.strictObject({
    id: z.string().min(1),
    description: z.string().min(1),
    schema,
    instances: withInstances,
    ingress: z.strictObject({ accepted: z.boolean(), preserved: z.unknown() }).optional(),
    divergesFromJsonSchema: z.string().min(1).optional(),
  }),
  semantic: z.strictObject({
    id: z.string().min(1),
    description: z.string().min(1).optional(),
    schema,
    instances: withInstances,
    unsupportedProviders: z.array(z.string()).optional(),
  }),
  reference: z
    .strictObject({
      id: z.string().min(1),
      schema,
      expected: schema.optional(),
      error: z.literal('reference-resolution').optional(),
      strategy: z.literal('sentinel').optional(),
    })
    .refine(item => (item.expected === undefined) !== (item.error === undefined), {
      message: 'a reference row has exactly one of expected or error',
    })
    .refine(item => item.strategy === undefined || item.expected !== undefined, {
      message: 'a sentinel strategy needs an expected projection',
    }),
  strict: z.strictObject({
    id: z.string().min(1),
    description: z.string().min(1).optional(),
    schema,
    strict: z.union([
      z.strictObject({ schema: z.record(z.string(), z.unknown()) }),
      z.strictObject({
        unsupported: z
          .array(z.strictObject({ path: z.string(), keyword: z.string().min(1) }))
          .min(1),
      }),
    ]),
    changes: z.array(z.strictObject({ path: z.string().min(1), reason: changeReason })).optional(),
    arguments: z
      .array(
        z.strictObject({ input: z.unknown(), output: z.unknown(), executeAccepted: z.boolean() })
      )
      .min(1)
      .optional(),
    constructionError: errorCode.optional(),
  }),
  mode: z.strictObject({
    id: z.string().min(1),
    schema,
    defaultPaths: z.array(pointer),
    providerDefaultPaths: z.record(z.string(), z.array(pointer)).optional(),
    instances: z
      .array(
        z.strictObject({
          input: z.unknown(),
          accepted: z.boolean(),
          outputs: z
            .partialRecord(z.enum(modeProfiles as [string, ...string[]]), z.unknown())
            .optional(),
        })
      )
      .min(1),
    constructionErrors: z
      .partialRecord(z.enum(modeProfiles as [string, ...string[]]), errorCode)
      .optional(),
    unsupportedProviders: z.array(z.string()).optional(),
  }),
  rejection: z.strictObject({
    id: z.string().min(1),
    schema,
    error: errorCode,
    keyword: z.string().min(1),
  }),
  official: z.strictObject({
    id: z.string().min(1),
    description: z.string().min(1),
    schema,
    instances: z.array(z.strictObject({ input: z.unknown(), accepted: z.boolean() })).min(1),
  }),
};
const shaped = <Name extends keyof typeof answerShapes>(name: Name) =>
  z.object({ cases: z.array(answerShapes[name]).min(1) }).parse(read(`${name}-cases.json`)).cases;

const questionSlug = z.string().min(1);
const questions = z
  .object({
    version: count,
    tools: z
      .array(
        z.object({
          name: z.string().min(1),
          tool: z.looseObject({ slug: questionSlug, inputParameters: schema.optional() }),
          expected: z.looseObject({
            slug: questionSlug,
            arguments: z.array(z.looseObject({ name: z.string().min(1), required: z.boolean() })),
            openEnded: z.array(z.string()),
            required: z.array(z.string()),
          }),
        })
      )
      .min(1),
    sets: z
      .array(
        z.looseObject({
          name: z.string().min(1),
          tools: z.array(z.union([questionSlug, z.looseObject({ slug: questionSlug })])).min(1),
          expected: z.looseObject({ keys: z.array(z.string()).min(1) }),
        })
      )
      .min(1),
  })
  .parse(read('question-cases.json'));

/** Every schema document a case file supplies, including projected answers. */
const documentsOf = (name: string): Array<[string, unknown]> =>
  casesIn(name).flatMap(item => [
    [`${name}/${item.id}`, item.schema],
    ...(item.expected === undefined ? [] : [[`${name}/${item.id} expected`, item.expected]]),
    ...(item.strict?.schema === undefined
      ? []
      : [[`${name}/${item.id} strict`, item.strict.schema]]),
  ]) as Array<[string, unknown]>;
const questionDocuments = (): Array<[string, unknown]> =>
  questions.tools.flatMap(item =>
    item.tool.inputParameters === undefined
      ? []
      : [[`question/${item.name}`, item.tool.inputParameters] as [string, unknown]]
  );
const allDocuments = (): Array<[string, unknown]> => [
  ...caseFiles.filter(name => name !== 'rejection').flatMap(documentsOf),
  ...questionDocuments(),
];

/** One path step. `Object.hasOwn` keeps names such as `__proto__` and `toString` honest. */
const step = (at: { value: unknown } | undefined, key: string) =>
  typeof at?.value === 'object' && at.value !== null && Object.hasOwn(at.value, key)
    ? { value: Reflect.get(at.value, key) as unknown }
    : undefined;
const resolves = (source: unknown, keys: string[]) =>
  keys.reduce<{ value: unknown } | undefined>(step, { value: source }) !== undefined;
/** Keys of a strict-case path such as `allOf[0].properties.value`. */
const dottedKeys = (expression: string) =>
  [...expression.matchAll(/[^.[\]]+|\[(\d+)\]/g)].map(match => match[1] ?? match[0]);
/** Keys of a JSON Pointer such as `/properties/a~1b`. */
const pointerKeys = (expression: string) =>
  expression === ''
    ? []
    : expression
        .slice(1)
        .split('/')
        .map(token => token.replaceAll('~1', '/').replaceAll('~0', '~'));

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

    for (const [label, document] of allDocuments()) {
      const declared = declaredDialects(document);

      expect(
        declared.filter(value => typeof value !== 'string' || !supportedUris.has(value)),
        label
      ).toEqual([]);
      expect(new Set(declared.map(dialectIdOf)).size, label).toBeLessThanOrEqual(1);
    }

    for (const rejected of contract.dialects.rejected) {
      const [uri] = rejected.uris;
      const covered = rejections.some(item => declaredDialects(item.schema).includes(uri));

      expect(covered, `${rejected.id} has a rejection row`).toBe(true);
    }
  });

  it('rejects a malformed keyword for every value shape', () => {
    const rows = shaped('rejection').filter(row => row.error === 'invalid-keyword');
    const covered = new Set(rows.map(row => row.keyword));

    for (const [shape, names] of Object.entries(contract.keywords.valueShapes))
      expect(
        names.some(name => covered.has(name)),
        shape
      ).toBe(true);
  });

  it('uses unsupported vocabulary only in rows that expect its rejection', () => {
    const unsupported = new Set(contract.keywords.unsupported);

    const activeUnsupported = (document: unknown) => {
      const found: string[] = [];

      try {
        forEachSchema(document, ({ node, referenceOnly }) => {
          if (referenceOnly) return;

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

    for (const [label, document] of allDocuments())
      expect(activeUnsupported(document), label).toEqual([]);
  });

  it('rejects misspelled instance override keys', () => {
    expect(
      strictInstance.safeParse({ input: 'text', accepted: true, ajv: { acepted: false } }).success
    ).toBe(false);
  });

  it('pins the exact answer shape of every case file', () => {
    for (const name of Object.keys(answerShapes) as Array<keyof typeof answerShapes>)
      expect(shaped(name).length, name).toBe(casesIn(name).length);

    expect(questions.tools.length).toBeGreaterThan(0);
  });

  it('keeps strict declaration and change positions inside the source schema', () => {
    for (const item of shaped('strict')) {
      const at = `strict/${item.id}`;

      if ('unsupported' in item.strict)
        for (const entry of item.strict.unsupported)
          expect(resolves(item.schema, dottedKeys(entry.path)), `${at}: ${entry.path}`).toBe(true);

      for (const change of item.changes ?? [])
        expect(resolves(item.schema, dottedKeys(change.path)), `${at}: ${change.path}`).toBe(true);
    }
  });

  it('keeps construction errors and default positions consistent with the contract', () => {
    for (const item of shaped('mode')) {
      const at = `mode/${item.id}`;

      for (const path of item.defaultPaths)
        expect(resolves(item.schema, pointerKeys(path)), `${at}: ${path}`).toBe(true);

      // A profile that fails to construct cannot also record an output.
      for (const profile of Object.keys(item.constructionErrors ?? {}))
        for (const [index, value] of item.instances.entries())
          expect(
            Object.keys(value.outputs ?? {}),
            `${at}: instances[${index}] outputs a profile that fails to construct`
          ).not.toContain(profile);
    }

    for (const item of shaped('reference'))
      if (item.error !== undefined) expect(item.expected, `reference/${item.id}`).toBeUndefined();
  });

  it('ties every question set to a declared tool and every argument to its schema', () => {
    const slugs = new Set(questions.tools.map(item => item.tool.slug));

    expect(slugs.size).toBe(questions.tools.length);

    for (const item of questions.tools) {
      expect(item.expected.slug, item.name).toBe(item.tool.slug);
      const declared = z
        .object({
          properties: z.record(z.string(), z.unknown()).optional(),
          required: z.array(z.string()).optional(),
        })
        .parse(item.tool.inputParameters ?? {});
      const properties = Object.keys(declared.properties ?? {});

      // The projection keeps each declared required property that exists, once.
      expect(item.expected.required, item.name).toEqual(
        [...new Set(declared.required ?? [])].filter(name => properties.includes(name))
      );

      for (const argument of item.expected.arguments)
        expect(properties, `${item.name}: ${argument.name}`).toContain(argument.name);

      for (const name of item.expected.openEnded)
        expect(properties, `${item.name}: ${name}`).toContain(name);
    }

    for (const set of questions.sets)
      for (const member of set.tools)
        if (typeof member === 'string')
          expect(slugs.has(member), `${set.name}: ${member}`).toBe(true);
  });

  it('pins upstream test provenance and retains both acceptance outcomes', () => {
    const upstream = z
      .object({
        upstream: z.object({
          repository: z.literal(OFFICIAL_SUITE_REPOSITORY),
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

  it('lets the suite runner download only the pinned official revision', () => {
    expect(pinnedUpstream()).toEqual({
      repository: OFFICIAL_SUITE_REPOSITORY,
      revision: read('official-cases.json').upstream.revision,
    });
    const revision = 'e2a68a15cd490750fd6b95e604e4054d7d978d1f';

    for (const repository of [
      'https://github.com/attacker/JSON-Schema-Test-Suite',
      'https://example.com/json-schema-org/JSON-Schema-Test-Suite',
      `${OFFICIAL_SUITE_REPOSITORY}/`,
      'not a url',
    ])
      expect(() => assertPinnedUpstream({ repository, revision }), repository).toThrow();

    for (const movable of ['main', 'v1', revision.slice(0, 7), revision.toUpperCase(), undefined])
      expect(
        () => assertPinnedUpstream({ repository: OFFICIAL_SUITE_REPOSITORY, revision: movable }),
        String(movable)
      ).toThrow();
  });
});

describe('SDK parity gate', () => {
  const question = {
    id: 'integer',
    schema: { type: 'integer' },
    instances: [0, false, '1'],
    expected: [true, false, false],
  };

  it('accepts agreement on construction and on every instance', () => {
    expect(disagreement(question, 'rejected', 'rejected')).toBeUndefined();
    expect(disagreement(question, question.expected, [...question.expected])).toBeUndefined();
  });

  it('keeps only the first differing instance', () => {
    expect(disagreement(question, question.expected, [true, true, true])).toEqual({
      question: { ...question, instances: [false] },
      verdict: 'TypeScript rejects, Python accepts',
    });
  });

  it('reports construction failures and even identical crashes without instances', () => {
    const empty = { ...question, instances: [] };

    expect(disagreement(question, 'rejected', question.expected)).toEqual({
      question: empty,
      verdict: 'TypeScript rejected, Python builds a model',
    });
    expect(disagreement(question, 'crash: failure', 'crash: failure')).toEqual({
      question: empty,
      verdict: 'TypeScript crash: failure, Python crash: failure',
    });
  });

  it('distinguishes moved failures and construction rejection', () => {
    expect(verdict(question.expected)).toBe('100');
    expect(verdict([false, true, false])).toBe('010');
    expect(verdict('rejected')).toBe('rejected');
    expect(verdict([false])).toBe('0');
  });

  for (const generate of [generatedSchemas, generatedFormats, generatedPatterns]) {
    it(`${generate.name} reproduces the same cases for each seed`, () => {
      const first = generate(1, 5);
      const other = generate(2, 5);

      expect(generate(1, 5)).toEqual(first);
      expect(other.map(({ schema, instances }) => [schema, instances])).not.toEqual(
        first.map(({ schema, instances }) => [schema, instances])
      );
    });
  }
});
