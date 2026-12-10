/**
 * This script updates the peer dependencies of all providers to the latest version of the core package.
 * It reads the core package version from the core package's package.json file.
 */

import { Console, Effect, FileSystem, Path, Schema } from 'effect';
import { readJson } from '../../scripts/lib/files';
import { runScript } from '../../scripts/lib/runtime';

const Manifest = Schema.Record(Schema.String, Schema.Unknown);
const PeerDependencies = Schema.Record(Schema.String, Schema.String);
const CoreManifest = Schema.Struct({ version: Schema.String });

const main = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const corePkgPackageJson = path.resolve(
    import.meta.dirname,
    '../ts/packages/core',
    'package.json'
  );
  const coreVersion = (yield* readJson(CoreManifest, corePkgPackageJson)).version;

  // skip if the core package is rc, alpha or beta
  if (coreVersion.includes('rc') || coreVersion.includes('alpha') || coreVersion.includes('beta')) {
    yield* Console.log(`✅ Current core version is ${coreVersion}`);
    yield* Console.log(
      '⚠️ Skipping update of peer dependencies for rc, alpha or beta versions of the core package'
    );
    return;
  }

  const providersDir = path.resolve(import.meta.dirname, '../packages/providers');
  const providerDirs: string[] = [];

  for (const name of yield* fs.readDirectory(providersDir)) {
    if (yield* fs.exists(path.join(path.resolve(providersDir, name), 'package.json')))
      providerDirs.push(name);
  }

  for (const provider of providerDirs) {
    const providerPackageJson = path.resolve(providersDir, provider, 'package.json');
    const providerPkg = yield* readJson(Manifest, providerPackageJson);
    const peerDependencies = {
      ...(yield* Schema.decodeUnknownEffect(PeerDependencies)(providerPkg.peerDependencies)),
      '@composio/core': `^${coreVersion}`,
    };

    yield* fs.writeFileString(
      providerPackageJson,
      JSON.stringify({ ...providerPkg, peerDependencies }, null, 2)
    );
    yield* Console.log(
      `✅ Updated peer dependency for ${provider} from ${peerDependencies['@composio/core']} -> ^${coreVersion}`
    );
  }
});

if (import.meta.main) runScript(main, { annotate: false, print: 'message' });
