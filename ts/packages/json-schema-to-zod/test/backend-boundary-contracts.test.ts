import { describe, expect, it } from 'vitest';
import * as z4 from 'zod/v4';
import { version } from 'zod/v4/core';
import type { ZodBackend } from '../src/backend/types';
import { zodV3Backend } from '../src/backend/zod-v3';
import { zodV4Backend } from '../src/backend/zod-v4';
import { meetsZodV4Floor } from '../src/backend/zod-v4-floor';

function backendContracts<S>(name: string, backend: ZodBackend<S>): void {
  describe(`${name} backend boundary contracts`, () => {
    it('preserves relative issue paths and custom diagnostic parameters', () => {
      const value = backend.superRefine(backend.string(), (_input, issues) => {
        issues.custom('Custom argument constraint', {
          path: ['detail'],
          params: { rule: 'custom' },
        });
        issues.custom('General argument constraint');
      });
      const object = backend.object({ argument: value }, { kind: 'strict' });
      const result = backend.run(object, { argument: 'value' });
      expect(result.success).toBe(false);
      if (result.success) throw new Error('Expected custom argument failure');
      expect(result.failure.issues).toMatchObject([
        { code: 'custom', path: ['argument', 'detail'], params: { rule: 'custom' } },
        { code: 'custom', path: ['argument'], message: 'General argument constraint' },
      ]);
    });

    it('reports native union branch failures under the enclosing property path', () => {
      const union = backend.superRefine(backend.any(), (input, issues) => {
        const first = backend.run(backend.string(), input);
        const second = backend.run(backend.number(), input);
        if (!first.success && !second.success)
          issues.invalidUnion('Expected a string or number', [first.failure, second.failure], {
            path: ['choice'],
          });
      });
      const object = backend.object({ value: union }, { kind: 'strict' });
      const result = backend.run(object, { value: false });
      expect(result.success).toBe(false);
      if (result.success) throw new Error('Expected invalid union');
      expect(result.failure.issues).toMatchObject([
        {
          code: 'invalid_union',
          path: ['value', 'choice'],
          message: 'Expected a string or number',
        },
      ]);
      expect(backend.run(object, { value: 'valid' }).success).toBe(true);
    });

    it('keeps nullable values and freezes readonly object outputs', () => {
      const nullable = backend.nullable(backend.string());
      expect(backend.run(nullable, null)).toEqual({ success: true, data: null });
      expect(backend.run(nullable, 'value')).toEqual({ success: true, data: 'value' });
      expect(backend.run(nullable, 1).success).toBe(false);
      const readonly = backend.readonly(
        backend.object({ value: backend.string() }, { kind: 'strict' })
      );
      const result = backend.run(readonly, { value: 'value' });
      expect(result).toEqual({ success: true, data: { value: 'value' } });
      if (!result.success) throw new Error('Expected readonly object');
      expect(Object.isFrozen(result.data)).toBe(true);
    });

    it('reports conflicting intersection outputs as a failed parse', () => {
      const left = backend.rewrite(backend.string(), () => ({ result: 1 }));
      const right = backend.rewrite(backend.string(), () => ({ result: 2 }));
      expect(backend.run(backend.intersection(left, right), 'input').success).toBe(false);
    });
  });
}

backendContracts('Zod 3', zodV3Backend);
if (meetsZodV4Floor(version)) {
  backendContracts('Zod 4', zodV4Backend);
  const { jsonSchemaToZod } = await import('../src/v4');
  describe('Zod 4 native boolean declarations', () => {
    it.each([true, false])('exports the retained boolean source %s', source => {
      const model = jsonSchemaToZod(source);
      expect(z4.toJSONSchema(model)).toEqual({
        $schema: 'https://json-schema.org/draft/2020-12/schema',
        ...(source ? {} : { not: {} }),
      });
      expect(model.safeParse('value').success).toBe(source);
    });
  });
}
