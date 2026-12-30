import { defineDynamic, type DynamicContext } from 'eve/tools';
import type { EveToolCollection } from './provider';

type EveSession = { tools: () => Promise<EveToolCollection> };
type EveSessionSource<S extends EveSession> =
  S | Promise<S> | ((context: DynamicContext) => S | Promise<S>);

// eve evaluates the resolver before every model call, so a resolver form
// follows the current principal and a failed fetch retries on the next call.
// session.tools() is a network call and returns live callbacks, which ctx.memo
// cannot store, so results are cached in process per resolved session; a fixed
// session's tool set stays stable. Rejected requests are evicted.
export function defineComposioTools<S extends EveSession>(source: EveSessionSource<S>) {
  const cache = new WeakMap<S, Promise<EveToolCollection>>();

  return defineDynamic(async context => {
    const session = await (typeof source === 'function' ? source(context) : source);
    const cached = cache.get(session);

    if (cached) return cached;

    const pending = session.tools();

    cache.set(session, pending);

    try {
      return await pending;
    } catch (error) {
      if (cache.get(session) === pending) cache.delete(session);

      throw error;
    }
  });
}
