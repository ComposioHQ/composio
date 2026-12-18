import * as BunChildProcessSpawner from '@effect/platform-bun/BunChildProcessSpawner';
import * as BunPath from '@effect/platform-bun/BunPath';
import {
  Config,
  Console,
  Data,
  Duration,
  Effect,
  FileSystem,
  Layer,
  Option,
  Path,
  Schema,
} from 'effect';
import { Command } from 'effect/cli';
import { FetchHttpClient, HttpClientRequest } from 'effect/http';
import { compare, valid } from 'semver';
import { spawn } from './lib/command';
import { fetchText } from './lib/http';
import { hostPath, which } from './lib/platform';
import { requireSubcommand, runCommand } from './lib/runtime';

// `prepare` and `applyArtifact` need only a FileSystem; path math uses the host's rules without
// the Path service, and commands and registry requests bring their own services.
const { dirname, resolve } = hostPath;
const Spawner = BunChildProcessSpawner.layer.pipe(Layer.provide(BunPath.layer));

export const branch = 'chore/update-composio-client';
export const paths = [
  'pnpm-workspace.yaml',
  'pnpm-lock.yaml',
  'python/pyproject.toml',
  'python/setup.py',
  'uv.lock',
  '.changeset/composio-client-update.md',
  '.changeset/cli-composio-client-update.md',
] as const;

// The pattern admits only X.Y.Z; semver round-trips it, so whitespace and
// out-of-range components are rejected too.
export const stableVersion = Schema.String.check(
  Schema.makeFilter(
    value => /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(value) && valid(value) === value,
    { message: 'Expected a canonical stable semver version' }
  )
);
const sha = Schema.String.check(Schema.isPattern(/^[a-f0-9]{40}$/));
const dispatch = Schema.Struct({
  version: stableVersion,
  source_sha: sha,
  source_repository: Schema.Literal('ComposioHQ/composio-client'),
});
const dispatchEvent = Schema.Struct({ client_payload: Schema.Unknown });
const pypiFile = Schema.Struct({ yanked: Schema.Boolean, filename: Schema.String });
const npmIndex = Schema.Struct({ versions: Schema.Record(Schema.String, Schema.Unknown) });
const pypiIndex = Schema.Struct({
  releases: Schema.Record(Schema.String, Schema.Array(pypiFile)),
});
const npmRelease = Schema.Struct({
  name: Schema.Literal('@composio/client'),
  version: stableVersion,
  dist: Schema.Struct({
    integrity: Schema.NonEmptyString,
    tarball: Schema.String.check(Schema.isPattern(/^https:\/\/registry\.npmjs\.org\/\S+$/)),
  }),
});
const pypiRelease = Schema.Struct({
  info: Schema.Struct({ name: Schema.Literal('composio-client'), version: stableVersion }),
  urls: Schema.Array(pypiFile),
});
const artifactSchema = Schema.Struct({
  version: stableVersion,
  base_sha: sha,
  files: Schema.Array(
    Schema.Struct({ path: Schema.Literals(paths), content: Schema.String })
  ).check(Schema.isMinLength(1), Schema.isMaxLength(paths.length)),
});

const decode = <S extends Schema.Codec<unknown, unknown>>(schema: S) =>
  Schema.decodeUnknownSync(schema);
// Inputs crossing a trust boundary must not carry fields the updater ignores.
const decodeExact = <S extends Schema.Codec<unknown, unknown>>(schema: S) =>
  Schema.decodeUnknownSync(schema, { onExcessProperty: 'error' });

export const isStableVersion = Schema.is(stableVersion);

export function validateEvent(name: string, payload: unknown) {
  if (name === 'repository_dispatch') {
    return decodeExact(dispatch)(decode(dispatchEvent)(payload).client_payload);
  }

  if (name !== 'schedule' && name !== 'workflow_dispatch')
    throw new Error(`Unsupported event: ${name}`);

  return undefined;
}

export function commonStableVersion(npmData: unknown, pypiData: unknown): string {
  const npm = decode(npmIndex)(npmData);
  const pypi = decode(pypiIndex)(pypiData);
  const versions = Object.keys(npm.versions).filter(
    version => isStableVersion(version) && pypi.releases[version]?.some(file => !file.yanked)
  );

  versions.sort(compare);
  const latest = versions.at(-1);

  if (!latest) throw new Error('npm and PyPI have no common stable composio-client release');

  return latest;
}

