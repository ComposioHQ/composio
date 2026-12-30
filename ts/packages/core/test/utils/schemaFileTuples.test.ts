import { describe, expect, it, vi } from 'vitest';
import ComposioClient from '@composio/client';
import {
  JSONSchemaPropertySchema,
  type JSONSchemaProperty,
  type Tool,
} from '../../src/types/tool.types';
import { FileToolModifier } from '../../src/utils/modifiers/FileToolModifier.node';
import { FileToolModifier as EdgeFileToolModifier } from '../../src/utils/modifiers/FileToolModifier.workerd';
import {
  fileArrayItemSchema,
  jsonSchemaTypeMatchesValue,
  schemaHasFileDownloadable,
  schemaHasFileUploadable,
  transformProperties,
  walkFileUploadableLeaves,
} from '../../src/utils/modifiers/FileToolModifier.utils.neutral';
import { getFileDataAfterUploadingToS3 } from '../../src/utils/fileUtils.node';

vi.mock('../../src/utils/fileUtils.node', () => ({
  downloadFileFromS3: vi.fn(),
  getFileDataAfterUploadingToS3: vi.fn(async (value: unknown) => ({ staged: value })),
  isHttpUrl: () => false,
}));

const modern = 'https://json-schema.org/draft/2020-12/schema';
const upload: JSONSchemaProperty = { type: 'string', file_uploadable: true };
const tuple = (schema: JSONSchemaProperty): JSONSchemaProperty => ({ $schema: modern, ...schema });
const tool = (inputParameters: JSONSchemaProperty): Tool => ({
  slug: 'FILE_TUPLE',
  name: 'File tuple',
  description: '',
  tags: [],
  version: '1',
  availableVersions: ['1'],
  inputParameters,
});

