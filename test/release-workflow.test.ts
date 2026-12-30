#!/usr/bin/env node
import assert from 'node:assert/strict';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
  readFileSync,
} from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import semver from 'semver';
import {
  findIgnoredChangesetReleases,
  validateChangesets,
} from '../ts/scripts/validate-changesets';

const packageJson = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const tsCorePackageJson = JSON.parse(
  readFileSync(new URL('../ts/packages/core/package.json', import.meta.url), 'utf8')
);
const changesetConfig = JSON.parse(
  readFileSync(new URL('../.changeset/config.json', import.meta.url), 'utf8')
);
const tsTestWorkflow = readFileSync(
  new URL('../.github/workflows/ts.test.yml', import.meta.url),
  'utf8'
);
const pythonPyproject = readFileSync(new URL('../python/pyproject.toml', import.meta.url), 'utf8');
const pythonRuntimeVersionModule = readFileSync(
  new URL('../python/composio/__version__.py', import.meta.url),
  'utf8'
);
const pythonMakefilePath = new URL('../python/Makefile', import.meta.url).pathname;
const changesetBinPath = new URL('../node_modules/.bin/changeset', import.meta.url).pathname;
const rootInstallGuide = readFileSync(new URL('../INSTALL.md', import.meta.url), 'utf8');
const buildCliWorkflow = readFileSync(
  new URL('../.github/workflows/build-cli-binaries.yml', import.meta.url),
  'utf8'
);
const cliWindowsWorkflow = readFileSync(
  new URL('../.github/workflows/cli.windows.yml', import.meta.url),
  'utf8'
);
const cliBuildSharedScript = readFileSync(
  new URL('../ts/packages/cli/scripts/_shared.ts', import.meta.url),
  'utf8'
);
const installGuide = readFileSync(new URL('../INSTALL.md', import.meta.url), 'utf8');
const installHealthCheck = readFileSync(
  new URL('../.github/workflows/cli.install-health-check.yml', import.meta.url),
  'utf8'
);
const cliDocsGuide = readFileSync(
  new URL('../docs/content/docs/cli/installation.mdx', import.meta.url),
  'utf8'
);
const resolveTargetScriptUrl = new URL(
  '../.github/scripts/cli-release/resolve-release-target.sh',
  import.meta.url
);
const resolveTargetScriptPath = resolveTargetScriptUrl.pathname;
const resolveTargetScript = readFileSync(resolveTargetScriptUrl, 'utf8');
const createDraftScript = readFileSync(
  new URL('../.github/scripts/cli-release/create-or-resume-draft.sh', import.meta.url),
  'utf8'
);
const verifyAssetsScript = readFileSync(
  new URL('../.github/scripts/cli-release/verify-assets.sh', import.meta.url),
  'utf8'
);
const generateChecksumsScriptUrl = new URL(
  '../ts/packages/cli/scripts/generate-checksums.ts',
  import.meta.url
);
const generateChecksumsScriptPath = generateChecksumsScriptUrl.pathname;
const generateChecksumsScript = readFileSync(generateChecksumsScriptUrl, 'utf8');

function requireMatch(text, pattern, label) {
  const match = text.match(pattern);

  if (!match?.[1]) {
    throw new Error(`Could not read ${label}`);
  }

  return match[1];
}

function readPyprojectVersion(text, label) {
  return requireMatch(text, /^\s*version\s*=\s*"([^"]+)"\s*$/m, label);
}

function readSdkVersions(rows) {
  const versions = new Set();
  const pythonVersionPattern =
    /\bv?(\d+(?:\.\d+)+(?:[._-]?(?:a|b|c|rc|alpha|beta|pre|preview)(?:[._-]?\d+)?)?(?:[._-]?(?:post|rev|r)\d*)?(?:[._-]?dev\d*)?(?:\+[a-z0-9]+(?:[._-][a-z0-9]+)*)?)\b/gi;

  for (const row of rows) {
    const cells = row
      .split('|')
      .map(cell => cell.trim())
      .filter(Boolean);
    const releaseVersionCell = cells[cells.length - 1];

    if (!releaseVersionCell) continue;

    for (const version of releaseVersionCell.matchAll(pythonVersionPattern)) {
      versions.add(version[1]);
    }
  }

  return versions;
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function readDocumentedSdkVersions(sdkLabel) {
  const changelogDir = new URL('../docs/content/changelog/', import.meta.url);
  const rowPattern = new RegExp(`^\\|\\s*${escapeRegExp(sdkLabel)}\\s*\\|.*$`, 'gm');
  const rows = [];

  for (const entry of readdirSync(changelogDir, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.mdx')) continue;

    const source = readFileSync(
      new URL(`../docs/content/changelog/${entry.name}`, import.meta.url),
      'utf8'
    );

    rows.push(...(source.match(rowPattern) ?? []));
  }

  return readSdkVersions(rows);
}

function readTypeScriptWorkspacePackages() {
  const workspacePackages = [];

  for (const workspacePattern of packageJson.workspaces ?? []) {
    if (!workspacePattern.startsWith('ts/packages/')) continue;

    const workspacePaths = workspacePattern.endsWith('/*')
      ? readdirSync(new URL(`../${workspacePattern.slice(0, -2)}/`, import.meta.url), {
          withFileTypes: true,
        })
          .filter(entry => entry.isDirectory())
          .map(entry => `${workspacePattern.slice(0, -1)}${entry.name}`)
      : [workspacePattern];

    for (const workspacePath of workspacePaths) {
      const manifestUrl = new URL(`../${workspacePath}/package.json`, import.meta.url);

      if (!existsSync(manifestUrl)) continue;

      workspacePackages.push({
        manifest: JSON.parse(readFileSync(manifestUrl, 'utf8')),
        path: `${workspacePath}/package.json`,
      });
    }
  }

  return workspacePackages;
}

function runPythonBuildFixture({
  providers,
  providerFiles = [],
  failingProvider = '',
  target = 'build',
}) {
  const fixtureDir = mkdtempSync(join(tmpdir(), 'composio-python-build-'));
  const buildLogPath = join(fixtureDir, 'build.log');

  try {
    mkdirSync(join(fixtureDir, '.venv/bin'), { recursive: true });
    mkdirSync(join(fixtureDir, 'providers'), { recursive: true });
    writeFileSync(buildLogPath, '');

    const fakePythonPath = join(fixtureDir, '.venv/bin/python');

    writeFileSync(
      fakePythonPath,
      `#!/usr/bin/env bash
set -euo pipefail
target="\${3:-}"
printf '%s\n' "\${target:-<root>}" >> "$BUILD_LOG"

if [[ -z "$target" ]]; then
  mkdir -p dist
  touch dist/root.whl
  exit 0
fi

target="\${target%/}"
if [[ "$target" == "$FAILING_PROVIDER" ]]; then
  exit 23
fi

mkdir -p "$target/dist"
touch "$target/dist/provider.whl"
`
    );
    chmodSync(fakePythonPath, 0o755);

    for (const provider of providers) {
      const providerDir = join(fixtureDir, 'providers', provider);

      mkdirSync(providerDir, { recursive: true });
      writeFileSync(join(providerDir, 'pyproject.toml'), '[build-system]\n');
    }

    for (const providerFile of providerFiles) {
      writeFileSync(join(fixtureDir, 'providers', providerFile), 'not a provider package\n');
    }

    const result = spawnSync('make', ['-f', pythonMakefilePath, target], {
      cwd: fixtureDir,
      encoding: 'utf8',
      env: {
        ...process.env,
        BUILD_LOG: buildLogPath,
        FAILING_PROVIDER: failingProvider ? `providers/${failingProvider}` : '',
      },
    });

    return {
      ...result,
      invocations: readFileSync(buildLogPath, 'utf8').trim().split('\n'),
    };
  } finally {
    rmSync(fixtureDir, { recursive: true, force: true });
  }
}

{
  const result = runPythonBuildFixture({
    providers: ['provider-must-not-build'],
    target: 'build-core',
  });

  if (result.status !== 0) {
    throw new Error(
      `Python core-only build fixture failed unexpectedly\nstdout:\n${result.stdout}\nstderr:\n${result.stderr}`
    );
  }

  if (!result.invocations.includes('<root>')) {
    throw new Error('Python core-only build must build the root SDK package');
  }

  if (result.invocations.includes('providers/provider-must-not-build')) {
    throw new Error('Python core-only build must not build provider packages');
  }
}

{
  const result = runPythonBuildFixture({
    providers: ['valid'],
    providerFiles: ['AGENTS.md'],
  });

  if (result.status !== 0) {
    throw new Error(
      `Python package build fixture failed unexpectedly\nstdout:\n${result.stdout}\nstderr:\n${result.stderr}`
    );
  }

  if (result.invocations.includes('providers/AGENTS.md')) {
    throw new Error('Python package build must skip non-provider files under python/providers');
  }

  if (!result.invocations.includes('providers/valid')) {
    throw new Error('Python package build must include provider directories with pyproject.toml');
  }
}

{
  const result = runPythonBuildFixture({
    providers: ['a-failing', 'z-valid'],
    failingProvider: 'a-failing',
  });

  if (result.status === 0) {
    throw new Error('Python package build must fail when a provider build fails');
  }

  if (!result.invocations.includes('providers/a-failing')) {
    throw new Error('Python package build fixture did not exercise the failing provider');
  }

  if (result.invocations.includes('providers/z-valid')) {
    throw new Error('Python package build must stop after the first provider failure');
  }
}

{
  const directVersion = readSdkVersions(['| Python `composio` | `9.9.9` |']);
  const versionWithPrevious = readSdkVersions(['| Python `composio` | v9.9.8 | **v9.9.9** |']);
  const previousVersionOnly = readSdkVersions(['| Python `composio` | v9.9.9 | **v9.9.10** |']);
  const pep440Versions = readSdkVersions([
    '| Python `composio` | `9.9.9rc1` |',
    '| Python `composio` | `9.9.9.post1` |',
    '| Python `composio` | `9.9.9.dev1` |',
  ]);
  const semverPrerelease = readSdkVersions(['| TypeScript `@composio/core` | `1.0.0-beta.0` |']);

  if (!directVersion.has('9.9.9') || !versionWithPrevious.has('9.9.9')) {
    throw new Error('Python SDK changelog version rows must recognize the released version');
  }

  if (previousVersionOnly.has('9.9.9')) {
    throw new Error(
      'Python SDK changelog version rows must not treat the previous version as released'
    );
  }

  for (const version of ['9.9.9rc1', '9.9.9.post1', '9.9.9.dev1']) {
    if (!pep440Versions.has(version)) {
      throw new Error(
        `Python SDK changelog version rows must recognize PEP 440 version ${version}`
      );
    }
  }

  if (!semverPrerelease.has('1.0.0-beta.0')) {
    throw new Error('SDK changelog version rows must recognize SemVer prerelease versions');
  }
}

if (packageJson.scripts?.['validate:changesets'] !== 'bun ts/scripts/validate-changesets.ts') {
  throw new Error('validate:changesets must use the ignored-package guard');
}

if (
  packageJson.scripts?.['check:provider-compatibility'] !==
  'bun ts/scripts/check-provider-compatibility.ts'
) {
  throw new Error('check:provider-compatibility must use the packed consumer harness');
}

const tsTestBuildIdx = tsTestWorkflow.indexOf('run: pnpm run build:packages');
const tsTestProviderCompatibilityIdx = tsTestWorkflow.indexOf(
  'run: pnpm run check:provider-compatibility'
);

if (
  tsTestBuildIdx === -1 ||
  tsTestProviderCompatibilityIdx === -1 ||
  tsTestBuildIdx > tsTestProviderCompatibilityIdx
) {
  throw new Error('ts.test.yml must build packages before checking packed provider compatibility');
}

{
  const violations = findIgnoredChangesetReleases(
    {
      changesets: [
        {
          id: 'ignored-package-fixture',
          releases: [
            { name: '@composio/cli', type: 'patch' },
            { name: '@composio/core', type: 'patch' },
          ],
        },
      ],
    },
    ['@composio/cli']
  );

  if (
    violations.length !== 1 ||
    violations[0].changeset !== 'ignored-package-fixture' ||
    violations[0].package !== '@composio/cli'
  ) {
    throw new Error('changeset validation must identify releases targeting ignored packages');
  }
}

{
  const fixtureDir = mkdtempSync(join(tmpdir(), 'composio-changeset-validation-'));
  const changesetDir = join(fixtureDir, '.changeset');
  const fixturePath = join(changesetDir, 'ignored-package-fixture.md');

  try {
    mkdirSync(changesetDir, { recursive: true });
    writeFileSync(join(changesetDir, 'config.json'), JSON.stringify({ ignore: ['@composio/cli'] }));
    writeFileSync(
      fixturePath,
      '---\n"@composio/cli": patch\n"@composio/core": patch\n---\n\nFixture changeset.\n'
    );

    let validationError = '';

    try {
      await validateChangesets(fixtureDir);
    } catch (error) {
      validationError = error instanceof Error ? error.message : String(error);
    }

    if (!validationError.includes('ignored-package-fixture: @composio/cli')) {
      throw new Error('changeset validation must reject an ignored package outside a git checkout');
    }

    writeFileSync(fixturePath, '---\n"@composio/core": patch\n---\n\nValid fixture changeset.\n');
    await validateChangesets(fixtureDir);
  } finally {
    rmSync(fixtureDir, { recursive: true, force: true });
  }
}

{
  // A private package that reaches the CLI binary only through another one still needs a CLI note.
  const fixtureDir = mkdtempSync(join(tmpdir(), 'composio-cli-bundled-'));

  const git = (...args) =>
    spawnSync(
      'git',
      [
        '-c',
        'user.name=t',
        '-c',
        'user.email=t@example.test',
        '-c',
        'commit.gpgsign=false',
        ...args,
      ],
      { cwd: fixtureDir, encoding: 'utf8' }
    );

  const writeJson = (path, value) => {
    mkdirSync(join(fixtureDir, path, '..'), { recursive: true });
    writeFileSync(join(fixtureDir, path), JSON.stringify(value));
  };

  try {
    writeJson('package.json', { name: 'fixture', private: true, workspaces: ['packages/*'] });
    writeFileSync(join(fixtureDir, 'pnpm-workspace.yaml'), 'packages:\n  - packages/*\n');
    writeJson('.changeset/config.json', { ignore: [] });
    writeJson('packages/cli/package.json', {
      name: '@composio/cli',
      version: '0.0.0',
      private: true,
      dependencies: { '@composio/direct': 'workspace:*' },
    });
    writeJson('packages/direct/package.json', {
      name: '@composio/direct',
      version: '0.0.0',
      private: true,
      dependencies: { '@composio/transitive': 'workspace:*' },
    });
    writeJson('packages/transitive/package.json', {
      name: '@composio/transitive',
      version: '0.0.0',
      private: true,
    });
    git('init', '-q', '--initial-branch=next');
    git('add', '.');
    git('commit', '-qm', 'base');
    const base = git('rev-parse', 'HEAD').stdout.trim();

    writeFileSync(join(fixtureDir, 'packages/transitive/index.ts'), 'export {};\n');
    git('add', '.');
    git('commit', '-qm', 'change');
    let validationError = '';

    try {
      await validateChangesets(fixtureDir, base, 'HEAD');
    } catch (error) {
      validationError = error instanceof Error ? error.message : String(error);
    }

    if (!validationError.includes('require release notes for: @composio/cli')) {
      throw new Error('a transitively bundled private package must require a CLI note');
    }
  } finally {
    rmSync(fixtureDir, { recursive: true, force: true });
  }
}

if (changesetConfig.baseBranch !== 'next') {
  throw new Error('changesets must compare against next, the active release branch');
}

if (
  changesetConfig.___experimentalUnsafeOptions_WILL_CHANGE_IN_PATCH
    ?.onlyUpdatePeerDependentsWhenOutOfRange !== true
) {
  throw new Error(
    'changesets must only major-bump peer dependents when the new dependency version leaves their declared peer range'
  );
}

{
  const MIN_NODE_VERSION = '>=22.22.3';
  const publicTsReleaseWorkspaces = readTypeScriptWorkspacePackages().filter(
    ({ manifest }) => manifest.private !== true
  );
  const NODE_VERSION_EXCEPTIONS = {
    '@composio/eve': '>=24',
  };
  const invalidNodeEngines = publicTsReleaseWorkspaces.filter(
    ({ manifest }) =>
      manifest.engines?.node !== (NODE_VERSION_EXCEPTIONS[manifest.name] ?? MIN_NODE_VERSION)
  );

  if (publicTsReleaseWorkspaces.length === 0) {
    throw new Error('Node.js engine validation must discover public TypeScript workspaces');
  }

  if (invalidNodeEngines.length > 0) {
    const details = invalidNodeEngines
      .map(({ manifest, path }) => `- ${path}: ${manifest.engines?.node ?? '<missing>'}`)
      .join('\n');

    throw new Error(
      `Public TypeScript workspaces must declare engines.node as ${MIN_NODE_VERSION}, or their documented exception:\n${details}`
    );
  }
}

// --- Python release metadata: package version, runtime version, and docs changelog must agree ---

const PYTHON_PRERELEASE_PATTERN = /(?:a|b|rc|dev)[-_.]?\d/i;

{
  const pythonVersion = readPyprojectVersion(pythonPyproject, 'python/pyproject.toml version');
  const runtimeVersion = requireMatch(
    pythonRuntimeVersionModule,
    /^\s*__version__\s*=\s*"([^"]+)"\s*$/m,
    'python/composio/__version__.py version'
  );

  if (runtimeVersion !== pythonVersion) {
    throw new Error(
      `python/composio/__version__.py must match python/pyproject.toml (${runtimeVersion} !== ${pythonVersion})`
    );
  }

  const documentedPythonVersions = readDocumentedSdkVersions('Python `composio`');

  if (!documentedPythonVersions.has(pythonVersion)) {
    throw new Error(
      `docs/content/changelog must document the current Python package version (${pythonVersion})`
    );
  }

  const providerDir = new URL('../python/providers/', import.meta.url);
  const pythonIsPrerelease = PYTHON_PRERELEASE_PATTERN.test(pythonVersion);
  const providerVersions = new Map<string, string>();

  for (const entry of readdirSync(providerDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;

    const pyprojectPath = new URL(
      `../python/providers/${entry.name}/pyproject.toml`,
      import.meta.url
    );
    const setupPath = new URL(`../python/providers/${entry.name}/setup.py`, import.meta.url);

    if (!existsSync(pyprojectPath)) continue;

    const providerPyprojectVersion = readPyprojectVersion(
      readFileSync(pyprojectPath, 'utf8'),
      `python/providers/${entry.name}/pyproject.toml version`
    );

    providerVersions.set(entry.name, providerPyprojectVersion);
    const providerIsPrerelease = PYTHON_PRERELEASE_PATTERN.test(providerPyprojectVersion);

    if (pythonIsPrerelease && providerIsPrerelease) {
      throw new Error(
        `python/providers/${entry.name}/pyproject.toml must remain stable during a composio prerelease (${providerPyprojectVersion})`
      );
    }

    if (!pythonIsPrerelease && providerPyprojectVersion !== pythonVersion) {
      throw new Error(
        `python/providers/${entry.name}/pyproject.toml must match python/pyproject.toml (${providerPyprojectVersion} !== ${pythonVersion})`
      );
    }

    if (!existsSync(setupPath)) continue;

    const providerSetupVersion = requireMatch(
      readFileSync(setupPath, 'utf8'),
      /version\s*=\s*"([^"]+)"/,
      `python/providers/${entry.name}/setup.py version`
    );

    if (providerSetupVersion !== providerPyprojectVersion) {
      throw new Error(
        `python/providers/${entry.name}/setup.py must match its pyproject.toml (${providerSetupVersion} !== ${providerPyprojectVersion})`
      );
    }

    const providerSetupIsPrerelease = PYTHON_PRERELEASE_PATTERN.test(providerSetupVersion);

    if (pythonIsPrerelease && providerSetupIsPrerelease) {
      throw new Error(
        `python/providers/${entry.name}/setup.py must remain stable during a composio prerelease (${providerSetupVersion})`
      );
    }

    if (!pythonIsPrerelease && providerSetupVersion !== pythonVersion) {
      throw new Error(
        `python/providers/${entry.name}/setup.py must match python/pyproject.toml (${providerSetupVersion} !== ${pythonVersion})`
      );
    }
  }

  const distinctProviderVersions = new Set(providerVersions.values());

  if (distinctProviderVersions.size > 1) {
    const details = [...providerVersions]
      .map(([provider, version]) => `- ${provider}: ${version}`)
      .join('\n');

    throw new Error(`Python providers must share one stable version:\n${details}`);
  }
}