export function verifyReleases(version: string, npmData: unknown, pypiData: unknown) {
  const npm = decode(npmRelease)(npmData);
  const pypi = decode(pypiRelease)(pypiData);

  if (
    npm.version !== version ||
    pypi.info.version !== version ||
    !pypi.urls.some(file => !file.yanked && file.filename.endsWith('.whl'))
  ) {
    throw new Error(`Both registries must expose usable composio-client ${version} distributions`);
  }
}

export const decodeArtifact = decodeExact(artifactSchema);

const manifest = Schema.fromJsonString(
  Schema.Struct({
    name: Schema.optional(Schema.String),
    private: Schema.optional(Schema.Boolean),
    dependencies: Schema.optional(Schema.Record(Schema.String, Schema.String)),
    peerDependencies: Schema.optional(Schema.Record(Schema.String, Schema.String)),
  })
);

/**
 * The published packages whose `@composio/client` comes from the default catalog, so a catalog
 * bump ships only in their next release. Private packages release nothing; the CLI gets its own note.
 */
export function catalogClientDependents(manifests: readonly string[]): string[] {
  return manifests
    .flatMap(text => {
      const pkg = decode(manifest)(text);
      const spec =
        pkg.dependencies?.['@composio/client'] ?? pkg.peerDependencies?.['@composio/client'];

      return pkg.name !== undefined &&
        pkg.private !== true &&
        (spec === 'catalog:' || spec === 'catalog:default')
        ? [pkg.name]
        : [];
    })
    .sort();
}

