import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  loadProviderCases,
  loadRejectionCases,
} from '../../../core/test/fixtures/json-schema-conversion/corpus';
import { TypesafeProvider } from '../src';
import { toolForSchema } from '../../test/schema-contract';

const document = z.record(z.string(), z.unknown());
const provider = new TypesafeProvider();

describe('typescript/typesafe shared question projection contract', () => {
  for (const testCase of loadRejectionCases()) {
    it(`rejects ${testCase.id}`, () => {
      const invalid = document.parse(testCase.schema);
      const source = invalid;

      expect(() => provider.wrapTool(toolForSchema(source))).toThrow(
        testCase.error === 'invalid-keyword'
          ? `Invalid JSON Schema ${testCase.keyword}: expected `
          : /unsupported|unresolved|ambiguous|pattern|reference|nonempty array|expected an object/i
      );
    });
  }

  for (const testCase of loadProviderCases()) {
    it(testCase.id, () => {
      const source = document.parse(testCase.schema);
      const tool = toolForSchema(source);

      if (
        'unsupportedProviders' in testCase &&
        testCase.unsupportedProviders?.includes('typescript/typesafe')
      ) {
        expect(() => provider.wrapTool(tool)).toThrow(/unsupported|cycle|cyclic|reference/i);
        return;
      }

      const compiled = provider.wrapTool(tool);
      const properties = source.properties === undefined ? {} : document.parse(source.properties);
      const names = Object.keys(properties).sort();

      // Every authored top-level property receives a question or is explicitly
      // left open-ended. Exact question wording/options use question-cases.json.
      expect(
        [...compiled.arguments.map(argument => argument.name), ...compiled.openEnded].sort()
      ).toEqual(names);
      expect(compiled.required).toEqual(
        names.filter(name => Array.isArray(source.required) && source.required.includes(name))
      );
      expect(source).toEqual(testCase.schema);
    });
  }
});
