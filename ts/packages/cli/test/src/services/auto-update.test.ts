import * as BunServices from '@effect/platform-bun/BunServices';
import { describe, expect, it, layer } from '@voila.dev/effect-bun-test';
import {
  Clock,
  ConfigProvider,
  type Duration,
  Effect,
  FileSystem,
  Option,
  Path,
  Schema,
} from 'effect';
import type { ChildProcessSpawner } from 'effect/process';
import * as TestClock from 'effect/testing/TestClock';
import {
  autoUpdateDecision,
  AutoUpdateFacts,
  AutoUpdateSwitchError,
  type CliInstallation,
  decideAutoUpdate,
  queueAutoUpdate,
  switchAutoUpdate,
  UPDATE_POLICY_FILENAME,
  UPDATE_SKIP_FILENAME,
  writeUpdatePolicy,
} from 'src/services/auto-update';
import { runAutoUpdate } from 'src/services/auto-update-worker';
import { defaultNodeOs, NodeOs } from 'src/services/node-os';
import { TerminalUILive } from 'src/services/terminal-ui';
import { backgroundUpdateWork } from 'src/services/update-check';
import { ROOT_IDENTITY } from 'src/invocation/command-identity';
import { UpgradeBinary } from 'src/services/upgrade-binary';
import { CandidateChoice, type FailedAttempt } from 'src/services/auto-update-candidate';
import { readOutcome } from 'src/services/auto-update-outcome';
import { InstallLockHeld } from 'src/services/install-lock';
import { otherWriter } from 'test/__utils__/install-lock';

type Decision = Effect.Success<ReturnType<typeof autoUpdateDecision>>;

const tagOf = (patch: number) => `@composio/cli@0.9.${patch}`;

/** Release 0.9.0 under a private home: in its `~/.composio`, or in another directory. */
const setUpInstall = (location: 'default' | 'custom' = 'default') =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const home = yield* fs.makeTempDirectoryScoped({ prefix: 'composio-auto-update-' });
    const installDir = path.join(home, location === 'default' ? '.composio' : 'elsewhere');
    const tagPath = path.join(installDir, 'release-tag.txt');

    yield* fs.makeDirectory(installDir);
    yield* fs.writeFileString(tagPath, tagOf(0));

    const installation: CliInstallation = {
      execPath: path.join(installDir, 'composio'),
      workingDirectory: home,
      releaseBuild: true,
      containerMarkers: [path.join(home, 'dockerenv'), path.join(home, 'containerenv')],
    };

    const withEnv =
      (env: Record<string, string> = {}) =>
      <A, E, R>(effect: Effect.Effect<A, E, R>) =>
        effect.pipe(
          Effect.provideService(NodeOs, defaultNodeOs({ homedir: home })),
          Effect.provideService(ConfigProvider.ConfigProvider, ConfigProvider.fromEnv({ env }))
        );

    return { fs, path, home, installDir, installation, tagPath, withEnv };
  });

const working = { tag: tagOf(1), script: '#!/bin/sh\necho 0.9.1\n' };
const broken = (patch: number) => ({ tag: tagOf(patch), script: '#!/bin/sh\nexit 1\n' });
const chosen = (patch: number) => CandidateChoice.Chosen({ version: `0.9.${patch}` });
const soaking = CandidateChoice.None({ reason: 'soaking' });