const catalogPattern = /^(\s*'@composio\/client':\s*)([^\s#]+)(\s*)$/gm;
const pythonPattern = /("composio-client==)([^"\s]+)(")/g;

function onePin(content: string, pattern: RegExp, label: string): string {
  const matches = [...content.matchAll(pattern)];

  if (matches.length !== 1) throw new Error(`Expected exactly one ${label} pin`);

  return decode(stableVersion)(matches[0]?.[2]);
}

function required(files: Record<string, string>, path: string): string {
  const content = files[path];

  if (content === undefined) throw new Error(`Missing ${path}`);

  return content;
}

export function catalogVersion(content: string) {
  return onePin(content, catalogPattern, 'catalog');
}

const pinPaths = ['pnpm-workspace.yaml', 'python/pyproject.toml', 'python/setup.py'] as const;

function clientPins(files: Record<string, string>) {
  return [
    catalogVersion(required(files, 'pnpm-workspace.yaml')),
    onePin(required(files, 'python/pyproject.toml'), pythonPattern, 'Python pyproject'),
    onePin(required(files, 'python/setup.py'), pythonPattern, 'Python setup'),
  ];
}

export function planUpdates(
  files: Record<string, string>,
  targetInput: string,
  clientDependents: readonly string[],
  existingCandidate?: string,
  openPrFiles?: Record<string, string>
) {
  const target = decode(stableVersion)(targetInput);
  const current = clientPins(files);
  const pending = openPrFiles ? clientPins(openPrFiles) : [];

  if (current[1] !== current[2])
    throw new Error('Python client pins disagree; reconcile metadata first');

  if (
    [
      ...current,
      ...pending,
      ...(existingCandidate ? [decode(stableVersion)(existingCandidate)] : []),
    ].some(version => compare(version, target) > 0)
  ) {
    throw new Error(`Refusing to downgrade a current or pending client pin to ${target}`);
  }

  const changed: Record<string, string> = {};

  // A repeat dispatch or schedule must preserve commits on the open PR.
  if (openPrFiles && pending.every(version => version === target)) {
    return { changed, typescript: false, python: false };
  }

  const releases: string[] = [];

  if (current[0] !== target) {
    if (clientDependents.length === 0)
      throw new Error('No published package takes @composio/client from the catalog');

    changed['pnpm-workspace.yaml'] = required(files, 'pnpm-workspace.yaml').replace(
      catalogPattern,
      `$1${target}$3`
    );
    releases.push(...clientDependents.map(name => `'${name}': patch`));
    // The CLI ships the shared catalog's client too. Its note is a separate changeset because SDK
    // releases leave CLI notes pending; a newer client update replaces an unreleased one.
    changed['.changeset/cli-composio-client-update.md'] =
      `---\n'@composio/cli': patch\n---\n\nUpdate @composio/client to ${target} to include the latest API changes.\n`;
  }

  if (current[1] !== target) {
    releases.push("'@composio/python-sdk': patch");

    for (const path of ['python/pyproject.toml', 'python/setup.py']) {
      changed[path] = required(files, path).replace(pythonPattern, `$1${target}$3`);
    }
  }

  if (releases.length > 0) {
    changed['.changeset/composio-client-update.md'] =
      `---\n${releases.join('\n')}\n---\n\nUpdate the API client dependencies to ${target} to include the latest API changes.\n`;
  }

  return { changed, typescript: current[0] !== target, python: current[1] !== target };
}

export class ClientUpdateIoError extends Data.TaggedError('ClientUpdateIoError')<{
  readonly operation: string;
  readonly path: string;
  readonly message: string;
  readonly cause: unknown;
}> {}
export class ClientUpdateRegistryError extends Data.TaggedError('ClientUpdateRegistryError')<{
  readonly url: string;
  readonly message: string;
  readonly cause?: unknown;
}> {}
export class ClientUpdateCommandError extends Data.TaggedError('ClientUpdateCommandError')<{
  readonly command: readonly string[];
  readonly message: string;
  readonly cause?: unknown;
}> {}
export class ClientUpdateValidationError extends Data.TaggedError('ClientUpdateValidationError')<{
  readonly message: string;
  readonly cause?: unknown;
}> {}
type ClientUpdateError =
  | ClientUpdateIoError
  | ClientUpdateRegistryError
  | ClientUpdateCommandError
  | ClientUpdateValidationError;

const checked = <A>(operation: () => A) =>
  Effect.try({
    try: operation,
    catch: cause =>
      new ClientUpdateValidationError({
        message: cause instanceof Error ? cause.message : 'Client update validation failed',
        cause,
      }),
  });
const file = <A, E>(
  operation: string,
  path: string,
  action: (fs: FileSystem.FileSystem) => Effect.Effect<A, E>
) =>
  Effect.gen(function* () {
    return yield* action(yield* FileSystem.FileSystem);
  }).pipe(
    Effect.mapError(
      cause =>
        new ClientUpdateIoError({ operation, path, message: `Cannot ${operation}: ${path}`, cause })
    )
  );
const read = (path: string) => file('read file', path, fs => fs.readFileString(path));
const write = (path: string, content: string) =>
  file('write file', path, fs => fs.writeFileString(path, content));
const directory = (path: string) =>
  file('create directory', path, fs => fs.makeDirectory(path, { recursive: true }));

const registryJson = (url: string) =>
  Effect.gen(function* () {
    const response = yield* fetchText(
      HttpClientRequest.get(url, { headers: { accept: 'application/json' } }),
      Duration.seconds(60)
    ).pipe(
      Effect.mapError(
        cause =>
          new ClientUpdateRegistryError({ url, message: `Registry request failed: ${url}`, cause })
      )
    );

    if (response.status < 200 || response.status > 299)
      return yield* Effect.fail(
        new ClientUpdateRegistryError({
          url,
          message: `Registry request failed: ${url} (${response.status})`,
        })
      );

    return yield* Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Unknown))(
      response.text
    ).pipe(
      Effect.mapError(
        cause =>
          new ClientUpdateRegistryError({ url, message: `Invalid registry JSON: ${url}`, cause })
      )
    );
  }).pipe(Effect.provide(FetchHttpClient.layer));

const processResult = (args: string[], cwd: string, capture = false) =>
  spawn(args[0] ?? '', args.slice(1), { cwd, output: capture ? 'pipe' : 'inherit' }).pipe(
    Effect.provide(Spawner),
    Effect.mapError(
      cause =>
        new ClientUpdateCommandError({
          command: args,
          message: `Cannot start command: ${args.join(' ')}`,
          cause,
        })
    )
  );
const command = (args: string[], cwd: string) =>
  Effect.gen(function* () {
    const result = yield* processResult(args, cwd);

    if (result.exitCode !== 0)
      return yield* Effect.fail(
        new ClientUpdateCommandError({
          command: args,
          message: `Command failed: ${args.join(' ')}`,
        })
      );
  });
