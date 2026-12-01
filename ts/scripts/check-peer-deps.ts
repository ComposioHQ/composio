import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import semver from 'semver';
import { resolveCorePeerRange } from './core-peer-range';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const corePkgPackageJson = path.resolve(__dirname, '../packages/core/package.json');
const providersDir = path.resolve(__dirname, '../packages/providers');

const corePkg = JSON.parse(fs.readFileSync(corePkgPackageJson, 'utf-8'));
const coreVersion = corePkg.version;

// Every published package that peers on core: the providers, plus
// `@composio/experimental`, which a core major would otherwise strand.
const packageDirs = [
  ...fs
    .readdirSync(providersDir)
    .map(name => path.resolve(providersDir, name))
    .filter(fullPath => fs.existsSync(path.join(fullPath, 'package.json'))),
  path.resolve(__dirname, '../packages/experimental'),
];

let hasError = false;

for (const packageDir of packageDirs) {
  const dir = path.basename(packageDir);
  const pkgPath = path.join(packageDir, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));

  const peerDeps = pkg.peerDependencies || {};
  const declaredCoreVersion = peerDeps['@composio/core'];

  if (!declaredCoreVersion) {
    console.error(`[ERROR] Provider ${dir} does not declare @composio/core as a peerDependency`);
    hasError = true;
    continue;
  }

  if (!semver.satisfies(coreVersion, resolveCorePeerRange(declaredCoreVersion, coreVersion))) {
    console.error(
      `[ERROR] Provider ${dir} declares incompatible core version range: ${declaredCoreVersion} (current: ${coreVersion})`
    );
    hasError = true;
  }
}

if (hasError) {
  process.exit(1);
} else {
  console.log(
    '✅ All providers and @composio/experimental declare compatible @composio/core peerDependencies.'
  );
}
