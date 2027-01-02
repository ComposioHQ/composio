/** Load the canonical cross-SDK JSON Schema ground truth. */
import * as z from 'zod';

import corpusDocument from '../../../../../../test/fixtures/json-schema/object-cases.json';
import strictDocument from '../../../../../../test/fixtures/json-schema/strict-cases.json';
import referenceDocument from '../../../../../../test/fixtures/json-schema/reference-cases.json';
import semanticDocument from '../../../../../../test/fixtures/json-schema/semantic-cases.json';
import rejectionDocument from '../../../../../../test/fixtures/json-schema/rejection-cases.json';

import officialDocument from '../../../../../../test/fixtures/json-schema/official-cases.json';
import modeDocument from '../../../../../../test/fixtures/json-schema/mode-cases.json';

const JsonObject = z.record(z.string(), z.unknown());

const LanguageExpectation = z.object({
  output: z.unknown().optional(),
  accepted: z.boolean().optional(),
});

const CorpusInstance = z.object({
  input: JsonObject,
  accepted: z.boolean(),
  zod: LanguageExpectation.optional(),
  effect: LanguageExpectation.optional(),
  python: LanguageExpectation.optional(),
  /** Ajv's answer under the oracle's format profile, where it differs from the SDKs'. */
  ajv: LanguageExpectation.optional(),
  divergence: z.object({ reason: z.string().min(1) }).optional(),
});

const CorpusCase = z.object({
  id: z.string().min(1),
  description: z.string().optional(),
  divergesFromJsonSchema: z.string().optional(),
  schema: JsonObject,
  ingress: z.object({ accepted: z.boolean(), preserved: JsonObject }).optional(),
  instances: z.array(CorpusInstance).min(1),
});

const Corpus = z.object({ cases: z.array(CorpusCase).min(1) });

export type CorpusInstance = z.infer<typeof CorpusInstance>;
export type CorpusCase = z.infer<typeof CorpusCase>;
export type CorpusLanguage = 'zod' | 'effect' | 'python';

/**
 * Enforce the invariants that keep the corpus a shared contract rather than a
 * per-language wish list: ids are unique, and a language may only disagree about
 * acceptance when the instance declares why.
 */
export const assertCorpusInvariants = (cases: ReadonlyArray<CorpusCase>): void => {
  const seen = new Set<string>();

  for (const testCase of cases) {
    if (seen.has(testCase.id)) {
      throw new Error(`Duplicate corpus case id: ${testCase.id}`);
    }

    seen.add(testCase.id);

    for (const [index, instance] of testCase.instances.entries()) {
      for (const language of ['zod', 'effect', 'python', 'ajv'] as const) {
        const override = instance[language]?.accepted;

        if (override !== undefined && override !== instance.accepted && !instance.divergence) {
          throw new Error(
            `Corpus case ${testCase.id} instance ${index} overrides ${language} acceptance without a divergence reason`
          );
        }
      }
    }
  }
};

let cached: ReadonlyArray<CorpusCase> | undefined;

/** Decode the shared corpus and enforce its cross-language invariants. */
export const loadObjectCases = (): ReadonlyArray<CorpusCase> => {
  if (!cached) {
    const { cases } = Corpus.parse(corpusDocument);

    assertCorpusInvariants(cases);
    cached = cases;
  }

  return cached;
};

/** Acceptance for one language: the shared flag unless a declared divergence overrides it. */
export const acceptedFor = (instance: CorpusInstance, language: CorpusLanguage): boolean =>
  instance[language]?.accepted ?? instance.accepted;

const StrictIncompatibility = z.object({ path: z.string(), keyword: z.string().min(1) });
const StrictChange = z.object({ path: z.string(), reason: z.string().min(1) });
const StrictArguments = z.object({
  input: JsonObject,
  output: JsonObject,
  executeAccepted: z.boolean(),
});

/**
 * One strict-mode normalization case: either the exact strict schema the
 * rewrite must produce, or the constructs it must report as unsupported.
 */
const StrictCase = z.object({
  id: z.string().min(1),
  description: z.string().optional(),
  schema: JsonObject,
  strict: z.union([
    z.object({ schema: JsonObject }),
    z.object({ unsupported: z.array(StrictIncompatibility).min(1) }),
  ]),
  changes: z.array(StrictChange).optional(),
  arguments: z.array(StrictArguments).optional(),
  constructionError: z
    .enum([
      'nonproductive-reference-cycle',
      'unresolved-reference',
      'invalid-schema-map',
      'invalid-keyword',
    ])
    .optional(),
});