const git = (args: string[], root: string, allowFailure = false) =>
  Effect.gen(function* () {
    const result = yield* processResult(['git', ...args], root, true);

    if (!allowFailure && result.exitCode !== 0)
      return yield* Effect.fail(
        new ClientUpdateCommandError({
          command: ['git', ...args],
          message: `Git command failed: ${args[0]}`,
        })
      );

    return result;
  });
const output = (name: string, value: string) =>
  Effect.gen(function* () {
    const path = yield* Config.String('GITHUB_OUTPUT').pipe(Config.withDefault(''));

    if (path)
      yield* file('append workflow output', path, fs =>
        fs.writeFileString(path, `${name}=${value}\n`, { flag: 'a' })
      );
  });

export const prepare = (
  root: string,
  options: {
    eventName: string;
    event: unknown;
    openPrHead?: string;
    registry?: (url: string) => Effect.Effect<unknown, ClientUpdateError>;
    runCommand?: (
      args: string[],
      cwd: string
    ) => Effect.Effect<void, ClientUpdateError, FileSystem.FileSystem>;
    setOutput?: (
      name: string,
      value: string
    ) => Effect.Effect<void, ClientUpdateError, FileSystem.FileSystem>;
  }
) =>
  Effect.gen(function* () {
    const readRegistry = options.registry ?? registryJson;
    const runCommand = options.runCommand ?? command;
    const setOutput = options.setOutput ?? output;
    const source = yield* checked(() => validateEvent(options.eventName, options.event));
    const artifactPath = resolve(root, '.artifacts/client-update/update.json');

    yield* file('remove stale artifact', artifactPath, fs =>
      fs.remove(artifactPath, { force: true })
    );
    const [npm, pypi] = yield* Effect.all(
      [
        readRegistry('https://registry.npmjs.org/@composio%2fclient'),
        readRegistry('https://pypi.org/pypi/composio-client/json'),
      ],
      { concurrency: 'unbounded' }
    );
    const version = yield* checked(() => commonStableVersion(npm, pypi));

    // A dispatch may race the registry CDN. Retry next hour rather than silently acknowledging an older release.
    if (source && compare(version, source.version) < 0)
      return yield* Effect.fail(
        new ClientUpdateValidationError({
          message: `Dispatched ${source.version} is not yet available on both registries`,
        })
      );

    const [npmExact, pypiExact] = yield* Effect.all(
      [
        readRegistry(`https://registry.npmjs.org/@composio%2fclient/${version}`),
        readRegistry(`https://pypi.org/pypi/composio-client/${version}/json`),
      ],
      { concurrency: 'unbounded' }
    );

    yield* checked(() => verifyReleases(version, npmExact, pypiExact));
    const files = Object.fromEntries(
      yield* Effect.all(
        pinPaths.map(path =>
          Effect.gen(function* () {
            return [path, yield* read(resolve(root, path))];
          })
        ),
        { concurrency: 'unbounded' }
      )
    );
    const candidate = yield* git(
      ['show', `refs/remotes/origin/${branch}:pnpm-workspace.yaml`],
      root,
      true
    );
    const existing =
      candidate.exitCode === 0 ? yield* checked(() => catalogVersion(candidate.stdout)) : undefined;

    let openPrFiles: Record<string, string> | undefined;

    if (options.openPrHead) {
      const head = yield* checked(() => decode(sha)(options.openPrHead));

      openPrFiles = Object.fromEntries(
        yield* Effect.forEach(pinPaths, path =>
          git(['show', `${head}:${path}`], root).pipe(
            Effect.map(result => [path, result.stdout] as const)
          )
        )
      );
    }

    const listed = yield* git(['ls-files', '-z', '--', '*package.json'], root);
    const manifests = yield* Effect.forEach(
      listed.stdout
        .split('\0')
        .filter(path => path === 'package.json' || path.endsWith('/package.json')),
      path => read(resolve(root, path)),
      { concurrency: 'unbounded' }
    );
    const dependents = yield* checked(() => catalogClientDependents(manifests));
    const plan = yield* checked(() =>
      planUpdates(files, version, dependents, existing, openPrFiles)
    );
    const changed = Object.keys(plan.changed).length > 0;

    yield* setOutput('changed', String(changed));
    yield* setOutput('version', version);

    if (!changed) {
      yield* Console.log(`Client ${version} is already pinned on next or its open update PR`);
      return;
    }

    for (const [path, content] of Object.entries(plan.changed)) {
      yield* directory(dirname(resolve(root, path)));
      yield* write(resolve(root, path), content);
    }

    if (plan.typescript) {
      yield* runCommand(
        ['pnpm', 'install', '--lockfile-only', '--ignore-scripts', '--no-frozen-lockfile'],
        root
      );
    }

    if (plan.python) {
      const python = yield* checked(() => decode(Schema.NonEmptyString)(which('python')));

      yield* runCommand(
        ['uv', 'lock', '--python', python, '--upgrade-package', 'composio-client'],
        root
      );
    }

    const diff = yield* git(['diff', '--name-only'], root);
    const diffPaths = diff.stdout.trim().split('\n').filter(Boolean);

    if (diffPaths.some(path => !paths.some(allowed => allowed === path))) {
      return yield* Effect.fail(
        new ClientUpdateValidationError({
          message: 'Lock generation changed files outside the client update allowlist',
        })
      );
    }

    const base = yield* git(['rev-parse', 'HEAD'], root);
    const baseSha = yield* checked(() => decode(sha)(base.stdout.trim()));
    const artifactFiles = yield* Effect.all(
      [...new Set([...diffPaths, ...Object.keys(plan.changed)])].map(path =>
        Effect.gen(function* () {
          return { path, content: yield* read(resolve(root, path)) };
        })
      ),
      { concurrency: 'unbounded' }
    );
    const artifact = yield* checked(() =>
      decodeArtifact({
        version,
        base_sha: baseSha,
        files: artifactFiles,
      })
    );

    yield* directory(resolve(root, '.artifacts/client-update'));
    yield* write(artifactPath, JSON.stringify(artifact));
    yield* Console.log(`Prepared client ${version}; npm and PyPI exact distributions verified`);
  });

