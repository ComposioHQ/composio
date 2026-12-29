import * as BunServices from '@effect/platform-bun/BunServices';
import { describe, expect, it } from '@voila.dev/effect-bun-test';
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
import {
  INSTALL_LOCK_NAME,
  installLockOwnerFile,
  InstallLockHeld,
} from 'src/services/install-lock';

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

/** The real worker over an upgrade whose "download" is a shell script standing in for the CLI. */
const makeWorker = Effect.fnUntraced(function* (
  { fs, path, home, installation, tagPath }: Effect.Success<ReturnType<typeof setUpInstall>>,
  release: () => { readonly tag: string; readonly script: string },
  duringDownload: Effect.Effect<void, unknown> = Effect.void,
  // The signed index walk, which `auto-update-candidate.test.ts` covers.
  candidate: CandidateChoice = CandidateChoice.Chosen({ version: 'latest' }),
  timeout?: Duration.Input
) {
  const services = yield* Effect.context<
    ChildProcessSpawner.ChildProcessSpawner | FileSystem.FileSystem | Path.Path
  >();
  const upgradeBinary = UpgradeBinary.of({
    upgrade: options =>
      Effect.gen(function* () {
        const { tag, script } = release();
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
  const requested: Array<string | undefined> = [];
  const skipThroughSeen: Array<Option.Option<string>> = [];
  const failedSeen: Array<ReadonlyArray<FailedAttempt>> = [];

  return runAutoUpdate(installation, timeout).pipe(
    Effect.as({ requested, skipThroughSeen, failedSeen }),
    Effect.provideService(UpgradeBinary, upgradeBinary),
    Effect.provide(TerminalUILive),
    Effect.provideService(NodeOs, defaultNodeOs({ homedir: home })),
    Effect.provideContext(services)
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

describe('autoUpdateDecision', () => {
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
    }).pipe(Effect.provide(BunServices.layer))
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
      }).pipe(Effect.provide(BunServices.layer))
  );

  it.effect.each([0, 1])('is container when container marker file %d exists', marker =>
    Effect.gen(function* () {
      const { fs, installation, withEnv } = yield* setUpInstall();

      yield* fs.writeFileString(installation.containerMarkers[marker] ?? '', '');
      expect(yield* autoUpdateDecision(installation).pipe(withEnv())).toBe('container');
    }).pipe(Effect.provide(BunServices.layer))
  );

  it.effect('is read-only for an install the user cannot write to', () =>
    Effect.gen(function* () {
      const { fs, installDir, installation, withEnv } = yield* setUpInstall();

      yield* fs.chmod(installDir, 0o555);
      const decision = yield* autoUpdateDecision(installation).pipe(withEnv());

      yield* fs.chmod(installDir, 0o755);
      expect(decision).toBe('read-only');
    }).pipe(Effect.provide(BunServices.layer))
  );
});

describe('switchAutoUpdate', () => {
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
      }).pipe(Effect.provide(BunServices.layer))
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
      }).pipe(Effect.provide(BunServices.layer))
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
    }).pipe(Effect.provide(BunServices.layer))
  );

  it.effect('--auto on refuses a directory the user cannot write to, naming it', () =>
    Effect.gen(function* () {
      const { fs, installDir, installation, withEnv } = yield* setUpInstall();

      yield* fs.chmod(installDir, 0o555);
      const error = yield* switchAutoUpdate(installation, true, noWait).pipe(
        withEnv(),
        Effect.flip
      );

      yield* fs.chmod(installDir, 0o755);
      expect(error.message).toBe(
        `You can't write to ${yield* fs.realPath(installDir)}, so the CLI can't update itself there.`
      );
    }).pipe(Effect.provide(BunServices.layer))
  );

  it.effect('--auto off reports an install it cannot lock as a plain failure', () =>
    Effect.gen(function* () {
      const { fs, installDir, installation, withEnv } = yield* setUpInstall();

      yield* fs.chmod(installDir, 0o555);
      const error = yield* switchAutoUpdate(installation, false, noWait).pipe(
        withEnv(),
        Effect.flip
      );

      yield* fs.chmod(installDir, 0o755);
      expect(error).toBeInstanceOf(AutoUpdateSwitchError);
      expect(error.message).toBe(
        `Could not record the update policy: Couldn't lock ${yield* fs.realPath(installDir)} for the update.`
      );
    }).pipe(Effect.provide(BunServices.layer))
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
  const working = { tag: tagOf(1), script: '#!/bin/sh\necho 0.9.1\n' };

  it.live.each([
    { candidate: 'another version', script: '#!/bin/sh\necho 0.9.0\n' },
    { candidate: 'the right version but fails', script: '#!/bin/sh\necho 0.9.1\nexit 1\n' },
    { candidate: 'nothing because it cannot start', script: '#!/nonexistent/loader\n' },
  ])('refuses an executable that reports $candidate', ({ script }) =>
    Effect.gen(function* () {
      const install = yield* setUpInstall();
      const worker = yield* makeWorker(install, () => ({ tag: tagOf(1), script }));

      yield* worker.pipe(install.withEnv());
      expect(yield* install.fs.readFileString(install.tagPath)).toBe(tagOf(0));
    }).pipe(Effect.provide(BunServices.layer))
  );

  it.live.each([
    { choice: CandidateChoice.Chosen({ version: '0.9.1' }), requested: [tagOf(1)] },
    { choice: CandidateChoice.None({ reason: 'soaking' }), requested: [] },
  ])(
    'asks to install exactly $requested when the walk returns $choice._tag',
    ({ choice, requested }) =>
      Effect.gen(function* () {
        const install = yield* setUpInstall();
        const worker = yield* makeWorker(install, () => working, Effect.void, choice);

        expect((yield* worker.pipe(install.withEnv())).requested).toEqual(requested);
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

      const worker = yield* makeWorker(install, () => working);

      expect((yield* worker.pipe(install.withEnv())).skipThroughSeen).toEqual([skipThrough]);
    }).pipe(Effect.provide(BunServices.layer))
  );

  it.live('records a success for the next command to show', () =>
    Effect.gen(function* () {
      const install = yield* setUpInstall();
      const worker = yield* makeWorker(
        install,
        () => working,
        Effect.void,
        CandidateChoice.Chosen({ version: '0.9.1' })
      );

      yield* worker.pipe(install.withEnv());

      expect(yield* readOutcome(install.installDir)).toEqual(
        Option.some({
          from: '0.9.0',
          to: '0.9.1',
          at: expect.any(String),
          result: 'success',
          shown: false,
        })
      );
    }).pipe(Effect.provide(BunServices.layer))
  );

  it.live('records a failure, and backs off from that release on the next attempt', () =>
    Effect.gen(function* () {
      const install = yield* setUpInstall();
      const broken = { tag: tagOf(1), script: '#!/bin/sh\nexit 1\n' };
      const chosen = CandidateChoice.Chosen({ version: '0.9.1' });

      yield* (yield* makeWorker(install, () => broken, Effect.void, chosen)).pipe(
        install.withEnv()
      );
      const outcome = yield* readOutcome(install.installDir);
      const next = yield* (yield* makeWorker(install, () => broken, Effect.void, chosen)).pipe(
        install.withEnv()
      );

      expect(outcome).toEqual(
        Option.some({
          from: '0.9.0',
          to: '0.9.1',
          at: expect.any(String),
          result: 'failure',
          reason: 'The @composio/cli@0.9.1 executable exited with 1 and reports version ""',
          shown: false,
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

        const run = (
          release: { readonly tag: string; readonly script: string },
          choice: CandidateChoice
        ) =>
          Effect.flatten(makeWorker(install, () => release, Effect.void, choice)).pipe(
            install.withEnv()
          );

        yield* run(
          { tag: tagOf(2), script: '#!/bin/sh\nexit 1\n' },
          CandidateChoice.Chosen({ version: '0.9.2' })
        );
        yield* TestClock.adjust(after);
        yield* run(working, CandidateChoice.Chosen({ version: '0.9.1' }));
        const next = yield* run(working, CandidateChoice.None({ reason: 'soaking' }));

        expect(yield* install.fs.readFileString(install.tagPath)).toBe(tagOf(1));
        expect(next.failedSeen).toEqual([backedOff ? [{ version: '0.9.2', at: new Date(0) }] : []]);
      }).pipe(Effect.provide(BunServices.layer))
  );

  it.effect('a second failure keeps backing off the first, still under a day old', () =>
    Effect.gen(function* () {
      const install = yield* setUpInstall();

      const broken = (patch: number) => ({ tag: tagOf(patch), script: '#!/bin/sh\nexit 1\n' });

      const run = (
        release: { readonly tag: string; readonly script: string },
        choice: CandidateChoice
      ) =>
        Effect.flatten(makeWorker(install, () => release, Effect.void, choice)).pipe(
          install.withEnv()
        );

      yield* run(broken(2), CandidateChoice.Chosen({ version: '0.9.2' }));
      yield* TestClock.adjust('6 hours');
      yield* run(broken(1), CandidateChoice.Chosen({ version: '0.9.1' }));
      const next = yield* run(working, CandidateChoice.None({ reason: 'soaking' }));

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
        const worker = yield* makeWorker(
          install,
          () => working,
          Effect.andThen(installNewExecutable, Effect.never),
          CandidateChoice.Chosen({ version: '0.9.1' }),
          '200 millis'
        );

        yield* worker.pipe(install.withEnv());

        expect(yield* readOutcome(install.installDir)).toEqual(
          Option.some({
            from: '0.9.0',
            to: '0.9.1',
            at: expect.any(String),
            ...recorded,
            shown: false,
          })
        );
      }).pipe(Effect.provide(BunServices.layer))
  );

  it.live('waits for another writer to record the outcome', () =>
    Effect.gen(function* () {
      const install = yield* setUpInstall();
      const lock = install.path.join(install.installDir, INSTALL_LOCK_NAME);
      // Another writer takes the lock during the download and keeps it for a second.
      const holdLockBriefly = Effect.gen(function* () {
        yield* install.fs.makeDirectory(lock);
        yield* install.fs.writeFileString(
          install.path.join(lock, installLockOwnerFile('theirs')),
          'token theirs\npid 4242\nhost elsewhere\n'
        );
        yield* Effect.forkDetach(
          Effect.andThen(
            Effect.sleep('1 second'),
            install.fs.remove(lock, { recursive: true, force: true })
          )
        );
      });
      const worker = yield* makeWorker(
        install,
        () => working,
        holdLockBriefly,
        CandidateChoice.Chosen({ version: '0.9.1' })
      );

      yield* worker.pipe(install.withEnv());

      expect(yield* readOutcome(install.installDir)).toEqual(
        Option.some({
          from: '0.9.0',
          to: '0.9.1',
          at: expect.any(String),
          result: 'success',
          shown: false,
        })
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
        autoUpdateCandidate: () => Effect.succeed(CandidateChoice.Chosen({ version: '0.9.1' })),
      });

      yield* runAutoUpdate(install.installation).pipe(
        Effect.provideService(UpgradeBinary, upgradeBinary),
        Effect.provide(TerminalUILive),
        Effect.provideService(NodeOs, defaultNodeOs({ homedir: install.home })),
        install.withEnv()
      );

      expect(yield* readOutcome(install.installDir)).toEqual(Option.none());
    }).pipe(Effect.provide(BunServices.layer))
  );

  it.live('keeps the version the user went back from during the download', () =>
    Effect.gen(function* () {
      const install = yield* setUpInstall();
      // `composio upgrade 0.9.0` from 0.9.1 skips 0.9.1, while the worker downloads it.
      const goBack = install.fs.writeFileString(
        install.path.join(install.installDir, UPDATE_SKIP_FILENAME),
        '0.9.1\n'
      );

      yield* (yield* makeWorker(
        install,
        () => working,
        goBack,
        CandidateChoice.Chosen({ version: '0.9.1' })
      )).pipe(install.withEnv());

      expect(yield* install.fs.readFileString(install.tagPath)).toBe(tagOf(0));
      expect(yield* readOutcome(install.installDir)).toEqual(Option.none());
    }).pipe(Effect.provide(BunServices.layer))
  );

  it.live('keeps what the user pinned or installed during the download', () =>
    Effect.gen(function* () {
      const services = yield* Effect.context<FileSystem.FileSystem | Path.Path>();
      const pinned = yield* setUpInstall();
      const reinstalled = yield* setUpInstall();
      const pin = writeUpdatePolicy(pinned.installDir, 'pinned').pipe(
        Effect.provideContext(services)
      );
      const reinstall = reinstalled.fs.writeFileString(reinstalled.tagPath, tagOf(5));

      yield* (yield* makeWorker(pinned, () => working, pin)).pipe(pinned.withEnv());
      yield* (yield* makeWorker(reinstalled, () => working, reinstall)).pipe(reinstalled.withEnv());

      expect(yield* pinned.fs.readFileString(pinned.tagPath)).toBe(tagOf(0));
      expect(yield* reinstalled.fs.readFileString(reinstalled.tagPath)).toBe(tagOf(5));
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

        const worker = yield* makeWorker(install, () => {
          attempts += 1;

          return {
            tag: tagOf(model.latest),
            script: model.broken ? '#!/bin/sh\nexit 1\n' : `#!/bin/sh\necho 0.9.${model.latest}\n`,
          };
        });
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
