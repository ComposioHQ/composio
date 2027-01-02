import { prepareJsonSchemaObjectPolicy } from '../../json-schema-to-zod/src/schema-policy';
import { z } from 'zod';
import { describe, expect, it, vi } from 'vitest';
import { logger, type ExecuteToolFn, type Tool } from '@composio/core';
import {
  loadProviderCases,
  loadRejectionCases,
  loadStrictCases,
} from '../../core/test/fixtures/json-schema-conversion/corpus';
import { formatAnnotations, validatorForDeclaration } from './schema-oracle';

type Json = Record<string, unknown>;
let recordedExecutions = 0;
const schemaDocument = z.record(z.string(), z.unknown());

export const toolForSchema = (schema: Json): Tool =>
  ({
    slug: 'SCHEMA_CONTRACT_TOOL',
    name: 'Schema contract tool',
    description: 'Exercise the advertised schema and executor arguments',
    toolkit: { slug: 'schema_contract', name: 'Schema contract' },
    version: '20261130_00',
    availableVersions: ['20261130_00'],
    tags: [],
    inputParameters: schema,
  }) as unknown as Tool;

export type ProviderSchemaHarness = {
  schema: unknown;
  invoke?: (arguments_: Json) => Promise<{ accepted: boolean; arguments?: Json }>;
  close?: () => Promise<void>;
  strict?: boolean;
  rawFallback?: boolean;
};

export const providerStrictSchemaContract = (
  provider: string,
  create: (tool: Tool) => ProviderSchemaHarness | Promise<ProviderSchemaHarness>
): void => {
  describe(`${provider} shared strict projection contract`, () => {
    for (const testCase of loadStrictCases()) {
      it(testCase.id, async () => {
        if (testCase.constructionError) {
          await expect(
            Promise.resolve().then(() => create(toolForSchema(structuredClone(testCase.schema))))
          ).rejects.toThrow(
            /reference.*(?:cycle|progress)|unresolved.*reference|invalid json schema properties: expected an object|invalid json schema required: expected /i
          );
          return;
        }

        let harness: ProviderSchemaHarness;

        try {
          harness = await create(toolForSchema(structuredClone(testCase.schema)));
        } catch (error) {
          if (!('unsupported' in testCase.strict)) throw error;

          expect(String(error)).toMatch(/unsupported|cannot represent|cannot express|object/i);
          return;
        }

        try {
          const schema = schemaDocument.parse(await harness.schema);

          if ('unsupported' in testCase.strict) {
            expect(harness.strict).toBe(false);
          } else {
            expect(schema).toEqual(testCase.strict.schema);
          }

          for (const { input, output, executeAccepted } of testCase.arguments ?? []) {
            if (!harness.invoke)
              throw new Error('Strict argument cases need an invocation adapter');

            const result = await harness.invoke(structuredClone(input));
            const raw = harness.rawFallback && harness.strict === false;

            expect(result.accepted, JSON.stringify({ input, result })).toBe(raw || executeAccepted);

            if (raw || executeAccepted) expect(result.arguments).toEqual(raw ? input : output);
          }
        } finally {
          await harness.close?.();
        }
      });
    }
  });
};

export const recordingExecutor = () => {
  const calls: Json[] = [];

  const execute: ExecuteToolFn = async (_slug, arguments_) => {
    recordedExecutions++;
    calls.push(structuredClone(arguments_));
    return { data: arguments_, error: null, successful: true };
  };

  return {
    execute,
    observe: async (operation: () => Promise<unknown>) => {
      calls.length = 0;
      let returned: unknown;

      try {
        returned = await operation();
      } catch (error) {
        return { accepted: false, error: String(error) };
      }

      return {
        accepted: calls.length === 1,
        arguments: calls[0],
        ...(calls.length ? {} : { returned }),
      };
    },
  };
};

export const observeProjectionWarnings = <T>(create: () => T) => {
  const warning = vi.spyOn(logger, 'warn').mockImplementation(() => {});

  try {
    const value = create();

    return {
      value,
      supported: warning.mock.calls.length === 0,
      close: async () => warning.mockRestore(),
    };
  } catch (error) {
    warning.mockRestore();
    throw error;
  }
};

