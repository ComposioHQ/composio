#!/usr/bin/env bun
/**
 * Builds Docker images for Node.js and CLI e2e tests.
 *
 * In CI mode (COMPOSIO_E2E_NODE_VERSION or COMPOSIO_E2E_CLI_VERSION set):
 *   Only builds the image for the specified version(s).
 *
 * In local mode:
 *   Builds images for all versions in WELL_KNOWN_NODE_VERSIONS.
 */

import { Config, Console, Effect, Option, Path, Schema, Stdio, Stream } from 'effect';
import { Command } from 'effect/cli';
import { ChildProcess, ChildProcessSpawner } from 'effect/process';
import { run } from '../../../../scripts/lib/command';
import { attempt, exitWithFailure, fail } from '../../../../scripts/lib/errors';
import { readJson } from '../../../../scripts/lib/files';
import { runCommand } from '../../../../scripts/lib/runtime';
import { WELL_KNOWN_NODE_VERSIONS, nodeDigestFor } from '../src/const';

type DockerToolchain = {
  nodeVersion: string;
};

// From scripts/ to repo root: scripts -> _utils -> e2e-tests -> ts -> composio
const repoRoot = Effect.map(Path.Path, path => path.resolve(import.meta.dir, '../../../..'));

// bun and pnpm are installed inside the images from mise.toml/mise.lock, so only the
// matrixed runtime (node) needs to be resolved on the host and threaded as a build arg.
const getMiseVersion = (repoRoot: string, tool: 'node') =>
  run('mise', ['current', tool], { cwd: repoRoot }).pipe(
    Effect.map(version => version.trim()),
    Effect.mapError(
      error => new Error(`Failed to resolve ${tool} version from mise.toml: ${error.message}`)
    )
  );

const CliPackageJson = Schema.Struct({ version: Schema.optional(Schema.String) });

const getCliPackageVersion = Effect.fnUntraced(function* (repoRoot: string) {
  const path = yield* Path.Path;
  const parsed = yield* readJson(
    CliPackageJson,
    path.resolve(repoRoot, 'ts/packages/cli/package.json')
  );

  if (!parsed.version) {
    return yield* fail('Missing version in ts/packages/cli/package.json');
  }

  return parsed.version.trim();
});

/** `docker build` label flags, one per label. */
export const labelArgs = (labels: Record<string, string>): ReadonlyArray<string> =>
  Object.entries(labels).map(([k, v]) => `--label=${k}=${v}`);

/**
 * Runs a command with its output shown as it arrives, and returns its exit code with what it
 * printed, so a failure can print the output again.
 */
const runShown = (command: string, args: ReadonlyArray<string>, cwd: string) =>
  Effect.scoped(
    Effect.gen(function* () {
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
      const stdio = yield* Stdio.Stdio;
      const handle = yield* spawner.spawn(
        ChildProcess.make(command, args, { cwd, extendEnv: true, stdin: 'ignore' })
      );

      const shown = <E>(
        stream: Stream.Stream<Uint8Array, E>,
        show: ReturnType<typeof stdio.stdout>
      ) => {
        const decoder = new TextDecoder();

        let text = '';

        return stream.pipe(
          Stream.tap(chunk => Effect.sync(() => (text += decoder.decode(chunk, { stream: true })))),
          Stream.run(show),
          Effect.map(() => text + decoder.decode())
        );
      };

      const [stdout, stderr, exitCode] = yield* Effect.all(
        [
          shown(handle.stdout, stdio.stdout()),
          shown(handle.stderr, stdio.stderr()),
          handle.exitCode,
        ],
        { concurrency: 'unbounded' }
      );

      return { exitCode: Number(exitCode), stdout, stderr };
    })
  );

const dockerBuild = Effect.fnUntraced(function* (
  imageTag: string,
  args: ReadonlyArray<string>,
  repoRoot: string
) {
  const result = yield* runShown('docker', ['build', ...args, '-t', imageTag, repoRoot], repoRoot);

  if (result.exitCode !== 0) {
    yield* Console.error(`  Failed to build ${imageTag}:`);
    yield* Console.error(result.stderr || result.stdout);
    return false;
  }

  yield* Console.log(`  Built ${imageTag}`);
  return true;
});

// ============================================================================
// Node.js image building
// ============================================================================

function imageTagForNodeVersion(nodeVersion: string): string {
  return `composio-e2e-node:${nodeVersion}`;
}

function defaultNodeLabels(nodeVersion: string): Record<string, string> {
  return {
    'composio.e2e': 'true',
    'composio.runtime': 'node',
    'composio.node_version': nodeVersion,
  };
}