const StrictCorpus = z.object({ cases: z.array(StrictCase).min(1) });

export type StrictCase = z.infer<typeof StrictCase>;

let cachedStrict: ReadonlyArray<StrictCase> | undefined;

/** Decode the canonical strict-mode corpus. */
export const loadStrictCases = (): ReadonlyArray<StrictCase> => {
  if (!cachedStrict) {
    const { cases } = StrictCorpus.parse(strictDocument);
    const seen = new Set<string>();

    for (const testCase of cases) {
      if (seen.has(testCase.id)) throw new Error(`Duplicate strict case id: ${testCase.id}`);

      seen.add(testCase.id);
    }

    cachedStrict = cases;
  }

  return cachedStrict;
};

const ReferenceCase = z
  .object({
    id: z.string().min(1),
    schema: z.union([z.boolean(), JsonObject]),
    strategy: z.enum(['throw', 'sentinel']).optional(),
    expected: z.union([z.boolean(), JsonObject]).optional(),
    error: z.literal('reference-resolution').optional(),
  })
  .refine(value => (value.expected !== undefined) !== (value.error !== undefined), {
    message: 'A reference case must declare exactly one result or error',
  });

export type ReferenceCase = z.infer<typeof ReferenceCase>;

export const loadReferenceCases = (): ReadonlyArray<ReferenceCase> =>
  z.object({ cases: z.array(ReferenceCase).min(1) }).parse(referenceDocument).cases;

const SemanticInstance = CorpusInstance.extend({
  input: z.unknown(),
  accepted: z.boolean(),
  output: z.unknown().optional(),
  providerInputs: z.record(z.string(), JsonObject).optional(),
  providerOutputs: z.record(z.string(), JsonObject).optional(),
});
const SemanticCase = z.object({
  id: z.string().min(1),
  description: z.string().optional(),
  schema: z.union([z.boolean(), JsonObject]),
  instances: z.array(SemanticInstance).min(1),
  unsupportedProviders: z.array(z.string()).optional(),
});

export type SemanticCase = z.infer<typeof SemanticCase>;
export type ProviderCase = CorpusCase | SemanticCase;

export const loadProjectionCases = (): ReadonlyArray<SemanticCase> => [
  ...z.object({ cases: z.array(SemanticCase).min(1) }).parse(semanticDocument).cases,
  ...z.object({ cases: z.array(SemanticCase).min(1) }).parse(officialDocument).cases,
];

export const loadProviderCases = (): ReadonlyArray<ProviderCase> => [
  ...loadObjectCases(),
  ...loadProjectionCases().filter(
    testCase => typeof testCase.schema === 'object' && testCase.schema.type === 'object'
  ),
];

const RejectionCase = z.object({
  id: z.string().min(1),
  schema: z.union([z.boolean(), JsonObject]),
  error: z.enum([
    'unsupported-dialect',
    'unsupported-vocabulary',
    'unsupported-pattern',
    'nonproductive-reference-cycle',
    'unresolved-reference',
    'ambiguous-reference',
    'invalid-composition',
    'invalid-keyword',
    'invalid-schema-map',
  ]),
  keyword: z.string(),
});

export const loadRejectionCases = () =>
  z.object({ cases: z.array(RejectionCase).min(1) }).parse(rejectionDocument).cases;

const DefaultModeCase = z.object({
  id: z.string().min(1),
  schema: JsonObject,
  defaultPaths: z.array(z.string()),
  providerDefaultPaths: z.record(z.string(), z.array(z.string())).optional(),
  unsupportedProviders: z.array(z.string()).optional(),
  constructionErrors: z
    .object({ preserve: z.string().optional(), suppress: z.string().optional() })
    .optional(),
  instances: z
    .array(
      z.object({
        input: JsonObject,
        accepted: z.boolean(),
        outputs: z
          .object({ preserve: JsonObject.optional(), suppress: JsonObject.optional() })
          .optional(),
      })
    )
    .min(1),
});
export type DefaultModeCase = z.infer<typeof DefaultModeCase>;
export const loadDefaultModeCases = (): ReadonlyArray<DefaultModeCase> =>
  z.object({ cases: z.array(DefaultModeCase).min(1) }).parse(modeDocument).cases;
