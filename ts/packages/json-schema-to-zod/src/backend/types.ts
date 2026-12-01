import type { ZodType } from 'zod/v4';

import type { ASSERTED_FORMATS } from '../contract-constants';
import type { Serializable } from '../types';

/** String formats the string parser asserts; every other `format` is an annotation. */
export { ASSERTED_FORMATS as ASSERTED_STRING_FORMATS } from '../contract-constants';

export type StringFormat = (typeof ASSERTED_FORMATS)[number];

export type NumberBound = 'gt' | 'gte' | 'lt' | 'lte';

export type ObjectPolicy =
  | { readonly kind: 'strict' }
  | { readonly kind: 'loose' }
  | { readonly kind: 'catchall'; readonly schema: ZodType };

/** A failed run: the backend's own error object, which always carries `issues`. */
export type RunFailure = { readonly issues: ReadonlyArray<unknown> };

export type RunResult =
  | { readonly success: true; readonly data: unknown }
  | { readonly success: false; readonly failure: RunFailure };

/** Returns the failure message, or `undefined` when the value satisfies the schema. */
export type WholeSchemaGuard = (value: unknown) => string | undefined;

/** An issue path relative to the refined schema. */
export type RelativePath = ReadonlyArray<string | number>;

/**
 * Issues reported from inside a refinement. Paths are relative to the refined
 * schema; an omitted path means the schema's own location.
 */
export interface IssueSink {
  custom(
    message: string,
    options?: { readonly path?: RelativePath; readonly params?: Record<string, unknown> }
  ): void;
  unrecognizedKeys(
    keys: readonly string[],
    message: string,
    options?: { readonly path?: RelativePath }
  ): void;
  invalidUnion(
    message: string,
    failures: readonly RunFailure[],
    options?: { readonly path?: RelativePath }
  ): void;
  /** Re-emits every issue of a failed `run()`, keeping their relative paths. */
  forward(failure: RunFailure): void;
}

export interface Decorations {
  readonly description?: string;
  /** JSON Schema annotations to carry on the schema. */
  readonly annotations?: Readonly<Record<string, Serializable>>;
}