{
  const documentedTsCoreVersions = readDocumentedSdkVersions('TypeScript `@composio/core`');

  if (!documentedTsCoreVersions.has(tsCorePackageJson.version)) {
    throw new Error(
      `docs/content/changelog must document the current TypeScript core package version (${tsCorePackageJson.version})`
    );
  }
}

// --- build-cli-binaries.yml: the CLI binary workflow is the sole, hardened release writer ---

const canonicalWindowsInstallGuidance = requireMatch(
  rootInstallGuide,
  /^(- Windows: .+)$/m,
  'canonical Windows install guidance'
);
const generatedInstallGuide = requireMatch(
  buildCliWorkflow,
  /cat > INSTALL\.md << 'EOF'\n([\s\S]*?)\n\s+EOF/,
  'generated CLI release INSTALL.md'
);
const generatedWindowsInstallGuidance = requireMatch(
  generatedInstallGuide,
  /^\s*(- Windows: .+)$/m,
  'generated Windows install guidance'
);

if (!canonicalWindowsInstallGuidance.includes('PowerShell')) {
  throw new Error('INSTALL.md must document native Windows x64 PowerShell installation');
}

if (generatedWindowsInstallGuidance !== canonicalWindowsInstallGuidance) {
  throw new Error(
    'build-cli-binaries.yml generated INSTALL.md must match the canonical Windows guidance'
  );
}

// A single failed platform must never publish a partial set: fail-fast: false makes the build
// job `success` only when every matrix leg passes, gating the release job.
if (!buildCliWorkflow.includes('fail-fast: false')) {
  throw new Error('build-cli-binaries.yml build matrix must set fail-fast: false');
}

// The release must be built as a draft and only flipped to published after verification, so no
// anonymous consumer can observe a release before its assets are attached. The draft and verify
// logic live in standalone scripts checked out from the workflow revision; the workflow must
// invoke them in helper checkout → draft → verify → publish order.
const helperCheckoutIdx = buildCliWorkflow.indexOf('name: Checkout workflow release helpers');
const draftStepIdx = buildCliWorkflow.indexOf(
  'bash "$RELEASE_HELPERS_DIR/create-or-resume-draft.sh"'
);
const verifyStepIdx = buildCliWorkflow.indexOf('bash "$RELEASE_HELPERS_DIR/verify-assets.sh"');
const publishIdx = buildCliWorkflow.indexOf('gh release edit "$RELEASE_TAG" --draft=false');

if (!buildCliWorkflow.includes("- '.github/scripts/cli-release/**'")) {
  throw new Error('build-cli-binaries.yml must trigger when CLI release helper scripts change');
}

if (helperCheckoutIdx === -1) {
  throw new Error(
    'build-cli-binaries.yml must checkout workflow release helpers before publishing'
  );
}

if (!buildCliWorkflow.includes('ref: ${{ github.workflow_sha }}')) {
  throw new Error(
    'build-cli-binaries.yml must checkout release helpers from the workflow revision'
  );
}

if (draftStepIdx === -1) {
  throw new Error('build-cli-binaries.yml must create the draft via create-or-resume-draft.sh');
}

if (verifyStepIdx === -1) {
  throw new Error('build-cli-binaries.yml must verify assets via verify-assets.sh');
}

if (publishIdx === -1) {
  throw new Error(
    'build-cli-binaries.yml must publish by flipping the draft (gh release edit --draft=false)'
  );
}

if (!(
  helperCheckoutIdx < draftStepIdx &&
  draftStepIdx < verifyStepIdx &&
  verifyStepIdx < publishIdx
)) {
  throw new Error(
    'build-cli-binaries.yml must order steps helper checkout → draft → verify → publish'
  );
}

const metadataStepIdx = buildCliWorkflow.indexOf(
  'bash "$RELEASE_HELPERS_DIR/update-release-metadata.sh"'
);

if (metadataStepIdx === -1 || metadataStepIdx < publishIdx) {
  throw new Error(
    'build-cli-binaries.yml must update the release metadata branch via update-release-metadata.sh after publishing'
  );
}

// The draft script must actually create a draft, and the verify gate must require fully-uploaded
// assets (not merely present) — that distinction is what stops a release serving 404s.
if (!createDraftScript.includes('--draft')) {
  throw new Error('create-or-resume-draft.sh must create the release as a draft (--draft)');
}

if (!verifyAssetsScript.includes('select(.state == "uploaded")')) {
  throw new Error('verify-assets.sh must require assets be fully uploaded (state == "uploaded")');
}

// Windows must be uploaded before a release becomes public, just like existing platforms.
{
  const fixtureDir = mkdtempSync(join(tmpdir(), 'composio-windows-release-assets-'));

  try {
    const fakeBin = join(fixtureDir, 'bin');

    mkdirSync(fakeBin);
    const fixturePath = join(fixtureDir, 'assets.json');
    const ghPath = join(fakeBin, 'gh');

    writeFileSync(
      ghPath,
      '#!/bin/sh\ncase "$*" in *"release list"*) echo "@composio/cli@1.2.3" ;; *) cat "$CLI_RELEASE_ASSETS_FIXTURE" ;; esac\n'
    );
    chmodSync(ghPath, 0o755);
    const assets = [
      'composio-linux-x64.zip',
      'composio-linux-x64.tar.xz',
      'composio-linux-aarch64.zip',
      'composio-linux-aarch64.tar.xz',
      'composio-darwin-x64.zip',
      'composio-darwin-x64.tar.xz',
      'composio-darwin-aarch64.zip',
      'composio-darwin-aarch64.tar.xz',
      'composio-windows-x64.zip',
      'composio-skill.zip',
      'checksums.txt',
      'cli-release-manifest.txt',
      'cli-release-manifest.txt.sig',
    ].map(name => ({ name, state: 'uploaded' }));

    const verify = (rows, extraEnv = {}) => {
      writeFileSync(fixturePath, JSON.stringify({ assets: rows }));
      return spawnSync(
        'bash',
        [new URL('../.github/scripts/cli-release/verify-assets.sh', import.meta.url).pathname],
        {
          encoding: 'utf8',
          env: {
            ...process.env,
            PATH: `${fakeBin}:${process.env.PATH}`,
            CLI_RELEASE_ASSETS_FIXTURE: fixturePath,
            RELEASE_TAG: '@composio/cli@1.2.3',
            VERIFY_ATTEMPTS: '1',
            VERIFY_SLEEP_SECONDS: '0',
            ...extraEnv,
          },
        }
      );
    };

    const complete = verify(assets);

    if (complete.status !== 0) {
      throw new Error(`complete CLI release must pass verification: ${complete.stderr}`);
    }

    // Clients refuse a release without its signed manifest, so the draft must not publish.
    for (const signed of ['cli-release-manifest.txt', 'cli-release-manifest.txt.sig']) {
      const unsigned = verify(assets.filter(asset => asset.name !== signed));

      if (unsigned.status === 0 || !unsigned.stdout.includes(signed)) {
        throw new Error(`CLI release verification must require ${signed}`);
      }
    }

    const arm64Asset = { name: 'composio-windows-aarch64.zip', state: 'uploaded' };

    [true, false].forEach(x64Verified => {
      [true, false].forEach(arm64Verified => {
        const rows = assets.filter(
          asset => asset.name !== 'composio-windows-x64.zip' || x64Verified
        );

        if (arm64Verified) rows.push(arm64Asset);

        const result = verify(rows, {
          WINDOWS_VERIFIED: String(x64Verified),
          WINDOWS_ARM64_VERIFIED: String(arm64Verified),
        });

        if (result.status !== 0) {
          throw new Error(
            `independent Windows outcomes must verify (${x64Verified}, ${arm64Verified}): ${result.stdout}`
          );
        }
      });
    });
    const unexpectedArm64 = verify([...assets, arm64Asset]);

    if (unexpectedArm64.status === 0 || !unexpectedArm64.stdout.includes('unexpected assets')) {
      throw new Error(
        'legacy verifier callers must not require or accept an unverified ARM64 archive'
      );
    }

    const missingArm64 = verify(assets, { WINDOWS_ARM64_VERIFIED: 'true' });
    const pendingArm64 = verify([...assets, { ...arm64Asset, state: 'new' }], {
      WINDOWS_ARM64_VERIFIED: 'true',
    });

    [missingArm64, pendingArm64].forEach(result => {
      if (result.status === 0 || !result.stdout.includes(arm64Asset.name)) {
        throw new Error('verified Windows ARM64 must be uploaded before publication');
      }
    });
    const selectionOutput = join(fixtureDir, 'selection.out');

    const selectInstallTargets = (rows, extraEnv = {}) => {
      writeFileSync(fixturePath, JSON.stringify({ assets: rows }));
      writeFileSync(selectionOutput, '');
      const result = spawnSync(
        'bash',
        [
          new URL(
            '../.github/scripts/cli-release/resolve-windows-install-targets.sh',
            import.meta.url
          ).pathname,
        ],
        {
          encoding: 'utf8',
          env: {
            ...process.env,
            PATH: `${fakeBin}:${process.env.PATH}`,
            CLI_RELEASE_ASSETS_FIXTURE: fixturePath,
            GITHUB_OUTPUT: selectionOutput,
            VERSION_INPUT: '1.2.3',
            WINDOWS_X64: 'auto',
            WINDOWS_ARM64: 'auto',
            ...extraEnv,
          },
        }
      );
      const output = Object.fromEntries(
        readFileSync(selectionOutput, 'utf8')
          .trim()
          .split('\n')
          .filter(Boolean)
          .map(line => {
            const equals = line.indexOf('=');

            return [line.slice(0, equals), line.slice(equals + 1)];
          })
      );

      return { ...result, output };
    };

    [true, false].forEach(hasX64 => {
      [true, false].forEach(hasArm64 => {
        const rows = assets.filter(asset => asset.name !== 'composio-windows-x64.zip' || hasX64);

        if (hasArm64) rows.push(arm64Asset);

        const selection = selectInstallTargets(rows);
        const expected = [
          ...(hasX64 ? [{ arch: 'x64', runner: 'windows-2025' }] : []),
          ...(hasArm64 ? [{ arch: 'arm64', runner: 'windows-11-arm' }] : []),
        ];

        if (
          selection.status !== 0 ||
          JSON.stringify(JSON.parse(selection.output.matrix)) !== JSON.stringify(expected) ||
          selection.output.release_tag !== '@composio/cli@1.2.3'
        ) {
          throw new Error(
            `published Windows selection must match available assets: ${selection.stderr}`
          );
        }
      });
    });
    const requiredMissing = selectInstallTargets(assets, { WINDOWS_ARM64: 'true' });
    const pendingRequired = selectInstallTargets([...assets, { ...arm64Asset, state: 'new' }], {
      WINDOWS_ARM64: 'true',
    });

    [requiredMissing, pendingRequired].forEach(result => {
      if (result.status === 0 || !result.stderr.includes(arm64Asset.name)) {
        throw new Error('explicit Windows ARM64 installation must reject absent or pending assets');
      }
    });
    const explicitX64Missing = selectInstallTargets([], { WINDOWS_X64: 'true' });

    if (
      explicitX64Missing.status === 0 ||
      !explicitX64Missing.stderr.includes('composio-windows-x64.zip')
    ) {
      throw new Error('explicit Windows x64 installation must reject missing assets');
    }

    const noInstall = selectInstallTargets([...assets, arm64Asset], {
      WINDOWS_X64: 'false',
      WINDOWS_ARM64: 'false',
    });

    if (noInstall.status !== 0 || noInstall.output.matrix !== '[]') {
      throw new Error('explicitly omitted Windows platforms must not schedule installation');
    }

    const latestInstall = selectInstallTargets([...assets, arm64Asset], {
      VERSION_INPUT: 'latest',
    });

    if (latestInstall.status !== 0 || latestInstall.output.release_tag !== '@composio/cli@1.2.3') {
      throw new Error('latest published Windows checks must pin the resolved stable release');
    }

    const withoutWindows = assets.filter(asset => asset.name !== 'composio-windows-x64.zip');
    const missing = verify(withoutWindows);
    // Windows is experimental: when its native checks fail, the release ships without it.
    const unverified = verify(withoutWindows, { WINDOWS_VERIFIED: 'false' });

    if (unverified.status !== 0) {
      throw new Error(
        `a release without the unverified Windows archive must pass: ${unverified.stdout}`
      );
    }

    // A Windows archive left on a resumed draft has no checksum entry, so it must not ship.
    const stale = verify(assets, { WINDOWS_VERIFIED: 'false' });

    if (stale.status === 0 || !stale.stdout.includes('unexpected assets')) {
      throw new Error('CLI release verification must reject an unverified Windows archive');
    }

    const pending = verify(
      assets.map(asset =>
        asset.name === 'composio-windows-x64.zip' ? { ...asset, state: 'new' } : asset
      )
    );

    for (const result of [missing, pending]) {
      if (result.status === 0 || !result.stdout.includes('composio-windows-x64.zip')) {
        throw new Error(
          'CLI release verification must reject a missing or pending Windows archive'
        );
      }
    }
  } finally {
    rmSync(fixtureDir, { recursive: true, force: true });
  }
}

// Resuming a draft must remove assets the current run does not ship: the regenerated
// checksums.txt no longer covers them.
{
  const fixtureDir = mkdtempSync(join(tmpdir(), 'composio-resume-draft-'));

  try {
    const fakeBin = join(fixtureDir, 'bin');
    const binariesDir = join(fixtureDir, 'binaries');

    mkdirSync(fakeBin);
    mkdirSync(binariesDir);

    for (const name of ['composio-linux-x64.zip', 'composio-windows-x64.zip', 'checksums.txt']) {
      writeFileSync(join(binariesDir, name), '');
    }

    const ghLog = join(fixtureDir, 'gh.log');
    const ghPath = join(fakeBin, 'gh');

    writeFileSync(
      ghPath,
      [
        '#!/bin/sh',
        'echo "$*" >> "$GH_LOG"',
        'case "$*" in',
        '  *isDraft*) echo true ;;',
        '  *assets*) printf "%s\\n" composio-linux-x64.zip composio-windows-x64.zip composio-windows-aarch64.zip checksums.txt ;;',
        'esac',
        '',
      ].join('\n')
    );
    chmodSync(ghPath, 0o755);
    const resumed = spawnSync(
      'bash',
      [
        new URL('../.github/scripts/cli-release/create-or-resume-draft.sh', import.meta.url)
          .pathname,
      ],
      {
        encoding: 'utf8',
        env: {
          ...process.env,
          PATH: `${fakeBin}:${process.env.PATH}`,
          GH_LOG: ghLog,
          BINARIES_DIR: binariesDir,
          RELEASE_TAG: '@composio/cli@1.2.3',
          RELEASE_NAME: 'CLI 1.2.3',
          CHECKOUT_REF: 'abc123',
          PRERELEASE: 'false',
        },
      }
    );
    const deletions = readFileSync(ghLog, 'utf8')
      .split('\n')
      .filter(line => line.startsWith('release delete-asset'));

    if (
      resumed.status !== 0 ||
      deletions.length !== 1 ||
      !deletions[0].includes('composio-windows-aarch64.zip')
    ) {
      throw new Error(
        `a resumed draft must drop only the assets this run does not ship: ${resumed.stderr}${deletions.join('\n')}`
      );
    }
  } finally {
    rmSync(fixtureDir, { recursive: true, force: true });
  }
}

