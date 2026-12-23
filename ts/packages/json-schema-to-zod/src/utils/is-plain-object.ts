/**
 * Whether `value` is a plain object, from this realm or another, as opposed to
 * an array or a class instance such as a `Date`.
 */
export const isPlainObject = (value: unknown): value is Record<string, unknown> => {
  if (typeof value !== 'object' || value === null) return false;

  const prototype: unknown = Object.getPrototypeOf(value);

  return prototype === null || Object.getPrototypeOf(prototype) === null;
};
