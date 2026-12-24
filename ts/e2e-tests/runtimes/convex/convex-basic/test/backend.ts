import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import {
  chmodSync,
  cpSync,
  createWriteStream,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
} from 'node:fs';
import { createServer } from 'node:net';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { z } from 'zod';

/**
 * Runs a real Convex backend for the suite: the open-source
 * `convex-local-backend` binary that `npx convex dev --local` uses, pinned to
 * one release and driven as a self-hosted deployment, so no Convex account or
 * network login is involved.
 */

/** The backend release that convex@1.51 installs for local deployments. */
const BACKEND_VERSION = 'precompiled-2026-11-30-e48d3c8';
const INSTANCE_NAME = 'composio-e2e';
const STARTUP_TIMEOUT_MS = 30_000;

const run = promisify(execFile);

export const FIXTURE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CONVEX_CLI = path.join(FIXTURE_DIR, 'node_modules', '.bin', 'convex');

type BackendAsset = { file: string; sha256: string };

const backendAsset = (): BackendAsset => {
  const target = `${process.arch}-${process.platform}`;

  switch (target) {
    case 'arm64-darwin':
      return {
        file: 'convex-local-backend-aarch64-apple-darwin.zip',
        sha256: '5a6f6d23d8d48b513ce416fdfec18aaea4e249395ef6bc3608c116101ea1252e',
      };
    case 'x64-darwin':
      return {
        file: 'convex-local-backend-x86_64-apple-darwin.zip',
        sha256: 'b0e35a6f293dfd3ff8edbc4289a3bca905dd8cc1e0e62b1380d1ffb1b4113a22',
      };
    case 'arm64-linux':
      return {
        file: 'convex-local-backend-aarch64-unknown-linux-gnu.zip',
        sha256: '37b7f23aa3b79223e52f30034659b311132c9f48f2d4427725574ef0f95aa0f9',
      };
    case 'x64-linux':
      return {
        file: 'convex-local-backend-x86_64-unknown-linux-gnu.zip',
        sha256: 'ebae14bd0ab6a8086f12df77c47a9e66c2e4ab04470c77bc08aa97254a80d24c',
      };
    default:
      throw new Error(`No convex-local-backend build for ${target}`);
  }
};

/**
 * Returns the backend binary, downloading it on first use into the same cache
 * directory the Convex CLI uses (`~/.cache/convex/binaries/<version>`).
 */
export const ensureBackendBinary = async (): Promise<string> => {
  const versionDir = path.join(homedir(), '.cache', 'convex', 'binaries', BACKEND_VERSION);
  const binary = path.join(versionDir, 'convex-local-backend');

  if (existsSync(binary)) return binary;

  const asset = backendAsset();
  const url = `https://github.com/convex/convex-backend/releases/download/${BACKEND_VERSION}/${asset.file}`;
  const response = await fetch(url);

  if (!response.ok || !response.body) {
    throw new Error(`Downloading ${url} failed: ${response.status} ${response.statusText}`);
  }

  // Extract next to the final directory and rename, so an interrupted
  // download never leaves a partial binary in the cache.
  const staging = `${versionDir}.partial-${process.pid}`;

  mkdirSync(staging, { recursive: true });
  const zip = path.join(staging, 'backend.zip');
  const file = createWriteStream(zip);
  const hash = createHash('sha256');

  try {
    for await (const chunk of response.body) {
      hash.update(chunk);
      file.write(chunk);
    }

    file.end();
    await once(file, 'close');
    const actualSha256 = hash.digest('hex');

    if (actualSha256 !== asset.sha256) {
      throw new Error(
        `SHA-256 mismatch for ${asset.file}: expected ${asset.sha256}, got ${actualSha256}`
      );
    }

    await run('unzip', ['-q', '-o', zip, '-d', staging]);
    rmSync(zip);
    chmodSync(path.join(staging, 'convex-local-backend'), 0o755);
    rmSync(versionDir, { recursive: true, force: true });
    renameSync(staging, versionDir);
  } catch (error) {
    rmSync(staging, { recursive: true, force: true });
    throw error;
  }

  return binary;
};