// Beta status must survive the draft→publish flip (regression: the old single create set
// --prerelease at creation; the new flow must set it on the draft).
if (!createDraftScript.includes('flags+=(--prerelease)')) {
  throw new Error(
    'create-or-resume-draft.sh must preserve --prerelease on the draft for beta releases'
  );
}

// Skills must be packaged BEFORE checksums are generated, so composio-skill.zip is hashed into
// checksums.txt rather than shipping unverifiable.
const packageSkillsIdx = buildCliWorkflow.indexOf('name: Package skill files');
const generateChecksumsIdx = buildCliWorkflow.indexOf('name: Generate checksums');

if (packageSkillsIdx === -1 || generateChecksumsIdx === -1) {
  throw new Error('build-cli-binaries.yml must package skills and generate checksums');
}

if (!(packageSkillsIdx < generateChecksumsIdx)) {
  throw new Error(
    'build-cli-binaries.yml must package skills before generating checksums so the skill zip is checksummed'
  );
}

if (
  !generateChecksumsScript.includes("from './_logging'") ||
  generateChecksumsScript.includes("from './_shared'")
) {
  throw new Error(
    'CLI checksum generation must use the dependency-light logging without loading CLI runtime helpers'
  );
}

// The release job runs checksum generation in a fresh checkout where workspace packages have not
// been built. Exercise the script from an unrelated working directory to prevent imports from
// pulling in the CLI runtime and its unbuilt @composio/core dependency.
{
  const fixtureDir = mkdtempSync(join(tmpdir(), 'composio-cli-checksums-'));

  try {
    const binariesDir = join(fixtureDir, 'dist/binaries');

    mkdirSync(binariesDir, { recursive: true });
    writeFileSync(join(binariesDir, 'composio-linux-x64.zip'), 'release archive fixture\n');

    const result = spawnSync(process.execPath, [generateChecksumsScriptPath], {
      cwd: fixtureDir,
      encoding: 'utf8',
      env: process.env,
    });

    if (result.status !== 0) {
      throw new Error(
        `CLI checksum generation must run without built workspace packages\nstdout:\n${result.stdout}\nstderr:\n${result.stderr}`
      );
    }

    const checksums = readFileSync(join(binariesDir, 'checksums.txt'), 'utf8');

    if (!/^[a-f0-9]{64}  composio-linux-x64\.zip\n$/.test(checksums)) {
      throw new Error(`CLI checksum generation wrote an invalid manifest:\n${checksums}`);
    }
  } finally {
    rmSync(fixtureDir, { recursive: true, force: true });
  }
}

// Per-tag concurrency prevents two runs clobbering the same release without serializing betas.
if (!buildCliWorkflow.includes('group: cli-release-${{ needs.prepare.outputs.release_tag }}')) {
  throw new Error(
    'build-cli-binaries.yml release job must use per-tag concurrency keyed on the release tag'
  );
}

// Release-target resolution lives in a standalone, unit-tested script (see executable tests
// below) rather than inline YAML bash, so the branching logic is reviewable and testable.
if (!buildCliWorkflow.includes('bash .github/scripts/cli-release/resolve-release-target.sh')) {
  throw new Error('build-cli-binaries.yml prepare job must delegate to resolve-release-target.sh');
}

if (buildCliWorkflow.includes('needs.prepare.outputs.checkout_ref')) {
  throw new Error('CLI release jobs must not execute a ref derived from workflow inputs');
}

// Only next can reach a signing key, and only the jobs that sign may hold one. A job holding
// a key or the release App's token must not run third-party install scripts, restore a cache
// another run wrote, or leave git credentials on disk.
{
  interface WorkflowStep {
    id?: string;
    if?: string;
    name?: string;
    'continue-on-error'?: boolean | string;
    uses?: string;
    run?: string;
    env?: Record<string, string>;
    with?: Record<string, unknown>;
  }
  interface WorkflowJob {
    if?: string;
    needs?: string | string[];
    strategy?: { matrix?: { include?: Array<Record<string, string>> } };
    environment?: string | { name: string };
    permissions?: Record<string, string>;
    concurrency?: { group?: string; 'cancel-in-progress'?: boolean };
    env?: Record<string, string>;
    outputs?: Record<string, string>;
    with?: Record<string, string>;
    steps?: WorkflowStep[];
    'cache-mode'?: string;
  }
  // SAFETY: GitHub Actions YAML; only the dispatch inputs and the job fields `WorkflowJob` names
  // are read, and the assertions below check each value they read.
  const workflow = Bun.YAML.parse(buildCliWorkflow) as {
    on: { workflow_dispatch: { inputs: Record<string, { options?: string[] }> } };
    concurrency?: { group?: string; 'cancel-in-progress'?: boolean };
    'cache-mode'?: string;
    jobs: Record<string, WorkflowJob>;
  };
  const jobs = workflow.jobs;

  const environmentOf = (job: WorkflowJob) =>
    typeof job.environment === 'string' ? job.environment : job.environment?.name;

  const environmentJobs = Object.fromEntries(
    Object.entries(jobs)
      .filter(([, job]) => environmentOf(job))
      .map(([name, job]) => [name, environmentOf(job)])
  );
  const expectedEnvironmentJobs = {
    'sign-beta': 'cli-release',
    'review-stable': 'cli-release-review',
    'publish-stable': 'cli-release-stable',
    'withdraw-stable': 'cli-release-stable',
  };

  if (JSON.stringify(environmentJobs) !== JSON.stringify(expectedEnvironmentJobs)) {
    throw new Error(`unexpected CLI release environments: ${JSON.stringify(environmentJobs)}`);
  }

  for (const name of Object.keys(expectedEnvironmentJobs)) {
    const job = jobs[name];

    // The environments admit next only; the job condition says the same, so a tag or branch
    // dispatch skips the job instead of reaching the environment.
    if (!String(job.if).includes("github.ref == 'refs/heads/next'")) {
      throw new Error(`${name} must run only for refs/heads/next`);
    }

    for (const step of job.steps ?? []) {
      if (String(step.run ?? '').includes('pnpm install')) {
        throw new Error(`${name} holds a signing key and must not run pnpm install`);
      }

      if (/setup-node-pnpm-bun|actions\/cache/.test(String(step.uses ?? ''))) {
        throw new Error(`${name} holds a signing key and must not restore a cache`);
      }

      if (String(step.uses ?? '').startsWith('actions/checkout@')) {
        if (step.with?.['persist-credentials'] !== false) {
          throw new Error(`${name} must check out with persist-credentials: false`);
        }

        if (step.with?.ref !== '${{ github.workflow_sha }}') {
          throw new Error(`${name} must run release helpers from the workflow revision`);
        }
      }
    }
  }

  const secretUsers = (secret: string) =>
    Object.entries(jobs)
      .filter(([, job]) => JSON.stringify(job).includes(`secrets.${secret}`))
      .map(([name]) => name)
      .sort();

  const secretPlacement = {
    CLI_RELEASE_BETA_SIGNING_KEY: ['sign-beta'],
    CLI_RELEASE_STABLE_SIGNING_KEY: ['publish-stable', 'withdraw-stable'],
    SDK_RELEASE_APP_PRIVATE_KEY: ['publish-stable', 'withdraw-stable'],
  };

  for (const [secret, expected] of Object.entries(secretPlacement)) {
    if (JSON.stringify(secretUsers(secret)) !== JSON.stringify(expected)) {
      throw new Error(`${secret} must be read only by ${expected.join(', ')}`);
    }
  }

  // Betas publish with GITHUB_TOKEN from a job that never holds the beta key.
  const publishBeta = jobs['publish-beta'];

  if (
    environmentOf(publishBeta) ||
    publishBeta.permissions?.contents !== 'write' ||
    JSON.stringify(publishBeta).includes('pnpm install')
  ) {
    throw new Error(
      'publish-beta must write releases from no environment and without pnpm install'
    );
  }

  // Index writers take turns, so a writer that read a stale index cannot overwrite a newer one.
  for (const name of ['publish-stable', 'withdraw-stable']) {
    const { concurrency } = jobs[name];

    if (
      concurrency?.group !== 'cli-release-stable-index' ||
      concurrency?.['cancel-in-progress'] !== false
    ) {
      throw new Error(`${name} must share the stable index concurrency group without cancelling`);
    }
  }

  // A promotion builds the beta's commit, not the commit next has moved to since.
  const buildSha = '${{ needs.prepare.outputs.build_sha }}';
  const checkoutRefs = Object.entries(jobs).flatMap(([name, job]) =>
    (job.steps ?? [])
      .filter(step => String(step.uses ?? '').startsWith('actions/checkout@'))
      .map(step => ({ name, path: step.with?.path, ref: step.with?.ref }))
  );
  const draftSources = checkoutRefs.filter(
    checkout => checkout.name === 'draft' && checkout.path !== '.release-workflow'
  );

  if (draftSources.length !== 1 || draftSources[0].ref !== buildSha) {
    throw new Error('draft must check out needs.prepare.outputs.build_sha');
  }

  const [checkout, select, setup] = jobs.build.steps ?? [];

  if (
    checkout?.with?.ref !== '${{ github.sha }}' ||
    checkout.with['fetch-depth'] !== 0 ||
    checkout.with['persist-credentials'] !== false ||
    select?.env?.BUILD_SHA !== buildSha ||
    !select.run?.includes('git rev-list --first-parent HEAD | grep -Fx -- "$BUILD_SHA"') ||
    !select.run.includes('git switch --detach "$commit"') ||
    setup?.with?.['enable-caching'] !== 'false'
  ) {
    throw new Error('build must select the resolved commit from first-parent history before setup');
  }

  for (const name of ['windows', 'windows_arm64']) {
    if (jobs[name].with?.ref !== buildSha) {
      throw new Error(`${name} must build needs.prepare.outputs.build_sha`);
    }
  }

  if (jobs.draft.env?.CHECKOUT_REF !== buildSha) {
    throw new Error('the draft must target needs.prepare.outputs.build_sha');
  }

  if (
    checkoutRefs.some(
      checkout =>
        checkout.ref === '${{ github.sha }}' && !['prepare', 'build'].includes(checkout.name)
    )
  ) {
    throw new Error('only prepare and build may check out github.sha');
  }

  if (
    (cliWindowsWorkflow.match(/ref: \$\{\{ inputs\.ref \|\| github\.sha \}\}/g) ?? []).length !== 2
  ) {
    throw new Error('cli.windows.yml must build and test the commit its caller selects');
  }

  // A promotion builds a commit chosen by a tag; nothing it runs may restore or save a cache in
  // next's scope. The workflow-level mode caps the reusable Windows workflow too, and a callee
  // that asks for more than its caller allows fails to start.
  if (workflow['cache-mode'] !== 'none') {
    throw new Error('build-cli-binaries.yml must set cache-mode: none for the whole workflow');
  }

  const jobCacheModes = Object.entries(jobs).filter(([, job]) => job['cache-mode'] !== undefined);

  if (jobCacheModes.length > 0) {
    throw new Error(
      `build-cli-binaries.yml jobs must not override cache-mode: ${jobCacheModes.map(([name]) => name).join(', ')}`
    );
  }

  if (/^\s*cache-mode:/m.test(cliWindowsWorkflow)) {
    throw new Error('cli.windows.yml must not declare a cache-mode: its callers set the cap');
  }

  // The resolver reads next's first-parent history from the prepare checkout.
  const prepareCheckout = (jobs.prepare.steps ?? []).find(step =>
    String(step.uses ?? '').startsWith('actions/checkout@')
  );

  if (prepareCheckout?.with?.['fetch-depth'] !== 0 || prepareCheckout?.with?.filter !== 'tree:0') {
    throw new Error('prepare must check out full commit history (fetch-depth: 0, filter: tree:0)');
  }

  const dispatch = workflow.on.workflow_dispatch.inputs;

  if (
    !dispatch.tag ||
    !dispatch.urgent ||
    !dispatch.action.options?.includes('promote-stable') ||
    !dispatch.action.options?.includes('withdraw-stable')
  ) {
    throw new Error(
      'build-cli-binaries.yml must accept tag, urgent and the withdraw-stable action'
    );
  }

  const stepIndex = (job: WorkflowJob, text: string) =>
    (job.steps ?? []).findIndex(step => JSON.stringify(step).includes(text));

  const inOrder = (jobName: string, texts: string[]) => {
    const indexes = texts.map(text => stepIndex(jobs[jobName], text));

    if (
      indexes.some(index => index === -1) ||
      indexes.some((index, i) => i > 0 && index <= indexes[i - 1])
    ) {
      throw new Error(`${jobName} must run, in order: ${texts.join(' → ')}`);
    }
  };

  // The unsigned manifest is written after the draft step, so it is never uploaded unsigned.
  inOrder('draft', [
    'create-or-resume-draft.sh',
    'MANIFEST_WRITER',
    '"name":"cli-release-manifest"',
  ]);
  inOrder('sign-beta', ['sign-release-manifest.sh', 'cli-release-manifest-signed']);
  inOrder('publish-beta', [
    'gh release upload',
    'verify-assets.sh',
    'check-signed-assets.sh',
    '--draft=false',
  ]);
  inOrder('publish-stable', [
    'is-release-admin.sh',
    'create-github-app-token',
    'sign-release-manifest.sh',
    'gh release upload',
    'verify-assets.sh',
    'check-signed-assets.sh',
    '--draft=false',
    'update-release-metadata.sh',
  ]);
  inOrder('withdraw-stable', [
    'create-github-app-token',
    'update-release-metadata.sh',
    '--prerelease',
  ]);

  // A beta built before the manifest writer existed can still be promoted: the writer runs from
  // the workflow revision, whose sparse checkout holds it and every file it imports.
  const releaseWorkflowCheckout = (jobs.draft.steps ?? []).find(
    step =>
      String(step.uses ?? '').startsWith('actions/checkout@') &&
      step.with?.path === '.release-workflow'
  );
  const sparseCheckout = releaseWorkflowCheckout?.with?.['sparse-checkout'];
  const sparsePaths = (typeof sparseCheckout === 'string' ? sparseCheckout : '')
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean);
  const manifestStep = (jobs.draft.steps ?? []).find(step =>
    String(step.run ?? '').includes('--released-at')
  );
  const manifestWriter = 'ts/packages/cli/scripts/release-manifest.ts';

  if (
    releaseWorkflowCheckout?.with?.ref !== '${{ github.workflow_sha }}' ||
    manifestStep?.env?.MANIFEST_WRITER !==
      `\${{ github.workspace }}/.release-workflow/${manifestWriter}` ||
    !String(manifestStep.run).includes('bun "$MANIFEST_WRITER"')
  ) {
    throw new Error('draft must run the manifest writer from the workflow revision checkout');
  }

  const writerFiles = new Set<string>();

  const collectImports = (path: string) => {
    if (writerFiles.has(path)) return;

    writerFiles.add(path);
    const source = readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

    for (const [, specifier] of source.matchAll(/from '(\.{1,2}\/[^']+)'/g)) {
      const resolved = join(dirname(path), specifier);

      collectImports(resolved.endsWith('.ts') ? resolved : `${resolved}.ts`);
    }
  };

  collectImports(manifestWriter);
  const unchecked = [...writerFiles].filter(
    path => !sparsePaths.some(sparse => path === sparse || path.startsWith(`${sparse}/`))
  );

  if (writerFiles.size < 2 || unchecked.length > 0) {
    throw new Error(
      `the draft's workflow checkout must include every file the manifest writer imports, missing: ${unchecked.join(', ')}`
    );
  }

  // A re-run after publication only updates the index, so it must not need the unsigned
  // manifest artifact, which expires.
  const publishedCheck = stepIndex(jobs['publish-stable'], 'published=true');
  const manifestDownload = (jobs['publish-stable'].steps ?? []).findIndex(
    step =>
      String(step.uses ?? '').startsWith('actions/download-artifact@') &&
      step.with?.name === 'cli-release-manifest'
  );

  if (
    publishedCheck === -1 ||
    manifestDownload <= publishedCheck ||
    jobs['publish-stable'].steps?.[manifestDownload]?.if !==
      "steps.state.outputs.published != 'true'"
  ) {
    throw new Error(
      'publish-stable must check for a published release before downloading the unsigned manifest, and skip the download when it is published'
    );
  }

  // A promotion holds its stable tag from the draft through publication, so a second
  // promotion cannot replace the draft's archives while the first waits for approval.
  const runGroup = workflow.concurrency?.group ?? '';

  if (
    !runGroup.includes("inputs.action == 'promote-stable'") ||
    !runGroup.includes('github.run_id') ||
    workflow.concurrency?.['cancel-in-progress'] !== false
  ) {
    throw new Error(
      'build-cli-binaries.yml must queue promote-stable runs in one concurrency group without cancelling, and give every other run its own'
    );
  }

  // A stable is signed only after its build updated itself in the background: the check runs in
  // the build job, the draft needs every build leg to pass, and the signing job needs the draft.
  const selfUpdateCheck = (jobs.build.steps ?? []).find(step =>
    String(step.run ?? '').includes('scripts/self-update-check.ts')
  );

  const needsOf = (job: WorkflowJob) => [job.needs ?? []].flat();

  const review = jobs['review-stable'];

  for (const job of [jobs['publish-stable'], jobs['withdraw-stable']]) {
    assert(needsOf(job).includes('review-stable'));
    assert(job.if?.includes("needs.review-stable.result == 'success'"));
  }

  assert.deepEqual(review.permissions, { actions: 'read' });
  assert(review.if?.includes("needs.prepare.outputs.admin != 'true'"));
  assert(!jobs['withdraw-stable'].if?.includes('admin'));
  assert(
    jobs['publish-stable'].if?.includes(
      "needs.review-stable.result == 'skipped' && needs.prepare.outputs.admin == 'true'"
    )
  );

  // Exercise the real permission and review checks with GitHub responses on stdin.
  const authorized = (script: string, response: unknown, trigger = 'promoter') =>
    spawnSync('bash', ['-ec', `gh() { cat; }\n${script}`], {
      input: JSON.stringify(response),
      env: {
        PATH: process.env.PATH,
        GITHUB_ACTOR: 'promoter',
        GITHUB_ACTOR_ID: '42',
        GITHUB_TRIGGERING_ACTOR: trigger,
        GITHUB_REPOSITORY: 'ComposioHQ/composio',
        GITHUB_RUN_ID: '100',
      },
    }).status === 0;

  const checkAdmin = readFileSync(
    new URL('../.github/scripts/cli-release/is-release-admin.sh', import.meta.url),
    'utf8'
  );
  const user = { type: 'User', id: 42 };
  const admin = { permission: 'admin', user };
  const checkReview = review.steps?.[0].run ?? 'exit 1';
  const approved = { state: 'approved', user, environments: [{ name: 'cli-release-review' }] };

  assert(authorized(checkAdmin, admin));
  assert(!authorized(checkAdmin, { permission: 'maintain', user }));
  assert(!authorized(checkAdmin, { ...admin, user: { ...user, id: 43 } }));
  assert(!authorized(checkAdmin, { ...admin, user: { ...user, type: 'Bot' } }));
  assert(!authorized(checkAdmin, admin, 'another-writer'));
  assert(!authorized(checkAdmin, {}));
  assert(authorized(checkReview, [approved]));
  assert(!authorized(checkReview, []));
  assert(!authorized(checkReview, [{ ...approved, state: 'rejected' }]));
  assert(!authorized(checkReview, [{ ...approved, user: { type: 'Bot' } }]));
  assert(!authorized(checkReview, [{ ...approved, environments: [{ name: 'other' }] }]));

  if (
    !selfUpdateCheck ||
    !String(selfUpdateCheck.if).includes("needs.prepare.outputs.mode == 'stable'") ||
    selfUpdateCheck['continue-on-error'] !== undefined ||
    !needsOf(jobs.draft).includes('build') ||
    !String(jobs.draft.if).includes("needs.build.result == 'success'") ||
    !needsOf(jobs['publish-stable']).includes('draft') ||
    !String(jobs['publish-stable'].if).includes("needs.draft.result == 'success'")
  ) {
    throw new Error(
      'promote-stable must run the self-update check in the build and sign only after it passes'
    );
  }

  // Only the check's own scratch build may trust a key other than the pinned ones.
  if (buildCliWorkflow.includes('COMPOSIO_CHECK_RELEASE_KEYS')) {
    throw new Error('no release build may set COMPOSIO_CHECK_RELEASE_KEYS');
  }

  // Publishing a stable release creates its tag, which only the release App may do.
  const stablePublish = (jobs['publish-stable'].steps ?? []).find(step =>
    String(step.run ?? '').includes('--draft=false')
  );

  if (stablePublish?.env?.GH_TOKEN !== '${{ steps.app.outputs.token }}') {
    throw new Error('publish-stable must publish with the release App token');
  }

  if (
    stepIndex(jobs['publish-beta'], 'update-release-metadata.sh') !== -1 ||
    stepIndex(jobs.draft, 'update-release-metadata.sh') !== -1
  ) {
    throw new Error('only the stable publish and withdraw jobs may write the stable index');
  }

  // The upgrade check runs a published release's binary, which may be unauthenticated, so it
  // runs in its own job that can't write to the repository or upload anything, only after the
  // draft captured the archives, and every job that signs or publishes waits for it.
  const usesAction = (step: WorkflowStep, action: string) =>
    String(step.uses ?? '').startsWith(`actions/${action}@`);

  const matrixArtifacts = (job: WorkflowJob) =>
    (job.strategy?.matrix?.include ?? []).map(entry => entry.artifact).sort();

  const upgradeCheck = jobs['upgrade-check'];

  if (stepIndex(jobs.build, 'upgrade-from-release') !== -1) {
    throw new Error('the build job must not run upgrade-from-release.ts or any published binary');
  }

  if (
    !upgradeCheck ||
    JSON.stringify(upgradeCheck.permissions) !== JSON.stringify({ contents: 'read' }) ||
    stepIndex(upgradeCheck, 'bun scripts/upgrade-from-release.ts') === -1 ||
    (upgradeCheck.steps ?? []).some(
      step => usesAction(step, 'upload-artifact') || String(step.run ?? '').includes('gh ')
    ) ||
    (upgradeCheck.steps ?? []).some(
      step => usesAction(step, 'download-artifact') && step.with?.name !== '${{ matrix.artifact }}'
    )
  ) {
    throw new Error(
      "upgrade-check must hold only contents: read, download only its platform's archives, upload nothing, and run upgrade-from-release.ts"
    );
  }

  if (
    JSON.stringify(matrixArtifacts(upgradeCheck)) !==
    JSON.stringify(
      matrixArtifacts(jobs.build).filter(artifact => artifact !== 'composio-linux-aarch64')
    )
  ) {
    throw new Error('upgrade-check must cover every built platform except linux-aarch64');
  }

  if (
    !needsOf(upgradeCheck).includes('draft') ||
    needsOf(jobs.draft).includes('upgrade-check') ||
    String(jobs.draft.if).includes('upgrade-check')
  ) {
    throw new Error('upgrade-check must run after the draft, and the draft must not wait for it');
  }

  // A failed optional Windows job must not skip the check through the implicit success().
  if (
    !String(upgradeCheck.if).includes('!cancelled()') ||
    !String(upgradeCheck.if).includes("needs.draft.result == 'success'")
  ) {
    throw new Error(
      'upgrade-check must run whenever the draft succeeded, even after a failed Windows job'
    );
  }

  const releasingJobs = Object.entries(jobs)
    .filter(([, job]) =>
      ['sign-release-manifest.sh', '--draft=false', 'update-release-metadata.sh'].some(
        text => stepIndex(job, text) !== -1
      )
    )
    .map(([name]) => name)
    // A withdrawal builds nothing, so no upgrade check runs before it.
    .filter(name => name !== 'withdraw-stable')
    .sort();

  if (
    JSON.stringify(releasingJobs) !==
    JSON.stringify(['publish-beta', 'publish-stable', 'sign-beta'])
  ) {
    throw new Error(`unexpected jobs that sign or publish: ${releasingJobs.join(', ')}`);
  }

  for (const name of releasingJobs) {
    if (
      !needsOf(jobs[name]).includes('upgrade-check') ||
      !String(jobs[name].if).includes("needs.upgrade-check.result == 'success'")
    ) {
      throw new Error(`${name} must wait for upgrade-check and run only when it passed`);
    }
  }

  // Code from a package's install script would run next to the token of each job.
  for (const name of ['upgrade-check', 'draft']) {
    const installs = (jobs[name].steps ?? []).filter(step =>
      String(step.run ?? '').includes('pnpm install')
    );

    if (installs.length !== 1 || !String(installs[0].run).includes('--ignore-scripts')) {
      throw new Error(`${name} must run pnpm install with --ignore-scripts`);
    }
  }

  // The archives are on disk before any step that installs or runs code.
  if (
    (upgradeCheck.steps ?? []).findIndex(step => usesAction(step, 'download-artifact')) >
    stepIndex(upgradeCheck, 'setup-node-pnpm-bun')
  ) {
    throw new Error('upgrade-check must download its archives before it sets up the toolchain');
  }

  // The signers take the manifest artifact only when it hashes to what the draft job recorded.
  const draftManifestHash = '${{ needs.draft.outputs.manifest_sha256 }}';

  if (
    jobs.draft.outputs?.manifest_sha256 !== '${{ steps.manifest.outputs.sha256 }}' ||
    manifestStep?.id !== 'manifest' ||
    !String(manifestStep.run).includes('>> "$GITHUB_OUTPUT"')
  ) {
    throw new Error("the draft must output the unsigned manifest's SHA-256");
  }

  for (const name of ['sign-beta', 'publish-stable']) {
    const signStep = (jobs[name].steps ?? []).find(step =>
      String(step.run ?? '').includes('sign-release-manifest.sh')
    );

    if (
      !needsOf(jobs[name]).includes('draft') ||
      signStep?.env?.MANIFEST_SHA256 !== draftManifestHash
    ) {
      throw new Error(`${name} must sign only the manifest whose hash the draft recorded`);
    }
  }

  // The draft uploads every file it downloads, so it downloads each archive it expects by name,
  // and a Windows archive only when its native checks passed.
  const draftDownloads = Object.fromEntries(
    (jobs.draft.steps ?? [])
      .filter(step => usesAction(step, 'download-artifact'))
      .map(step => [step.with?.name, step.if ?? ''])
  );
  const expectedDraftDownloads = {
    'composio-linux-x64': '',
    'composio-linux-aarch64': '',
    'composio-darwin-x64': '',
    'composio-darwin-aarch64': '',
    'composio-windows-x64': "needs.windows.result == 'success'",
    'composio-windows-aarch64': "needs.windows_arm64.result == 'success'",
  };

  if (JSON.stringify(draftDownloads) !== JSON.stringify(expectedDraftDownloads)) {
    throw new Error(
      `the draft must download exactly the release archives by name, got ${JSON.stringify(draftDownloads)}`
    );
  }

  for (const [name, job] of Object.entries(jobs)) {
    for (const step of job.steps ?? []) {
      if (
        usesAction(step, 'download-artifact') &&
        (typeof step.with?.name !== 'string' ||
          step.with.pattern !== undefined ||
          step.with['merge-multiple'] !== undefined)
      ) {
        throw new Error(`${name} must download each artifact by name`);
      }
    }
  }
}

