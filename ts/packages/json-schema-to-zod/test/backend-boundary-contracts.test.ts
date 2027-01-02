import { describe, expect, it } from 'vitest';
import * as z4 from 'zod/v4';
import { jsonSchemaToZod } from '../src/index';

describe('native boolean declarations', () => {
  it.each([true, false])('exports the retained boolean source %s', source => {
    const model = jsonSchemaToZod(source);

    expect(z4.toJSONSchema(model)).toEqual({
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      ...(source ? {} : { not: {} }),
    });
    expect(model.safeParse('value').success).toBe(source);
  });
});