const freePortPair = async (): Promise<[number, number]> => {
  const first = createServer();
  const second = createServer();

  first.listen(0, '127.0.0.1');
  await once(first, 'listening');

  try {
    second.listen(0, '127.0.0.1');
    await once(second, 'listening');
    const portA = z.object({ port: z.number() }).parse(first.address()).port;
    const portB = z.object({ port: z.number() }).parse(second.address()).port;

    second.close();
    await once(second, 'close');
    return [portA, portB];
  } finally {
    if (first.listening) {
      first.close();
      await once(first, 'close');
    }
  }
};

const waitForBackend = async (url: string, child: ChildProcess, logFile: string) => {
  const deadline = Date.now() + STARTUP_TIMEOUT_MS;

  while (Date.now() < deadline) {
    if (child.exitCode !== null) break;

    const name = await fetch(`${url}/instance_name`, {
      signal: AbortSignal.timeout(Math.max(1, deadline - Date.now())),
    }).then(
      response => (response.ok ? response.text() : null),
      () => null
    );

    if (name === INSTANCE_NAME) return;

    await new Promise(resolve => setTimeout(resolve, 100));
  }

  throw new Error(`Convex backend did not start. Log:\n${readFileSync(logFile, 'utf8')}`);
};

export type Backend = {
  url: string;
  siteUrl: string;
  adminKey: string;
  logFile: string;
  stop: () => Promise<void>;
};

/** Starts a fresh backend whose state lives under `stateDir`. */
export const startBackend = async (stateDir: string): Promise<Backend> => {
  const binary = await ensureBackendBinary();
  const instanceSecret = randomBytes(32).toString('hex');
  const { stdout } = await run(binary, [
    'keygen',
    'admin-key',
    '--instance-name',
    INSTANCE_NAME,
    '--instance-secret',
    instanceSecret,
  ]);
  const [port, sitePort] = await freePortPair();
  const logFile = path.join(stateDir, 'backend.log');
  const log = createWriteStream(logFile);

  await once(log, 'open');
  const child = spawn(
    binary,
    [
      '--interface',
      '127.0.0.1',
      '--port',
      String(port),
      '--site-proxy-port',
      String(sitePort),
      '--instance-name',
      INSTANCE_NAME,
      '--instance-secret',
      instanceSecret,
      '--local-storage',
      path.join(stateDir, 'storage'),
      '--disable-beacon',
      path.join(stateDir, 'convex.sqlite3'),
    ],
    { stdio: ['ignore', log, log] }
  );

  // Last line of defense if the test process exits without running afterAll.
  const killOnExit = () => child.kill('SIGKILL');

  process.once('exit', killOnExit);

  const stop = async () => {
    process.removeListener('exit', killOnExit);

    if (child.exitCode === null && child.signalCode === null) {
      const exited = once(child, 'exit');

      child.kill('SIGTERM');
      const timer = setTimeout(() => child.kill('SIGKILL'), 5_000);

      await exited;
      clearTimeout(timer);
    }

    log.end();
  };

  const url = `http://127.0.0.1:${port}`;

  try {
    await waitForBackend(url, child, logFile);
  } catch (error) {
    await stop();
    throw error;
  }

  return { url, siteUrl: `http://127.0.0.1:${sitePort}`, adminKey: stdout.trim(), logFile, stop };
};

const PackageManifest = z.object({
  files: z.array(z.string()).default([]),
  dependencies: z.record(z.string(), z.string()).default({}),
});

const linkInto = (nodeModules: string, name: string, target: string) => {
  const link = path.join(nodeModules, name);

  if (existsSync(link)) return;

  mkdirSync(path.dirname(link), { recursive: true });
  symlinkSync(target, link, 'dir');
};

/**
 * Copies a workspace package the way `npm install` lays it out: only its
 * `package.json` and `files`, with its dependencies linked beside it.
 *
 * Linking the workspace directory itself would not test what users install.
 * Convex bundles with esbuild, which applies the nearest `tsconfig.json` to
 * every file it resolves, so the package's development `paths` (which map
 * `#platform` to the Node sources) would leak into the V8 bundle.
 */