export const applyArtifact = (root: string, data: unknown, baseSha: string) =>
  Effect.gen(function* () {
    const artifact = yield* checked(() => decodeArtifact(data));

    if (artifact.base_sha !== baseSha)
      return yield* Effect.fail(
        new ClientUpdateValidationError({
          message: 'next advanced after preparation; retry against its current revision',
        })
      );

    if (new Set(artifact.files.map(file => file.path)).size !== artifact.files.length)
      return yield* Effect.fail(
        new ClientUpdateValidationError({ message: 'Duplicate artifact path' })
      );

    for (const file of artifact.files) {
      yield* directory(dirname(resolve(root, file.path)));
      yield* write(resolve(root, file.path), file.content);
    }

    return artifact.version;
  });

const prepareCommand = Command.make('prepare', {}, () =>
  Effect.gen(function* () {
    const root = (yield* Path.Path).resolve('.');
    const eventPath = yield* Config.String('GITHUB_EVENT_PATH').pipe(Config.withDefault(''));
    const eventText = eventPath ? yield* read(eventPath) : '{}';

    yield* prepare(root, {
      openPrHead: yield* Config.String('OPEN_CLIENT_UPDATE_HEAD').pipe(
        Config.option,
        Config.map(Option.getOrUndefined)
      ),
      eventName: yield* Config.String('GITHUB_EVENT_NAME').pipe(
        Config.withDefault('workflow_dispatch')
      ),
      event: yield* checked(() => JSON.parse(eventText)),
    });
  })
).pipe(Command.withDescription('Plan the client update named by the workflow event.'));

const applyCommand = Command.make('apply', {}, () =>
  Effect.gen(function* () {
    const root = (yield* Path.Path).resolve('.');
    const head = yield* git(['rev-parse', 'HEAD'], root);
    const artifactText = yield* read(resolve(root, '.artifacts/client-update/update.json'));
    const version = yield* applyArtifact(
      root,
      yield* checked(() => JSON.parse(artifactText)),
      head.stdout.trim()
    );

    yield* output('version', version);
  })
).pipe(Command.withDescription('Apply a prepared client update artifact to this checkout.'));

const updateCommand = Command.make('update-composio-client', {}, () =>
  requireSubcommand('update-composio-client')
).pipe(
  Command.withDescription('Update the pinned @composio/client and composio-client versions.'),
  Command.withSubcommands([prepareCommand, applyCommand])
);

if (import.meta.main) runCommand(updateCommand, { annotate: false, print: 'message' });
