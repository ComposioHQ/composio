import { expect, it } from '@voila.dev/effect-bun-test';
import * as BunServices from '@effect/platform-bun/BunServices';
import { ConfigProvider, Effect, Layer } from 'effect';
import * as FileSystem from 'effect/FileSystem';
import { join } from 'node:path';
import { hookChecks } from 'src/commands/doctor/doctor.checks';
import { updateHookRegistration } from 'src/services/agent-hook-registration';
import { NodeOs } from 'src/services/node-os';
import { NodeProcess } from 'src/services/node-process';

/** The binary check for Claude Code hooks that run `dir/composio`, a file without execute bits. */
const binaryCheck = (platform: NodeJS.Platform, dir = 'bin') =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const home = yield* fs.makeTempDirectoryScoped();
    const binary = join(home, dir, 'composio');

    yield* fs.makeDirectory(join(home, dir));
    yield* fs.writeFileString(binary, '');

    const checks = yield* updateHookRegistration('claude', 'install').pipe(
      Effect.andThen(hookChecks('claude')),
      Effect.provide(
        Layer.mergeAll(
          Layer.succeed(NodeOs, NodeOs.of({ homedir: home, tmpdir: home, platform, arch: 'x64' })),
          Layer.succeed(
            NodeProcess,
            NodeProcess.of({ cwd: home, execPath: binary, platform, arch: 'x64' })
          )
        )
      ),
      Effect.provideService(ConfigProvider.ConfigProvider, ConfigProvider.fromEnvRecord({}))
    );

    return { home, check: checks.find(({ id }) => id === 'hooks.claude.binary') };
  }).pipe(Effect.provide(BunServices.layer));

it.effect.each([
  { platform: 'darwin', status: 'fail' },
  { platform: 'win32', status: 'ok' },
] as const)('a hook binary without execute bits on $platform is $status', ({ platform, status }) =>
  Effect.gen(function* () {
    const { check } = yield* binaryCheck(platform);

    expect(check?.status).toBe(status);
  })
);

it.effect('a check drops the control and bidi characters a hostile file name carries', () =>
  Effect.gen(function* () {
    const { home, check } = yield* binaryCheck('darwin', 'b\u202ein\u001b[31m\u0007');

    expect(check?.detail).toBe(
      `The hooks run ${join(home, 'bin[31m', 'composio')}, which is not an executable file.`
    );
  })
);
