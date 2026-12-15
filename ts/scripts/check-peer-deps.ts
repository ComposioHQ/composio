import { Console, Effect, FileSystem, Option, Path, Schema } from 'effect';
import { Command } from 'effect/cli';
import semver from 'semver';
import { attempt, exitWithFailure } from '../../scripts/lib/errors';
import { readJson } from '../../scripts/lib/files';
import { runCommand } from '../../scripts/lib/runtime';
import { resolveCorePeerRange } from './core-peer-range';

const Manifest = Schema.Struct({
  version: Schema.optionalKey(Schema.String),
  peerDependencies: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
});

const main = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const corePkgPackageJson = path.resolve(import.meta.dirname, '../packages/core/package.json');
  const providersDir = path.resolve(import.meta.dirname, '../packages/providers');
  const coreVersion = (yield* readJson(Manifest, corePkgPackageJson)).version ?? '';
  const providerManifests: string[] = [];

  for (const entry of yield* fs.readDirectoryEntries(providersDir)) {
    if (entry.type !== 'Directory') continue;

    const manifest = path.join(providersDir, entry.name, 'package.json');
    const info = yield* fs.stat(manifest).pipe(Effect.option);

    if (Option.isSome(info) && info.value.type === 'File') providerManifests.push(manifest);
  }

  // Every published package that peers on core: the providers, plus
  // `@composio/experimental`, which a core major would otherwise strand.
  const packageManifests = [
    ...providerManifests,
    path.resolve(import.meta.dirname, '../packages/experimental/package.json'),
  ];

  let hasError = false;

  for (const pkgPath of packageManifests) {
    const dir = path.basename(path.dirname(pkgPath));
    const pkg = yield* readJson(Manifest, pkgPath);
    const declaredCoreVersion = pkg.peerDependencies?.['@composio/core'];

    if (!declaredCoreVersion) {
      yield* Console.error(
        `[ERROR] Provider ${dir} does not declare @composio/core as a peerDependency`
      );
      hasError = true;
      continue;
    }

    const range = yield* attempt(() => resolveCorePeerRange(declaredCoreVersion, coreVersion));

    if (!semver.satisfies(coreVersion, range)) {
      yield* Console.error(
        `[ERROR] Provider ${dir} declares incompatible core version range: ${declaredCoreVersion} (current: ${coreVersion})`
      );
      hasError = true;
    }
  }

  if (hasError) return yield* exitWithFailure;

  yield* Console.log(
    '✅ All providers and @composio/experimental declare compatible @composio/core peerDependencies.'
  );
});

const command = Command.make('check-peer-deps', {}, () => main).pipe(
  Command.withDescription('Check that every provider accepts the current core version as a peer.')
);

if (import.meta.main) runCommand(command, { annotate: false, print: 'message' });