/** Run the real worker with a shell script standing in for the downloaded CLI. */
const runWorker = Effect.fnUntraced(function* (
  {
    fs,
    path,
    home,
    installation,
    tagPath,
    withEnv,
  }: Effect.Success<ReturnType<typeof setUpInstall>>,
  {
    release = working,
    duringDownload = Effect.void,
    candidate = chosen(1),
    timeout,
  }: {
    release?: typeof working;
    duringDownload?: Effect.Effect<void, unknown>;
    candidate?: CandidateChoice;
    timeout?: Duration.Input;
  } = {}
) {
  const requested: Array<string | undefined> = [];
  const skipThroughSeen: Array<Option.Option<string>> = [];
  const failedSeen: Array<ReadonlyArray<FailedAttempt>> = [];
  const upgradeBinary = UpgradeBinary.of({
    upgrade: options =>
      Effect.gen(function* () {
        const { tag, script } = release;
        const binaryPath = path.join(home, 'candidate');

        yield* Effect.orDie(fs.writeFileString(binaryPath, script));
        yield* Effect.orDie(fs.chmod(binaryPath, 0o755));
        yield* Effect.orDie(duringDownload);
        yield* options?.unattended?.probe({ binaryPath, releaseTag: tag }) ?? Effect.void;
        requested.push(options?.tag);

        // What `UpgradeBinary` checks under the install lock: the installed release and the policy.
        const installed = yield* Effect.orDie(fs.readFileString(tagPath));

        if (installed.localeCompare(tag, undefined, { numeric: true }) >= 0) return undefined;

        if (!(yield* options?.unattended?.stillWanted ?? Effect.succeed(true))) return undefined;

        yield* Effect.orDie(fs.writeFileString(tagPath, tag));

        return tag;
      }),
    autoUpdateCandidate: input =>
      Effect.sync(() => {
        skipThroughSeen.push(input.skipThrough);
        failedSeen.push(input.failed);
        return candidate;
      }),
  });

  return yield* runAutoUpdate(installation, timeout).pipe(
    Effect.as({ requested, skipThroughSeen, failedSeen }),
    Effect.provideService(UpgradeBinary, upgradeBinary),
    Effect.provide(TerminalUILive),
    withEnv()
  );
});

describe('decideAutoUpdate', () => {
  const VETOES: ReadonlyArray<Partial<AutoUpdateFacts>> = [
    { releaseBuild: false },
    { noAutoUpdate: true },
    { noAutoUpdate: undefined, ci: true },
    { noAutoUpdate: undefined, container: true },
    { insideRunScript: true },
    { projectEnvFile: true },
    { releaseRequestedByEnv: true },
    { policy: 'pinned' },
    { policy: 'off' },
    { policy: 'absent', defaultDirectory: false },
    { writable: false },
  ];

  it.prop('one veto is enough, whatever else is true', { facts: AutoUpdateFacts }, ({ facts }) => {
    expect(VETOES.filter(veto => decideAutoUpdate({ ...facts, ...veto }) === 'update')).toEqual([]);
  });

  it.prop('updates when nothing vetoes it', { facts: AutoUpdateFacts }, ({ facts }) => {
    const vetoed = VETOES.some(veto => Bun.deepEquals({ ...facts, ...veto }, facts));

    expect(decideAutoUpdate(facts) === 'update').toBe(!vetoed);
  });
});

layer(BunServices.layer)('autoUpdateDecision', it => {
  const ENVIRONMENTS: ReadonlyArray<{ env: Record<string, string>; decision: Decision }> = [
    { env: {}, decision: 'update' },
    { env: { COMPOSIO_NO_AUTO_UPDATE: '1' }, decision: 'disabled' },
    { env: { CI: 'true' }, decision: 'ci' },
    { env: { CI: 'true', COMPOSIO_NO_AUTO_UPDATE: '0' }, decision: 'update' },
    { env: { COMPOSIO_NO_AUTO_UPDATE: 'maybe' }, decision: 'disabled' },
    { env: { KUBERNETES_SERVICE_HOST: '10.96.0.1' }, decision: 'container' },
    { env: { container: 'podman' }, decision: 'container' },
    { env: { container: 'oci', COMPOSIO_NO_AUTO_UPDATE: '0' }, decision: 'update' },
    { env: { COMPOSIO_CLI_INVOCATION_ORIGIN: 'run' }, decision: 'inside-run-script' },
    { env: { COMPOSIO_GITHUB_TAG: tagOf(0) }, decision: 'pinned' },
  ];

  it.effect.each(ENVIRONMENTS)('is $decision with $env', ({ env, decision }) =>
    Effect.gen(function* () {
      const { installation, withEnv } = yield* setUpInstall();

      expect(yield* autoUpdateDecision(installation).pipe(withEnv(env))).toBe(decision);
    })
  );

  it.effect.each([
    { location: 'default', file: '.composio/update-policy.txt', text: 'auto', decision: 'update' },
    { location: 'default', file: '.composio/update-policy.txt', text: '??', decision: 'pinned' },
    { location: 'custom', file: 'elsewhere/update-policy.txt', text: 'auto', decision: 'update' },
    { location: 'custom', file: 'unrelated', text: '', decision: 'not-from-installer' },
    { location: 'default', file: '.env', text: 'A=1', decision: 'project-env-file' },
    { location: 'default', file: '.env.production.local', text: '', decision: 'project-env-file' },
    { location: 'default', file: '.env.example', text: 'A=1', decision: 'update' },
  ] as const)(
    'is $decision for a $location install with $file "$text"',
    ({ location, file, text, decision }) =>
      Effect.gen(function* () {
        const { fs, path, home, installation, withEnv } = yield* setUpInstall(location);

        yield* fs.writeFileString(path.join(home, file), `${text}\n`);
        expect(yield* autoUpdateDecision(installation).pipe(withEnv())).toBe(decision);
      })
  );

  it.effect.each([0, 1])('is container when container marker file %d exists', marker =>
    Effect.gen(function* () {
      const { fs, installation, withEnv } = yield* setUpInstall();

      yield* fs.writeFileString(installation.containerMarkers[marker] ?? '', '');
      expect(yield* autoUpdateDecision(installation).pipe(withEnv())).toBe('container');
    })
  );

  it.effect('is read-only for an install the user cannot write to', () =>
    Effect.gen(function* () {
      const { fs, installDir, installation, withEnv } = yield* setUpInstall();

      yield* fs.chmod(installDir, 0o555);
      const decision = yield* autoUpdateDecision(installation).pipe(withEnv());

      yield* fs.chmod(installDir, 0o755);
      expect(decision).toBe('read-only');
    })
  );
});

