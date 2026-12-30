/* eslint-disable */
// Hand-written stand-in for app codegen, so convex-test can find a
// `_generated` folder and the tests get typed references.
import type { ApiFromModules, FilterApi, FunctionReference } from 'convex/server';
import { anyApi, componentsGeneric } from 'convex/server';
import type { ComponentApi } from '../../../component/_generated/component.js';
import type * as composio from '../composio.js';

const fullApi: ApiFromModules<{ composio: typeof composio }> = anyApi as any;

export const api: FilterApi<typeof fullApi, FunctionReference<any, 'public'>> = anyApi as any;
export const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, 'internal'>
> = anyApi as any;
export const components = componentsGeneric() as unknown as { composio: ComponentApi };