// Release archives contain a composio-<target>/ bundle with runtime support files next to the
// executable. Both the checked-in guide and the workflow-generated guide must preserve that
// directory contents and create the same two-directory layout as the installer.
const manualInstallGuides = [
  {
    label: 'INSTALL.md',
    source: requireMatch(
      installGuide,
      /## Manual Installation([\s\S]*?)## Verification/,
      'INSTALL.md manual installation section'
    ),
  },
  {
    label: 'build-cli-binaries.yml generated INSTALL.md',
    source: requireMatch(
      buildCliWorkflow,
      /## Manual Installation([\s\S]*?)## Usage/,
      'generated INSTALL.md manual installation section'
    ),
  },
];

for (const guide of manualInstallGuides) {
  if (!guide.source.includes('cp -Rp "$bundle"/. "$COMPOSIO_INSTALL_DIR/"')) {
    throw new Error(`${guide.label} must install the complete CLI release bundle`);
  }

  if (!guide.source.includes('mkdir -p "$COMPOSIO_BIN_DIR"')) {
    throw new Error(`${guide.label} must create the CLI entry-point directory`);
  }

  if (
    !guide.source.includes('ln -sf "$COMPOSIO_INSTALL_DIR/composio" "$COMPOSIO_BIN_DIR/composio"')
  ) {
    throw new Error(`${guide.label} must link the CLI entry point to the release bundle`);
  }
}

// The "latest stable" lookup must sort by numeric semver, not lexically: a lexical sort ranks
// @composio/cli@0.2.9 above 0.2.10 and would regress beta versioning once a patch hits 2 digits.
if (!resolveTargetScript.includes('map(tonumber)')) {
  throw new Error(
    'resolve-release-target.sh must sort releases by numeric semver (map(tonumber)), not lexically'
  );
}

if (!resolveTargetScript.includes('--exclude-drafts')) {
  throw new Error(
    'resolve-release-target.sh must exclude draft stable releases from beta base selection'
  );
}

if (!buildCliWorkflow.includes('RELEASE_TAG: ${{ needs.prepare.outputs.release_tag }}')) {
  throw new Error('CLI binary builds must receive the resolved GitHub release tag');
}

if (
  !cliBuildSharedScript.includes("Config.String('RELEASE_TAG')") ||
  !cliBuildSharedScript.includes('...buildCliReleaseVersionDefineArgs(env.releaseTag)')
) {
  throw new Error('CLI binary compilation must embed the resolved GitHub release version');
}

if (
  !buildCliWorkflow.includes(
    "- name: Verify binary version\n        if: matrix.target == 'bun-linux-x64'"
  )
) {
  throw new Error('CLI binary version verification must run only on a native target');
}

if (!buildCliWorkflow.includes('expected_version#@composio/cli@')) {
  throw new Error('CLI binary version verification must strip the release tag prefix');
}

// --- cli.install-health-check.yml: canary must exercise the failure-prone pinned path ---

// The bare no-arg `curl | bash` is asset-aware and self-heals to the previous good release, so
// the canary must additionally install the newest PUBLISHED release PINNED to actually catch a
// release shipped with missing assets.
//
// It must resolve the newest *published* GitHub release (drafts excluded), NOT `npm view`: npm's
// latest is bumped minutes before the binary workflow publishes the GitHub release, so pinning to
// it would 404 during the healthy publish gap and false-page.
if (installHealthCheck.includes('$(npm view')) {
  throw new Error(
    'cli.install-health-check.yml must not pin to npm (races ahead of the GitHub release)'
  );
}

if (!installHealthCheck.includes('gh release list')) {
  throw new Error(
    'cli.install-health-check.yml must resolve the newest published release (drafts excluded)'
  );
}

if (!installHealthCheck.includes('--repo "${{ github.repository }}"')) {
  throw new Error('cli.install-health-check.yml must pass repository context to gh release list');
}

if (!installHealthCheck.includes('--limit 1000')) {
  throw new Error(
    'cli.install-health-check.yml must look beyond the gh release list default limit'
  );
}

if (
  !installHealthCheck.includes('--exclude-drafts') ||
  !installHealthCheck.includes('--exclude-pre-releases')
) {
  throw new Error(
    'cli.install-health-check.yml must resolve the newest published release (drafts excluded)'
  );
}

if (installHealthCheck.includes('.[0].tagName')) {
  throw new Error('cli.install-health-check.yml must not let jq null bypass the empty tag guard');
}

if (!installHealthCheck.includes("| sed -n '1p'")) {
  throw new Error(
    'cli.install-health-check.yml must convert no matching release into empty output'
  );
}

if (!installHealthCheck.includes('sh -s -- "${{ steps.resolve.outputs.tag }}"')) {
  throw new Error('cli.install-health-check.yml must install the resolved tag via the pinned path');
}

if (!installHealthCheck.includes('echo "$HOME/.local/bin" >> "$GITHUB_PATH"')) {
  throw new Error('cli.install-health-check.yml must expose the installer entry-point directory');
}

if (!installHealthCheck.includes('test -L "$HOME/.local/bin/composio"')) {
  throw new Error('cli.install-health-check.yml must verify the installer entry-point symlink');
}

if (installHealthCheck.includes('rm -rf "$HOME/.composio"')) {
  throw new Error('cli.install-health-check.yml must preserve CLI user state between install legs');
}

// --- uninstall file lists: the hand-maintained copies must stay in sync ---

