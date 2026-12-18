import { describe, expect, it } from 'vitest';
import type { JsonSchema } from '../src/types';
import { builders } from './support/builders';

describe.each(builders)('source/default interactions ($name)', builder => {
  it('ignores nullable next to an explicit Draft7 reference', () => {
    const source: JsonSchema = {
      $schema: 'http://json-schema.org/draft-07/schema#',
      type: 'object',
      properties: { value: { $ref: '#/$defs/S', nullable: true } },
      $defs: { S: { type: 'string' } },
    };
    const model = builder.convert(source);

    expect(model.safeParse({ value: 'valid' }).success).toBe(true);
    expect(model.safeParse({ value: null }).success).toBe(false);
  });
  it('rejects conflicting allOf defaults inside array item objects at construction', () => {
    const source: JsonSchema = {
      allOf: [
        {
          type: 'array',
          items: { type: 'object', properties: { n: { type: 'integer', default: 1 } } },
        },
        {
          type: 'array',
          items: { type: 'object', properties: { n: { type: 'integer', default: 2 } } },
        },
      ],
    };

    expect(() => builder.convert(source)).toThrow('Unsupported conflicting JSON Schema defaults');
    expect(builder.convert(source, { withoutDefaults: true }).parse([{}])).toEqual([{}]);
  });
});

describe.each(builders)('legacy reference annotations ($name)', builder => {
  it('ignores an authored default beside an old reference and inherits only target defaults', () => {
    const source: JsonSchema = {
      $schema: 'http://json-schema.org/draft-07/schema#',
      type: 'object',
      properties: {
        value: { $ref: '#/$defs/S', default: 'ignored' },
        untouched: { $ref: '#/$defs/Integer', default: 'invalid' },
      },
      $defs: { S: { type: 'string', default: 'target' }, Integer: { type: 'integer' } },
    };

    expect(builder.convert(source).parse({})).toEqual({ value: 'target' });
  });
});

describe.each(builders)('bundled dialect profiles ($name)', builder => {
  it('rejects an active resource selecting a different root dialect', () => {
    const schema: JsonSchema = {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: { value: { $ref: 'urn:legacy' } },
      $defs: {
        Legacy: {
          $id: 'urn:legacy',
          $schema: 'http://json-schema.org/draft-07/schema#',
          type: 'integer',
        },
      },
    };

    expect(() => builder.convert(schema)).toThrow(
      'Unsupported JSON Schema keyword $schema: schema nodes must use the root schema dialect and reference-sibling profile.'
    );
  });
  it('accepts same-profile URI aliases and leaves unused or literal schema annotations opaque', () => {
    const schema: JsonSchema = {
      $schema: 'http://json-schema.org/draft-07/schema#',
      type: 'object',
      properties: { value: { $ref: 'urn:same' } },
      $defs: {
        Same: {
          $id: 'urn:same',
          $schema: 'https://json-schema.org/draft-07/schema',
          type: 'integer',
        },
        Unused: {
          $id: 'urn:unused',
          $schema: 'https://json-schema.org/draft/2020-12/schema',
          type: 'integer',
        },
      },
      examples: [{ $schema: 'https://json-schema.org/draft/2019-09/schema' }],
    };

    expect(builder.convert(schema).parse({ value: 3 })).toEqual({ value: 3 });
  });
});

describe.each(builders)('bundled reference sibling profiles ($name)', builder => {
  it('rejects explicit reference-only Draft7 resources within an unversioned conjunctive document', () => {
    const source: JsonSchema = {
      type: 'object',
      properties: { value: { $ref: 'urn:legacy' } },
      $defs: {
        Legacy: {
          $id: 'urn:legacy',
          $schema: 'http://json-schema.org/draft-07/schema#',
          type: 'integer',
        },
      },
    };

    expect(() => builder.convert(source)).toThrow('reference-sibling profile');
  });
  it('accepts legacy resource id aliases in a matching explicit profile', () => {
    const source: JsonSchema = {
      $schema: 'http://json-schema.org/draft-07/schema#',
      type: 'object',
      properties: { value: { $ref: 'urn:legacy' } },
      $defs: {
        Legacy: {
          id: 'urn:legacy',
          $schema: 'https://json-schema.org/draft-07/schema',
          type: 'integer',
        },
      },
    };

    expect(builder.convert(source).parse({ value: 3 })).toEqual({ value: 3 });
  });
});

describe.each(builders)('nested explicit schema profiles ($name)', builder => {
  it('rejects a differing profile on an active property without a resource identifier', () => {
    const source: JsonSchema = {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: {
        cfg: { $schema: 'http://json-schema.org/draft-07/schema#', $ref: '#/$defs/N', default: 4 },
      },
      $defs: { N: { type: 'integer', default: 3 } },
    };

    expect(() => builder.convert(source)).toThrow('Unsupported JSON Schema keyword $schema');
  });
});
