import { afterEach, beforeEach, describe, expect, it } from '@voila.dev/effect-bun-test';
import { vi } from 'bun:test';
import { Option } from 'effect';
import {
  makeChunkedEventAssembler,
  resolvePusherConstructor,
} from 'src/services/triggers-realtime';

/**
 * Regression tests for issue #3918: `composio listen` crashed with
 * `TypeError: Object is not a constructor` in compiled release binaries
 * because pusher-js 8.5.0 exports a namespace object
 * (`module.exports = { Pusher }`), so the dynamic import's `.default` is not
 * the constructor.
 */
describe('resolvePusherConstructor', () => {
  class FakePusher {}

  it('resolves the constructor from `module.default` (Node interop, running from source)', () => {
    expect<unknown>(resolvePusherConstructor({ default: FakePusher })).toEqual(
      Option.some(FakePusher)
    );
  });

  it('resolves the constructor from `module.default.default` (defensive double-wrapped interop)', () => {
    expect<unknown>(resolvePusherConstructor({ default: { default: FakePusher } })).toEqual(
      Option.some(FakePusher)
    );
  });

  it('prefers the nested constructor when both interop levels are callable', () => {
    const outer = Object.assign(function outer() {}, { default: FakePusher });

    expect<unknown>(resolvePusherConstructor({ default: outer })).toEqual(Option.some(FakePusher));
  });

  it('falls back to the module object itself when it is the constructor', () => {
    expect<unknown>(resolvePusherConstructor(FakePusher)).toEqual(Option.some(FakePusher));
  });

  it('resolves a named `Pusher` export on the default namespace (pusher-js 8.5.0 shape, issue #3918)', () => {
    expect<unknown>(
      resolvePusherConstructor({ default: { Pusher: FakePusher }, Pusher: FakePusher })
    ).toEqual(Option.some(FakePusher));
  });

  it('resolves a named `Pusher` export on the module itself', () => {
    expect<unknown>(resolvePusherConstructor({ Pusher: FakePusher })).toEqual(
      Option.some(FakePusher)
    );
  });

  it('resolves a `default.Pusher` namespace export without a top-level `Pusher` fallback', () => {
    expect<unknown>(resolvePusherConstructor({ default: { Pusher: FakePusher } })).toEqual(
      Option.some(FakePusher)
    );
  });

  it('resolves the constructor from the real installed pusher-js module', async () => {
    const pusherModule = await import('pusher-js');
    const resolved = resolvePusherConstructor(pusherModule);

    expect(Option.isSome(resolved)).toBe(true);
  });

  it('returns none when no interop shape exposes a callable constructor', () => {
    expect(resolvePusherConstructor({ default: { default: 'not-a-function' } })).toEqual(
      Option.none()
    );
    expect(resolvePusherConstructor(undefined)).toEqual(Option.none());
  });
});

describe('makeChunkedEventAssembler', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const setup = () => {
    const events: Array<unknown> = [];
    const { receive } = makeChunkedEventAssembler(event => events.push(event), Date.now);

    const chunk = (id: string, index: number, value: string, final = false) =>
      receive({ id, index, chunk: value, final });

    return { events, chunk };
  };

  it('delivers the payload once every chunk arrived', () => {
    const { events, chunk } = setup();

    chunk('a', 0, '{"id":');
    expect(events).toEqual([]);
    chunk('a', 1, '"evt"}', true);

    expect(events).toEqual([{ id: 'evt' }]);
  });

  it('reassembles chunks that arrive out of order', () => {
    const { events, chunk } = setup();

    chunk('a', 2, '2}', true);
    chunk('a', 0, '{"n"');
    expect(events).toEqual([]);
    chunk('a', 1, ':4');

    expect(events).toEqual([{ n: 42 }]);
  });

  it('waits for a missing index when a received chunk is replaced', () => {
    const { events, chunk } = setup();

    chunk('a', 2, '2}', true);
    chunk('a', 0, '');
    chunk('a', 0, '{"n"');
    expect(events).toEqual([]);

    chunk('a', 1, ':4');
    expect(events).toEqual([{ n: 42 }]);
  });

  it('keeps separate events apart', () => {
    const { events, chunk } = setup();

    chunk('a', 0, '{"e":');
    chunk('b', 0, '{"e":');
    chunk('b', 1, '"b"}', true);
    chunk('a', 1, '"a"}', true);

    expect(events).toEqual([{ e: 'b' }, { e: 'a' }]);
  });

  it('ignores chunk indices outside the accepted range', () => {
    const { events, chunk } = setup();

    chunk('a', 1_001, '{}', true);
    chunk('a', -1, '{}', true);

    expect(events).toEqual([]);
  });

  it('drops a payload that is not a JSON object', () => {
    const { events, chunk } = setup();

    chunk('a', 0, 'not json', true);
    chunk('b', 0, '[1]', true);

    expect(events).toEqual([]);
  });

  it('forgets an incomplete event after two minutes', () => {
    const { events, chunk } = setup();

    chunk('a', 0, '{"late":');
    vi.advanceTimersByTime(121_000);
    chunk('a', 1, 'true}', true);

    expect(events).toEqual([]);
  });

  it('drops the oldest incomplete event past 100 in flight', () => {
    const { events, chunk } = setup();

    Array.from({ length: 101 }, (_, id) => chunk(String(id), 0, '{"id":'));
    chunk('0', 1, '0}', true);
    expect(events).toEqual([]);

    chunk('100', 1, '100}', true);
    expect(events).toEqual([{ id: 100 }]);
  });

  it('keeps an event that is still receiving chunks over idle ones', () => {
    const { events, chunk } = setup();

    Array.from({ length: 100 }, (_, id) => chunk(String(id), 0, '{"id":'));
    chunk('0', 1, '0');
    chunk('new', 0, '{"id":');
    chunk('0', 2, '}', true);

    expect(events).toEqual([{ id: 0 }]);
  });
});