export const providerSchemaContract = (
  provider: string,
  create: (tool: Tool) => ProviderSchemaHarness | Promise<ProviderSchemaHarness>
): void => {
  describe(`${provider} shared JSON Schema contract`, () => {
    for (const testCase of loadRejectionCases()) {
      it(`rejects ${testCase.id} before execution`, async () => {
        const invalid = schemaDocument.parse(structuredClone(testCase.schema));
        const source = invalid;
        const count = recordedExecutions;
        const error = await Promise.resolve()
          .then(() => create(toolForSchema(source)))
          .then(
            () => undefined,
            reason => reason
          );

        expect(error).toBeInstanceOf(Error);
        const message = String(error);

        if (testCase.error === 'unsupported-dialect') {
          expect(message).toMatch(/unsupported json schema dialect/i);

          for (const fragment of [
            '$schema',
            'http://json-schema.org/draft-07/schema#',
            'https://json-schema.org/draft/2020-12/schema',
          ])
            expect(message).toContain(fragment);
        } else if (testCase.error === 'unsupported-vocabulary') {
          expect(message).toMatch(/unsupported/i);
          expect(message).toContain(testCase.keyword);
        } else if (testCase.error === 'unsupported-pattern') {
          expect(message).toMatch(/pattern|lookaround|backtracking/i);
        } else if (testCase.error === 'invalid-composition') {
          expect(message).toContain(testCase.keyword);
        } else if (testCase.error === 'invalid-keyword') {
          expect(message).toContain(`Invalid JSON Schema ${testCase.keyword}: expected `);
        } else if (testCase.error === 'invalid-schema-map') {
          expect(message).toContain(`Invalid JSON Schema ${testCase.keyword}: expected an object`);
        } else if (testCase.error === 'ambiguous-reference') {
          expect(message).toMatch(/ambiguous.*(?:reference|resource|anchor)/i);
        } else if (testCase.error === 'unresolved-reference') {
          expect(message).toMatch(/unresolved.*reference/i);
        } else {
          expect(message).toMatch(/reference.*(?:cycle|progress)/i);
        }

        expect(recordedExecutions).toBe(count);
      });
    }

    for (const testCase of loadProviderCases()) {
      it(testCase.id, async () => {
        const source = schemaDocument.parse(structuredClone(testCase.schema));

        if (
          'unsupportedProviders' in testCase &&
          testCase.unsupportedProviders?.includes(provider)
        ) {
          await expect(Promise.resolve().then(() => create(toolForSchema(source)))).rejects.toThrow(
            /unsupported|cannot represent|cannot express|cannot alias|cannot restore aliases/i
          );
          return;
        }

        const harness = await create(toolForSchema(source));

        try {
          const emitted = schemaDocument.parse(await harness.schema);
          const validate = validatorForDeclaration(emitted);
          const annotatedFormats = formatAnnotations(
            prepareJsonSchemaObjectPolicy(testCase.schema)
          );

          expect(formatAnnotations(emitted)).toMatchObject(annotatedFormats);

          for (const instance of testCase.instances) {
            const accepted = instance.zod?.accepted ?? instance.accepted;
            const providerInputs =
              'providerInputs' in instance ? instance.providerInputs : undefined;
            const providerOutputs =
              'providerOutputs' in instance ? instance.providerOutputs : undefined;
            const providerInput = schemaDocument.parse(
              providerInputs?.[provider] ??
                providerInputs?.[provider.split('/').slice(0, 2).join('/')] ??
                instance.input
            );
            // The oracle grades the emitted declaration with Ajv's format
            // profile; where that profile differs, the case records its answer.
            const oracleExpected = instance.ajv?.accepted ?? accepted;

            expect(
              validate(structuredClone(providerInput)),
              JSON.stringify({ providerInput, emitted })
            ).toBe(oracleExpected);

            if (harness.invoke) {
              const result = await harness.invoke(structuredClone(providerInput));

              expect(result.accepted, `invoke ${JSON.stringify({ providerInput, result })}`).toBe(
                accepted
              );

              if (accepted) {
                expect(result.arguments).toEqual(
                  providerOutputs?.[provider] ??
                    providerOutputs?.[provider.split('/').slice(0, 2).join('/')] ??
                    ('output' in instance ? instance.output : undefined) ??
                    instance.zod?.output ??
                    instance.input
                );
              }
            }
          }

          expect(source).toEqual(testCase.schema);
        } finally {
          await harness.close?.();
        }
      });
    }
  });
};
