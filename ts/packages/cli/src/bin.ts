import process from 'node:process';
import { Effect, Layer } from 'effect';
import { FetchHttpClient } from 'effect/http';
import * as BunFileSystem from '@effect/platform-bun/BunFileSystem';
import * as BunPath from '@effect/platform-bun/BunPath';
import * as BunRuntime from '@effect/platform-bun/BunRuntime';
import { isBackgroundWorkerInvocation, runBackgroundWorkerFromArgv } from 'src/analytics/dispatch';
import { AUTO_UPDATE_WORKER_FLAG } from 'src/services/auto-update';
import { NodeOs } from 'src/services/node-os';
import { TerminalUILive } from 'src/services/terminal-ui';
import { readTelemetryDebugOverride, telemetryDebugModeLayer } from 'src/services/runtime-flags';
import { RUN_SCRIPT_WORKER_FLAG, runScriptFromArgv } from 'src/services/run-script-worker';
import { SKILL_REFRESH_WORKER_FLAG } from 'src/services/skill-refresh';

// Read process.argv once and pass it unchanged to the worker or command framework.
const argv = process.argv;

const workerLayers = Layer.mergeAll(
  BunFileSystem.layer,
  BunPath.layer,
  FetchHttpClient.layer,
  NodeOs.Default,
  TerminalUILive
);

if (argv[2] === RUN_SCRIPT_WORKER_FLAG) {
  void runScriptFromArgv(argv);
} else if (argv.length === 3 && argv[2] === SKILL_REFRESH_WORKER_FLAG) {
  void import('./effects/install-skill').then(({ refreshInstalledSkills }) =>
    refreshInstalledSkills.pipe(Effect.provide(workerLayers), effect =>
      BunRuntime.runMain(effect, {
        disableErrorReporting: true,
        teardown: (_exit, onExit) => onExit(0),
      })
    )
  );
} else if (argv.length === 3 && argv[2] === AUTO_UPDATE_WORKER_FLAG) {
  void Promise.all([
    import('./services/auto-update-worker'),
    import('./services/upgrade-binary'),
    import('./services/release-signature'),
    import('@effect/platform-bun/BunServices'),
  ]).then(([{ runAutoUpdate }, { UpgradeBinary }, { ReleaseKeys }, BunServices]) =>
    runAutoUpdate().pipe(
      Effect.provide(UpgradeBinary.Default),
      Effect.provide(ReleaseKeys.Default),
      Effect.provide(Layer.merge(workerLayers, BunServices.layer)),
      effect =>
        BunRuntime.runMain(effect, {
          disableErrorReporting: true,
          teardown: (_exit, onExit) => onExit(0),
        })
    )
  );
} else if (isBackgroundWorkerInvocation(argv)) {
  runBackgroundWorkerFromArgv(argv).pipe(
    Effect.provide(
      readTelemetryDebugOverride(argv) === true
        ? Layer.merge(workerLayers, telemetryDebugModeLayer(true))
        : workerLayers
    ),
    effect =>
      BunRuntime.runMain(effect, {
        disableErrorReporting: true,
        teardown: (_exit, onExit) => onExit(0),
      })
  );
} else {
  void import('./cli-main').then(({ runCli }) => runCli({ argv }));
}
