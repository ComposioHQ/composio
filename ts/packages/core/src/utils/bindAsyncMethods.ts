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
  const bound = new Set<string>();
  const proto: object | null = Object.getPrototypeOf(instance);
  // Factory-built objects carry their methods as own properties; class instances
  // inherit them, possibly from several classes. The most-derived definition wins.
  for (
    let source: object | null = proto === Object.prototype || proto === null ? instance : proto;
    source !== null && source !== Object.prototype;
    source = Object.getPrototypeOf(source)
  ) {
    for (const name of Object.getOwnPropertyNames(source)) {
      const descriptor = Object.getOwnPropertyDescriptor(source, name);
      if (
        name === 'constructor' ||
        bound.has(name) ||
        typeof descriptor?.value !== 'function' ||
        descriptor.value.constructor.name !== 'AsyncFunction'
      ) {
        continue;
      }
      bound.add(name);
      Object.defineProperty(instance, name, {
        value: descriptor.value.bind(instance),
        writable: true,
        enumerable: true,
        configurable: true,
      });
    }
  }
  return instance;
}
