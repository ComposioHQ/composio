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
const packageManifests = [
  ...fs
    .readdirSync(providersDir, { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .map(entry => path.join(providersDir, entry.name, 'package.json'))
    .filter(manifest => fs.lstatSync(manifest, { throwIfNoEntry: false })?.isFile()),
  path.resolve(__dirname, '../packages/experimental/package.json'),
];

let hasError = false;

for (const pkgPath of packageManifests) {
  const dir = path.basename(path.dirname(pkgPath));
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
