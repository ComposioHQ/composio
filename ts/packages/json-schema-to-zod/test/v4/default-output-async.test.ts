import { expect, it } from 'vitest';
import * as z4 from 'zod/v4';
import { jsonSchemaToZod } from '../../src/v4';

it('keeps source-valid input when an asynchronous materializer violates the source', async () => {
  const model = jsonSchemaToZod(
    { type: 'string', default: 'hello' },
    { parserOverride: () => z4.string().transform(async () => 3) }
  );
  expect(await model.parseAsync('hello')).toBe('hello');
});

import { zodV4Backend } from '../../src/backend/zod-v4';
it('falls back to source-valid input when the native v4 representation fails', () => {
  const model = zodV4Backend.attachMaterializedGuard(
    z4.never(),
    () => undefined,
    value => value
  );
  expect(model.parse({ valid: true })).toEqual({ valid: true });
});
