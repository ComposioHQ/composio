import { describe, it } from '@voila.dev/effect-bun-test';
import { assertEquals } from '@voila.dev/effect-bun-test/utils';
import * as BunFileSystem from '@effect/platform-bun/BunFileSystem';
import { Effect, FileSystem, Option } from 'effect';
import { keyOf, makeCredentialWorld, orgOf } from 'test/__utils__/services/credential-world';

const login = (generation: number) => ({ key: keyOf(generation), org: orgOf(generation) });

describe('credential lifecycle reproductions', () => {
  it.effect('a rejected fallback login does not bring back the older keyring login', () =>
    Effect.gen(function* () {
      const world = yield* makeCredentialWorld;
      const k1 = login(1);
      const k2 = login(2);

      yield* (yield* world.open('A')).login(k1.key, k1.org);
      world.faults.online = false;
      yield* (yield* world.open('A')).login(k2.key, k2.org);

      const offline = yield* world.open('A');

      assertEquals(Option.getOrUndefined(offline.data.apiKey), k2.key);
      assertEquals(yield* offline.logout('rejected'), true);

      world.faults.online = true;
      const restarted = yield* world.open('A');

      assertEquals(Option.getOrUndefined(restarted.data.apiKey), undefined);
      assertEquals(Option.getOrUndefined(restarted.data.orgId), undefined);
    }).pipe(Effect.provide(BunFileSystem.layer))
  );

  it.effect('a fallback login keeps its own key once the keyring is back', () =>
    Effect.gen(function* () {
      const world = yield* makeCredentialWorld;
      const k1 = login(1);
      const k2 = login(2);

      yield* (yield* world.open('A')).login(k1.key, k1.org);
      world.faults.online = false;
      yield* (yield* world.open('A')).login(k2.key, k2.org);
      world.faults.online = true;

      const restarted = yield* world.open('A');

      assertEquals(Option.getOrUndefined(restarted.data.apiKey), k2.key);
      assertEquals(Option.getOrUndefined(restarted.data.orgId), k2.org);
    }).pipe(Effect.provide(BunFileSystem.layer))
  );

  it.effect('a stale rejection keeps a newer login from another cache directory', () =>
    Effect.gen(function* () {
      const world = yield* makeCredentialWorld;
      const k1 = login(1);
      const k2 = login(2);
      const k3 = login(3);

      yield* (yield* world.open('A')).login(k1.key, k1.org);
      world.faults.online = false;
      yield* (yield* world.open('A')).login(k2.key, k2.org);

      const stale = yield* world.open('A');

      world.faults.online = true;
      yield* (yield* world.open('B')).login(k3.key, k3.org);
      assertEquals(yield* stale.logout('rejected'), true);

      const other = yield* world.open('B');
      const restarted = yield* world.open('A');

      assertEquals(Option.getOrUndefined(other.data.apiKey), k3.key);
      assertEquals(Option.getOrUndefined(other.data.orgId), k3.org);
      assertEquals(Option.getOrUndefined(restarted.data.apiKey), undefined);
    }).pipe(Effect.provide(BunFileSystem.layer))
  );

  it.effect('a login from another cache directory is not paired with this cache org', () =>
    Effect.gen(function* () {
      const world = yield* makeCredentialWorld;
      const k1 = login(1);
      const k2 = login(2);

      yield* (yield* world.open('A')).login(k1.key, k1.org);
      yield* (yield* world.open('B')).login(k2.key, k2.org);

      const restarted = yield* world.open('A');

      assertEquals(Option.getOrUndefined(restarted.data.apiKey), undefined);
      assertEquals(Option.getOrUndefined(restarted.data.orgId), undefined);
    }).pipe(Effect.provide(BunFileSystem.layer))
  );

  it.effect('an org switch from a stale process does not attach to a newer login', () =>
    Effect.gen(function* () {
      const world = yield* makeCredentialWorld;
      const k1 = login(1);
      const k2 = login(2);

      yield* (yield* world.open('A')).login(k1.key, k1.org);
      const stale = yield* world.open('A');

      yield* (yield* world.open('A')).login(k2.key, k2.org);
      yield* stale.update({ orgId: Option.some(`${k1.org}_switched`) }).pipe(Effect.ignore);

      const restarted = yield* world.open('A');

      assertEquals(Option.getOrUndefined(restarted.data.apiKey), k2.key);
      assertEquals(Option.getOrUndefined(restarted.data.orgId), k2.org);
    }).pipe(Effect.provide(BunFileSystem.layer))
  );

  it.effect('logout removes the key copied by a migration whose file write failed', () =>
    Effect.gen(function* () {
      const world = yield* makeCredentialWorld;

      world.faults.online = false;
      yield* (yield* world.open('A')).login(keyOf(1), orgOf(1));
      world.faults.online = true;
      world.faults.failNextFileWrite = true;
      const migrated = yield* world.open('A');

      assertEquals(world.keyringValue(), keyOf(1));
      assertEquals(yield* migrated.logout('rejected'), true);
      assertEquals(world.keyringValue(), undefined);
      assertEquals(Option.isNone((yield* world.open('A')).data.apiKey), true);
    }).pipe(Effect.provide(BunFileSystem.layer))
  );

  it.effect('signing back in offline cancels pending removal of that key', () =>
    Effect.gen(function* () {
      const world = yield* makeCredentialWorld;
      const ctx = yield* world.open('A');

      yield* ctx.login(keyOf(1), orgOf(1));
      world.faults.online = false;
      yield* ctx.logout();
      yield* ctx.login(keyOf(1), orgOf(1));
      world.faults.online = true;
      yield* world.open('A');
      yield* world.open('A');
      assertEquals(world.keyringValue(), keyOf(1));
      assertEquals(Option.getOrUndefined((yield* world.open('A')).data.apiKey), keyOf(1));
    }).pipe(Effect.provide(BunFileSystem.layer))
  );

  it.effect('delayed logout cannot delete another cache’s renewal of the same key', () =>
    Effect.gen(function* () {
      const world = yield* makeCredentialWorld;
      const first = yield* world.open('A');

      yield* first.login(keyOf(1), orgOf(1));
      world.faults.online = false;
      yield* first.logout();
      world.faults.online = true;
      yield* (yield* world.open('B')).login(keyOf(1), orgOf(2));
      yield* world.open('A');
      const renewed = yield* world.open('B');

      assertEquals(Option.getOrUndefined(renewed.data.apiKey), keyOf(1));
      assertEquals(Option.getOrUndefined(renewed.data.orgId), orgOf(2));
    }).pipe(Effect.provide(BunFileSystem.layer))
  );

  it.effect('rejection from a stale process cannot clear a same-key login', () =>
    Effect.gen(function* () {
      const world = yield* makeCredentialWorld;
      const stale = yield* world.open('A');

      yield* stale.login(keyOf(1), orgOf(1));
      yield* (yield* world.open('A')).login(keyOf(1), orgOf(2));

      assertEquals(yield* stale.logout('rejected'), false);
      assertEquals(Option.getOrUndefined((yield* world.open('A')).data.orgId), orgOf(2));
    }).pipe(Effect.provide(BunFileSystem.layer))
  );

  it.effect('reads a matching key after losing the shared generation file', () =>
    Effect.gen(function* () {
      const world = yield* makeCredentialWorld;
      const fs = yield* FileSystem.FileSystem;

      yield* (yield* world.open('A')).login(keyOf(1), orgOf(1));
      yield* fs.remove(world.generationPath);
      const restored = yield* world.open('A');

      assertEquals(Option.getOrUndefined(restored.data.apiKey), keyOf(1));
      assertEquals(Option.getOrUndefined(restored.data.orgId), orgOf(1));
    }).pipe(Effect.provide(BunFileSystem.layer))
  );

  it.effect('requires confirmation when a legacy writer replaced a recorded key', () =>
    Effect.gen(function* () {
      const world = yield* makeCredentialWorld;

      yield* (yield* world.open('A')).login(keyOf(1), orgOf(1));
      yield* world.legacyLogin('A', keyOf(2), orgOf(2));
      const restored = yield* world.open('A');

      assertEquals(Option.isNone(restored.data.apiKey), true);
      assertEquals(Option.isNone(restored.data.orgId), true);
      assertEquals(yield* restored.logout('rejected'), false);
      assertEquals(world.keyringValue(), keyOf(2));
    }).pipe(Effect.provide(BunFileSystem.layer))
  );

  it.effect('a generation write failure leaves migration for a later startup', () =>
    Effect.gen(function* () {
      const world = yield* makeCredentialWorld;

      world.faults.online = false;
      yield* (yield* world.open('A')).login(keyOf(1), orgOf(1));
      world.faults.online = true;
      world.faults.failNextOwnershipWrite = true;
      const restored = yield* world.open('A');

      assertEquals(Option.getOrUndefined(restored.data.apiKey), keyOf(1));
      assertEquals(world.keyringValue(), undefined);
      yield* world.open('A');
      assertEquals(world.keyringValue(), keyOf(1));
    }).pipe(Effect.provide(BunFileSystem.layer))
  );

  it.effect('stale backend metadata cannot reverse a pending logout', () =>
    Effect.gen(function* () {
      const world = yield* makeCredentialWorld;
      const ctx = yield* world.open('A');

      yield* ctx.login(keyOf(1), orgOf(1));
      world.faults.online = false;
      yield* ctx.logout('rejected');
      yield* world.restoreBackend('A');
      world.faults.online = true;
      const restored = yield* world.open('A');

      assertEquals(Option.isNone(restored.data.apiKey), true);
      assertEquals(world.keyringValue(), undefined);
    }).pipe(Effect.provide(BunFileSystem.layer))
  );

  it.effect('allows explicit reauthentication after an ambiguous legacy login', () =>
    Effect.gen(function* () {
      const world = yield* makeCredentialWorld;
      const ctx = yield* world.open('A');

      yield* ctx.login(keyOf(1), orgOf(1));
      yield* ctx.logout();
      yield* world.legacyLogin('A', keyOf(1), orgOf(2));
      const ambiguous = yield* world.open('A');

      assertEquals(Option.isNone(ambiguous.data.apiKey), true);
      yield* ambiguous.login(keyOf(1), orgOf(2));
      const renewed = yield* world.open('A');

      assertEquals(Option.getOrUndefined(renewed.data.apiKey), keyOf(1));
      assertEquals(Option.getOrUndefined(renewed.data.orgId), orgOf(2));
    }).pipe(Effect.provide(BunFileSystem.layer))
  );

  it.effect('an older writer cannot pair stale backend metadata with a different cache login', () =>
    Effect.gen(function* () {
      const world = yield* makeCredentialWorld;
      const ctx = yield* world.open('A');

      yield* ctx.login(keyOf(1), orgOf(1));
      yield* ctx.logout();
      yield* (yield* world.open('B')).login(keyOf(2), orgOf(2));
      yield* world.restoreBackend('A');

      assertEquals(Option.isNone((yield* world.open('A')).data.apiKey), true);
      assertEquals(world.keyringValue(), keyOf(2));
    }).pipe(Effect.provide(BunFileSystem.layer))
  );

  it.effect('does not adopt an unversioned key written in another cache after logout', () =>
    Effect.gen(function* () {
      const world = yield* makeCredentialWorld;
      const ctx = yield* world.open('A');

      yield* ctx.login(keyOf(1), orgOf(1));
      yield* ctx.logout();
      yield* world.open('B');
      yield* world.legacyLogin('B', keyOf(2), orgOf(2));
      yield* world.restoreBackend('A');

      assertEquals(Option.isNone((yield* world.open('A')).data.apiKey), true);
      assertEquals(world.keyringValue(), keyOf(2));
    }).pipe(Effect.provide(BunFileSystem.layer))
  );

  it.effect('a failed keyring copy cannot claim a later legacy login with the same key', () =>
    Effect.gen(function* () {
      const world = yield* makeCredentialWorld;

      world.faults.online = false;
      yield* (yield* world.open('A')).login(keyOf(1), orgOf(1));
      world.faults.online = true;
      world.faults.failNextKeyringWrite = true;
      const ctx = yield* world.open('A');

      world.faults.online = false;
      yield* ctx.logout();
      world.faults.online = true;
      yield* world.open('B');
      yield* world.legacyLogin('B', keyOf(1), orgOf(2));
      yield* world.open('A');

      assertEquals(world.keyringValue(), keyOf(1));
    }).pipe(Effect.provide(BunFileSystem.layer))
  );

  it.effect('a stale rejection leaves a replacement legacy login untouched', () =>
    Effect.gen(function* () {
      const world = yield* makeCredentialWorld;
      const stale = yield* world.open('A');

      yield* stale.login(keyOf(1), orgOf(1));
      yield* world.legacyLogin('A', keyOf(2), orgOf(2));
      assertEquals(yield* stale.logout('rejected'), false);
      assertEquals(world.keyringValue(), keyOf(2));
      assertEquals(yield* Effect.isSuccess(stale.update({ orgId: Option.some(orgOf(3)) })), false);
    }).pipe(Effect.provide(BunFileSystem.layer))
  );

  it.effect('a returning key cannot inherit metadata from an ambiguous legacy rewrite', () =>
    Effect.gen(function* () {
      const world = yield* makeCredentialWorld;

      yield* (yield* world.open('A')).login(keyOf(1), orgOf(1));
      yield* world.legacyLogin('A', keyOf(2), orgOf(2));
      assertEquals(Option.isNone((yield* world.open('A')).data.apiKey), true);
      yield* world.open('B');
      yield* world.legacyLogin('B', keyOf(1), orgOf(1));
      const restored = yield* world.open('A');

      assertEquals(Option.isNone(restored.data.apiKey), true);
      assertEquals(Option.isNone(restored.data.orgId), true);
    }).pipe(Effect.provide(BunFileSystem.layer))
  );

  it.effect('a rejected login stays cleared when a superseded key returns', () =>
    Effect.gen(function* () {
      const world = yield* makeCredentialWorld;
      const stale = yield* world.open('A');

      yield* stale.login(keyOf(1), orgOf(1));
      yield* (yield* world.open('B')).login(keyOf(2), orgOf(2));
      assertEquals(yield* stale.logout('rejected'), 'superseded');
      assertEquals(world.keyringValue(), keyOf(2));
      yield* world.legacyLogin('B', keyOf(1), orgOf(2));
      const first = yield* world.open('A');

      assertEquals(Option.isNone(first.data.apiKey), true);
      assertEquals(Option.isNone(first.data.orgId), true);
      assertEquals(world.keyringValue(), keyOf(1));
    }).pipe(Effect.provide(BunFileSystem.layer))
  );
});
