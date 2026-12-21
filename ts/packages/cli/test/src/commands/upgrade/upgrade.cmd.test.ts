import * as installSkillModule from 'src/effects/install-skill';
import { afterEach, mock, vi } from 'bun:test';
import { describe, expect, layer } from '@voila.dev/effect-bun-test';
import { Cause, Effect, Exit, FileSystem, Path } from 'effect';
import { UPDATE_POLICY_FILENAME } from 'src/services/auto-update';
import { stubValue } from 'test/__utils__/test-state';
import { APP_VERSION } from 'src/constants';
import { installSkillSafe } from 'src/effects/install-skill';
import { UpgradeBinary, UpgradeBinaryError } from 'src/services/upgrade-binary';
import { cli, cliExit, MockConsole, TestLive } from 'test/__utils__';

await mock.module('src/effects/install-skill', () => ({
  ...installSkillModule,
  installSkillSafe: vi.fn(() => Effect.void),
}));

type UpgradeOptions = Parameters<UpgradeBinary['Service']['upgrade']>[0];

/** An upgrader that records its options and answers with `result`. */
const recordingUpgrader = (result: Effect.Effect<string | undefined, UpgradeBinaryError>) => {
  const calls: Array<UpgradeOptions> = [];
  const service = UpgradeBinary.of({
    upgrade: options => {
      calls.push(options);
      return result;
    },
    autoUpdateCandidate: () => Effect.die('composio upgrade never chooses an automatic update'),
  });

  return { calls, service };
};