const buildNodeImage = Effect.fnUntraced(function* (nodeVersion: string, repoRoot: string) {
  const path = yield* Path.Path;
  const dockerfilePath = path.resolve(repoRoot, 'ts/e2e-tests/_utils/Dockerfile.node');

  yield* Console.log(`\nBuilding image for Node.js ${nodeVersion}...`);

  const digest = yield* attempt(() => nodeDigestFor(nodeVersion));

  return yield* dockerBuild(
    imageTagForNodeVersion(nodeVersion),
    [
      '-f',
      dockerfilePath,
      '--build-arg',
      `NODE_VERSION=${nodeVersion}`,
      '--build-arg',
      `NODE_VERSION_DIGEST=${digest}`,
      ...labelArgs(defaultNodeLabels(nodeVersion)),
    ],
    repoRoot
  );
});

// ============================================================================
// CLI image building
// ============================================================================

function imageTagForCliVersion(cliVersion: string): string {
  return `composio-e2e-cli:${cliVersion}`;
}

function defaultCliLabels(cliVersion: string): Record<string, string> {
  return {
    'composio.e2e': 'true',
    'composio.runtime': 'cli',
    'composio.cli_version': cliVersion,
  };
}

const buildCliImage = Effect.fnUntraced(function* (
  cliVersion: string,
  toolchain: DockerToolchain,
  repoRoot: string
) {
  const path = yield* Path.Path;
  const dockerfilePath = path.resolve(repoRoot, 'ts/e2e-tests/_utils/Dockerfile.cli');
  const revision = (yield* run('git', ['rev-parse', 'HEAD'], { cwd: repoRoot })).trim();
  const labels = {
    ...defaultCliLabels(cliVersion),
    'org.opencontainers.image.revision': revision,
  };

  yield* Console.log(`\nBuilding image for CLI ${cliVersion}...`);

  const digest = yield* attempt(() => nodeDigestFor(toolchain.nodeVersion));

  return yield* dockerBuild(
    imageTagForCliVersion(cliVersion),
    [
      '-f',
      dockerfilePath,
      '--build-arg',
      `CLI_VERSION=${cliVersion}`,
      '--build-arg',
      `NODE_VERSION=${toolchain.nodeVersion}`,
      '--build-arg',
      `NODE_VERSION_DIGEST=${digest}`,
      ...labelArgs(labels),
    ],
    repoRoot
  );
});

// ============================================================================
// Main
// ============================================================================

const optionalVersion = (name: string) =>
  Config.option(Config.String(name)).pipe(
    Config.map(value => Option.filter(value, version => version !== ''))
  );

const main = Effect.gen(function* () {
  const root = yield* repoRoot;
  const dockerToolchain: DockerToolchain = { nodeVersion: yield* getMiseVersion(root, 'node') };
  const currentNodeVersion = dockerToolchain.nodeVersion;
  const currentCliVersion = yield* getCliPackageVersion(root);
  const envNodeVersion = Option.getOrUndefined(yield* optionalVersion('COMPOSIO_E2E_NODE_VERSION'));
  const envCliVersion = Option.getOrUndefined(yield* optionalVersion('COMPOSIO_E2E_CLI_VERSION'));
  const nodeVersions = new Set<string>();
  const cliVersions = new Set<string>();

  // Determine which Node.js versions to build
  if (envNodeVersion) {
    nodeVersions.add(envNodeVersion);
    yield* Console.log(`Building Docker image for CI matrix Node.js version: ${envNodeVersion}`);
  } else if (!envCliVersion) {
    // Build all Node.js versions only if no specific runtime was requested
    for (const version of WELL_KNOWN_NODE_VERSIONS) {
      nodeVersions.add(version === 'current' ? currentNodeVersion : version);
    }

    if (nodeVersions.size > 0) {
      yield* Console.log('Building Docker images for Node.js versions:');

      for (const v of nodeVersions) {
        const isCurrent = v === currentNodeVersion ? ' (current)' : '';

        yield* Console.log(`  - ${v}${isCurrent}`);
      }
    }
  }

  // Determine which CLI versions to build
  if (envCliVersion) {
    cliVersions.add(envCliVersion);
    yield* Console.log(`Building Docker image for CI matrix CLI version: ${envCliVersion}`);
  } else if (!envNodeVersion) {
    cliVersions.add(currentCliVersion);
    yield* Console.log(`Building Docker image for CLI version: ${currentCliVersion}`);
  }

  let failed = 0;
  let total = 0;

  // Build Node.js images
  for (const version of nodeVersions) {
    total++;

    if (!(yield* buildNodeImage(version, root))) failed++;
  }

  // Build CLI images
  for (const version of cliVersions) {
    total++;

    if (!(yield* buildCliImage(version, dockerToolchain, root))) failed++;
  }

  yield* Console.log('\n---');
  yield* Console.log(`Built ${total - failed}/${total} images.`);

  if (failed > 0) {
    return yield* exitWithFailure;
  }
});

const command = Command.make('docker-build', {}, () => main).pipe(
  Command.withDescription(
    'Build the Node.js and CLI e2e Docker images: every well-known Node.js version and the current CLI, or only the versions COMPOSIO_E2E_NODE_VERSION and COMPOSIO_E2E_CLI_VERSION name.'
  )
);

if (import.meta.main) runCommand(command);
