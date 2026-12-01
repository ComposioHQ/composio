#!/usr/bin/env node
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
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import semver from 'semver';
import {
  findIgnoredChangesetReleases,
  validateChangesets,
} from '../ts/scripts/validate-changesets.mjs';

const packageJson = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const tsCorePackageJson = JSON.parse(
  readFileSync(new URL('../ts/packages/core/package.json', import.meta.url), 'utf8')
);
const changesetConfig = JSON.parse(
  readFileSync(new URL('../.changeset/config.json', import.meta.url), 'utf8')
);
const tsReleaseWorkflow = readFileSync(
  new URL('../.github/workflows/ts.release.yml', import.meta.url),
  'utf8'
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
const pythonReleaseWorkflow = readFileSync(
  new URL('../.github/workflows/py.release.yml', import.meta.url),
  'utf8'
);
const pythonMakefilePath = new URL('../python/Makefile', import.meta.url).pathname;
const changesetBinPath = new URL('../node_modules/.bin/changeset', import.meta.url).pathname;
const releaseScriptUrl = new URL('../ts/scripts/changeset-release.sh', import.meta.url);
const releaseScriptPath = releaseScriptUrl.pathname;
const releaseScript = readFileSync(releaseScriptUrl, 'utf8');
const rootInstallGuide = readFileSync(new URL('../INSTALL.md', import.meta.url), 'utf8');
const buildCliWorkflow = readFileSync(
  new URL('../.github/workflows/build-cli-binaries.yml', import.meta.url),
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

if (!tsReleaseWorkflow.includes('publish-script: pnpm changeset:release')) {
  throw new Error('ts.release.yml must use the repository-controlled changeset:release script');
}

if (packageJson.scripts?.['changeset:release'] !== 'bash ts/scripts/changeset-release.sh') {
  throw new Error('changeset:release must use the CLI-release filtering script');
}

if (packageJson.scripts?.['validate:changesets'] !== 'node ts/scripts/validate-changesets.mjs') {
  throw new Error('validate:changesets must use the ignored-package guard');
}

if (
  packageJson.scripts?.['check:provider-compatibility'] !==
  'tsx ts/scripts/check-provider-compatibility.ts'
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

const validateChangesetsIdx = tsReleaseWorkflow.indexOf('run: pnpm validate:changesets');
const changesetsActionIdx = tsReleaseWorkflow.indexOf('uses: changesets/action@');
if (
  validateChangesetsIdx === -1 ||
  changesetsActionIdx === -1 ||
  validateChangesetsIdx > changesetsActionIdx
) {
  throw new Error('ts.release.yml must validate pending changesets before changesets/action');
}

if (
  !tsReleaseWorkflow.includes('changesets/action@ae32849d5ba541f9ae29e40e22a623bc13562f51 # v2.1.2')
) {
  throw new Error('ts.release.yml must use changesets/action v2 with Changesets v3');
}

for (const input of [
  'github-token: ${{ steps.app-token.outputs.token }}',
  'publish-script: pnpm changeset:release',
  "commit-message: 'Release: update version'",
  "pr-title: 'Release: update version'",
]) {
  if (!tsReleaseWorkflow.includes(input)) {
    throw new Error(`ts.release.yml must use the changesets/action v2 ${input} input`);
  }
}

if (!tsReleaseWorkflow.includes('steps.changesets.outputs.published-packages')) {
  throw new Error('ts.release.yml must read the changesets/action v2 published-packages output');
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
  // @typesafe-ai/sdk 0.6.0 terminates the process after a handled cancellation on Node
  // releases before 24.17 (typesafe-ai/typesafe-sdk-js#2), so that provider advertises a
  // higher floor until the SDK is fixed.
  const NODE_VERSION_EXCEPTIONS = {
    '@composio/eve': '>=24',
    '@composio/typesafe': '>=24.17.0',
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

// PEP 440 compact prereleases (0.23.1rc1) and the separator form that
// python/scripts/bump.py --pre emits (0.23.1-rc.1) must both count as prereleases,
// here and in the workflow's inline detector.
const PYTHON_PRERELEASE_PATTERN = /(?:a|b|rc|dev)[-_.]?\d/i;
const PYTHON_PRERELEASE_SAMPLES: ReadonlyArray<readonly [string, boolean]> = [
  ['0.23.0', false],
  ['0.23.1', false],
  ['0.23.1rc1', true],
  ['0.23.1-rc.1', true],
  ['0.23.1b2', true],
  ['0.23.1.dev3', true],
  ['0.23.1a1', true],
];
const workflowPrereleaseDetector = requireMatch(
  pythonReleaseWorkflow,
  /is_prerelease = re\.search\(r"([^"]+)", version, re\.IGNORECASE\) is not None/,
  'py.release.yml prerelease detector'
);
for (const [sample, expected] of PYTHON_PRERELEASE_SAMPLES) {
  if (PYTHON_PRERELEASE_PATTERN.test(sample) !== expected) {
    throw new Error(`release-workflow prerelease detector misclassifies ${sample}`);
  }
  if (new RegExp(workflowPrereleaseDetector, 'i').test(sample) !== expected) {
    throw new Error(`py.release.yml prerelease detector misclassifies ${sample}`);
  }
}

if (!pythonReleaseWorkflow.includes('run: pnpm test:release-workflow')) {
  throw new Error('py.release.yml must validate release metadata before publishing');
}
for (const input of ['id: release_mode', 'core_only=']) {
  if (!pythonReleaseWorkflow.includes(input)) {
    throw new Error(`py.release.yml must select the core-only build for prereleases: ${input}`);
  }
}
if (
  !/if \[\[ "\$\{\{ steps\.release_mode\.outputs\.core_only \}\}" == "true" \]\]; then\s+make build-core\s+else\s+make build\s+fi/.test(
    pythonReleaseWorkflow
  )
) {
  throw new Error(
    'py.release.yml must build only the core package for prereleases and all Python packages for stable releases'
  );
}
for (const input of ['run: uv sync --locked --only-group release', 'BUILD_ARGS: --no-isolation']) {
  if (!pythonReleaseWorkflow.includes(input)) {
    throw new Error(`py.release.yml must build from uv.lock: ${input}`);
  }
}
{
  // Only the publish job may request an OIDC token; build steps must never see it.
  const workflow = Bun.YAML.parse(pythonReleaseWorkflow);
  const grantsToken = permissions =>
    typeof permissions === 'string'
      ? permissions === 'write-all'
      : permissions?.['id-token'] === 'write';
  const tokenJobs = Object.entries(workflow.jobs)
    .filter(([, job]) => grantsToken(job.permissions))
    .map(([name]) => name);
  if (grantsToken(workflow.permissions) || tokenJobs.join() !== 'publish') {
    throw new Error('py.release.yml must grant id-token: write to the publish job only');
  }
}
for (const input of ['make env', 'password:', 'PYPI_PASSWORD', 'PYPI_USERNAME']) {
  if (pythonReleaseWorkflow.includes(input)) {
    throw new Error(`py.release.yml must not install unlocked deps or use PyPI tokens: ${input}`);
  }
}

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

if (!releaseScript.includes('pnpm changeset publish')) {
  throw new Error('release script must still publish non-CLI changeset packages');
}

if (!releaseScript.includes('CHANGESETS_OUTPUT')) {
  throw new Error(
    'release script must filter @composio/cli Changesets v3 output before changesets/action creates GitHub releases'
  );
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
if (
  !buildCliWorkflow.includes(
    "if: needs.prepare.outputs.prerelease == 'false' && needs.prepare.outputs.make_latest == 'true'"
  )
) {
  throw new Error(
    'build-cli-binaries.yml must gate update-release-metadata.sh to stable latest releases only'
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
      'composio-linux-aarch64.zip',
      'composio-darwin-x64.zip',
      'composio-darwin-aarch64.zip',
      'composio-windows-x64.zip',
      'composio-skill.zip',
      'checksums.txt',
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
  !generateChecksumsScript.includes("from './_teardown'") ||
  generateChecksumsScript.includes("from './_shared'")
) {
  throw new Error(
    'CLI checksum generation must use the dependency-light teardown without loading CLI runtime helpers'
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
if ((buildCliWorkflow.match(/ref: \$\{\{ github\.sha \}\}/g) ?? []).length < 2) {
  throw new Error('CLI build and release jobs must check out the selected workflow commit');
}
if (buildCliWorkflow.includes('beta_tag:')) {
  throw new Error('stable promotion must select the beta through the immutable workflow ref');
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
  !cliBuildSharedScript.includes('...buildCliReleaseVersionDefineArgs(process.env.RELEASE_TAG)')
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

const fakeBin = mkdtempSync(join(tmpdir(), 'composio-release-test-'));
try {
  const fakePnpmPath = join(fakeBin, 'pnpm');
  const changesetsOutputPath = join(fakeBin, 'changesets-output.ndjson');
  const commandLogPath = join(fakeBin, 'commands.log');
  writeFileSync(commandLogPath, '');
  writeFileSync(
    fakePnpmPath,
    `#!/usr/bin/env bash
set -euo pipefail
printf '%s\n' "$*" >> "$COMMAND_LOG"
case "$*" in
  "run build:packages")
    exit 0
    ;;
  "run check:provider-compatibility")
    if [[ "\${FAIL_PROVIDER_COMPATIBILITY:-}" == "1" ]]; then
      exit 42
    fi
    exit 0
    ;;
  "changeset publish")
    printf '%s\\n' '{"type":"git-tag","tag":"@composio/core@1.2.3","packageName":"@composio/core"}' > "$CHANGESETS_OUTPUT"
    printf '%s\\n' '{"type":"git-tag","tag":"@composio/cli@9.9.9","packageName":"@composio/cli"}' >> "$CHANGESETS_OUTPUT"
    echo 'release warning preserved' >&2
    exit 0
    ;;
  *)
    echo "unexpected pnpm invocation: $*" >&2
    exit 1
    ;;
esac
`
  );
  chmodSync(fakePnpmPath, 0o755);

  const result = spawnSync('bash', [releaseScriptPath], {
    encoding: 'utf8',
    env: {
      ...process.env,
      CHANGESETS_OUTPUT: changesetsOutputPath,
      COMMAND_LOG: commandLogPath,
      PATH: `${fakeBin}:${process.env.PATH}`,
    },
  });

  if (result.status !== 0) {
    throw new Error(
      `release script failed unexpectedly\nstdout:\n${result.stdout}\nstderr:\n${result.stderr}`
    );
  }

  const outputEvents = readFileSync(changesetsOutputPath, 'utf8')
    .trim()
    .split('\n')
    .map(line => JSON.parse(line));
  if (
    outputEvents.length !== 1 ||
    outputEvents[0].packageName !== '@composio/core' ||
    outputEvents[0].tag !== '@composio/core@1.2.3'
  ) {
    throw new Error('release script must retain only non-CLI Changesets v3 git-tag events');
  }

  if (!result.stderr.includes('release warning preserved')) {
    throw new Error('release script must preserve changeset publish stderr');
  }

  const commands = readFileSync(commandLogPath, 'utf8').trim().split('\n');
  if (
    JSON.stringify(commands) !==
    JSON.stringify(['run build:packages', 'run check:provider-compatibility', 'changeset publish'])
  ) {
    throw new Error(
      `release script must run build → provider compatibility → publish: ${commands.join('\n')}`
    );
  }

  writeFileSync(commandLogPath, '');
  const failedCompatibility = spawnSync('bash', [releaseScriptPath], {
    encoding: 'utf8',
    env: {
      ...process.env,
      CHANGESETS_OUTPUT: changesetsOutputPath,
      COMMAND_LOG: commandLogPath,
      FAIL_PROVIDER_COMPATIBILITY: '1',
      PATH: `${fakeBin}:${process.env.PATH}`,
    },
  });
  const failedCommands = readFileSync(commandLogPath, 'utf8').trim().split('\n');
  if (failedCompatibility.status !== 42) {
    throw new Error('release script must preserve a provider compatibility gate failure');
  }
  if (failedCommands.includes('changeset publish')) {
    throw new Error('release script must not publish after provider compatibility fails');
  }
} finally {
  rmSync(fakeBin, { recursive: true, force: true });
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

if (!tsReleaseWorkflow.includes('create-github-releases: false')) {
  throw new Error('SDK publication must not create GitHub Releases; the CLI workflow owns them');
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

const FAKE_CURL = `#!/usr/bin/env bash
set -euo pipefail
cat "\$CURL_FIXTURE"
`;

function parseOutputs(text) {
  const outputs = {};
  for (const line of text.split('\n')) {
    const idx = line.indexOf('=');
    if (idx === -1) continue;
    outputs[line.slice(0, idx)] = line.slice(idx + 1);
  }
  return outputs;
}

function runResolver({ env, releasesFixture, curlFixture, ghViewIsDraft }) {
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
}

// Release owners can choose an intentional minor/major base without changing package.json.
{
  const r = runResolver({
    env: {
      EVENT_NAME: 'workflow_dispatch',
      ACTION_INPUT: 'build-beta',
      VERSION_INPUT: '0.3.0',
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

// promote-stable must run at a beta tag, never accept a release candidate through an input.
{
  const r = runResolver({
    env: {
      EVENT_NAME: 'workflow_dispatch',
      ACTION_INPUT: 'promote-stable',
      REF_TYPE: 'branch',
      REF_NAME: 'next',
      GITHUB_TOKEN: 'fake-token',
      REPOSITORY: 'ComposioHQ/composio',
      RUN_NUMBER: '1',
      COMMIT_SHA: 'abc123',
    },
  });
  if (r.status === 0 || !r.stderr.includes('must be dispatched at the beta tag')) {
    throw new Error('promote-stable must reject branch-scoped dispatches');
  }
}

// promote-stable must REFUSE a tag that is already published (isDraft=false) and emit nothing.
{
  const r = runResolver({
    env: {
      EVENT_NAME: 'workflow_dispatch',
      ACTION_INPUT: 'promote-stable',
      REF_TYPE: 'tag',
      REF_NAME: '@composio/cli@0.3.0-beta.5',
      GITHUB_TOKEN: 'fake-token',
      REPOSITORY: 'ComposioHQ/composio',
      RUN_NUMBER: '1',
      COMMIT_SHA: 'abc123',
    },
    curlFixture: { prerelease: true, target_commitish: 'abc123' },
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

// promote-stable happy path: the selected beta tag and release target the same commit.
{
  const r = runResolver({
    env: {
      EVENT_NAME: 'workflow_dispatch',
      ACTION_INPUT: 'promote-stable',
      REF_TYPE: 'tag',
      REF_NAME: '@composio/cli@0.3.0-beta.5',
      GITHUB_TOKEN: 'fake-token',
      REPOSITORY: 'ComposioHQ/composio',
      RUN_NUMBER: '1',
      COMMIT_SHA: 'abc123',
    },
    releasesFixture: [
      { tagName: '@composio/cli@0.2.33', isPrerelease: false },
      { tagName: '@composio/cli@0.3.0-beta.5', isPrerelease: true },
    ],
    curlFixture: { prerelease: true, target_commitish: 'abc123' },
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
  if ('checkout_ref' in r.outputs) {
    throw new Error('promote-stable must not emit an input-derived checkout ref');
  }
}

// A tag/release mismatch must fail before any build can run from the selected commit.
{
  const r = runResolver({
    env: {
      EVENT_NAME: 'workflow_dispatch',
      ACTION_INPUT: 'promote-stable',
      REF_TYPE: 'tag',
      REF_NAME: '@composio/cli@0.3.0-beta.5',
      GITHUB_TOKEN: 'fake-token',
      REPOSITORY: 'ComposioHQ/composio',
      RUN_NUMBER: '1',
      COMMIT_SHA: 'selected123',
    },
    curlFixture: { prerelease: true, target_commitish: 'release456' },
  });
  if (r.status === 0 || !r.stderr.includes('but its release targets')) {
    throw new Error('promote-stable must reject a beta tag/release commit mismatch');
  }
}

// Hermetic test of update-release-metadata.sh against a local bare git remote.
{
  const metadataScriptPath = fileURLToPath(
    new URL('../.github/scripts/cli-release/update-release-metadata.sh', import.meta.url)
  );
  const fixtureDir = mkdtempSync(join(tmpdir(), 'composio-release-metadata-'));
  try {
    const bareRemote = join(fixtureDir, 'remote.git');
    const initResult = spawnSync('git', ['init', '--bare', '-q', bareRemote], { encoding: 'utf8' });
    if (initResult.status !== 0) {
      throw new Error(`git init --bare failed: ${initResult.stderr}`);
    }

    const runMetadataUpdate = (releaseTag: string) =>
      spawnSync('bash', [metadataScriptPath], {
        encoding: 'utf8',
        env: {
          ...process.env,
          RELEASE_TAG: releaseTag,
          METADATA_REMOTE_URL: bareRemote,
          METADATA_BRANCH: 'cli-release-metadata',
        },
      });

    const readRemoteLatest = () => {
      const res = spawnSync(
        'git',
        ['--git-dir', bareRemote, 'show', 'cli-release-metadata:latest.txt'],
        { encoding: 'utf8' }
      );
      if (res.status !== 0) {
        throw new Error(`failed to read cli-release-metadata:latest.txt: ${res.stderr}`);
      }
      return res.stdout;
    };

    const countRemoteCommits = () => {
      const res = spawnSync(
        'git',
        ['--git-dir', bareRemote, 'rev-list', '--count', 'cli-release-metadata'],
        { encoding: 'utf8' }
      );
      if (res.status !== 0) {
        throw new Error(`failed to count cli-release-metadata commits: ${res.stderr}`);
      }
      return Number(res.stdout.trim());
    };

    const first = runMetadataUpdate('@composio/cli@0.6.4');
    if (first.status !== 0) {
      throw new Error(`first metadata update failed:\n${first.stderr}`);
    }
    if (readRemoteLatest() !== '@composio/cli@0.6.4\n' || countRemoteCommits() !== 1) {
      throw new Error('first metadata update must create orphan branch with latest.txt');
    }

    const idempotent = runMetadataUpdate('@composio/cli@0.6.4');
    if (idempotent.status !== 0 || countRemoteCommits() !== 1) {
      throw new Error('re-running metadata update with the same tag must be idempotent');
    }

    const second = runMetadataUpdate('@composio/cli@0.6.5');
    if (second.status !== 0) {
      throw new Error(`second metadata update failed:\n${second.stderr}`);
    }
    if (readRemoteLatest() !== '@composio/cli@0.6.5\n' || countRemoteCommits() !== 2) {
      throw new Error('second metadata update must advance cli-release-metadata/latest.txt');
    }

    const betaRejected = runMetadataUpdate('@composio/cli@0.6.6-beta.1');
    if (betaRejected.status === 0 || readRemoteLatest() !== '@composio/cli@0.6.5\n') {
      throw new Error('update-release-metadata.sh must reject beta tags');
    }
  } finally {
    rmSync(fixtureDir, { recursive: true, force: true });
  }
}

console.log('release workflow test passed');