describe('CLI: composio upgrade', () => {
  afterEach(() => vi.clearAllMocks());

  layer(TestLive())(it => {
    it.effect.each([
      { args: [], prerelease: false, tag: undefined },
      { args: ['--beta'], prerelease: true, tag: undefined },
      { args: ['-b'], prerelease: true, tag: undefined },
      { args: ['0.13.1'], prerelease: false, tag: '@composio/cli@0.13.1' },
      { args: ['v0.13.1'], prerelease: false, tag: '@composio/cli@0.13.1' },
      { args: ['0.13.1-beta.42'], prerelease: false, tag: '@composio/cli@0.13.1-beta.42' },
      { args: ['@composio/cli@0.13.1'], prerelease: false, tag: '@composio/cli@0.13.1' },
      { args: ['--beta', '0.13.1'], prerelease: true, tag: '@composio/cli@0.13.1' },
    ])(
      '[Given] upgrade $args [Then] asks for prerelease=$prerelease and tag $tag',
      ({ args, prerelease, tag }) =>
        Effect.gen(function* () {
          const upgrader = recordingUpgrader(Effect.succeed('@composio/cli@9.9.9'));

          yield* cli(['upgrade', ...args]).pipe(
            Effect.provideService(UpgradeBinary, upgrader.service)
          );

          expect(upgrader.calls).toEqual([{ prerelease, tag, pin: false }]);
          expect(installSkillSafe).toHaveBeenCalledTimes(1);
          expect(installSkillSafe).toHaveBeenCalledWith({
            releaseTag: '@composio/cli@9.9.9',
          });
        })
    );

    it.effect('[Given] a version and --pin [Then] asks to pin that release', () =>
      Effect.gen(function* () {
        const upgrader = recordingUpgrader(Effect.succeed('@composio/cli@0.13.1'));

        yield* cli(['upgrade', '0.13.1', '--pin']).pipe(
          Effect.provideService(UpgradeBinary, upgrader.service)
        );

        expect(upgrader.calls).toEqual([
          { prerelease: false, tag: '@composio/cli@0.13.1', pin: true },
        ]);
      })
    );

    it.effect.each([
      { args: ['--auto', 'on', '0.13.1'], message: '--auto changes the update setting only' },
      { args: ['--auto', 'off', '--beta'], message: '--auto changes the update setting only' },
      { args: ['--auto', 'off', '--pin'], message: '--auto changes the update setting only' },
      { args: ['--pin'], message: '--pin needs a version' },
      { args: ['--pin', '--beta', '0.13.1'], message: '--pin needs an exact version, not --beta' },
    ])('[Given] upgrade $args [Then] exits 1 with a usage error', ({ args, message }) =>
      Effect.gen(function* () {
        const upgrader = recordingUpgrader(Effect.succeed(undefined));
        const { exitCode, exit } = yield* cliExit(['upgrade', ...args]).pipe(
          Effect.provideService(UpgradeBinary, upgrader.service)
        );

        expect(exitCode).toBe(1);
        expect(Exit.isFailure(exit) && Cause.pretty(exit.cause)).toContain(message);
        expect(upgrader.calls).toEqual([]);
      })
    );

    it.effect.each([
      { setting: 'on', written: 'auto\n', warnsSourceBuild: true, saysPinLifted: true },
      { setting: 'off', written: 'off\n', warnsSourceBuild: false, saysPinLifted: false },
    ] as const)(
      '[Given] --auto $setting over a pin [Then] records it next to the executable and upgrades nothing',
      ({ setting, written, warnsSourceBuild, saysPinLifted }) =>
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const path = yield* Path.Path;
          const installDir = yield* fs.makeTempDirectoryScoped({ prefix: 'composio-auto-switch-' });
          const upgrader = recordingUpgrader(Effect.succeed(undefined));

          yield* fs.writeFileString(path.join(installDir, UPDATE_POLICY_FILENAME), 'pinned\n');
          const linesBefore = (yield* MockConsole.getLines()).length;

          stubValue(process, 'execPath', path.join(installDir, 'composio'));
          yield* cli(['upgrade', '--auto', setting]).pipe(
            Effect.provideService(UpgradeBinary, upgrader.service)
          );

          expect(yield* fs.readFileString(path.join(installDir, UPDATE_POLICY_FILENAME))).toBe(
            written
          );
          expect(upgrader.calls).toEqual([]);
          expect(installSkillSafe).not.toHaveBeenCalled();
          const lines = (yield* MockConsole.getLines({ stripAnsi: true })).slice(linesBefore);

          expect(
            lines.some(line =>
              line.includes("They won't run here while this build of the CLI never updates itself.")
            )
          ).toBe(warnsSourceBuild);
          expect(lines.some(line => line.includes('This lifted the pin'))).toBe(saysPinLifted);
        }).pipe(Effect.scoped)
    );

    it.effect('[Given] no upgrade happened and no version [Then] installs the running skill', () =>
      Effect.gen(function* () {
        const upgrader = recordingUpgrader(Effect.succeed(undefined));

        yield* cli(['upgrade']).pipe(Effect.provideService(UpgradeBinary, upgrader.service));

        expect(installSkillSafe).toHaveBeenCalledTimes(1);
        expect(installSkillSafe).toHaveBeenCalledWith({
          releaseTag: `@composio/cli@${APP_VERSION}`,
        });
      })
    );

    it.effect(
      '[Given] no upgrade happened for a version [Then] installs that version’s skill',
      () =>
        Effect.gen(function* () {
          const upgrader = recordingUpgrader(Effect.succeed(undefined));

          yield* cli(['upgrade', '0.13.1']).pipe(
            Effect.provideService(UpgradeBinary, upgrader.service)
          );

          expect(installSkillSafe).toHaveBeenCalledTimes(1);
          expect(installSkillSafe).toHaveBeenCalledWith({
            releaseTag: '@composio/cli@0.13.1',
          });
        })
    );

    it.effect('[Given] the upgrade fails [Then] fails with its error and installs no skill', () =>
      Effect.gen(function* () {
        const upgrader = recordingUpgrader(
          Effect.fail(new UpgradeBinaryError({ message: 'download failed' }))
        );
        const error = yield* cli(['upgrade']).pipe(
          Effect.provideService(UpgradeBinary, upgrader.service),
          Effect.flip
        );

        expect(error).toMatchObject({
          _tag: 'services/UpgradeBinaryError',
          message: 'download failed',
        });
        expect(installSkillSafe).not.toHaveBeenCalled();
      })
    );
  });
});
