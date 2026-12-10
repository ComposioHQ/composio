import Ajv from 'ajv';
import { describe, expect, it } from 'vitest';

import { jsonSchemaToZod } from '../../src/index';
import type { JsonSchema } from '../../src/types';

const ajv = new Ajv({ strict: false });

describe('format and integer acceptance without rewriting the input', () => {
  it.each([
    {
      name: 'a uri with surrounding spaces',
      value: '  https://example.com/a b  ',
      accepted: false,
    },
    { name: 'a uri with a mixed-case host', value: 'https://Example.COM/Path?Q=1', accepted: true },
    { name: 'a uri with a trailing newline', value: 'https://example.com/\n', accepted: false },
  ])('uses the same URI assertion for $name', ({ value, accepted }) => {
    const schema: JsonSchema = { type: 'string', format: 'uri' };
    const result = jsonSchemaToZod(schema).safeParse(value);

    expect(result.success).toBe(accepted);

    if (accepted) expect(result.success && result.data).toBe(value);
  });

  it('accepts a uuid with a non-RFC variant', () => {
    const schema: JsonSchema = { type: 'string', format: 'uuid' };
    const value = '123e4567-e89b-12d3-c456-426614174000';

    expect(jsonSchemaToZod(schema).safeParse(value).success).toBe(true);
    expect(jsonSchemaToZod(schema).safeParse('not-a-uuid').success).toBe(false);
  });

  it('accepts an integer above 2^53, as Ajv does', () => {
    const schema: JsonSchema = { type: 'integer' };
    const value = 2 ** 53 + 2;

    expect(ajv.compile(schema)(value)).toBe(true);
    expect(jsonSchemaToZod(schema).safeParse(value).success).toBe(true);
    expect(jsonSchemaToZod(schema).safeParse(1.5).success).toBe(false);
    expect(jsonSchemaToZod({ type: 'number', format: 'int64' }).safeParse(value).success).toBe(
      true
    );
    expect(jsonSchemaToZod({ type: 'number', multipleOf: 1 }).safeParse(value).success).toBe(true);
  });

  it.each(['127.0.0.1', '::1', '2001:db8::ff00:42:8329'])('accepts ip %s', value => {
    expect(jsonSchemaToZod({ type: 'string', format: 'ip' }).safeParse(value).success).toBe(true);
  });

  it('rejects a value that is neither an IPv4 nor an IPv6 address', () => {
    expect(jsonSchemaToZod({ type: 'string', format: 'ip' }).safeParse('999.1.1.1').success).toBe(
      false
    );
  });
});
