import { describe, expect, it } from 'vitest';
import { bindAsyncMethods } from '../../src/utils/bindAsyncMethods';

class Counter {
  count = 1;
  async next() {
    return ++this.count;
  }
  current() {
    return this.count;
  }
}

describe('bindAsyncMethods', () => {
  it('keeps async methods working when called detached from the instance', async () => {
    // oxlint-disable-next-line typescript/unbound-method -- detaching the method is the behavior under test
    const { next } = bindAsyncMethods(new Counter());
    await expect(next()).resolves.toBe(2);
  });

  it('leaves sync methods unbound', () => {
    const counter = bindAsyncMethods(new Counter());
    expect(Object.prototype.hasOwnProperty.call(counter, 'current')).toBe(false);
  });

  it('binds own async methods of factory-built objects', async () => {
    const factoryObject = bindAsyncMethods({
      async isBound(this: unknown) {
        return this === factoryObject;
      },
    });
    // oxlint-disable-next-line typescript/unbound-method -- detaching the method is the behavior under test
    const { isBound } = factoryObject;
    await expect(isBound()).resolves.toBe(true);
  });
});
