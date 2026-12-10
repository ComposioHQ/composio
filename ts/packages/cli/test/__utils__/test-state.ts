import { spyOn, type Mock } from 'bun:test';

const originalEnv = new Map<string, string | undefined>();
const originalGlobals = new Map<PropertyKey, PropertyDescriptor | undefined>();

export function stubEnv(name: string, value: string | undefined) {
  if (!originalEnv.has(name)) originalEnv.set(name, process.env[name]);

  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}

export function unstubAllEnvs() {
  for (const [name, value] of originalEnv) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }

  originalEnv.clear();
}

const restoreValues: Array<() => void> = [];

export function stubValue<T extends object, K extends keyof T>(object: T, name: K, value: T[K]) {
  const descriptor = Object.getOwnPropertyDescriptor(object, name);

  Object.defineProperty(object, name, { value });
  restoreValues.push(() => {
    if (descriptor) Object.defineProperty(object, name, descriptor);
    else Reflect.deleteProperty(object, name);
  });
}

export function restoreStubbedValues() {
  for (const restore of restoreValues.splice(0).reverse()) restore();
}

export function stubGlobal(name: PropertyKey, value: unknown) {
  if (!originalGlobals.has(name)) {
    originalGlobals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
  }

  if (originalGlobals.get(name)?.configurable === false) {
    throw new Error(`Stub a property of ${String(name)} instead of replacing the global`);
  }

  Object.defineProperty(globalThis, name, { value, writable: true, configurable: true });
}

/** Restores these globals after the test, for code under test that defines them itself. */
export function restoreGlobalsAfterTest(...names: PropertyKey[]) {
  for (const name of names) {
    if (!originalGlobals.has(name)) {
      originalGlobals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    }
  }
}

export function unstubAllGlobals() {
  for (const [name, descriptor] of originalGlobals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }

  originalGlobals.clear();
}

export const mocked = <Args extends unknown[], Result>(value: (...args: Args) => Result) =>
  value as Mock<(...args: Args) => Result>;

// Bun adds fetch.preconnect, which these fetch replacements never call.
export const spyOnFetch = () =>
  spyOn<{ fetch: (...args: Parameters<typeof fetch>) => ReturnType<typeof fetch> }, 'fetch'>(
    globalThis,
    'fetch'
  );

// A configured proxy routes these requests through fetch, where upload tests mock the
// transport. The loopback URL also keeps a missing fetch mock from dialing the fixture host.
export function routeHttpsThroughMockFetch() {
  stubEnv('HTTPS_PROXY', 'http://127.0.0.1:1');
  stubEnv('NO_PROXY', undefined);
  stubEnv('no_proxy', undefined);
}
