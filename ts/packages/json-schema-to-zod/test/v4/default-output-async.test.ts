import { expect, it } from 'vitest';
import * as z4 from 'zod/v4';
import { jsonSchemaToZod } from '../../src/index';

it('keeps source-valid input when an asynchronous materializer violates the source', async () => {
  const model = jsonSchemaToZod(
    { type: 'string', default: 'hello' },
    { parserOverride: () => z4.string().transform(async () => 3) }
  );

  expect(await model.parseAsync('hello')).toBe('hello');
});

import { backend } from '../../src/backend/zod';

it('falls back to source-valid input when the native v4 representation fails', () => {
  const model = backend.attachMaterializedGuard(
    z4.never(),
    () => undefined,
    value => value
  );

  expect(model.parse({ valid: true })).toEqual({ valid: true });
});
