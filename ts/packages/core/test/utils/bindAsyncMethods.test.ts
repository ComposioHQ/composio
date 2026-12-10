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

  it('binds own async methods of null-prototype objects', async () => {
    const bare = Object.assign(Object.create(null) as { isBound(): Promise<boolean> }, {
      async isBound(this: unknown) {
        return this === bare;
      },
    });
    // oxlint-disable-next-line typescript/unbound-method -- detaching the method is the behavior under test
    const { isBound } = bindAsyncMethods(bare);
    await expect(isBound()).resolves.toBe(true);
  });

  it('binds async methods inherited from a parent class, preferring the override', async () => {
    class Base {
      label = 'base';
      async name() {
        return this.label;
      }
      async kind() {
        return 'base';
      }
    }
    class Derived extends Base {
      override async kind() {
        return `derived:${this.label}`;
      }
    }
    // oxlint-disable-next-line typescript/unbound-method -- detaching the method is the behavior under test
    const { name, kind } = bindAsyncMethods(new Derived());
    await expect(name()).resolves.toBe('base');
    await expect(kind()).resolves.toBe('derived:base');
  });

  it('keeps a promise-returning override of an inherited async method', async () => {
    class Derived extends Counter {
      override next() {
        return Promise.resolve(this.count + 10);
      }
    }
    const counter = bindAsyncMethods(new Derived());
    await expect(counter.next()).resolves.toBe(11);
  });

  it('binds an own async method in place of an inherited async method', async () => {
    const counter = new Counter();
    counter.next = async function (this: Counter) {
      return this.count + 10;
    };
    // oxlint-disable-next-line typescript/unbound-method -- detaching the method is the behavior under test
    const { next } = bindAsyncMethods(counter);
    await expect(next()).resolves.toBe(11);
  });
});
