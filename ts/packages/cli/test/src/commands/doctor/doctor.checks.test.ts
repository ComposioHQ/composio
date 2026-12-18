import { expect, it } from '@voila.dev/effect-bun-test';
import * as BunServices from '@effect/platform-bun/BunServices';
import { ConfigProvider, Effect, Layer } from 'effect';
import * as FileSystem from 'effect/FileSystem';
import { join } from 'node:path';
import { hookChecks } from 'src/commands/doctor/doctor.checks';
import { updateHookRegistration } from 'src/services/agent-hook-registration';
import { NodeOs } from 'src/services/node-os';
import { NodeProcess } from 'src/services/node-process';

it.effect.each([
  { platform: 'darwin', status: 'fail' },
  { platform: 'win32', status: 'ok' },
] as const)('a hook binary without execute bits on $platform is $status', ({ platform, status }) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const home = yield* fs.makeTempDirectoryScoped();
    const binary = join(home, 'composio');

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

    expect(checks.find(({ id }) => id === 'hooks.claude.binary')?.status).toBe(status);
  }).pipe(Effect.provide(BunServices.layer))
);
