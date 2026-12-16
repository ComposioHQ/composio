import { Config, Console, Effect, FileSystem, Path } from 'effect';
import { Argument, Command } from 'effect/cli';
import { fail } from '../../../../scripts/lib/errors';
import { runCommand } from '../../../../scripts/lib/runtime';
import { collectExpectedRunCompanionAssetRelativePaths } from '../src/services/run-companion-modules';
import { NodeOs } from '../src/services/node-os';
import { scriptLogging } from './_logging';

/**
 * Usage: `COMPOSIO_INSTALL_DIR=<INSTALL_DIR> bun scripts/install-binary.ts <BINARY_PATH>`
 */
export const installBinary = (binaryPath: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const defaultInstallDir = path.join((yield* NodeOs).homedir, '.composio');
    const installDir = yield* Config.String('COMPOSIO_INSTALL_DIR').pipe(
      Config.withDefault(defaultInstallDir)
    );

    yield* Effect.logDebug(`Installing binary in ${installDir}`);

    yield* fs.makeDirectory(installDir, { recursive: true });
    yield* fs.copyFile(binaryPath, `${installDir}/composio`);

    const sourceDirectory = path.dirname(path.resolve(binaryPath));
    const companionRelativePaths =
      yield* collectExpectedRunCompanionAssetRelativePaths(sourceDirectory);

    for (const relativePath of companionRelativePaths) {
      const sourcePath = path.join(sourceDirectory, relativePath);
      const targetPath = path.join(installDir, relativePath);

      if (!(yield* fs.exists(sourcePath))) {
        return yield* fail(`Missing companion module: ${sourcePath}`);
      }

      yield* fs.makeDirectory(path.dirname(targetPath), { recursive: true });
      yield* fs.copyFile(sourcePath, targetPath);
    }

    yield* Console.log('Binary successfully installed in', installDir);
  });

const command = Command.make(
  'install-binary',
  {
    binaryPath: Argument.String('BINARY_PATH').pipe(
      Argument.withDescription('The compiled executable, with its companion modules next to it.')
    ),
  },
  ({ binaryPath }) =>
    installBinary(binaryPath).pipe(Effect.provide(scriptLogging()), Effect.provide(NodeOs.Default))
).pipe(
  Command.withDescription(
    'Install a compiled executable and its companion modules into COMPOSIO_INSTALL_DIR (default ~/.composio).'
  )
);

if (import.meta.main) runCommand(command, { print: 'log' });
