import * as BunServices from '@effect/platform-bun/BunServices';
import { expect, layer } from '@voila.dev/effect-bun-test';
import { Clock, Effect, FileSystem, Layer, Path, PlatformError } from 'effect';
import {
  acquireInstallLock,
  INSTALL_LOCK_NAME,
  installLockOwnerFile,
  SWAP_JOURNAL_FILENAME,
  type InstallLock,
  type SwapJournal,
} from 'src/services/install-lock';
import { sweepInstall } from 'src/services/install-sweep';
import { RELEASE_MANIFEST_FILENAME } from 'src/services/run-companion-modules';

const MINUTE = 60_000;

interface Fixture {
  readonly name: string;
  readonly where: 'install' | 'home';
  readonly ageMinutes: number;
  readonly kind?: 'file' | 'directory';
}

/** An install directory and a `~/.composio` holding `fixtures`, each last written `ageMinutes` ago. */
const setUp = (fixtures: ReadonlyArray<Fixture>) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const root = yield* fs.makeTempDirectoryScoped({ prefix: 'composio-sweep-' });
    const dirs = { install: path.join(root, 'install'), home: path.join(root, 'home') };
    const now = yield* Clock.currentTimeMillis;

    yield* fs.makeDirectory(dirs.install);
    yield* fs.makeDirectory(dirs.home);
    yield* Effect.forEach(
      fixtures,
      fixture =>
        Effect.gen(function* () {
          const target = path.join(dirs[fixture.where], fixture.name);
          const at = new Date(now - fixture.ageMinutes * MINUTE);

          if (fixture.kind === 'directory') {
            yield* fs.makeDirectory(target);
            yield* fs.writeFileString(path.join(target, 'composio'), 'staged');
          } else {
            yield* fs.writeFileString(target, fixture.name);
          }

          yield* fs.utimes(target, at, at);
        }),
      { discard: true }
    );

    const remaining = (where: 'install' | 'home') =>
      Effect.map(fs.readDirectory(dirs[where]), names =>
        names.filter(name => name !== '.composio-update.lock').sort()
      );

    /** Takes the lock, runs `meanwhile` under it, then sweeps. */
    const sweepAfter = <E, R>(meanwhile: (lock: InstallLock) => Effect.Effect<void, E, R>) =>
      Effect.scoped(
        Effect.flatMap(acquireInstallLock(dirs.install), lock =>
          Effect.andThen(meanwhile(lock), sweepInstall(lock, dirs.home))
        )
      );

    return { ...dirs, remaining, sweep: sweepAfter(() => Effect.void), sweepAfter };
  });

