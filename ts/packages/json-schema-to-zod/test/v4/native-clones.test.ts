import { describe, expect, it } from 'vitest';
import * as z from 'zod/v4';
import { getJsonSchemaSource, jsonSchemaToZod } from '../../src/index';
import { backend } from '../../src/backend/zod';

const object = {
  type: 'object' as const,
  properties: { value: { type: 'integer' as const } },
  maxProperties: 2,
};

describe('native schema ownership', () => {
  it.each([true, false])(
    'exports annotated boolean schemas without changing their acceptance (%s)',
    source => {
      const model = jsonSchemaToZod(source).meta({ title: 'Allowed' }).describe('Documented');

      expect(() => z.toJSONSchema(model)).not.toThrow();
      expect(getJsonSchemaSource(model)).toMatchObject({
        title: 'Allowed',
        description: 'Documented',
      });
      expect(model.safeParse(null).success).toBe(source);
    }
  );
  it('exports a plain annotation clone with no registry metadata', () => {
    const model = jsonSchemaToZod({ type: 'string' }).clone();

    expect(() => z.toJSONSchema(model)).not.toThrow();
  });
  it('keeps annotations and clears annotations explicitly replaced with undefined', () => {
    const model = jsonSchemaToZod({
      type: 'string',
      title: 'Original',
      description: 'Original description',
    }).meta({ title: 'Updated', description: undefined, examples: ['x'], deprecated: true });

    expect(getJsonSchemaSource(model)).toMatchObject({
      title: 'Updated',
      examples: ['x'],
      deprecated: true,
    });
    expect(getJsonSchemaSource(model)).not.toHaveProperty('description');
  });
  it('invalidates source for a custom native definition that changes the property types', () => {
    const model = jsonSchemaToZod({
      type: 'object',
      properties: { value: { type: 'integer' } },
    }) as z.ZodObject;
    const { shape: _previous, ...rest } = model._zod.def;
    const changed = model.clone({ shape: { value: z.string() }, ...rest });

    expect(getJsonSchemaSource(changed)).toBeUndefined();
    expect(changed.safeParse({ value: 'updated' }).success).toBe(true);
  });
  it('rejects structural edits made through the guarded native constructor', () => {
    const model = jsonSchemaToZod(object) as z.ZodObject;
    const Constructor = model.constructor as new (definition: typeof model._zod.def) => z.ZodObject;

    expect(() => new Constructor({ ...model._zod.def, shape: { value: z.string() } })).toThrow(
      'Edit the JSON Schema source and convert it again'
    );
  });
  it('rejects structural edits of whole-source guarded models', () => {
    const model = jsonSchemaToZod(object) as z.ZodObject;

    for (const edit of [
      () => model.extend({ age: z.number() }),
      () => model.partial(),
      () => model.strict(),
      () => model.clone({ ...model._zod.def, type: 'object', catchall: z.unknown() }),
    ]) {
      expect(edit).toThrow('Edit the JSON Schema source and convert it again');
    }

    expect(
      model.meta({ title: 'Updated' }).describe('Documented').safeParse({ value: 1 }).success
    ).toBe(true);
  });
});

describe('portable native backend behavior', () => {
  it('preserves caller exceptions from intersection branch refinements', () => {
    const failure = new Error('custom branch failed');
    const branch = backend.refine(z.string(), () => {
      throw failure;
    });
    const model = backend.intersection(branch, z.string());

    expect(() => model.safeParse('x')).toThrow(failure);
  });
  it('keeps custom issue metadata optional', () => {
    const model = backend.superRefine(z.string(), (_value, issues) => issues.custom('rejected'));
    const result = model.safeParse('x');

    expect(result.success).toBe(false);

    if (!result.success)
      expect(result.error.issues).toEqual([
        expect.objectContaining({ code: 'custom', message: 'rejected', path: [] }),
      ]);
  });
  it('supports decoration of preexisting wrapper schemas', () => {
    const input = z.string().optional().readonly().prefault('x').meta({ title: 'Input' });
    const model = backend.decorate(input, {
      annotations: { format: 'email' },
      description: 'Wrapper',
    });

    expect(model.safeParse('x').success).toBe(true);
    expect(model.description).toBe('Wrapper');
    expect(backend.decorate(z.string(), {})).toBeInstanceOf(z.ZodString);
    expect(backend.decorate(z.string(), { description: 'Named' }).description).toBe('Named');
  });
});
