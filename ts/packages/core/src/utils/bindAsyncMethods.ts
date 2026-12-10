/**
 * Binds every async method of `instance` to it, as an own property, so callers
 * can detach a method (`const { execute } = composio.tools`) and still call it.
 *
 * The SDK has bound async methods this way since telemetry instrumentation
 * first wrapped them; callers depend on it, so it outlives that telemetry.
 *
 * @param instance - a class instance, or a factory-built object whose methods
 *   are its own properties
 * @returns the same `instance`
 */
export function bindAsyncMethods<T extends object>(instance: T): T {
  const seen = new Set<string>();
  for (
    let source: object | null = instance;
    source !== null && source !== Object.prototype;
    source = Object.getPrototypeOf(source)
  ) {
    for (const name of Object.getOwnPropertyNames(source)) {
      if (name === 'constructor' || seen.has(name)) {
        continue;
      }
      // A nearer property shadows ancestors even when it does not need binding.
      seen.add(name);
      const descriptor = Object.getOwnPropertyDescriptor(source, name);
      if (
        typeof descriptor?.value !== 'function' ||
        descriptor.value.constructor.name !== 'AsyncFunction'
      ) {
        continue;
      }
      if (source === instance && !descriptor.configurable && !descriptor.writable) {
        continue;
      }
      const attributes =
        source === instance ? descriptor : { writable: true, enumerable: true, configurable: true };
      Object.defineProperty(instance, name, {
        ...attributes,
        value: descriptor.value.bind(instance),
      });
    }
  }
  return instance;
}