describe('file tuple positions', () => {
  it('parses explicit prefix schemas, including booleans and reserved names', () => {
    const source = JSON.parse(
      '{"prefixItems":[true,false,{"properties":{"constructor":{"file_uploadable":true}}}]}'
    );

    expect(JSONSchemaPropertySchema.parse(source)).toEqual(source);
    expect(JSONSchemaPropertySchema.safeParse({ prefixItems: ['not a schema'] }).success).toBe(
      false
    );
  });

  it.each([
    undefined,
    'http://json-schema.org/draft-07/schema#',
    'https://json-schema.org/draft/2019-09/schema',
  ])('ignores prefixItems under profile %s', async $schema => {
    const source: JSONSchemaProperty = { $schema, prefixItems: [upload] };
    const leaf = vi.fn(async value => value);

    expect(schemaHasFileUploadable(source)).toBe(false);
    expect(transformProperties({ value: source }).value).toEqual(source);
    expect(await walkFileUploadableLeaves(['unchanged'], source, leaf)).toEqual(['unchanged']);
    expect(jsonSchemaTypeMatchesValue(source, [])).toBe(false);
    expect(leaf).not.toHaveBeenCalled();
  });

  it('inherits the root profile instead of activating a nested schema declaration', async () => {
    const nested = tuple({ prefixItems: [upload] });
    const source: JSONSchemaProperty = { type: 'object', properties: { value: nested } };
    const leaf = vi.fn(async value => value);

    expect(schemaHasFileUploadable(source)).toBe(false);
    expect(transformProperties(source.properties!, '7').value).toEqual(nested);
    expect(await walkFileUploadableLeaves({ value: ['unchanged'] }, source, leaf)).toEqual({
      value: ['unchanged'],
    });
    expect(leaf).not.toHaveBeenCalled();
  });

  it('transforms modern prefix and trailing schemas without touching literal data', () => {
    const literal = { prefixItems: [{ file_uploadable: true }] };
    const source = tuple({
      properties: { nested: { anyOf: [{ prefixItems: [true, false, upload], items: upload }] } },
      default: literal,
      const: literal,
      enum: [literal],
      examples: [literal],
    });
    const before = structuredClone(source);
    const transformed = transformProperties({ value: source }).value;

    expect(transformed).toMatchObject({
      properties: {
        nested: {
          anyOf: [
            {
              prefixItems: [true, false, { format: 'path' }],
              items: { format: 'path' },
            },
          ],
        },
      },
    });
    expect(transformed).toMatchObject({
      default: literal,
      const: literal,
      enum: [literal],
      examples: [literal],
    });
    expect(source).toEqual(before);
  });

  it('detects flags in modern prefixes through nested objects, compositions and definitions', () => {
    expect(
      schemaHasFileUploadable(
        tuple({ properties: { value: { allOf: [{ prefixItems: [true, upload] }] } } })
      )
    ).toBe(true);
    expect(
      schemaHasFileDownloadable(
        tuple({
          $defs: { row: { oneOf: [{ prefixItems: [false, { file_downloadable: true }] }] } },
        })
      )
    ).toBe(true);
    expect(schemaHasFileUploadable(tuple({ prefixItems: [true, false, {}] }))).toBe(false);
    expect(schemaHasFileUploadable(tuple({ prefixItems: [] }))).toBe(false);
  });

  it('uploads only the matching prefix position and leaves an undeclared tail unchanged', async () => {
    const schema = tuple({ prefixItems: [true, upload, false] });
    const input = ['plain', 'file.txt', false, 'tail.txt', ''];
    const leaf = vi.fn(async value => ({ staged: value }));

    expect(await walkFileUploadableLeaves(input, schema, leaf)).toEqual([
      'plain',
      { staged: 'file.txt' },
      false,
      'tail.txt',
      '',
    ]);
    expect(leaf.mock.calls).toEqual([['file.txt']]);
    expect(input).toEqual(['plain', 'file.txt', false, 'tail.txt', '']);
    expect(jsonSchemaTypeMatchesValue(schema, [])).toBe(true);
    expect(jsonSchemaTypeMatchesValue(schema, 'plain')).toBe(false);
  });

  it.each([true, false])('preserves values under boolean trailing items %s', async items => {
    const schema = tuple({ type: 'array', prefixItems: [upload], items });
    const leaf = vi.fn(async value => `staged:${value}`);

    expect(await walkFileUploadableLeaves(['first', 'tail'], schema, leaf)).toEqual([
      'staged:first',
      'tail',
    ]);
    expect(leaf.mock.calls).toEqual([['first']]);
    expect(transformProperties({ value: schema }).value).toMatchObject({ items });
  });

  it('applies uniform items only after the prefix, including an empty prefix', async () => {
    const leaf = vi.fn(async value => `staged:${value}`);

    expect(
      await walkFileUploadableLeaves(
        ['plain', 'tail', 'tail2'],
        tuple({ prefixItems: [true], items: upload }),
        leaf
      )
    ).toEqual(['plain', 'staged:tail', 'staged:tail2']);
    expect(
      await walkFileUploadableLeaves(['first'], tuple({ prefixItems: [], items: upload }), leaf)
    ).toEqual(['staged:first']);
    expect(leaf.mock.calls).toEqual([['tail'], ['tail2'], ['first']]);
  });

  it('keeps legacy tuple positions and ignores their inactive prefix annotations', async () => {
    const schema: JSONSchemaProperty = { items: [true, upload], prefixItems: [upload] };
    const leaf = vi.fn(async value => `staged:${value}`);

    expect(await walkFileUploadableLeaves(['plain', 'file', 'tail'], schema, leaf)).toEqual([
      'plain',
      'staged:file',
      'tail',
    ]);
    expect(leaf.mock.calls).toEqual([['file']]);
    expect(fileArrayItemSchema(schema, 0, '7')).toBe(true);
  });

  it('inherits the modern profile when selecting composed array variants and nested reserved keys', async () => {
    const schema = tuple({
      properties: {
        value: {
          anyOf: [
            { prefixItems: [{ properties: JSON.parse('{"__proto__":{"file_uploadable":true}}') }] },
            { type: 'string' },
          ],
        },
      },
    });
    const input = { value: [JSON.parse('{"__proto__":"file.txt","other":"plain"}')] };
    const leaf = vi.fn(async value => `staged:${value}`);

    expect(await walkFileUploadableLeaves(input, schema, leaf)).toEqual({
      value: [JSON.parse('{"__proto__":"staged:file.txt","other":"plain"}')],
    });
    expect(await walkFileUploadableLeaves({ value: 'plain' }, schema, leaf)).toEqual({
      value: 'plain',
    });
    expect(leaf.mock.calls).toEqual([['file.txt']]);
  });

  it('recognizes typeless modern file arrays used as empty optional values', async () => {
    const schema = tuple({ anyOf: [{ prefixItems: [upload] }, { type: 'null' }] });
    const leaf = vi.fn(async value => `staged:${value}`);

    expect(await walkFileUploadableLeaves('', schema, leaf)).toBe('staged:');
    expect(await walkFileUploadableLeaves('', tuple({ prefixItems: [upload] }), leaf)).toBe(
      'staged:'
    );
  });

  it.each([FileToolModifier, EdgeFileToolModifier])(
    'passes the root dialect into the native schema modifier',
    async Modifier => {
      const source = tool(
        tuple({ type: 'object', properties: { value: { prefixItems: [upload] } } })
      );
      const before = structuredClone(source);
      const modified = await new Modifier({} as ComposioClient).modifyToolSchema(source);

      expect(modified.inputParameters?.properties?.value).toMatchObject({
        prefixItems: [{ format: 'path' }],
      });
      expect(source).toEqual(before);
    }
  );

  it('stages only declared native tuple inputs, including the uniform tail', async () => {
    const source = tool(
      tuple({
        type: 'object',
        properties: { value: { prefixItems: [true, upload, false], items: upload } },
      })
    );
    const modifier = new FileToolModifier({} as ComposioClient);

    vi.mocked(getFileDataAfterUploadingToS3).mockClear();
    const result = await modifier.fileUploadModifier(source, {
      toolSlug: source.slug,
      params: { arguments: { value: ['plain', 'file.txt', 'plain2', 'tail.txt'] } },
    });

    expect(result.arguments).toEqual({
      value: ['plain', { staged: 'file.txt' }, 'plain2', { staged: 'tail.txt' }],
    });
    expect(vi.mocked(getFileDataAfterUploadingToS3).mock.calls.map(call => call[0])).toEqual([
      'file.txt',
      'tail.txt',
    ]);
  });

  it('uses legacy additionalItems only after the tuple in detection, declarations and native upload', async () => {
    const schema: JSONSchemaProperty = {
      type: 'array',
      items: [true],
      additionalItems: { ...upload, file_downloadable: true },
    };
    const before = structuredClone(schema);

    expect(JSONSchemaPropertySchema.parse(schema)).toEqual(schema);
    expect(schemaHasFileUploadable(schema)).toBe(true);
    expect(schemaHasFileDownloadable(schema)).toBe(true);
    expect(fileArrayItemSchema(schema, 0, '7')).toBe(true);
    expect(fileArrayItemSchema(schema, 1, '7')).toEqual(schema.additionalItems);
    const source = tool({ type: 'object', properties: { value: schema } });
    const modifier = new FileToolModifier({} as ComposioClient);
    const declaration = await modifier.modifyToolSchema(source);

    expect(declaration.inputParameters?.properties?.value).toMatchObject({
      items: [true],
      additionalItems: { format: 'path' },
    });
    vi.mocked(getFileDataAfterUploadingToS3).mockClear();
    const result = await modifier.fileUploadModifier(source, {
      toolSlug: source.slug,
      params: { arguments: { value: ['plain', 'tail.txt', 'more.txt'] } },
    });

    expect(result.arguments).toEqual({
      value: ['plain', { staged: 'tail.txt' }, { staged: 'more.txt' }],
    });
    expect(vi.mocked(getFileDataAfterUploadingToS3).mock.calls.map(call => call[0])).toEqual([
      'tail.txt',
      'more.txt',
    ]);
    expect(schema).toEqual(before);
  });

  it('ignores additionalItems in modern documents and outside legacy tuple items', async () => {
    for (const schema of [
      tuple({ type: 'array', prefixItems: [true], items: {}, additionalItems: upload }),
      { type: 'array' as const, items: {}, additionalItems: upload },
      { type: 'array' as const, additionalItems: upload },
    ]) {
      const before = structuredClone(schema);
      const leaf = vi.fn(async value => `staged:${value}`);

      expect(schemaHasFileUploadable(schema)).toBe(false);
      expect(transformProperties({ value: schema }).value).toEqual(schema);
      expect(await walkFileUploadableLeaves(['plain', 'tail'], schema, leaf)).toEqual([
        'plain',
        'tail',
      ]);
      expect(leaf).not.toHaveBeenCalled();
      expect(schema).toEqual(before);
    }
  });

  it('preserves boolean legacy tail schemas and unmarked empty tail values', async () => {
    for (const additionalItems of [true, false]) {
      const schema: JSONSchemaProperty = { items: [upload], additionalItems };
      const leaf = vi.fn(async value => `staged:${value}`);

      expect(await walkFileUploadableLeaves(['file', ''], schema, leaf)).toEqual([
        'staged:file',
        '',
      ]);
      expect(leaf.mock.calls).toEqual([['file']]);
      expect(transformProperties({ value: schema }).value).toMatchObject({ additionalItems });
      expect(schemaHasFileUploadable({ items: [true], additionalItems })).toBe(false);
    }

    expect(JSONSchemaPropertySchema.safeParse({ additionalItems: 'invalid schema' }).success).toBe(
      false
    );
  });

  it('inherits the legacy document profile when additionalItems is nested in composition', async () => {
    const schema: JSONSchemaProperty = {
      $schema: 'http://json-schema.org/draft-07/schema#',
      properties: {
        value: { anyOf: [{ $schema: modern, items: [true], additionalItems: upload }] },
      },
    };
    const leaf = vi.fn(async value => `staged:${value}`);

    expect(schemaHasFileUploadable(schema)).toBe(true);
    expect(await walkFileUploadableLeaves({ value: ['plain', 'tail'] }, schema, leaf)).toEqual({
      value: ['plain', 'staged:tail'],
    });
    expect(leaf.mock.calls).toEqual([['tail']]);
    expect(transformProperties(schema.properties!, '7').value).toMatchObject({
      anyOf: [{ additionalItems: { format: 'path' } }],
    });
  });
});
