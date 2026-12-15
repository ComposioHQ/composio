import { Effect, FileSystem, Path, Schema } from 'effect';
import { Toml } from 'effect/encoding';
import { spawn } from '../lib/command';
import { readFile, writeFile } from '../lib/files';
import { ensure, fail, withoutReleaseTokens } from './runtime';

const PyProject = Schema.Struct({
  project: Schema.Struct({ name: Schema.String, version: Schema.String }),
});

export interface PythonReleasePackage {
  readonly name: string;
  readonly version: string;
  readonly directory: string;
}

export interface PythonMetadataOptions {
  readonly updateLockfile?: boolean;
}

const CORE_DIRECTORY = 'python';
const PROVIDERS_DIRECTORY = 'python/providers';
const RUNTIME_VERSION_PATH = 'python/composio/__version__.py';

/** Each pattern captures `(prefix)(quote)(version)`. */
export const PROJECT_VERSION = /(^\[project\][\s\S]*?^version\s*=\s*)(["'])([^"']+)\2/m;
export const SETUP_VERSION = /(\bversion\s*=\s*)(["'])([^"']+)\2/;
export const RUNTIME_VERSION = /(^\s*__version__\s*=\s*)(["'])([^"']+)\2/m;

const mirroredVersion = (contents: string, pattern: RegExp) => contents.match(pattern)?.[3];
export const withVersion = (contents: string, pattern: RegExp, version: string) =>
  contents.replace(
    pattern,
    (_match, prefix: string, quote: string) => `${prefix}${quote}${version}${quote}`
  );

/**
 * The core requirement every Python provider declares: the coordinated core
 * release, up to its next major. Providers never derive it from their own
 * version, so a provider-only release cannot raise the floor past any core.
 */
export const pythonCoreRequirement = (coreVersion: string): string =>
  `composio>=${coreVersion},<${Number(coreVersion.split('.')[0]) + 1}`;

/** Rewrite every bare or ranged `composio` entry in a `field = [...]` dependency list. */
export const withCoreRequirement = (
  contents: string,
  field: 'install_requires' | 'dependencies',
  coreVersion: string
): string => {
  const requirement = pythonCoreRequirement(coreVersion);
  const array =
    /(\b(install_requires|dependencies)\s*=\s*\[)((?:[^\]"'#]|\#[^\n]*(?:\n|$)|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')*)(\])/g;

  return contents.replace(
    array,
    (match, prefix: string, name: string, entries: string, suffix: string) =>
      name === field
        ? `${prefix}${entries.replace(/(["'])composio(?:[<>=!~][^"']*)?\1/g, (_entry, quote: string) => `${quote}${requirement}${quote}`)}${suffix}`
        : match
  );
};

/** Providers mirror their version in setup.py; the core package keeps it in pyproject.toml only. */
const hasSetupMirror = (directory: string) => directory !== CORE_DIRECTORY;

const parsePyProject = (contents: string) =>
  Effect.fromResult(Toml.parse(contents)).pipe(
    Effect.flatMap(Schema.decodeUnknownEffect(PyProject))
  );

const providerDirectories = (cwd: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const entries = yield* fs
      .readDirectory(path.resolve(cwd, PROVIDERS_DIRECTORY))
      .pipe(Effect.catchReason('PlatformError', 'NotFound', () => Effect.succeed([])));
    const candidates = entries
      .toSorted((a, b) => a.localeCompare(b))
      .map(entry => `${PROVIDERS_DIRECTORY}/${entry}`);

    return yield* Effect.filter(candidates, directory =>
      Effect.gen(function* () {
        const info = yield* fs.stat(path.resolve(cwd, directory));

        return (
          info.type === 'Directory' &&
          (yield* fs.exists(path.resolve(cwd, directory, 'pyproject.toml')))
        );
      })
    );
  });

const readPackage = (cwd: string, directory: string) =>
  Effect.gen(function* () {
    const path = yield* Path.Path;
    const project = yield* parsePyProject(
      yield* readFile(path.resolve(cwd, directory, 'pyproject.toml'))
    );

    if (hasSetupMirror(directory)) {
      const setupPath = `${directory}/setup.py`;
      const setup = yield* readFile(path.resolve(cwd, setupPath));

      yield* ensure(
        mirroredVersion(setup, SETUP_VERSION) === project.project.version,
        `Python version mirror mismatch in ${setupPath}`
      );
    }

    return {
      name: project.project.name.toLowerCase().replace(/[-_.]+/g, '-'),
      version: project.project.version,
      directory,
    } satisfies PythonReleasePackage;
  });

export const discoverPythonPackages = (cwd: string) =>
  Effect.gen(function* () {
    const path = yield* Path.Path;
    const directories = [CORE_DIRECTORY, ...(yield* providerDirectories(cwd))];
    const packages = yield* Effect.forEach(directories, directory => readPackage(cwd, directory), {
      concurrency: 'unbounded',
    });
    const runtime = yield* readFile(path.resolve(cwd, RUNTIME_VERSION_PATH));

    yield* ensure(
      mirroredVersion(runtime, RUNTIME_VERSION) === packages[0].version,
      `Python version mirror mismatch in ${RUNTIME_VERSION_PATH}`
    );
    return packages;
  });

/** The Python packages a channel publishes: the synchronized train, or only the core. */
export const publishedPythonPackages = (cwd: string, scope: 'train' | 'core') =>
  Effect.map(discoverPythonPackages(cwd), packages =>
    scope === 'train' ? packages : packages.filter(pkg => pkg.directory === CORE_DIRECTORY)
  );

/** The wheel and sdist the build makes for one package version, named as PyPI serves them. */
export const pythonDistributionNames = (name: string, version: string) => {
  const prefix = `${name.replaceAll('-', '_')}-${version}`;

  return [`${prefix}-py3-none-any.whl`, `${prefix}.tar.gz`];
};

interface Edit {
  readonly path: string;
  readonly contents: string;
}

const editVersion = (
  absolutePath: string,
  pattern: RegExp,
  version: string,
  missing: string,
  coreVersion?: string
) =>
  Effect.gen(function* () {
    const contents = yield* readFile(absolutePath);

    yield* ensure(pattern.test(contents), missing);
    const versioned = withVersion(contents, pattern, version);
    const updated =
      coreVersion === undefined
        ? versioned
        : withCoreRequirement(versioned, 'install_requires', coreVersion);

    return updated === contents
      ? undefined
      : ({ path: absolutePath, contents: updated } satisfies Edit);
  });

const editPyProject = (
  absolutePath: string,
  directory: string,
  version: string,
  coreVersion: string
) =>
  Effect.gen(function* () {
    const contents = yield* readFile(absolutePath);
    const versioned = withVersion(contents, PROJECT_VERSION, version);
    const updated = hasSetupMirror(directory)
      ? withCoreRequirement(versioned, 'dependencies', coreVersion)
      : versioned;
    const project = yield* parsePyProject(updated);

    yield* ensure(
      project.project.version === version,
      `Cannot update Python project version in ${directory}/pyproject.toml`
    );
    return updated === contents
      ? undefined
      : ({ path: absolutePath, contents: updated } satisfies Edit);
  });

const lockWorkspace = (cwd: string) =>
  spawn('uv', ['lock'], { cwd, env: withoutReleaseTokens }).pipe(
    Effect.mapError(error => error.message),
    Effect.flatMap(result =>
      result.exitCode === 0 ? Effect.void : Effect.fail(result.stderr || 'unknown failure')
    ),
    Effect.catch(detail => fail(`uv lock failed: ${detail}`))
  );

export const synchronizePythonMetadata = (
  cwd: string,
  version: string,
  options: PythonMetadataOptions = {}
) =>
  Effect.gen(function* () {
    yield* ensure(
      /^\d+\.\d+\.\d+(b\d+|\.dev\d+)?$/.test(version),
      `Python release requires a final, beta or dev PEP 440 version, received ${version}`
    );
    const path = yield* Path.Path;
    const packages = yield* discoverPythonPackages(cwd);
    // Python core and every provider release together, so the core version
    // providers require is the version this release gives the core package.
    const coreVersion = version;
    const edits: Array<Edit | undefined> = [];

    for (const pkg of packages) {
      edits.push(
        yield* editPyProject(
          path.resolve(cwd, pkg.directory, 'pyproject.toml'),
          pkg.directory,
          version,
          coreVersion
        )
      );

      if (hasSetupMirror(pkg.directory))
        edits.push(
          yield* editVersion(
            path.resolve(cwd, pkg.directory, 'setup.py'),
            SETUP_VERSION,
            version,
            `Cannot find provider setup version in ${pkg.directory}/setup.py`,
            coreVersion
          )
        );
    }

    edits.push(
      yield* editVersion(
        path.resolve(cwd, RUNTIME_VERSION_PATH),
        RUNTIME_VERSION,
        version,
        'Cannot find Python runtime __version__'
      )
    );
    const changed = edits.filter(edit => edit !== undefined);

    yield* Effect.forEach(changed, edit => writeFile(edit.path, edit.contents), { discard: true });
    const changedPaths = changed.map(edit => path.relative(cwd, edit.path));

    if (options.updateLockfile === false) return changedPaths;

    yield* lockWorkspace(cwd);
    return [...changedPaths, 'uv.lock'];
  });