const installPackedCopy = (nodeModules: string, name: string) => {
  const source = realpathSync(path.join(FIXTURE_DIR, 'node_modules', name));
  const manifest = PackageManifest.parse(
    JSON.parse(readFileSync(path.join(source, 'package.json'), 'utf8'))
  );
  const destination = path.join(nodeModules, name);

  mkdirSync(destination, { recursive: true });
  cpSync(path.join(source, 'package.json'), path.join(destination, 'package.json'));
  const exclusions = manifest.files
    .filter(entry => entry.startsWith('!'))
    .map(entry => entry.slice(1));

  const included = (file: string) =>
    !exclusions.some(pattern => path.matchesGlob(path.relative(source, file), pattern));

  for (const entry of manifest.files) {
    if (entry.startsWith('!')) continue;

    const from = path.join(source, entry);

    if (existsSync(from)) {
      cpSync(from, path.join(destination, entry), { recursive: true, filter: included });
    }
  }

  for (const dependency of Object.keys(manifest.dependencies)) {
    linkInto(nodeModules, dependency, realpathSync(path.join(source, 'node_modules', dependency)));
  }
};

const PACKED_PACKAGES = ['@composio/core', '@composio/convex'];

/**
 * Builds the Convex project the CLI pushes: this fixture's `convex/` folder,
 * with the Composio packages installed as packed copies and every other
 * dependency linked from the workspace install.
 */
export const stageProject = (projectDir: string) => {
  const nodeModules = path.join(projectDir, 'node_modules');

  mkdirSync(nodeModules, { recursive: true });
  cpSync(path.join(FIXTURE_DIR, 'package.json'), path.join(projectDir, 'package.json'));
  cpSync(path.join(FIXTURE_DIR, 'convex'), path.join(projectDir, 'convex'), { recursive: true });

  for (const name of PACKED_PACKAGES) installPackedCopy(nodeModules, name);

  const fixtureModules = path.join(FIXTURE_DIR, 'node_modules');

  for (const entry of readdirSync(fixtureModules)) {
    if (entry.startsWith('.')) continue;

    const names = entry.startsWith('@')
      ? readdirSync(path.join(fixtureModules, entry)).map(scoped => `${entry}/${scoped}`)
      : [entry];

    for (const name of names) {
      if (PACKED_PACKAGES.includes(name)) continue;

      linkInto(nodeModules, name, realpathSync(path.join(fixtureModules, name)));
    }
  }
};

const convexCli = async (backend: Backend, projectDir: string, args: string[], stdin?: string) => {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    CONVEX_SELF_HOSTED_URL: backend.url,
    CONVEX_SELF_HOSTED_ADMIN_KEY: backend.adminKey,
  };

  delete env.CONVEX_DEPLOYMENT;
  delete env.CONVEX_DEPLOY_KEY;
  const child = spawn(CONVEX_CLI, args, { cwd: projectDir, env, stdio: 'pipe' });

  let output = '';
  child.stdout.on('data', chunk => (output += chunk));
  child.stderr.on('data', chunk => (output += chunk));
  child.stdin.end(stdin);
  const [code] = await once(child, 'close');

  if (code !== 0) throw new Error(`convex ${args.join(' ')} exited with ${code}:\n${output}`);

  return output;
};

/** Sets deployment environment variables, then pushes the staged project. */
export const deploy = async (backend: Backend, projectDir: string, env: Record<string, string>) => {
  const dotenv = Object.entries(env)
    .map(([name, value]) => `${name}=${value}`)
    .join('\n');

  await convexCli(backend, projectDir, ['env', 'set', '--force'], `${dotenv}\n`);
  // The committed `convex/_generated` comes from this push: set
  // CONVEX_E2E_CODEGEN=1 to regenerate it and copy it back into the fixture.
  const codegen = process.env.CONVEX_E2E_CODEGEN === '1';
  const output = await convexCli(backend, projectDir, [
    'deploy',
    '--yes',
    '--typecheck',
    'disable',
    '--codegen',
    codegen ? 'enable' : 'disable',
  ]);

  if (codegen) {
    cpSync(
      path.join(projectDir, 'convex', '_generated'),
      path.join(FIXTURE_DIR, 'convex', '_generated'),
      {
        recursive: true,
      }
    );
  }

  return output;
};
