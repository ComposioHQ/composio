import { describe, expect, it } from 'vitest';
import { getJsonSchemaSource } from '../src/index';
import { projectJsonSchemaAnnotations, withoutJsonSchemaDefaults } from '../src/schema-policy';
import { loadDefaultModeCases } from './fixtures/corpus';
import { builders } from './support/builders';

const literal = { default: 'literal', properties: { value: { default: 7 } } };

describe.each(builders)('default projection ($name)', builder => {
  it('suppresses schema defaults in materialization and retained source', () => {
    const source = {
      type: 'object' as const,
      properties: { value: { type: 'integer' as const, default: 3 } },
    };

    expect(builder.convert(source).parse({})).toEqual({ value: 3 });
    const suppressed = builder.convert(source, { withoutDefaults: true });

    expect(suppressed.parse({})).toEqual({});
    expect(getJsonSchemaSource(suppressed)).toMatchObject({
      properties: { value: { type: 'integer' } },
    });
    expect(getJsonSchemaSource(suppressed)).not.toHaveProperty('properties.value.default');
    expect(suppressed.safeParse({ value: 'bad' }).success).toBe(false);
  });
  it('keeps default-shaped values inside annotations and literals intact', () => {
    const source = {
      type: 'object' as const,
      properties: {
        value: { type: 'object' as const, default: literal, examples: [literal], const: literal },
      },
    };
    const result = withoutJsonSchemaDefaults(source);

    expect(result.properties.value).not.toHaveProperty('default');
    expect(result.properties.value.const).toEqual(literal);
    expect(result.properties.value.examples).toEqual([literal]);
    expect(
      builder.convert(source, { withoutDefaults: true }).safeParse({ value: literal }).success
    ).toBe(true);
  });
  it('suppresses descriptive metadata without dropping guarded source assertions', () => {
    const source = {
      type: 'object' as const,
      title: 'Input',
      description: 'Input fields',
      properties: { value: { type: 'integer' as const, description: 'Value' } },
      allOf: [{ properties: { value: { minimum: 2 } } }],
    };
    const model = builder.convert(source, { withoutDescribes: true });

    expect(getJsonSchemaSource(model)).not.toHaveProperty('title');
    expect(getJsonSchemaSource(model)).not.toHaveProperty('description');
    expect(getJsonSchemaSource(model)).toHaveProperty('allOf');
    expect(model.safeParse({ value: 2 }).success).toBe(true);
    expect(model.safeParse({ value: 1 }).success).toBe(false);
  });
  it('projects only unasserted converter annotations and preserves literal payloads', () => {
    const source = {
      type: 'object',
      properties: {
        value: { type: 'string', format: 'email', contentMediaType: 'text/plain' },
        annotation: { type: 'string', format: 'binary', description: 'Bytes' },
      },
      const: { format: 'binary', description: 'literal', default: 3 },
    };
    const projected = projectJsonSchemaAnnotations(source, {
      withoutAnnotations: true,
      withoutDescribes: true,
    });

    expect(projected.properties.value.format).toBe('email');
    expect(projected.properties.value).not.toHaveProperty('contentMediaType');
    expect(projected.properties.annotation).not.toHaveProperty('format');
    expect(projected.properties.annotation).not.toHaveProperty('description');
    expect(projected.const).toEqual(source.const);
  });
  it('validates explicit references into flat annotation schemas while preserving their literal payload', () => {
    const defaultSchema = { type: 'integer', minimum: 1 };
    const source = {
      type: 'object' as const,
      properties: { x: { default: defaultSchema }, value: { $ref: '#/properties/x/default' } },
      required: ['value'],
    };
    const model = builder.convert(source);

    expect(model.parse({ value: 2 })).toEqual({ value: 2, x: defaultSchema });
    expect(model.safeParse({ value: 0 }).success).toBe(false);
    expect(getJsonSchemaSource(model)).toHaveProperty('properties.x.default', defaultSchema);
    expect(() => builder.convert(source, { withoutDefaults: true })).toThrow(
      'Unresolved JSON Schema reference'
    );
  });
  it('keeps materialized literal defaults independent of later parses and reference validation', () => {
    const schemaDefault = { type: 'integer', minimum: 1 };
    const source = {
      type: 'object' as const,
      properties: { x: { default: schemaDefault }, value: { $ref: '#/properties/x/default' } },
      required: ['value'],
    };
    const model = builder.convert(source);
    const first = model.parse({ value: 2 }) as { x: Record<string, unknown> };

    first.x.type = 'string';
    expect(model.parse({ value: 2 })).toEqual({ x: schemaDefault, value: 2 });
    expect(model.safeParse({ value: 'bad' }).success).toBe(false);
    expect(getJsonSchemaSource(model)).toHaveProperty('properties.x.default', schemaDefault);
  });
  it('rejects normalization-dependent annotation targets before construction', () => {
    const source = {
      properties: {
        x: { default: { type: 'string', min: 2 } },
        value: { $ref: '#/properties/x/default' },
      },
    };

    expect(() => builder.convert(source)).toThrow(
      'Unsupported JSON Schema reference into annotation data: target requires normalization.'
    );
  });
});

const atPath = (source: unknown, path: string): unknown =>
  path
    .split('/')
    .slice(1)
    .reduce<unknown>(
      (node, key) =>
        typeof node === 'object' && node !== null
          ? (node as Record<string, unknown>)[key.replace(/~1/g, '/').replace(/~0/g, '~')]
          : undefined,
      source
    );

describe.each(builders)('shared default modes ($name)', builder => {
  describe.each(['preserve', 'suppress'] as const)('%s', profile => {
    it.each(loadDefaultModeCases())('$id', testCase => {
      const build = () =>
        builder.convert(testCase.schema, { withoutDefaults: profile === 'suppress' });

      if (testCase.constructionErrors?.[profile]) {
        const expected =
          testCase.constructionErrors[profile] === 'unresolved-reference'
            ? /Unresolved JSON Schema reference/
            : /Invalid JSON Schema default|Unsupported conflicting JSON Schema defaults|Unsupported recursive JSON Schema default materialization/;

        expect(build).toThrow(expected);
        return;
      }

      const model = build();
      const advertised = getJsonSchemaSource(model);

      expect(advertised).toBeDefined();

      for (const path of testCase.defaultPaths) {
        expect(atPath(advertised, path)).toEqual(
          profile === 'preserve' ? atPath(testCase.schema, path) : undefined
        );
      }

      for (const instance of testCase.instances) {
        const parsed = model.safeParse(instance.input);

        expect(parsed.success, JSON.stringify(instance.input)).toBe(instance.accepted);

        if (parsed.success)
          expect(parsed.data).toEqual(instance.outputs?.[profile] ?? instance.input);
      }
    });
  });
});