layer(BunServices.layer)('sweepInstall', it => {
  const aside = 'composio.exe.old-1767225600000-abcd1234';
  const atomic = '.composio-atomic-replace-x1Ab9Z';
  const upgrade = '.composio-upgrade-x1Ab9Z';
  const tmp = 'update-check.json.composio-tmp.0f8e2d4c-1b3a-4c5d-8e9f-a0b1c2d3e4f5';
  const expiring: ReadonlyArray<Omit<Fixture, 'ageMinutes'>> = [
    { name: atomic, where: 'install', kind: 'directory' },
    { name: upgrade, where: 'install', kind: 'directory' },
    { name: tmp, where: 'home' },
  ];
  const lookalikes: ReadonlyArray<Omit<Fixture, 'ageMinutes'>> = [
    { name: '.composio-upgrade-notes', where: 'install', kind: 'directory' },
    { name: upgrade, where: 'install' },
    { name: '.composio-atomic-replace-mine.txt', where: 'install' },
    { name: atomic, where: 'install' },
    { name: 'composio.exe.old-backup', where: 'install' },
    { name: aside, where: 'install', kind: 'directory' },
    { name: 'my.composio-tmp.data', where: 'home' },
    { name: tmp, where: 'home', kind: 'directory' },
    { name: 'notes.txt', where: 'install' },
    { name: 'user-config.json', where: 'home' },
    { name: 'composio.old', where: 'install' },
    { name: '.composio-install.ABC', where: 'install', kind: 'directory' },
    { name: tmp, where: 'install' },
  ];

  it.effect.each([
    { name: 'composio.exe.old', where: 'install', ageMinutes: 0, kept: false },
    { name: aside, where: 'install', ageMinutes: 0, kept: false },
    ...expiring.flatMap(entry => [
      { ...entry, ageMinutes: 61, kept: false },
      { ...entry, ageMinutes: 59, kept: true },
    ]),
    ...lookalikes.map(entry => ({ ...entry, ageMinutes: 10_000, kept: true })),
  ] as const)('keeps $name in $where, $ageMinutes minutes old: $kept', ({ kept, ...fixture }) =>
    Effect.gen(function* () {
      const install = yield* setUp([fixture]);

      yield* install.sweep;

      expect(yield* install.remaining(fixture.where)).toEqual(kept ? [fixture.name] : []);
    })
  );

  it.effect('keeps an old backup folder that still holds a swap journal it could not restore', () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const name = upgrade;
      const install = yield* setUp([{ name, where: 'install', ageMinutes: 61, kind: 'directory' }]);
      const folder = path.join(install.install, name);
      const at = new Date((yield* Clock.currentTimeMillis) - 61 * MINUTE);

      // Written once the lock is taken: a journal there before keeps the lock from being taken.
      yield* install.sweepAfter(() =>
        Effect.andThen(
          fs.writeFileString(path.join(folder, SWAP_JOURNAL_FILENAME), 'not a journal'),
          fs.utimes(folder, at, at)
        )
      );

      expect(yield* install.remaining('install')).toEqual([name]);
    })
  );

  /** A swap journal under `token` in a backup folder, naming `aside` as the set-aside executable. */
  const writeJournal = (installDir: string, token: string, aside: string) =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const folder = path.join(installDir, '.composio-upgrade-k3Pq7Z');

      yield* fs.makeDirectory(folder);
      yield* fs.writeFileString(
        path.join(folder, SWAP_JOURNAL_FILENAME),
        JSON.stringify({
          token,
          executable: 'composio.exe',
          executableBefore: null,
          entries: [],
          executableAside: aside,
        } satisfies SwapJournal)
      );
    });

  it.effect('keeps the set-aside executable a swap journal names, and sweeps the others', () =>
    Effect.gen(function* () {
      const named = aside;
      const other = 'composio.exe.old-1767225600001-beef5678';
      const install = yield* setUp([
        { name: named, where: 'install', ageMinutes: 0 },
        { name: other, where: 'install', ageMinutes: 0 },
      ]);

      yield* install.sweepAfter(lock => writeJournal(install.install, lock.token, named));

      expect(yield* install.remaining('install')).toEqual(['.composio-upgrade-k3Pq7Z', named]);
    })
  );

  it.effect("deletes nothing in the install while another writer's swap is still to restore", () =>
    Effect.gen(function* () {
      const install = yield* setUp([
        { name: 'composio.exe.old', where: 'install', ageMinutes: 0 },
        {
          name: atomic,
          where: 'install',
          ageMinutes: 61,
          kind: 'directory',
        },
        { name: tmp, where: 'home', ageMinutes: 61 },
      ]);

      // The lock was taken while the journal could not be restored, as by a release before this.
      yield* install.sweepAfter(() => writeJournal(install.install, 'theirs', aside));

      expect(yield* install.remaining('install')).toEqual([
        atomic,
        '.composio-upgrade-k3Pq7Z',
        'composio.exe.old',
      ]);
      expect(yield* install.remaining('home')).toEqual([]);
    })
  );

  it.effect('deletes nothing in the install once another writer took the lock over', () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const legacy = 'run-subagent-acp.mjs';
      const install = yield* setUp([
        { name: 'composio.exe.old', where: 'install', ageMinutes: 0 },
        { name: legacy, where: 'install', ageMinutes: 0 },
      ]);

      yield* fs.writeFileString(
        path.join(install.install, RELEASE_MANIFEST_FILENAME),
        JSON.stringify({ schemaVersion: 1, minimumUpgradeFrom: '0.1.26', companions: [] })
      );
      yield* install.sweepAfter(lock =>
        fs.writeFileString(
          path.join(install.install, INSTALL_LOCK_NAME, installLockOwnerFile(lock.token)),
          'token theirs\npid 4242\nhost elsewhere\n'
        )
      );

      expect(yield* install.remaining('install')).toEqual([
        'composio.exe.old',
        RELEASE_MANIFEST_FILENAME,
        legacy,
      ]);
    })
  );

  it.effect.each([
    { listed: true, kept: true },
    { listed: false, kept: false },
  ])(
    'a legacy companion the installed manifest lists: $listed, is kept: $kept',
    ({ listed, kept }) =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const install = yield* setUp([]);
        const legacy = 'acp-adapters/codex/linux-x64/codex-acp';
        const companions = ['run-bun.mjs', ...(listed ? [legacy] : [])].sort();

        yield* fs.makeDirectory(path.join(install.install, 'acp-adapters/codex/linux-x64'), {
          recursive: true,
        });
        yield* fs.writeFileString(path.join(install.install, legacy), '');
        yield* fs.writeFileString(path.join(install.install, 'run-bun.mjs'), '');
        yield* fs.writeFileString(
          path.join(install.install, RELEASE_MANIFEST_FILENAME),
          JSON.stringify({ schemaVersion: 1, minimumUpgradeFrom: '0.1.26', companions })
        );

        yield* install.sweep;

        expect(yield* fs.exists(path.join(install.install, legacy))).toBe(kept);
        // Emptied directories go with it.
        expect(yield* fs.exists(path.join(install.install, 'acp-adapters'))).toBe(kept);
        expect(yield* fs.exists(path.join(install.install, 'run-bun.mjs'))).toBe(true);
      })
  );

  it.effect('keeps legacy companions when no manifest says what the release ships', () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const install = yield* setUp([]);

      yield* fs.writeFileString(path.join(install.install, 'run-subagent-acp.mjs'), '');
      yield* install.sweep;

      expect(yield* fs.exists(path.join(install.install, 'run-subagent-acp.mjs'))).toBe(true);
    })
  );

  it.effect('leaves an executable it cannot delete, and sweeps the rest', () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const inUse = aside;
      const install = yield* setUp([
        { name: inUse, where: 'install', ageMinutes: 0 },
        { name: 'composio.exe.old', where: 'install', ageMinutes: 0 },
        {
          name: atomic,
          where: 'install',
          ageMinutes: 61,
          kind: 'directory',
        },
      ]);
      const lockedFs = FileSystem.make({
        ...fs,
        remove: (target, options) =>
          target.endsWith(inUse)
            ? Effect.fail(
                PlatformError.systemError({
                  _tag: 'Busy',
                  module: 'FileSystem',
                  method: 'remove',
                  pathOrDescriptor: target,
                })
              )
            : fs.remove(target, options),
      });

      yield* install.sweep.pipe(Effect.provide(Layer.succeed(FileSystem.FileSystem, lockedFs)));

      expect(yield* install.remaining('install')).toEqual([inUse]);
    })
  );
});
