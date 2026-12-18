import type { TestConvex } from 'convex-test';
import type { GenericSchema, SchemaDefinition } from 'convex/server';
import type { ComponentApi } from './component/_generated/component.js';
import schema from './component/schema.js';

const modules = import.meta.glob([
  './component/**/*.*s',
  '!./component/**/*.d.ts',
  '!./component/**/*.test.*s',
]);

/**
 * Registers the Composio component with a `convex-test` instance.
 *
 * ```ts
 * import composioTest from '@composio/convex/test';
 * const t = convexTest(schema, modules);
 * composioTest.register(t);
 * ```
 *
 * @param t - The test instance from `convexTest`.
 * @param name - The component name from `convex.config.ts`.
 */
export function register(
  t: TestConvex<SchemaDefinition<GenericSchema, boolean>>,
  name: string = 'composio'
): ComponentApi {
  return t.registerComponent<ComponentApi>(name, schema, modules);
}

export default { register, schema, modules };