// The uninstall file list mirrors the release bundle layout and is duplicated in INSTALL.md,
// docs/content/docs/cli/installation.mdx, and cli.install-health-check.yml. Drift between them ships
// uninstall guidance (or a health-check reset) that leaves release artifacts behind.
function readUninstallEntries(source, command, label) {
  const block = requireMatch(
    source,
    new RegExp(`${command} \\\\\\n((?:[ \\t]*"[^"]+"(?: \\\\)?\\n)+)`),
    `${label} ${command} uninstall block`
  );

  return [...block.matchAll(/"([^"]+)"/g)].map(entry =>
    entry[1]
      .replace(/^\$install_dir\//, '')
      .replace(/^\$bin_dir\//, '')
      .replace(/^\$HOME\/\.composio\//, '')
      .replace(/^\$HOME\/\.local\/bin\//, '')
  );
}

const uninstallGuides = [
  { label: 'INSTALL.md', source: installGuide },
  { label: 'docs/content/docs/cli/installation.mdx', source: cliDocsGuide },
  { label: 'cli.install-health-check.yml', source: installHealthCheck },
].map(({ label, source }) => ({
  label,
  files: readUninstallEntries(source, 'rm -f', label),
  directories: readUninstallEntries(source, 'rm -rf', label),
}));

const [canonicalUninstall, ...mirroredUninstallGuides] = uninstallGuides;

// Guard the parser itself: a mis-anchored match must not pass vacuously.
if (
  !canonicalUninstall.files.includes('run-helpers-runtime.mjs') ||
  !canonicalUninstall.directories.includes('services')
) {
  throw new Error('INSTALL.md uninstall list must cover the release bundle layout');
}

for (const guide of mirroredUninstallGuides) {
  if (JSON.stringify(guide.files) !== JSON.stringify(canonicalUninstall.files)) {
    throw new Error(
      `${guide.label} uninstall file list drifted from INSTALL.md:\n` +
        `  ${guide.label}: ${JSON.stringify(guide.files)}\n` +
        `  INSTALL.md: ${JSON.stringify(canonicalUninstall.files)}`
    );
  }

  if (JSON.stringify(guide.directories) !== JSON.stringify(canonicalUninstall.directories)) {
    throw new Error(
      `${guide.label} uninstall directory list drifted from INSTALL.md:\n` +
        `  ${guide.label}: ${JSON.stringify(guide.directories)}\n` +
        `  INSTALL.md: ${JSON.stringify(canonicalUninstall.directories)}`
    );
  }
}

// Private workspaces still receive version bumps, but must never get release tags.
{
  const fixtureDir = mkdtempSync(join(tmpdir(), 'composio-private-release-'));
  const packages = [
    { directory: 'sdk', name: '@composio/core', private: false },
    { directory: 'example', name: 'release-example', private: true },
    { directory: 'test', name: '@e2e-tests/release', private: true },
  ];

  try {
    mkdirSync(join(fixtureDir, '.changeset'), { recursive: true });
    writeFileSync(
      join(fixtureDir, 'package.json'),
      JSON.stringify({ name: 'private-release-fixture', private: true, workspaces: ['packages/*'] })
    );
    writeFileSync(join(fixtureDir, 'pnpm-workspace.yaml'), "packages:\n  - 'packages/*'\n");
    writeFileSync(
      join(fixtureDir, '.changeset/config.json'),
      JSON.stringify({ ...changesetConfig, changelog: false, fixed: [], ignore: [] })
    );
    writeFileSync(
      join(fixtureDir, '.changeset/release.md'),
      ['---', ...packages.map(pkg => `"${pkg.name}": patch`), '---', '', 'Release fixture.'].join(
        '\n'
      )
    );

    for (const pkg of packages) {
      const directory = join(fixtureDir, 'packages', pkg.directory);

      mkdirSync(directory, { recursive: true });
      writeFileSync(
        join(directory, 'package.json'),
        JSON.stringify({ name: pkg.name, version: '0.1.0', private: pkg.private })
      );
    }

    const commands = [
      [changesetBinPath, ['version']],
      ['git', ['init', '--quiet', '--initial-branch=next']],
      ['git', ['config', 'user.name', 'Release test']],
      ['git', ['config', 'user.email', 'release-test@example.invalid']],
      ['git', ['add', '.']],
      ['git', ['commit', '-qm', 'Prepare fixture']],
      ['git', ['tag', '@e2e-tests/release@0.1.0']],
      [changesetBinPath, ['tag']],
    ] as const;

    for (const [command, args] of commands) {
      const result = spawnSync(command, args, { cwd: fixtureDir, encoding: 'utf8' });

      if (result.status !== 0) {
        throw new Error(
          `private release fixture failed: ${command} ${args.join(' ')}\n${result.stderr}`
        );
      }
    }

    for (const pkg of packages) {
      const manifest = JSON.parse(
        readFileSync(join(fixtureDir, 'packages', pkg.directory, 'package.json'), 'utf8')
      );

      if (manifest.version !== '0.1.1') {
        throw new Error(`release must still version ${pkg.name}, got ${manifest.version}`);
      }
    }

    const tags = spawnSync('git', ['tag', '--list'], { cwd: fixtureDir, encoding: 'utf8' });

    if (
      tags.status !== 0 ||
      tags.stdout.trim() !== '@composio/core@0.1.1\n@e2e-tests/release@0.1.0'
    ) {
      throw new Error(
        `release must tag only public SDK updates and preserve existing tags, got:\n${tags.stdout}`
      );
    }
  } finally {
    rmSync(fixtureDir, { recursive: true, force: true });
  }
}

// A core minor release must not force every provider package to 1.0.0 while the
// provider peer range still accepts the new core version. This protects the
// @composio/core 0.10.0 → 0.11.0 release train from accidentally promoting
// provider packages from 0.9.x to 1.0.0.
{
  const fixtureDir = mkdtempSync(join(tmpdir(), 'composio-changeset-peer-'));

  try {
    mkdirSync(join(fixtureDir, '.changeset'), { recursive: true });
    mkdirSync(join(fixtureDir, 'packages/core'), { recursive: true });
    mkdirSync(join(fixtureDir, 'packages/openai'), { recursive: true });

    writeFileSync(
      join(fixtureDir, 'package.json'),
      JSON.stringify(
        {
          name: 'changeset-peer-fixture',
          private: true,
          workspaces: ['packages/*'],
        },
        null,
        2
      )
    );
    writeFileSync(join(fixtureDir, 'pnpm-workspace.yaml'), "packages:\n  - 'packages/*'\n");
    writeFileSync(
      join(fixtureDir, '.changeset/config.json'),
      JSON.stringify(
        {
          changelog: false,
          commit: false,
          fixed: [],
          linked: [],
          access: 'restricted',
          baseBranch: 'next',
          updateInternalDependencies: 'patch',
          ___experimentalUnsafeOptions_WILL_CHANGE_IN_PATCH: {
            onlyUpdatePeerDependentsWhenOutOfRange: true,
          },
          ignore: [],
        },
        null,
        2
      )
    );
    writeFileSync(
      join(fixtureDir, '.changeset/core-minor-provider-patch.md'),
      [
        '---',
        '"@composio/core": minor',
        '"@composio/openai": patch',
        '---',
        '',
        'Release a core minor and a provider patch without forcing a provider major.',
        '',
      ].join('\n')
    );
    writeFileSync(
      join(fixtureDir, 'packages/core/package.json'),
      JSON.stringify(
        {
          name: '@composio/core',
          version: '0.10.0',
        },
        null,
        2
      )
    );
    writeFileSync(
      join(fixtureDir, 'packages/openai/package.json'),
      JSON.stringify(
        {
          name: '@composio/openai',
          version: '0.9.2',
          peerDependencies: {
            '@composio/core': '>=0.10.0 <1.0.0',
          },
          devDependencies: {
            '@composio/core': 'workspace:*',
          },
        },
        null,
        2
      )
    );

    const result = spawnSync(changesetBinPath, ['version'], {
      cwd: fixtureDir,
      encoding: 'utf8',
      env: process.env,
    });

    if (result.status !== 0) {
      throw new Error(
        `changeset peer-dependent fixture failed\nstdout:\n${result.stdout}\nstderr:\n${result.stderr}`
      );
    }

    const coreFixturePackage = JSON.parse(
      readFileSync(join(fixtureDir, 'packages/core/package.json'), 'utf8')
    );
    const providerFixturePackage = JSON.parse(
      readFileSync(join(fixtureDir, 'packages/openai/package.json'), 'utf8')
    );

    if (coreFixturePackage.version !== '0.11.0') {
      throw new Error(`fixture core version should be 0.11.0, got ${coreFixturePackage.version}`);
    }

    if (providerFixturePackage.version !== '0.9.3') {
      throw new Error(
        `fixture provider version should remain on the 0.9.x train as 0.9.3, got ${providerFixturePackage.version}`
      );
    }

    if (providerFixturePackage.peerDependencies['@composio/core'] !== '>=0.10.0 <1.0.0') {
      throw new Error(
        `fixture provider peer range should still accept core 0.11.0 without widening, got ${providerFixturePackage.peerDependencies['@composio/core']}`
      );
    }
  } finally {
    rmSync(fixtureDir, { recursive: true, force: true });
  }
}

// Entering the core 1.0 beta must leave stable providers unversioned when their
// peer range explicitly accepts the prerelease. Providers should use the beta
// only when consumers install it at the workspace root.
{
  const fixtureDir = mkdtempSync(join(tmpdir(), 'composio-changeset-beta-peer-'));

  try {
    mkdirSync(join(fixtureDir, '.changeset'), { recursive: true });
    mkdirSync(join(fixtureDir, 'packages/core'), { recursive: true });
    mkdirSync(join(fixtureDir, 'packages/openai'), { recursive: true });

    writeFileSync(
      join(fixtureDir, 'package.json'),
      JSON.stringify(
        {
          name: 'changeset-beta-peer-fixture',
          private: true,
          workspaces: ['packages/*'],
        },
        null,
        2
      )
    );
    writeFileSync(join(fixtureDir, 'pnpm-workspace.yaml'), "packages:\n  - 'packages/*'\n");
    writeFileSync(
      join(fixtureDir, '.changeset/config.json'),
      JSON.stringify(
        {
          changelog: false,
          commit: false,
          fixed: [],
          linked: [],
          access: 'restricted',
          baseBranch: 'next',
          updateInternalDependencies: 'patch',
          ___experimentalUnsafeOptions_WILL_CHANGE_IN_PATCH: {
            onlyUpdatePeerDependentsWhenOutOfRange: true,
          },
          ignore: [],
        },
        null,
        2
      )
    );
    writeFileSync(
      join(fixtureDir, '.changeset/pre.json'),
      JSON.stringify(
        {
          mode: 'pre',
          tag: 'beta',
          initialVersions: {
            '@composio/core': '0.18.0',
            '@composio/openai': '0.12.1',
          },
          changesets: [],
        },
        null,
        2
      )
    );
    writeFileSync(
      join(fixtureDir, '.changeset/core-beta.md'),
      ['---', '"@composio/core": major', '---', '', 'Release the core 1.0 beta.', ''].join('\n')
    );
    writeFileSync(
      join(fixtureDir, 'packages/core/package.json'),
      JSON.stringify(
        {
          name: '@composio/core',
          version: '0.18.0',
        },
        null,
        2
      )
    );
    writeFileSync(
      join(fixtureDir, 'packages/openai/package.json'),
      JSON.stringify(
        {
          name: '@composio/openai',
          version: '0.12.1',
          peerDependencies: {
            '@composio/core': '>=0.10.0 <1.0.0 || >=1.0.0-beta.0 <1.0.0',
          },
          devDependencies: {
            '@composio/core': 'workspace:*',
          },
        },
        null,
        2
      )
    );

    const result = spawnSync(changesetBinPath, ['version'], {
      cwd: fixtureDir,
      encoding: 'utf8',
      env: process.env,
    });

    if (result.status !== 0) {
      throw new Error(
        `changeset beta peer fixture failed\nstdout:\n${result.stdout}\nstderr:\n${result.stderr}`
      );
    }

    const coreFixturePackage = JSON.parse(
      readFileSync(join(fixtureDir, 'packages/core/package.json'), 'utf8')
    );
    const providerFixturePackage = JSON.parse(
      readFileSync(join(fixtureDir, 'packages/openai/package.json'), 'utf8')
    );

    if (coreFixturePackage.version !== '1.0.0-beta.0') {
      throw new Error(
        `fixture core version should be 1.0.0-beta.0, got ${coreFixturePackage.version}`
      );
    }

    if (providerFixturePackage.version !== '0.12.1') {
      throw new Error(
        `fixture provider should stay at 0.12.1, got ${providerFixturePackage.version}`
      );
    }
  } finally {
    rmSync(fixtureDir, { recursive: true, force: true });
  }
}

// --- resolve-release-target.sh: executable tests for the release-target branching ---
//
// The script shells out to `gh` and `curl`; we stub both on PATH and feed fixtures, so these
// exercise the real branching/version logic (not just substring presence). `jq`/`python3` stay
// real because the script's correctness depends on them.

const FAKE_GH = `#!/usr/bin/env bash
set -euo pipefail
if [[ "\${1:-}" == "release" && "\${2:-}" == "list" ]]; then
  shift 2
  jqexpr=""
  exclude_drafts=false
  limit=""
  while [[ \$# -gt 0 ]]; do
    if [[ "\$1" == "--exclude-drafts" ]]; then exclude_drafts=true; shift; continue; fi
    if [[ "\$1" == "--limit" ]]; then limit="\$2"; shift 2; continue; fi
    if [[ "\$1" == "--jq" ]]; then jqexpr="\$2"; shift 2; continue; fi
    shift
  done
  if [[ "\$exclude_drafts" != "true" ]]; then
    echo "release list must pass --exclude-drafts" >&2
    exit 1
  fi
  if [[ "\$limit" != "1000" ]]; then
    echo "release list must pass --limit 1000" >&2
    exit 1
  fi
  jq -r '[.[] | select(.isDraft != true)] | '"\$jqexpr" "\$GH_RELEASES_FIXTURE"
  exit 0
fi
if [[ "\${1:-}" == "release" && "\${2:-}" == "view" ]]; then
  # An existing release: echo its isDraft flag. Unset fixture ⇒ exit non-zero (release absent).
  if [[ -n "\${GH_VIEW_ISDRAFT:-}" ]]; then
    echo "\$GH_VIEW_ISDRAFT"
    exit 0
  fi
  exit 1
fi
echo "unexpected gh invocation: \$*" >&2
exit 1
`;

// Routes by URL: the release by tag and the commit a tag names.
const FAKE_CURL = `#!/usr/bin/env bash
set -euo pipefail
url="\${@: -1}"
case "\$url" in
  */releases/tags/*) cat "\$CURL_FIXTURE" ;;
  */commits/*) printf '{"sha":"%s"}\\n' "\$CURL_TAG_SHA" ;;
  *) echo "unexpected curl \$url" >&2; exit 1 ;;
esac
`;

// A promotion checks the beta's commit against next's git history, so the resolver runs in a
// small repository shaped like next:
//
//   next:     c0 ── c1 ── merge ── c2          (later: c2 ── c3, not yet on next)
//               \         /
//   feature:    f1 ── f2                      (stray: c0 ── s1, never merged)
const resolverRepo = mkdtempSync(join(tmpdir(), 'composio-resolver-repo-'));
process.on('exit', () => rmSync(resolverRepo, { recursive: true, force: true }));

function fixtureGit(...args) {
  const result = spawnSync('git', args, {
    cwd: resolverRepo,
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_AUTHOR_NAME: 'fixture',
      GIT_AUTHOR_EMAIL: 'fixture@example.com',
      GIT_COMMITTER_NAME: 'fixture',
      GIT_COMMITTER_EMAIL: 'fixture@example.com',
    },
  });

  if (result.status !== 0) {
    throw new Error(`git ${args.join(' ')} failed in the resolver fixture: ${result.stderr}`);
  }

  return result.stdout.trim();
}

function fixtureCommit(message) {
  fixtureGit('commit', '-q', '--allow-empty', '-m', message);

  return fixtureGit('rev-parse', 'HEAD');
}

fixtureGit('init', '-q', '-b', 'next');
fixtureCommit('c0');
fixtureGit('checkout', '-q', '-b', 'stray');
const STRAY_SHA = fixtureCommit('s1');
fixtureGit('checkout', '-q', '-b', 'feature', 'next');
const FEATURE_SHA = fixtureCommit('f1');
fixtureCommit('f2');
fixtureGit('checkout', '-q', 'next');
const BETA_SHA = fixtureCommit('c1');
fixtureGit('merge', '-q', '--no-ff', '-m', 'merge feature', 'feature');
const MERGE_SHA = fixtureGit('rev-parse', 'HEAD');
const NEXT_SHA = fixtureCommit('c2');
fixtureGit('checkout', '-q', '-b', 'later');
const LATER_SHA = fixtureCommit('c3');
fixtureGit('checkout', '-q', 'next');

function parseOutputs(text) {
  const outputs = {};

  for (const line of text.split('\n')) {
    const idx = line.indexOf('=');

    if (idx === -1) continue;

    outputs[line.slice(0, idx)] = line.slice(idx + 1);
  }

  return outputs;
}

function runResolver({ env, releasesFixture, curlFixture, ghViewIsDraft, cwd = resolverRepo }) {
  const fakeBin = mkdtempSync(join(tmpdir(), 'composio-fakebin-'));
  const workdir = mkdtempSync(join(tmpdir(), 'composio-resolver-'));

  try {
    for (const [name, body] of [
      ['gh', FAKE_GH],
      ['curl', FAKE_CURL],
    ]) {
      const p = join(fakeBin, name);

      writeFileSync(p, body);
      chmodSync(p, 0o755);
    }

    const outputPath = join(workdir, 'github_output');

    writeFileSync(outputPath, '');

    const fixtures = {};

    if (releasesFixture !== undefined) {
      const fixturePath = join(workdir, 'releases.json');

      writeFileSync(fixturePath, JSON.stringify(releasesFixture));
      fixtures.GH_RELEASES_FIXTURE = fixturePath;
    }

    if (curlFixture !== undefined) {
      const fixturePath = join(workdir, 'curl.json');

      writeFileSync(fixturePath, JSON.stringify(curlFixture));
      fixtures.CURL_FIXTURE = fixturePath;
    }

    if (ghViewIsDraft !== undefined) fixtures.GH_VIEW_ISDRAFT = ghViewIsDraft;

    const result = spawnSync('bash', [resolveTargetScriptPath], {
      cwd,
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${fakeBin}:${process.env.PATH}`,
        GITHUB_OUTPUT: outputPath,
        ...fixtures,
        ...env,
      },
    });
    const output = readFileSync(outputPath, 'utf8');

    return { ...result, output, outputs: parseOutputs(output) };
  } finally {
    rmSync(fakeBin, { recursive: true, force: true });
    rmSync(workdir, { recursive: true, force: true });
  }
}

// Pushes to next are always betas, regardless of private package metadata.
{
  const r = runResolver({
    env: {
      EVENT_NAME: 'push',
      REPOSITORY: 'ComposioHQ/composio',
      RUN_NUMBER: '43',
      COMMIT_SHA: 'deadbeef',
    },
    releasesFixture: [{ tagName: '@composio/cli@0.2.33', isPrerelease: false }],
  });

  if (r.status !== 0) {
    throw new Error(`resolve-release-target.sh push failed\nstderr:\n${r.stderr}`);
  }

  if (r.outputs.release_tag !== '@composio/cli@0.2.34-beta.43') {
    throw new Error(`push must produce the next rolling beta, got ${r.outputs.release_tag}`);
  }

  if (r.outputs.prerelease !== 'true') {
    throw new Error('push must never publish a stable release directly');
  }

  if (
    r.outputs.mode !== 'beta' ||
    r.outputs.build_sha !== 'deadbeef' ||
    r.outputs.soak_hours !== '48'
  ) {
    throw new Error(`push must build its own commit as a beta, got ${r.output}`);
  }
}

// A beta built off next could not be signed, so the dispatch is refused before any build.
{
  const r = runResolver({
    env: {
      EVENT_NAME: 'workflow_dispatch',
      ACTION_INPUT: 'build-beta',
      REF_TYPE: 'branch',
      REF_NAME: 'feature/x',
      REPOSITORY: 'ComposioHQ/composio',
      RUN_NUMBER: '47',
      COMMIT_SHA: 'deadbeef',
    },
    releasesFixture: [{ tagName: '@composio/cli@0.2.33', isPrerelease: false }],
  });

  if (r.status === 0 || !r.stderr.includes('must be dispatched from next')) {
    throw new Error('build-beta must reject a dispatch from a branch other than next');
  }
}

// urgent waives the soak of a stable promotion only.
{
  const r = runResolver({
    env: {
      EVENT_NAME: 'workflow_dispatch',
      ACTION_INPUT: 'build-beta',
      URGENT_INPUT: 'true',
      REF_TYPE: 'branch',
      REF_NAME: 'next',
      REPOSITORY: 'ComposioHQ/composio',
      RUN_NUMBER: '48',
      COMMIT_SHA: 'deadbeef',
    },
    releasesFixture: [{ tagName: '@composio/cli@0.2.33', isPrerelease: false }],
  });

  if (r.status === 0 || !r.stderr.includes('urgent applies only to promote-stable')) {
    throw new Error('urgent must be refused outside promote-stable');
  }
}

// Release owners can choose an intentional minor/major base without changing package.json.
{
  const r = runResolver({
    env: {
      EVENT_NAME: 'workflow_dispatch',
      ACTION_INPUT: 'build-beta',
      VERSION_INPUT: '0.3.0',
      REF_TYPE: 'branch',
      REF_NAME: 'next',
      REPOSITORY: 'ComposioHQ/composio',
      RUN_NUMBER: '44',
      COMMIT_SHA: 'deadbeef',
    },
    releasesFixture: [{ tagName: '@composio/cli@0.2.33', isPrerelease: false }],
  });

  if (r.status !== 0) {
    throw new Error(`explicitly versioned build-beta failed\nstderr:\n${r.stderr}`);
  }

  if (r.outputs.release_tag !== '@composio/cli@0.3.0-beta.44') {
    throw new Error(`explicit build-beta version was not honored: ${r.outputs.release_tag}`);
  }
}

{
  const r = runResolver({
    env: {
      EVENT_NAME: 'workflow_dispatch',
      ACTION_INPUT: 'build-beta',
      VERSION_INPUT: '0.2.33',
      REF_TYPE: 'branch',
      REF_NAME: 'next',
      REPOSITORY: 'ComposioHQ/composio',
      RUN_NUMBER: '45',
      COMMIT_SHA: 'deadbeef',
    },
    releasesFixture: [{ tagName: '@composio/cli@0.2.33', isPrerelease: false }],
  });

  if (r.status === 0 || !r.stderr.includes('must be newer than latest stable')) {
    throw new Error('build-beta must reject an explicit version at or below latest stable');
  }
}

{
  const r = runResolver({
    env: {
      EVENT_NAME: 'workflow_dispatch',
      ACTION_INPUT: 'build-beta',
      VERSION_INPUT: 'next',
      REF_TYPE: 'branch',
      REF_NAME: 'next',
      REPOSITORY: 'ComposioHQ/composio',
      RUN_NUMBER: '46',
      COMMIT_SHA: 'deadbeef',
    },
  });

  if (r.status === 0 || !r.stderr.includes('Beta version must match')) {
    throw new Error('build-beta must reject a non-semver explicit version');
  }
}

// build-beta bumps off the NUMERIC-latest stable release. The fixture deliberately interleaves
// 0.2.10 and 0.2.9: a lexical sort would pick 0.2.9 and resolve 0.2.10 here — regression lock.
{
  const r = runResolver({
    env: {
      EVENT_NAME: 'workflow_dispatch',
      ACTION_INPUT: 'build-beta',
      REF_TYPE: 'branch',
      REF_NAME: 'next',
      REPOSITORY: 'ComposioHQ/composio',
      RUN_NUMBER: '42',
      COMMIT_SHA: 'deadbeef',
    },
    releasesFixture: [
      { tagName: '@composio/cli@0.2.2', isPrerelease: false },
      { tagName: '@composio/cli@0.2.10', isPrerelease: false },
      { tagName: '@composio/cli@0.2.9', isPrerelease: false },
      // Draft stables must not become the base for rolling betas.
      { tagName: '@composio/cli@0.2.11', isPrerelease: false, isDraft: true },
      { tagName: '@composio/cli@0.3.0-beta.1', isPrerelease: true },
    ],
  });

  if (r.status !== 0) {
    throw new Error(`resolve-release-target.sh build-beta failed\nstderr:\n${r.stderr}`);
  }

  if (r.outputs.release_version !== '0.2.11') {
    throw new Error(
      `build-beta must bump off the numeric-latest stable (0.2.10 → 0.2.11), got release_version=${r.outputs.release_version}. A lexical sort would regress.`
    );
  }

  if (r.outputs.release_tag !== '@composio/cli@0.2.11-beta.42') {
    throw new Error(`build-beta release_tag wrong: ${r.outputs.release_tag}`);
  }

  if (r.outputs.prerelease !== 'true' || r.outputs.make_latest !== 'false') {
    throw new Error('build-beta must emit prerelease=true and make_latest=false');
  }
}

// withdraw-stable marks a stable release as a prerelease. Betas cut after it must still be
// numbered above it, or `upgrade --beta` keeps resolving the withdrawn version and the betas
// can never be promoted past it.
{
  const withdrawnFixture = [
    { tagName: '@composio/cli@0.7.0', isPrerelease: false },
    { tagName: '@composio/cli@0.7.1', isPrerelease: true },
    { tagName: '@composio/cli@0.7.1-beta.40', isPrerelease: true },
  ];

  const betaEnv = (overrides = {}) => ({
    EVENT_NAME: 'workflow_dispatch',
    ACTION_INPUT: 'build-beta',
    REF_TYPE: 'branch',
    REF_NAME: 'next',
    REPOSITORY: 'ComposioHQ/composio',
    RUN_NUMBER: '44',
    COMMIT_SHA: 'deadbeef',
    ...overrides,
  });

  const rolling = runResolver({ env: betaEnv(), releasesFixture: withdrawnFixture });
  const belowWithdrawn = runResolver({
    env: betaEnv({ VERSION_INPUT: '0.7.1' }),
    releasesFixture: withdrawnFixture,
  });

  if (rolling.status !== 0 || rolling.outputs.release_tag !== '@composio/cli@0.7.2-beta.44') {
    throw new Error(
      `a beta after a withdrawn stable must be numbered above it, got ${rolling.outputs.release_tag}: ${rolling.stderr}`
    );
  }

  if (
    belowWithdrawn.status === 0 ||
    !belowWithdrawn.stderr.includes('must be newer than latest stable 0.7.1')
  ) {
    throw new Error(
      `an explicit beta version must be newer than a withdrawn stable: ${belowWithdrawn.stderr}`
    );
  }
}

const promoteEnv = (overrides = {}) => ({
  EVENT_NAME: 'workflow_dispatch',
  ACTION_INPUT: 'promote-stable',
  TAG_INPUT: '@composio/cli@0.3.0-beta.5',
  REF_TYPE: 'branch',
  REF_NAME: 'next',
  GITHUB_TOKEN: 'fake-token',
  REPOSITORY: 'ComposioHQ/composio',
  RUN_NUMBER: '1',
  COMMIT_SHA: NEXT_SHA,
  CURL_TAG_SHA: BETA_SHA,
  ...overrides,
});

// promote-stable runs from next with the beta tag as an input. A dispatch at a tag would run
// the workflow file from that tag's commit, which could come from any branch.
for (const ref of [
  { REF_TYPE: 'tag', REF_NAME: '@composio/cli@0.3.0-beta.5' },
  { REF_TYPE: 'branch', REF_NAME: 'feature/x' },
]) {
  const r = runResolver({
    env: promoteEnv(ref),
    curlFixture: { prerelease: true, target_commitish: BETA_SHA },
  });

  if (r.status === 0 || !r.stderr.includes('must be dispatched from next')) {
    throw new Error(`promote-stable must reject a dispatch from ${ref.REF_TYPE} ${ref.REF_NAME}`);
  }
}

{
  const r = runResolver({
    env: promoteEnv({ TAG_INPUT: '@composio/cli@0.3.0' }),
    curlFixture: { prerelease: true, target_commitish: BETA_SHA },
  });

  if (r.status === 0 || !r.stderr.includes('promote-stable needs tag=')) {
    throw new Error('promote-stable must require a beta tag input');
  }
}

// promote-stable must REFUSE a tag that is already published (isDraft=false) and emit nothing.
{
  const r = runResolver({
    env: promoteEnv(),
    curlFixture: { prerelease: true, target_commitish: BETA_SHA },
    ghViewIsDraft: 'false',
  });

  if (r.status === 0) {
    throw new Error('promote-stable must refuse an already-published stable tag');
  }

  if (!r.stderr.includes('already published')) {
    throw new Error(`promote-stable refusal must explain itself\nstderr:\n${r.stderr}`);
  }

  if (r.output.trim() !== '') {
    throw new Error('a refused promotion must not emit release outputs');
  }
}

// promote-stable happy path: next has moved past the beta, and the build uses the beta's commit.
{
  const r = runResolver({
    env: promoteEnv(),
    releasesFixture: [
      { tagName: '@composio/cli@0.2.33', isPrerelease: false },
      { tagName: '@composio/cli@0.3.0-beta.5', isPrerelease: true },
    ],
    curlFixture: { prerelease: true, target_commitish: BETA_SHA },
    // ghViewIsDraft unset ⇒ `gh release view` exits non-zero ⇒ no existing release to refuse.
  });

  if (r.status !== 0) {
    throw new Error(`resolve-release-target.sh promote-stable failed\nstderr:\n${r.stderr}`);
  }

  if (r.outputs.release_tag !== '@composio/cli@0.3.0' || r.outputs.release_version !== '0.3.0') {
    throw new Error(`promote-stable must strip the -beta suffix, got ${r.outputs.release_tag}`);
  }

  if (r.outputs.prerelease !== 'false' || r.outputs.make_latest !== 'true') {
    throw new Error('promote-stable must emit prerelease=false and make_latest=true');
  }

  if (r.outputs.previous_stable_tag !== '@composio/cli@0.2.33') {
    throw new Error('promote-stable must start release notes at the previous published stable tag');
  }

  if (r.outputs.build_sha !== BETA_SHA || r.outputs.mode !== 'stable') {
    throw new Error(`promote-stable must build the beta's commit, not next's head: ${r.output}`);
  }

  if (r.outputs.soak_hours !== '48') {
    throw new Error(
      `a stable promotion must soak 48 hours by default, got ${r.outputs.soak_hours}`
    );
  }

  if ('checkout_ref' in r.outputs) {
    throw new Error('promote-stable must not emit an input-derived checkout ref');
  }
}

{
  const r = runResolver({
    env: promoteEnv({ URGENT_INPUT: 'true' }),
    releasesFixture: [{ tagName: '@composio/cli@0.2.33', isPrerelease: false }],
    curlFixture: { prerelease: true, target_commitish: BETA_SHA },
  });

  if (r.status !== 0 || r.outputs.soak_hours !== '0') {
    throw new Error(`urgent promotion must sign soak_hours 0: ${r.stderr}${r.output}`);
  }
}

// Each of these must fail before any build can run from the selected commit.
const refusedPromotions = [
  {
    label: 'a beta release that is not a prerelease',
    curlFixture: { prerelease: false, target_commitish: BETA_SHA },
    message: 'is not a beta prerelease',
  },
  {
    label: 'a beta tag whose release targets another commit',
    curlFixture: { prerelease: true, target_commitish: 'c'.repeat(40) },
    message: 'but its release targets',
  },
  {
    label: 'a beta commit that next does not contain',
    env: { CURL_TAG_SHA: STRAY_SHA },
    curlFixture: { prerelease: true, target_commitish: STRAY_SHA },
    message: "is not on next's first-parent history",
  },
  {
    label: 'a beta commit ahead of next',
    env: { CURL_TAG_SHA: LATER_SHA },
    curlFixture: { prerelease: true, target_commitish: LATER_SHA },
    message: "is not on next's first-parent history",
  },
  // An ancestor of next that never was its tip: a commit inside a merged branch.
  {
    label: 'a beta commit from inside a merged branch',
    env: { CURL_TAG_SHA: FEATURE_SHA },
    curlFixture: { prerelease: true, target_commitish: FEATURE_SHA },
    message: "is not on next's first-parent history",
  },
  {
    label: 'a dispatch commit missing from the checkout',
    env: { COMMIT_SHA: 'b'.repeat(40) },
    curlFixture: { prerelease: true, target_commitish: BETA_SHA },
    message: 'is not in the checkout',
  },
];

for (const refused of refusedPromotions) {
  const r = runResolver({ env: promoteEnv(refused.env), curlFixture: refused.curlFixture });

  if (r.status === 0 || !r.stderr.includes(refused.message) || r.outputs.build_sha) {
    throw new Error(`promote-stable must refuse ${refused.label}\nstderr:\n${r.stderr}`);
  }
}

// A beta built from the push of a merge commit is on next's first-parent history.
{
  const r = runResolver({
    env: promoteEnv({ CURL_TAG_SHA: MERGE_SHA }),
    releasesFixture: [{ tagName: '@composio/cli@0.2.33', isPrerelease: false }],
    curlFixture: { prerelease: true, target_commitish: MERGE_SHA },
  });

  if (r.status !== 0 || r.outputs.build_sha !== MERGE_SHA) {
    throw new Error(
      `promote-stable must accept a merge commit pushed to next\nstderr:\n${r.stderr}`
    );
  }
}

// A shallow clone hides history, so the check refuses it instead of reading a partial answer.
{
  const shallowDir = mkdtempSync(join(tmpdir(), 'composio-resolver-shallow-'));
  const noRepoDir = mkdtempSync(join(tmpdir(), 'composio-resolver-norepo-'));

  try {
    const clone = spawnSync(
      'git',
      ['clone', '-q', '--depth', '1', '--branch', 'next', `file://${resolverRepo}`, shallowDir],
      { encoding: 'utf8' }
    );

    if (clone.status !== 0) {
      throw new Error(`could not make a shallow clone of the resolver fixture: ${clone.stderr}`);
    }

    for (const cwd of [shallowDir, noRepoDir]) {
      const r = runResolver({
        env: promoteEnv(),
        curlFixture: { prerelease: true, target_commitish: BETA_SHA },
        cwd,
      });

      if (r.status === 0 || !r.stderr.includes('is shallow or not a git repository')) {
        throw new Error(
          `promote-stable must refuse a checkout without full history\nstderr:\n${r.stderr}`
        );
      }
    }
  } finally {
    rmSync(shallowDir, { recursive: true, force: true });
    rmSync(noRepoDir, { recursive: true, force: true });
  }
}

// withdraw-stable names a published stable tag and builds nothing.
{
  const withdrawEnv = (overrides = {}) => ({
    EVENT_NAME: 'workflow_dispatch',
    ACTION_INPUT: 'withdraw-stable',
    TAG_INPUT: '@composio/cli@0.3.0',
    REF_TYPE: 'branch',
    REF_NAME: 'next',
    REPOSITORY: 'ComposioHQ/composio',
    RUN_NUMBER: '1',
    COMMIT_SHA: NEXT_SHA,
    ...overrides,
  });

  const r = runResolver({ env: withdrawEnv(), ghViewIsDraft: 'false' });

  if (
    r.status !== 0 ||
    r.outputs.mode !== 'withdraw' ||
    r.outputs.release_tag !== '@composio/cli@0.3.0' ||
    r.outputs.build_sha
  ) {
    throw new Error(`withdraw-stable must resolve the tag to withdraw: ${r.stderr}${r.output}`);
  }

  const beta = runResolver({
    env: withdrawEnv({ TAG_INPUT: '@composio/cli@0.3.0-beta.5' }),
    ghViewIsDraft: 'false',
  });
  const unpublished = runResolver({ env: withdrawEnv() });
  const fromTag = runResolver({
    env: withdrawEnv({ REF_TYPE: 'tag', REF_NAME: '@composio/cli@0.3.0' }),
    ghViewIsDraft: 'false',
  });

  if (beta.status === 0 || unpublished.status === 0 || fromTag.status === 0) {
    throw new Error(
      'withdraw-stable must refuse a beta tag, an unpublished tag, or a tag dispatch'
    );
  }
}

// --- release signing: throwaway keys made for this run, never a real one ---

const signingFixtureDir = mkdtempSync(join(tmpdir(), 'composio-release-signing-'));

try {
  const openssl = (...args: string[]) => {
    const result = spawnSync('openssl', args, { encoding: 'utf8' });

    if (result.status !== 0) {
      throw new Error(`openssl ${args.join(' ')} failed: ${result.stderr}`);
    }
  };

  const roles = ['beta', 'stable', 'recovery'] as const;
  const testKeys = Object.fromEntries(
    roles.map(role => {
      const privatePath = join(signingFixtureDir, `${role}.key`);
      const publicPath = join(signingFixtureDir, `${role}.pub`);

      openssl(
        'genpkey',
        '-algorithm',
        'RSA',
        '-pkeyopt',
        'rsa_keygen_bits:2048',
        '-out',
        privatePath
      );
      openssl('pkey', '-in', privatePath, '-pubout', '-out', publicPath);

      return [role, { privatePem: readFileSync(privatePath, 'utf8'), publicPath }];
    })
  );
  const pinnedKeysPath = join(signingFixtureDir, 'release-keys.pem');

  writeFileSync(
    pinnedKeysPath,
    roles.map(role => `# role ${role}\n${readFileSync(testKeys[role].publicPath, 'utf8')}`).join('')
  );

  const verifiesWith = (role: string, file: string) =>
    spawnSync(
      'openssl',
      ['dgst', '-sha256', '-verify', testKeys[role].publicPath, '-signature', `${file}.sig`, file],
      { encoding: 'utf8' }
    ).status === 0;

  const sha256 = (bytes: string | Buffer) => createHash('sha256').update(bytes).digest('hex');

  const releaseScript = (name: string) =>
    fileURLToPath(new URL(`../.github/scripts/cli-release/${name}`, import.meta.url));

  const runReleaseScript = (name: string, env: Record<string, string>, fakeBin?: string) => {
    const scriptEnv = { ...process.env };

    if (fakeBin) scriptEnv.PATH = `${fakeBin}:${process.env.PATH}`;

    return spawnSync('bash', [releaseScript(name)], {
      encoding: 'utf8',
      env: { ...scriptEnv, PINNED_KEYS: pinnedKeysPath, ...env },
    });
  };

  const archives = [
    { name: 'composio-darwin-aarch64.zip', bytes: 'darwin archive\n' },
    { name: 'composio-linux-x64.zip', bytes: 'linux archive\n' },
    { name: 'composio-skill.zip', bytes: 'skill archive\n' },
  ];

  const renderManifest = ({ version, channel, soakHours = 48, files = archives }) =>
    [
      'composio-cli release manifest v1',
      'product composio-cli',
      `version ${version}`,
      `channel ${channel}`,
      'released_at 2026-12-20T10:00:00Z',
      `soak_hours ${soakHours}`,
      ...files.map(
        ({ name, bytes }) => `file ${name} ${sha256(bytes)} ${Buffer.byteLength(bytes)}`
      ),
    ].join('\n') + '\n';

  // sign-release-manifest.sh: the signer checks the manifest against this run's release.
  let manifestCase = 0;

  const signManifest = ({ manifest, env }) => {
    const path = join(signingFixtureDir, `manifest-${manifestCase++}.txt`);

    writeFileSync(path, manifest);
    const result = runReleaseScript('sign-release-manifest.sh', {
      MANIFEST: path,
      MANIFEST_SHA256: sha256(manifest),
      SOAK_HOURS: '48',
      RELEASED_AT: '2026-12-21T09:30:00Z',
      ...env,
    });

    return { ...result, path, signed: existsSync(`${path}.sig`) };
  };

  {
    const beta = signManifest({
      manifest: renderManifest({ version: '0.7.0-beta.3', channel: 'beta' }),
      env: {
        RELEASE_TAG: '@composio/cli@0.7.0-beta.3',
        SIGNING_ROLE: 'beta',
        SIGNING_KEY: testKeys.beta.privatePem,
      },
    });

    if (
      beta.status !== 0 ||
      !verifiesWith('beta', beta.path) ||
      verifiesWith('stable', beta.path)
    ) {
      throw new Error(`a beta manifest must be signed by the beta key alone: ${beta.stderr}`);
    }

    // The signer stamps the publication time, so the soak counts from publication.
    if (!readFileSync(beta.path, 'utf8').includes('\nreleased_at 2026-12-21T09:30:00Z\n')) {
      throw new Error('sign-release-manifest.sh must stamp released_at with the signing time');
    }

    const urgent = signManifest({
      manifest: renderManifest({ version: '0.7.0', channel: 'stable', soakHours: 0 }),
      env: {
        RELEASE_TAG: '@composio/cli@0.7.0',
        SOAK_HOURS: '0',
        SIGNING_ROLE: 'stable',
        SIGNING_KEY: testKeys.stable.privatePem,
      },
    });

    if (
      urgent.status !== 0 ||
      !verifiesWith('stable', urgent.path) ||
      !readFileSync(urgent.path, 'utf8').includes('\nsoak_hours 0\n')
    ) {
      throw new Error(`an urgent stable manifest must sign soak_hours 0: ${urgent.stderr}`);
    }
  }

  const refusedManifests = [
    {
      label: 'a manifest for another version',
      manifest: renderManifest({ version: '0.7.0-beta.3', channel: 'beta' }),
      env: {
        RELEASE_TAG: '@composio/cli@0.7.0-beta.4',
        SIGNING_ROLE: 'beta',
        SIGNING_KEY: testKeys.beta.privatePem,
      },
      message: 'expected',
    },
    {
      label: 'a stable release with the beta key',
      manifest: renderManifest({ version: '0.7.0', channel: 'stable' }),
      env: {
        RELEASE_TAG: '@composio/cli@0.7.0',
        SIGNING_ROLE: 'beta',
        SIGNING_KEY: testKeys.beta.privatePem,
      },
      message: 'cannot sign the stable release',
    },
    {
      label: 'a secret that holds a key other than the pinned one',
      manifest: renderManifest({ version: '0.7.0', channel: 'stable' }),
      env: {
        RELEASE_TAG: '@composio/cli@0.7.0',
        SIGNING_ROLE: 'stable',
        SIGNING_KEY: testKeys.beta.privatePem,
      },
      message: 'does not match the stable key pinned',
    },
    {
      label: 'a manifest whose soak differs from the dispatch',
      manifest: renderManifest({ version: '0.7.0', channel: 'stable' }),
      env: {
        RELEASE_TAG: '@composio/cli@0.7.0',
        SOAK_HOURS: '0',
        SIGNING_ROLE: 'stable',
        SIGNING_KEY: testKeys.stable.privatePem,
      },
      message: "expected 'soak_hours 0'",
    },
    {
      label: 'a manifest that lists an archive twice',
      manifest: renderManifest({
        version: '0.7.0',
        channel: 'stable',
        files: [archives[0], archives[0]],
      }),
      env: {
        RELEASE_TAG: '@composio/cli@0.7.0',
        SIGNING_ROLE: 'stable',
        SIGNING_KEY: testKeys.stable.privatePem,
      },
      message: 'lists an archive twice',
    },
    {
      label: 'a manifest other than the one the draft job wrote',
      manifest: renderManifest({ version: '0.7.0', channel: 'stable' }),
      env: {
        RELEASE_TAG: '@composio/cli@0.7.0',
        MANIFEST_SHA256: sha256('another manifest\n'),
        SIGNING_ROLE: 'stable',
        SIGNING_KEY: testKeys.stable.privatePem,
      },
      message: 'is not the manifest the draft job wrote',
    },
  ];

  for (const refused of refusedManifests) {
    const result = signManifest(refused);

    if (result.status === 0 || result.signed || !result.stderr.includes(refused.message)) {
      throw new Error(
        `sign-release-manifest.sh must refuse ${refused.label}\nstderr:\n${result.stderr}`
      );
    }
  }

  // check-signed-assets.sh: the draft must carry exactly the signed bytes.
  {
    const fakeBin = join(signingFixtureDir, 'assets-bin');
    const assetsFixture = join(signingFixtureDir, 'draft-assets.json');

    mkdirSync(fakeBin);
    writeFileSync(join(fakeBin, 'gh'), '#!/bin/sh\ncat "$DRAFT_ASSETS_FIXTURE"\n');
    chmodSync(join(fakeBin, 'gh'), 0o755);

    const signed = signManifest({
      manifest: renderManifest({ version: '0.7.0', channel: 'stable' }),
      env: {
        RELEASE_TAG: '@composio/cli@0.7.0',
        SIGNING_ROLE: 'stable',
        SIGNING_KEY: testKeys.stable.privatePem,
      },
    });
    const manifestBytes = readFileSync(signed.path);
    const signatureBytes = readFileSync(`${signed.path}.sig`);

    const asset = (name: string, bytes: string | Buffer) => ({
      name,
      digest: `sha256:${sha256(bytes)}`,
      size: Buffer.byteLength(bytes),
    });

    const draft = [
      ...archives.map(({ name, bytes }) => asset(name, bytes)),
      asset('checksums.txt', 'checksums\n'),
      asset('cli-release-manifest.txt', manifestBytes),
      asset('cli-release-manifest.txt.sig', signatureBytes),
    ];

    const check = (assets, manifestPath = signed.path) => {
      writeFileSync(assetsFixture, JSON.stringify({ assets }));
      return runReleaseScript(
        'check-signed-assets.sh',
        {
          RELEASE_TAG: '@composio/cli@0.7.0',
          MANIFEST: manifestPath,
          DRAFT_ASSETS_FIXTURE: assetsFixture,
        },
        fakeBin
      );
    };

    const matching = check(draft);

    if (matching.status !== 0) {
      throw new Error(`a draft that matches its signed manifest must pass: ${matching.stderr}`);
    }

    const tampered = check(
      draft.map(entry =>
        // Same size, different bytes: only the digest can tell.
        entry.name === 'composio-linux-x64.zip' ? asset(entry.name, 'LINUX archive\n') : entry
      )
    );

    if (tampered.status === 0 || !tampered.stderr.includes('composio-linux-x64.zip')) {
      throw new Error(
        'check-signed-assets.sh must refuse an asset whose digest differs from the signed sha256'
      );
    }

    const resized = check(
      draft.map(entry =>
        entry.name === 'composio-skill.zip' ? { ...entry, size: entry.size + 1 } : entry
      )
    );

    if (resized.status === 0 || !resized.stderr.includes('composio-skill.zip')) {
      throw new Error(
        'check-signed-assets.sh must refuse an asset whose size differs from the manifest'
      );
    }

    // The release job dropped the Windows archive after a failed check, but the manifest lists it.
    const windows = { name: 'composio-windows-x64.zip', bytes: 'windows archive\n' };
    const withWindows = signManifest({
      manifest: renderManifest({
        version: '0.7.0',
        channel: 'stable',
        files: [...archives, windows],
      }),
      env: {
        RELEASE_TAG: '@composio/cli@0.7.0',
        SIGNING_ROLE: 'stable',
        SIGNING_KEY: testKeys.stable.privatePem,
      },
    });
    const dropped = check(
      draft.map(entry =>
        entry.name.startsWith('cli-release-manifest.txt')
          ? asset(
              entry.name,
              readFileSync(
                entry.name.endsWith('.sig') ? `${withWindows.path}.sig` : withWindows.path
              )
            )
          : entry
      ),
      withWindows.path
    );

    if (dropped.status === 0 || !dropped.stderr.includes('differ from the signed manifest')) {
      throw new Error(
        'check-signed-assets.sh must refuse a manifest that lists a dropped Windows archive'
      );
    }

    const unlisted = check([...draft, asset(windows.name, windows.bytes)]);

    if (unlisted.status === 0) {
      throw new Error(
        'check-signed-assets.sh must refuse an uploaded archive the manifest does not list'
      );
    }

    const staleManifest = check(
      draft.map(entry =>
        entry.name === 'cli-release-manifest.txt' ? asset(entry.name, 'an older manifest\n') : entry
      )
    );

    if (
      staleManifest.status === 0 ||
      !staleManifest.stderr.includes('not the file this run signed')
    ) {
      throw new Error(
        'check-signed-assets.sh must refuse a draft manifest other than the one signed'
      );
    }

    writeFileSync(signed.path, `${manifestBytes.toString('utf8')}# appended after signing\n`);
    const badSignature = check(draft);

    if (
      badSignature.status === 0 ||
      !badSignature.stderr.includes('not a valid stable signature')
    ) {
      throw new Error('check-signed-assets.sh must refuse a manifest its signature does not cover');
    }
  }

  // update-release-metadata.sh against local bare git remotes: the signed stable index.
  {
    const metadataScriptPath = releaseScript('update-release-metadata.sh');
    const fakeBin = join(signingFixtureDir, 'metadata-bin');
    const realGit = spawnSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).stdout.trim();
    const staleMarker = join(signingFixtureDir, 'stale-read');
    const concurrentWriter = join(signingFixtureDir, 'concurrent-writer.sh');

    mkdirSync(fakeBin);
    // Seeds the first index with the published stable releases.
    writeFileSync(
      join(fakeBin, 'gh'),
      '#!/bin/sh\ncase "$*" in *"release list"*) printf "%s\\n" $GH_STABLE_TAGS ;; *) echo "unexpected gh $*" >&2; exit 1 ;; esac\n'
    );
    // Lets a test run another writer between this writer's read and its push.
    writeFileSync(
      join(fakeBin, 'git'),
      '#!/bin/sh\nif [ "$3" = push ] && [ -f "$STALE_MARKER" ]; then rm -f "$STALE_MARKER"; sh "$CONCURRENT_WRITER"; fi\nexec "$REAL_GIT" "$@"\n'
    );
    chmodSync(join(fakeBin, 'gh'), 0o755);
    chmodSync(join(fakeBin, 'git'), 0o755);

    let remoteCount = 0;

    const newRemote = () => {
      const remote = join(signingFixtureDir, `metadata-${remoteCount++}.git`);
      const init = spawnSync(realGit, ['init', '--bare', '-q', remote], { encoding: 'utf8' });

      if (init.status !== 0) throw new Error(`git init --bare failed: ${init.stderr}`);

      return remote;
    };

    const runMetadata = (remote: string, env: Record<string, string>) =>
      runReleaseScript(
        'update-release-metadata.sh',
        {
          METADATA_REMOTE_URL: remote,
          METADATA_BRANCH: 'cli-release-metadata',
          SIGNING_KEY: testKeys.stable.privatePem,
          REAL_GIT: realGit,
          STALE_MARKER: staleMarker,
          CONCURRENT_WRITER: concurrentWriter,
          METADATA_SCRIPT: metadataScriptPath,
          GH_STABLE_TAGS: '',
          RELEASE_TAG: '',
          WITHDRAW_TAG: '',
          ...env,
        },
        fakeBin
      );

    const readRemote = (remote: string, name: string) => {
      const res = spawnSync(
        realGit,
        ['--git-dir', remote, 'show', `cli-release-metadata:${name}`],
        {
          encoding: 'utf8',
        }
      );

      if (res.status !== 0)
        throw new Error(`failed to read cli-release-metadata:${name}: ${res.stderr}`);

      return res.stdout;
    };

    const countCommits = (remote: string) =>
      Number(
        spawnSync(realGit, ['--git-dir', remote, 'rev-list', '--count', 'cli-release-metadata'], {
          encoding: 'utf8',
        }).stdout.trim()
      );

    // Reads the index the way clients do: signature first, then the lines.
    const readIndex = (remote: string) => {
      const indexPath = join(signingFixtureDir, `index-${remoteCount}-${countCommits(remote)}.txt`);
      const signature = spawnSync(
        realGit,
        ['--git-dir', remote, 'show', 'cli-release-metadata:stable-index.txt.sig'],
        { encoding: 'buffer' }
      ).stdout;

      writeFileSync(indexPath, readRemote(remote, 'stable-index.txt'));
      writeFileSync(`${indexPath}.sig`, signature);

      if (!verifiesWith('stable', indexPath)) {
        throw new Error('the stable index signature must verify with the stable key');
      }

      const lines = readFileSync(indexPath, 'utf8').trimEnd().split('\n');

      const value = (key: string) =>
        lines.find(line => line.startsWith(`${key} `))?.slice(key.length + 1);

      if (
        lines[0] !== 'composio-cli stable index v1' ||
        !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(value('signed_at') ?? '')
      ) {
        throw new Error(`malformed stable index:\n${lines.join('\n')}`);
      }

      return {
        sequence: Number(value('sequence')),
        releases: lines.filter(line => line.startsWith('release ')).map(line => line.slice(8)),
      };
    };

    const expectIndex = (remote: string, sequence: number, releases: string[], label: string) => {
      const index = readIndex(remote);
      const latest = readRemote(remote, 'latest.txt');

      if (
        index.sequence !== sequence ||
        JSON.stringify(index.releases) !== JSON.stringify(releases) ||
        latest !== `@composio/cli@${releases[0]}\n`
      ) {
        throw new Error(
          `${label}: expected sequence ${sequence} listing ${releases.join(', ')}, got sequence ${index.sequence} listing ${index.releases.join(', ')} with latest ${latest}`
        );
      }
    };

    const remote = newRemote();
    // The first signed release is already published when the index is written, so the seed
    // lists it too; betas never enter the index.
    const first = runMetadata(remote, {
      RELEASE_TAG: '@composio/cli@0.6.11',
      GH_STABLE_TAGS:
        '@composio/cli@0.6.11 @composio/cli@0.6.3 @composio/cli@0.6.10 @composio/cli@0.6.9 @composio/cli@0.7.0-beta.1',
    });

    if (first.status !== 0) throw new Error(`first metadata update failed:\n${first.stderr}`);

    expectIndex(remote, 1, ['0.6.11', '0.6.10', '0.6.9', '0.6.3'], 'the first index');

    const idempotent = runMetadata(remote, { RELEASE_TAG: '@composio/cli@0.6.11' });

    if (idempotent.status !== 0 || countCommits(remote) !== 1) {
      throw new Error('re-running metadata update with the same tag must be idempotent');
    }

    const second = runMetadata(remote, { RELEASE_TAG: '@composio/cli@0.6.12' });

    if (second.status !== 0) throw new Error(`second metadata update failed:\n${second.stderr}`);

    expectIndex(
      remote,
      2,
      ['0.6.12', '0.6.11', '0.6.10', '0.6.9', '0.6.3'],
      'a new stable release'
    );

    const betaRejected = runMetadata(remote, { RELEASE_TAG: '@composio/cli@0.6.13-beta.1' });

    if (betaRejected.status === 0 || countCommits(remote) !== 2) {
      throw new Error('update-release-metadata.sh must reject beta tags');
    }

    const wrongKey = runMetadata(remote, {
      RELEASE_TAG: '@composio/cli@0.6.13',
      SIGNING_KEY: testKeys.beta.privatePem,
    });

    if (wrongKey.status === 0 || countCommits(remote) !== 2) {
      throw new Error(
        'update-release-metadata.sh must not push an index the stable key did not sign'
      );
    }

    const withdrawn = runMetadata(remote, { WITHDRAW_TAG: '@composio/cli@0.6.12' });

    if (withdrawn.status !== 0) throw new Error(`withdraw failed:\n${withdrawn.stderr}`);

    expectIndex(remote, 3, ['0.6.11', '0.6.10', '0.6.9', '0.6.3'], 'a withdrawn release');

    if (readRemote(remote, 'withdrawn.txt') !== '0.6.12\n') {
      throw new Error('a withdrawal must record the version in withdrawn.txt');
    }

    // Re-running the withdrawn release's publish job must not list it again.
    const relisted = runMetadata(remote, { RELEASE_TAG: '@composio/cli@0.6.12' });

    if (
      relisted.status === 0 ||
      !relisted.stderr.includes('::error::@composio/cli@0.6.12 was withdrawn') ||
      !relisted.stderr.includes('withdrawn.txt') ||
      countCommits(remote) !== 3
    ) {
      throw new Error(`a withdrawn release must not be listed again: ${relisted.stderr}`);
    }

    expectIndex(remote, 3, ['0.6.11', '0.6.10', '0.6.9', '0.6.3'], 'a refused re-listing');

    // A version the index already lists, even below the first, changes nothing.
    const listedAgain = runMetadata(remote, { RELEASE_TAG: '@composio/cli@0.6.9' });

    if (listedAgain.status !== 0 || countCommits(remote) !== 3) {
      throw new Error(`re-adding a listed version must not push: ${listedAgain.stderr}`);
    }

    expectIndex(remote, 3, ['0.6.11', '0.6.10', '0.6.9', '0.6.3'], 'a listed version added again');

    // A writer that read the index before another run withdrew a release must fail rather
    // than list that release again.
    writeFileSync(
      concurrentWriter,
      'RELEASE_TAG= WITHDRAW_TAG=@composio/cli@0.6.10 bash "$METADATA_SCRIPT"\n'
    );
    writeFileSync(staleMarker, '');
    const stale = runMetadata(remote, { RELEASE_TAG: '@composio/cli@0.6.13' });

    if (stale.status === 0 || !stale.stderr.includes('was rejected')) {
      throw new Error(`an index push based on a stale read must fail: ${stale.stderr}`);
    }

    expectIndex(remote, 4, ['0.6.11', '0.6.9', '0.6.3'], 'the concurrent withdrawal');

    const retried = runMetadata(remote, { RELEASE_TAG: '@composio/cli@0.6.13' });

    if (retried.status !== 0) throw new Error(`retried metadata update failed:\n${retried.stderr}`);

    expectIndex(remote, 5, ['0.6.13', '0.6.11', '0.6.9', '0.6.3'], 'the retried release');

    if (readRemote(remote, 'withdrawn.txt') !== '0.6.12\n0.6.10\n') {
      throw new Error('withdrawn.txt must keep every withdrawn version, newest first');
    }

    // An older release takes its semver place and never becomes latest.
    const older = runMetadata(remote, { RELEASE_TAG: '@composio/cli@0.6.5' });

    if (older.status !== 0) throw new Error(`older metadata update failed:\n${older.stderr}`);

    expectIndex(
      remote,
      6,
      ['0.6.13', '0.6.11', '0.6.9', '0.6.5', '0.6.3'],
      'an older release added in semver order'
    );

    // Withdrawing a version the index doesn't list still blocks it from being listed later.
    const unlisted = runMetadata(remote, { WITHDRAW_TAG: '@composio/cli@0.6.4' });
    const unlistedRelisted = runMetadata(remote, { RELEASE_TAG: '@composio/cli@0.6.4' });

    if (
      unlisted.status !== 0 ||
      unlistedRelisted.status === 0 ||
      !unlistedRelisted.stderr.includes('was withdrawn') ||
      readRemote(remote, 'withdrawn.txt') !== '0.6.12\n0.6.10\n0.6.4\n'
    ) {
      throw new Error(
        `withdrawing an unlisted version must still block it: ${unlisted.stderr}${unlistedRelisted.stderr}`
      );
    }

    expectIndex(
      remote,
      6,
      ['0.6.13', '0.6.11', '0.6.9', '0.6.5', '0.6.3'],
      'a withdrawal of an unlisted version'
    );

    const only = newRemote();
    const onlyRelease = runMetadata(only, { RELEASE_TAG: '@composio/cli@1.0.0' });
    const onlyWithdrawn = runMetadata(only, { WITHDRAW_TAG: '@composio/cli@1.0.0' });

    if (
      onlyRelease.status !== 0 ||
      onlyWithdrawn.status === 0 ||
      !onlyWithdrawn.stderr.includes('it is the only release in the stable index')
    ) {
      throw new Error(
        `withdrawing the only indexed release must fail clearly: ${onlyWithdrawn.stderr}`
      );
    }

    expectIndex(only, 1, ['1.0.0'], 'a refused withdrawal');

    const noIndex = runMetadata(newRemote(), { WITHDRAW_TAG: '@composio/cli@1.0.0' });

    if (noIndex.status === 0 || !noIndex.stderr.includes('has no stable-index.txt')) {
      throw new Error('withdrawing before any index exists must fail');
    }

    const long = newRemote();
    const previous = Array.from({ length: 25 }, (_, patch) => `@composio/cli@1.0.${patch}`);
    const capped = runMetadata(long, {
      RELEASE_TAG: '@composio/cli@1.0.25',
      GH_STABLE_TAGS: previous.join(' '),
    });

    if (capped.status !== 0) throw new Error(`capped metadata update failed:\n${capped.stderr}`);

    expectIndex(
      long,
      1,
      Array.from({ length: 20 }, (_, i) => `1.0.${25 - i}`),
      'an index capped at 20 releases'
    );

    // The branch accepts pushes from anyone who can write it, without a signing key. The writer
    // signs only releases it read from an index that verifies the way clients verify it.
    const remoteHead = (remote: string) =>
      spawnSync(realGit, ['--git-dir', remote, 'rev-parse', 'cli-release-metadata'], {
        encoding: 'utf8',
      }).stdout.trim();

    const resetRemote = (remote: string, commit: string) => {
      const reset = spawnSync(
        realGit,
        ['--git-dir', remote, 'update-ref', 'refs/heads/cli-release-metadata', commit],
        { encoding: 'utf8' }
      );

      if (reset.status !== 0) throw new Error(`git update-ref failed: ${reset.stderr}`);
    };

    let pushCount = 0;

    // Commits files to the branch as a writer without the signing key would: a null removes one.
    const pushUnsigned = (remote: string, files: Record<string, Buffer | string | null>) => {
      const clone = join(signingFixtureDir, `unsigned-push-${pushCount++}`);

      const git = (...args: string[]) => {
        const result = spawnSync(
          realGit,
          [
            '-c',
            'user.name=Test',
            '-c',
            'user.email=test@example.com',
            '-c',
            'commit.gpgSign=false',
            '-c',
            'core.hooksPath=/dev/null',
            ...args,
          ],
          { cwd: clone, encoding: 'utf8' }
        );

        if (result.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${result.stderr}`);
      };

      const cloned = spawnSync(
        realGit,
        ['clone', '-q', '--branch', 'cli-release-metadata', remote, clone],
        { encoding: 'utf8' }
      );

      if (cloned.status !== 0) throw new Error(`git clone failed: ${cloned.stderr}`);

      for (const [name, contents] of Object.entries(files)) {
        if (contents === null) git('rm', '-q', name);
        else writeFileSync(join(clone, name), contents);
      }

      git('add', '-A');
      git('commit', '-qm', 'unsigned change');
      git('push', '-q', 'origin', 'HEAD:refs/heads/cli-release-metadata');

      return remoteHead(remote);
    };

    const readRemoteBytes = (remote: string, commit: string, name: string) =>
      spawnSync(realGit, ['--git-dir', remote, 'show', `${commit}:${name}`], {
        encoding: 'buffer',
      }).stdout;

    const guarded = newRemote();
    const seeded = runMetadata(guarded, {
      RELEASE_TAG: '@composio/cli@0.6.12',
      GH_STABLE_TAGS: '@composio/cli@0.6.11 @composio/cli@0.6.12',
    });
    const firstSigned = remoteHead(guarded);
    const withdrawnFirst = runMetadata(guarded, { WITHDRAW_TAG: '@composio/cli@0.6.12' });

    if (seeded.status !== 0 || withdrawnFirst.status !== 0) {
      throw new Error(`guarded index setup failed:\n${seeded.stderr}${withdrawnFirst.stderr}`);
    }

    expectIndex(guarded, 2, ['0.6.11'], 'the guarded index');
    const lastSigned = remoteHead(guarded);
    const refusedChanges = [
      {
        label: 'an index edited after signing to list a withdrawn release',
        files: {
          'stable-index.txt': `${readRemote(guarded, 'stable-index.txt')}release 0.6.12\n`,
        },
        error: 'does not verify with a pinned stable or recovery key',
      },
      {
        label: 'an older signed index pushed back with withdrawn.txt emptied',
        files: {
          'stable-index.txt': readRemoteBytes(guarded, firstSigned, 'stable-index.txt'),
          'stable-index.txt.sig': readRemoteBytes(guarded, firstSigned, 'stable-index.txt.sig'),
          'withdrawn.txt': '',
        },
        error: 'older than the signed sequence 2',
      },
      {
        label: 'a deleted index',
        files: { 'stable-index.txt': null, 'stable-index.txt.sig': null },
        error: 'held a signed one before',
      },
    ];

    for (const { label, files, error } of refusedChanges) {
      const tampered = pushUnsigned(guarded, files);
      const refused = runMetadata(guarded, {
        RELEASE_TAG: '@composio/cli@0.6.13',
        GH_STABLE_TAGS: '@composio/cli@0.6.11 @composio/cli@0.6.12',
      });

      if (
        refused.status === 0 ||
        !refused.stderr.includes(error) ||
        remoteHead(guarded) !== tampered
      ) {
        throw new Error(`${label} must stop the writer before it signs: ${refused.stderr}`);
      }

      resetRemote(guarded, lastSigned);
    }

    // withdrawn.txt is not signed: a keyless push naming a listed release there keeps it in the
    // next signed index, and only blocks that version from being added again.
    pushUnsigned(guarded, { 'withdrawn.txt': '0.6.12\n0.6.11\n' });
    const keylessWithdrawal = runMetadata(guarded, { RELEASE_TAG: '@composio/cli@0.6.13' });

    if (keylessWithdrawal.status !== 0) {
      throw new Error(`metadata update failed:\n${keylessWithdrawal.stderr}`);
    }

    expectIndex(guarded, 3, ['0.6.13', '0.6.11'], 'a release added to withdrawn.txt without a key');
    resetRemote(guarded, lastSigned);

    // A signed index that still lists a withdrawn release keeps it: the signature, not
    // withdrawn.txt, decides what the index lists.
    const signedWithWithdrawn = join(signingFixtureDir, 'signed-with-withdrawn.txt');

    writeFileSync(
      signedWithWithdrawn,
      'composio-cli stable index v1\nsequence 3\nsigned_at 2026-12-20T10:00:00Z\nrelease 0.6.12\nrelease 0.6.11\n'
    );
    openssl(
      'dgst',
      '-sha256',
      '-sign',
      join(signingFixtureDir, 'stable.key'),
      '-out',
      `${signedWithWithdrawn}.sig`,
      signedWithWithdrawn
    );
    pushUnsigned(guarded, {
      'stable-index.txt': readFileSync(signedWithWithdrawn),
      'stable-index.txt.sig': readFileSync(`${signedWithWithdrawn}.sig`),
    });
    const dropped = runMetadata(guarded, { RELEASE_TAG: '@composio/cli@0.6.13' });

    if (dropped.status !== 0) throw new Error(`metadata update failed:\n${dropped.stderr}`);

    expectIndex(
      guarded,
      4,
      ['0.6.13', '0.6.12', '0.6.11'],
      'a signed index listing a withdrawn release'
    );

    // After a stable key rotation the index on the branch carries the retired key's signature.
    // The writer refuses it until an admin re-signs the same bytes with the recovery key.
    const rotatedKey = join(signingFixtureDir, 'rotated-stable.key');
    const rotatedPublic = join(signingFixtureDir, 'rotated-stable.pub');
    const rotatedPins = join(signingFixtureDir, 'rotated-release-keys.pem');

    openssl('genpkey', '-algorithm', 'RSA', '-pkeyopt', 'rsa_keygen_bits:2048', '-out', rotatedKey);
    openssl('pkey', '-in', rotatedKey, '-pubout', '-out', rotatedPublic);
    writeFileSync(
      rotatedPins,
      [
        `# role beta\n${readFileSync(testKeys.beta.publicPath, 'utf8')}`,
        `# role stable\n${readFileSync(rotatedPublic, 'utf8')}`,
        `# role recovery\n${readFileSync(testKeys.recovery.publicPath, 'utf8')}`,
      ].join('')
    );

    const runRotated = () =>
      runMetadata(guarded, {
        RELEASE_TAG: '@composio/cli@0.6.14',
        PINNED_KEYS: rotatedPins,
        SIGNING_KEY: readFileSync(rotatedKey, 'utf8'),
      });

    const beforeResign = remoteHead(guarded);
    const unrotated = runRotated();

    if (
      unrotated.status === 0 ||
      !unrotated.stderr.includes('does not verify with a pinned stable or recovery key') ||
      !unrotated.stderr.includes('re-signs the current stable-index.txt with the recovery key') ||
      !unrotated.stderr.includes('Rotate A CI Key') ||
      remoteHead(guarded) !== beforeResign
    ) {
      throw new Error(
        `an index signed by a retired stable key must stop the writer: ${unrotated.stderr}`
      );
    }

    const resignedIndex = join(signingFixtureDir, 'resigned-index.txt');

    writeFileSync(resignedIndex, readRemoteBytes(guarded, beforeResign, 'stable-index.txt'));
    openssl(
      'dgst',
      '-sha256',
      '-sign',
      join(signingFixtureDir, 'recovery.key'),
      '-out',
      `${resignedIndex}.sig`,
      resignedIndex
    );
    pushUnsigned(guarded, { 'stable-index.txt.sig': readFileSync(`${resignedIndex}.sig`) });
    const rotated = runRotated();

    if (rotated.status !== 0) {
      throw new Error(`a recovery-signed index must be accepted: ${rotated.stderr}`);
    }

    const rotatedIndex = join(signingFixtureDir, 'rotated-index.txt');

    writeFileSync(rotatedIndex, readRemote(guarded, 'stable-index.txt'));
    writeFileSync(
      `${rotatedIndex}.sig`,
      readRemoteBytes(guarded, 'cli-release-metadata', 'stable-index.txt.sig')
    );
    const rotatedVerifies =
      spawnSync(
        'openssl',
        [
          'dgst',
          '-sha256',
          '-verify',
          rotatedPublic,
          '-signature',
          `${rotatedIndex}.sig`,
          rotatedIndex,
        ],
        { encoding: 'utf8' }
      ).status === 0;
    const rotatedLines = readFileSync(rotatedIndex, 'utf8').trimEnd().split('\n');

    if (
      !rotatedVerifies ||
      !rotatedLines.includes('sequence 5') ||
      JSON.stringify(rotatedLines.filter(line => line.startsWith('release '))) !==
        JSON.stringify(['release 0.6.14', 'release 0.6.13', 'release 0.6.12', 'release 0.6.11']) ||
      readRemote(guarded, 'latest.txt') !== '@composio/cli@0.6.14\n'
    ) {
      throw new Error(
        `the first index after a rotation must extend the recovery-signed one under the new key:\n${rotatedLines.join('\n')}`
      );
    }

    // The release App token reaches git through its environment, never its arguments.
    const authBin = join(signingFixtureDir, 'auth-bin');
    const gitArgvLog = join(signingFixtureDir, 'git-argv.log');
    const gitAuthLog = join(signingFixtureDir, 'git-auth.log');
    const appToken = 'test-release-app-token';
    const basicAuth = Buffer.from(`x-access-token:${appToken}`).toString('base64');

    mkdirSync(authBin);
    writeFileSync(join(authBin, 'gh'), readFileSync(join(fakeBin, 'gh')));
    writeFileSync(
      join(authBin, 'git'),
      [
        '#!/bin/sh',
        'printf "%s\\n" "$*" >>"$GIT_ARGV_LOG"',
        'case "$3" in',
        'ls-remote | fetch | push)',
        '  printf "%s|%s|%s\\n" "${GIT_CONFIG_COUNT:-}" "${GIT_CONFIG_KEY_0:-}" "${GIT_CONFIG_VALUE_0:-}" >>"$GIT_AUTH_LOG"',
        '  if [ "$3" = ls-remote ]; then exit 2; fi',
        '  exit 0',
        '  ;;',
        'esac',
        'exec "$REAL_GIT" "$@"',
        '',
      ].join('\n')
    );
    chmodSync(join(authBin, 'gh'), 0o755);
    chmodSync(join(authBin, 'git'), 0o755);

    const authenticated = runReleaseScript(
      'update-release-metadata.sh',
      {
        METADATA_REMOTE_URL: '',
        METADATA_BRANCH: 'cli-release-metadata',
        REPOSITORY: 'ComposioHQ/composio',
        GH_TOKEN: appToken,
        SIGNING_KEY: testKeys.stable.privatePem,
        REAL_GIT: realGit,
        GIT_ARGV_LOG: gitArgvLog,
        GIT_AUTH_LOG: gitAuthLog,
        GH_STABLE_TAGS: '',
        RELEASE_TAG: '@composio/cli@1.0.0',
        WITHDRAW_TAG: '',
      },
      authBin
    );
    const gitArguments = readFileSync(gitArgvLog, 'utf8');
    const authLines = readFileSync(gitAuthLog, 'utf8').trimEnd().split('\n');
    const expectedAuth = `1|http.https://github.com/.extraheader|AUTHORIZATION: basic ${basicAuth}`;

    if (
      authenticated.status !== 0 ||
      gitArguments.includes(appToken) ||
      gitArguments.includes(basicAuth) ||
      authLines.length !== 2 ||
      authLines.some(line => line !== expectedAuth)
    ) {
      throw new Error(
        `git must read the token from its environment, never its arguments:\n${authenticated.stderr}\nargv:\n${gitArguments}\nauth:\n${authLines.join('\n')}`
      );
    }
  }
} finally {
  rmSync(signingFixtureDir, { recursive: true, force: true });
}

console.log('release workflow test passed');