layer(BunServices.layer)('switchAutoUpdate', it => {
  const noWait = () => Effect.void;

  it.effect.each<{
    setting: 'on' | 'off';
    env: Record<string, string>;
    policy: string;
    decision: Decision;
  }>([
    { setting: 'on', env: {}, policy: 'auto', decision: 'update' },
    { setting: 'on', env: { CI: 'true' }, policy: 'auto', decision: 'ci' },
    { setting: 'off', env: {}, policy: 'off', decision: 'off' },
  ])(
    '--auto $setting with $env writes $policy, and the updater then decides $decision',
    ({ setting, env, policy, decision }) =>
      Effect.gen(function* () {
        const { fs, path, installDir, installation, withEnv } = yield* setUpInstall();

        expect(
          yield* switchAutoUpdate(installation, setting === 'on', noWait).pipe(withEnv(env))
        ).toEqual({ decision, liftedPin: false });
        expect(yield* fs.readFileString(path.join(installDir, UPDATE_POLICY_FILENAME))).toBe(
          `${policy}\n`
        );
      })
  );

  it.effect.each([
    { setting: 'on', liftedPin: true },
    { setting: 'off', liftedPin: false },
  ] as const)(
    '--auto $setting over a pin says it lifted the pin: $liftedPin',
    ({ setting, liftedPin }) =>
      Effect.gen(function* () {
        const { installDir, installation, withEnv } = yield* setUpInstall();

        yield* writeUpdatePolicy(installDir, 'pinned');
        const switched = yield* switchAutoUpdate(installation, setting === 'on', noWait).pipe(
          withEnv()
        );

        expect(switched.liftedPin).toBe(liftedPin);
      })
  );

  it.effect('--auto on refuses a copy the installers did not make, naming its directory', () =>
    Effect.gen(function* () {
      const { fs, path, installDir, installation, withEnv } = yield* setUpInstall('custom');
      const error = yield* switchAutoUpdate(installation, true, noWait).pipe(
        withEnv(),
        Effect.flip
      );

      expect(error.message).toContain(
        `${yield* fs.realPath(installDir)} was not installed by the Composio installer`
      );
      expect(yield* fs.exists(path.join(installDir, UPDATE_POLICY_FILENAME))).toBe(false);
    })
  );

  it.effect.each([true, false])('reports a read-only install when enabling updates: %s', on =>
    Effect.gen(function* () {
      const { fs, installDir, installation, withEnv } = yield* setUpInstall();

      yield* fs.chmod(installDir, 0o555);
      const error = yield* switchAutoUpdate(installation, on, noWait).pipe(
        withEnv(),
        Effect.flip,
        Effect.ensuring(fs.chmod(installDir, 0o755).pipe(Effect.orDie))
      );
      const dir = yield* fs.realPath(installDir);

      expect(error).toBeInstanceOf(AutoUpdateSwitchError);
      expect(error.message).toBe(
        on
          ? `You can't write to ${dir}, so the CLI can't update itself there.`
          : `Could not record the update policy: Couldn't lock ${dir} for the update.`
      );
    })
  );
});

