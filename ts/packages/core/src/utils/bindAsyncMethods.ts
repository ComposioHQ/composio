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
  const proto = Object.getPrototypeOf(instance);
  // Objects returned by factory functions carry their methods as own properties.
  const methodSource = proto === Object.prototype || proto === null ? instance : proto;
  for (const name of Object.getOwnPropertyNames(methodSource)) {
    const descriptor = Object.getOwnPropertyDescriptor(methodSource, name);
    if (
      name !== 'constructor' &&
      typeof descriptor?.value === 'function' &&
      descriptor.value.constructor.name === 'AsyncFunction'
    ) {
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