describe('backgroundUpdateWork', () => {
  it.effect.each([
    { path: ['execute'], updates: 1, skillRefreshes: 1 },
    { path: ['run'], updates: 0, skillRefreshes: 1 },
    { path: ['link'], updates: 1, skillRefreshes: 0 },
  ])('starts $updates updater after refreshing for $path', ({ path, updates, skillRefreshes }) =>
    Effect.gen(function* () {
      const started = { refreshes: 0, updates: 0, skillRefreshes: 0 };

      const count = (step: keyof typeof started) =>
        Effect.sync(() => {
          started[step] += 1;
        });

      yield* backgroundUpdateWork(
        { ...ROOT_IDENTITY, path },
        {
          refreshReleaseCache: count('refreshes'),
          updateFromReleaseCache: count('updates'),
          refreshSkills: count('skillRefreshes'),
        }
      );
      expect(started).toEqual({ refreshes: 1, updates, skillRefreshes });
    })
  );
});

describe('runAutoUpdate', () => {
  it.live.each([
    { candidate: 'another version', script: '#!/bin/sh\necho 0.9.0\n' },
    { candidate: 'the right version but fails', script: '#!/bin/sh\necho 0.9.1\nexit 1\n' },
    { candidate: 'nothing because it cannot start', script: '#!/nonexistent/loader\n' },
  ])('refuses an executable that reports $candidate', ({ script }) =>
    Effect.gen(function* () {
      const install = yield* setUpInstall();

      yield* runWorker(install, { release: { ...working, script } });
      expect(yield* install.fs.readFileString(install.tagPath)).toBe(tagOf(0));
    }).pipe(Effect.provide(BunServices.layer))
  );

  it.live.each([
    { choice: chosen(1), requested: [tagOf(1)] },
    { choice: soaking, requested: [] },
  ])(
    'asks to install exactly $requested when the walk returns $choice._tag',
    ({ choice, requested }) =>
      Effect.gen(function* () {
        const install = yield* setUpInstall();

        expect((yield* runWorker(install, { candidate: choice })).requested).toEqual(requested);
      }).pipe(Effect.provide(BunServices.layer))
  );

  it.live.each([
    { file: '0.9.3', skipThrough: Option.some('0.9.3') },
    { file: undefined, skipThrough: Option.none() },
    { file: 'garbage', skipThrough: Option.none() },
  ])('walks the index with the skip threshold $file', ({ file, skipThrough }) =>
    Effect.gen(function* () {
      const install = yield* setUpInstall();

      if (file !== undefined) {
        yield* install.fs.writeFileString(
          install.path.join(install.installDir, UPDATE_SKIP_FILENAME),
          `${file}\n`
        );
      }

      expect((yield* runWorker(install)).skipThroughSeen).toEqual([skipThrough]);
    }).pipe(Effect.provide(BunServices.layer))
  );

  const outcome = {
    from: '0.9.0',
    to: '0.9.1',
    at: expect.any(String),
    shown: false,
  };

  it.live.each([false, true])(
    'records a success for the next command (wait for another writer: %s)',
    wait =>
      Effect.gen(function* () {
        const install = yield* setUpInstall();
        const { lockDir, hold } = otherWriter(install.installDir);
        const holdBriefly = Effect.gen(function* () {
          yield* hold;
          yield* Effect.forkDetach(
            Effect.andThen(
              Effect.sleep('1 second'),
              install.fs.remove(lockDir, { recursive: true })
            )
          );
        });

        yield* runWorker(install, { duringDownload: wait ? holdBriefly : Effect.void });
        expect(yield* readOutcome(install.installDir)).toEqual(
          Option.some({ ...outcome, result: 'success' })
        );
      }).pipe(Effect.provide(BunServices.layer))
  );

  it.live('records a failure, and backs off from that release on the next attempt', () =>
    Effect.gen(function* () {
      const install = yield* setUpInstall();
      const attempt = runWorker(install, { release: broken(1) });

      yield* attempt;
      const recorded = yield* readOutcome(install.installDir);
      const next = yield* attempt;

      expect(recorded).toEqual(
        Option.some({
          ...outcome,
          result: 'failure',
          reason: 'The @composio/cli@0.9.1 executable exited with 1 and reports version ""',
        })
      );
      expect(next.failedSeen).toEqual([[{ version: '0.9.1', at: expect.any(Date) }]]);
    }).pipe(Effect.provide(BunServices.layer))
  );

  it.effect.each([
    { after: '1 hour', backedOff: true },
    { after: '25 hours', backedOff: false },
  ] as const)(
    'after an older release installs $after past a newer one failing, backs off from it: $backedOff',
    ({ after, backedOff }) =>
      Effect.gen(function* () {
        const install = yield* setUpInstall();

        yield* runWorker(install, { release: broken(2), candidate: chosen(2) });
        yield* TestClock.adjust(after);
        yield* runWorker(install);
        const next = yield* runWorker(install, { candidate: soaking });

        expect(yield* install.fs.readFileString(install.tagPath)).toBe(tagOf(1));
        expect(next.failedSeen).toEqual([backedOff ? [{ version: '0.9.2', at: new Date(0) }] : []]);
      }).pipe(Effect.provide(BunServices.layer))
  );

  it.effect('a second failure keeps backing off the first, still under a day old', () =>
    Effect.gen(function* () {
      const install = yield* setUpInstall();

      yield* runWorker(install, { release: broken(2), candidate: chosen(2) });
      yield* TestClock.adjust('6 hours');
      yield* runWorker(install, { release: broken(1) });
      const next = yield* runWorker(install, { candidate: soaking });

      expect(next.failedSeen).toEqual([
        [
          { version: '0.9.1', at: new Date(6 * 3_600_000) },
          { version: '0.9.2', at: new Date(0) },
        ],
      ]);
    }).pipe(Effect.provide(BunServices.layer))
  );

  it.live.each([
    { installed: false, recorded: { result: 'failure', reason: 'The update timed out' } },
    { installed: true, recorded: { result: 'success' } },
  ] as const)(
    'records $recorded.result for an update that outlives its time limit, installed: $installed',
    ({ installed, recorded }) =>
      Effect.gen(function* () {
        const install = yield* setUpInstall();
        // A swap the time limit interrupted may have put the new executable in place all the same.
        const installNewExecutable = installed
          ? Effect.andThen(
              install.fs.writeFileString(install.installation.execPath, '#!/bin/sh\necho 0.9.1\n'),
              install.fs.chmod(install.installation.execPath, 0o755)
            )
          : Effect.void;

        yield* runWorker(install, {
          duringDownload: Effect.andThen(installNewExecutable, Effect.never),
          timeout: '200 millis',
        });

        expect(yield* readOutcome(install.installDir)).toEqual(
          Option.some({ ...outcome, ...recorded })
        );
      }).pipe(Effect.provide(BunServices.layer))
  );

  it.live('records nothing when another writer had the install', () =>
    Effect.gen(function* () {
      const install = yield* setUpInstall();
      const upgradeBinary = UpgradeBinary.of({
        upgrade: () =>
          Effect.fail(
            new InstallLockHeld({
              installDir: install.installDir,
              holder: 'someone',
              message: 'held',
            })
          ),
        autoUpdateCandidate: () => Effect.succeed(chosen(1)),
      });

      yield* runAutoUpdate(install.installation).pipe(
        Effect.provideService(UpgradeBinary, upgradeBinary),
        Effect.provide(TerminalUILive),
        install.withEnv()
      );

      expect(yield* readOutcome(install.installDir)).toEqual(Option.none());
    }).pipe(Effect.provide(BunServices.layer))
  );

  it.live.each([
    { change: 'rolled back', file: UPDATE_SKIP_FILENAME, value: '0.9.1', expected: tagOf(0) },
    { change: 'pinned', file: UPDATE_POLICY_FILENAME, value: 'pinned', expected: tagOf(0) },
    { change: 'reinstalled', file: 'release-tag.txt', value: tagOf(5), expected: tagOf(5) },
  ])('keeps the version the user $change during the download', ({ file, value, expected }) =>
    Effect.gen(function* () {
      const install = yield* setUpInstall();
      const duringDownload = install.fs.writeFileString(
        install.path.join(install.installDir, file),
        `${value}\n`
      );

      yield* runWorker(install, { duringDownload });
      expect((yield* install.fs.readFileString(install.tagPath)).trim()).toBe(expected);
      expect(yield* readOutcome(install.installDir)).toEqual(Option.none());
    }).pipe(Effect.provide(BunServices.layer))
  );
});

describe('automatic updates over time', () => {
  const Step = Schema.Literals([
    'run a command',
    'publish a working release',
    'publish a broken release',
    'pin',
    'resume',
    'turn off',
    'turn on',
    'wait 3 hours',
  ]);

  it.effect.prop(
    'installs exactly the releases the user is owed, once per interval',
    { steps: Schema.Array(Step) },
    ({ steps }) =>
      Effect.gen(function* () {
        const install = yield* setUpInstall();
        // What should happen, tracked without looking at the files the updater uses.
        const model = { installed: 0, latest: 0, broken: false, pinned: false, off: false };

        let attemptedInterval = -1;
        let attempts = 0;
        let expectedAttempts = 0;

        const services = yield* Effect.context<
          ChildProcessSpawner.ChildProcessSpawner | FileSystem.FileSystem | Path.Path
        >();
        const worker = Effect.gen(function* () {
          const release = model.broken
            ? broken(model.latest)
            : {
                tag: tagOf(model.latest),
                script: `#!/bin/sh\necho 0.9.${model.latest}\n`,
              };

          yield* runWorker(install, {
            release,
            candidate: chosen(model.latest),
            duringDownload: Effect.sync(() => {
              attempts += 1;
            }),
          });
        }).pipe(Effect.provideContext(services));
        const runCommand = Effect.gen(function* () {
          // `BackgroundUpdateCheck` queues an update only when a newer release is cached.
          if (model.latest === model.installed) return;

          yield* queueAutoUpdate(install.installation, worker).pipe(
            install.withEnv(model.off ? { COMPOSIO_NO_AUTO_UPDATE: '1' } : {})
          );

          const interval = Math.floor((yield* Clock.currentTimeMillis) / (6 * 3_600_000));

          if (model.off || model.pinned || interval === attemptedInterval) return;

          attemptedInterval = interval;
          expectedAttempts += 1;

          if (!model.broken) model.installed = model.latest;
        });

        const publish = (broken: boolean) =>
          Effect.sync(() => {
            model.latest += 1;
            model.broken = broken;
          });

        const setPinned = (pinned: boolean) =>
          Effect.andThen(
            writeUpdatePolicy(install.installDir, pinned ? 'pinned' : 'auto'),
            Effect.sync(() => {
              model.pinned = pinned;
            })
          );

        const setOff = (off: boolean) =>
          Effect.sync(() => {
            model.off = off;
          });

        const actions = {
          'run a command': runCommand,
          'publish a working release': publish(false),
          'publish a broken release': publish(true),
          pin: setPinned(true),
          resume: setPinned(false),
          'turn off': setOff(true),
          'turn on': setOff(false),
          'wait 3 hours': TestClock.adjust('3 hours'),
        };

        yield* Effect.forEach(
          steps,
          step =>
            Effect.gen(function* () {
              yield* actions[step];
              expect(yield* install.fs.readFileString(install.tagPath)).toBe(
                tagOf(model.installed)
              );
              expect(attempts).toBe(expectedAttempts);
            }),
          { discard: true }
        );
      }).pipe(Effect.scoped, Effect.provide(BunServices.layer)),
    { timeout: 60_000 }
  );

  it.live('starts one updater for concurrent commands', () =>
    Effect.gen(function* () {
      const { installation, withEnv } = yield* setUpInstall();

      let launches = 0;

      const queue = queueAutoUpdate(
        installation,
        Effect.sync(() => {
          launches += 1;
        })
      );

      yield* Effect.all([queue, queue, queue], { concurrency: 'unbounded' }).pipe(withEnv());
      expect(launches).toBe(1);
    }).pipe(Effect.provide(BunServices.layer))
  );
});
