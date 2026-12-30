import { Config, Console, Effect, FileSystem, Option, Schema } from 'effect';
import { Command, Flag } from 'effect/cli';
import semver from 'semver';
import { spawn } from '../../scripts/lib/command';
import { ScriptError, attempt, fail } from '../../scripts/lib/errors';
import { hostPath as path, isWindows } from '../../scripts/lib/platform';
import { runCommand, runPromise } from '../../scripts/lib/runtime';
import { resolveCorePeerRange } from './core-peer-range';

const repoRoot = path.resolve(import.meta.dirname, '../..');
const providersDir = path.join(repoRoot, 'ts/packages/providers');
const coreDir = path.join(repoRoot, 'ts/packages/core');
const jsonSchemaToZodDir = path.join(repoRoot, 'ts/packages/json-schema-to-zod');
const npmBin = isWindows ? 'npm.cmd' : 'npm';
const pnpmBin = isWindows ? 'pnpm.cmd' : 'pnpm';
const DEFAULT_PRERELEASE_VERSION = '1.0.0-beta.0';

// Coordinated workspace peers are tested with the candidate core artifact.
const PROVIDER_CONTRACTS = new Map(
  Object.entries({
    '@composio/anthropic': {
      agentic: false,
      exportName: 'AnthropicProvider',
    },
    '@composio/claude-agent-sdk': {
      agentic: true,
      exportName: 'ClaudeAgentSDKProvider',
    },
    '@composio/cloudflare': {
      agentic: false,
      exportName: 'CloudflareProvider',
    },
    '@composio/eve': {
      agentic: true,
      exportName: 'EveProvider',
    },
    '@composio/google': {
      agentic: false,
      exportName: 'GoogleProvider',
    },
    '@composio/google-adk': {
      agentic: true,
      exportName: 'GoogleAdkProvider',
    },
    '@composio/langchain': {
      agentic: true,
      exportName: 'LangchainProvider',
    },
    '@composio/llamaindex': {
      agentic: true,
      exportName: 'LlamaindexProvider',
    },
    '@composio/mastra': {
      agentic: true,
      exportName: 'MastraProvider',
    },
    '@composio/openai': {
      agentic: false,
      exportName: 'OpenAIProvider',
    },
    '@composio/openai-agents': {
      agentic: true,
      exportName: 'OpenAIAgentsProvider',
    },
    '@composio/tanstack-ai': {
      agentic: true,
      exportName: 'TanStackAIProvider',
    },
    '@composio/typesafe': {
      agentic: false,
      exportName: 'TypesafeProvider',
    },
    '@composio/vercel': {
      agentic: true,
      exportName: 'VercelProvider',
    },
  })
);

const StringRecordSchema = Schema.Record(Schema.String, Schema.String);
// Unknown keys survive decoding: a repacked manifest is written back whole.
const PackageManifestSchema = Schema.StructWithRest(
  Schema.Struct({
    name: Schema.NonEmptyString,
    version: Schema.NonEmptyString,
    peerDependencies: StringRecordSchema.pipe(Schema.withDecodingDefaultKey(Effect.succeed({}))),
    dependencies: StringRecordSchema.pipe(Schema.withDecodingDefaultKey(Effect.succeed({}))),
  }),
  [Schema.Record(Schema.String, Schema.Unknown)]
);
const JSON_SCHEMA_TO_ZOD = '@composio/json-schema-to-zod';
const InstalledPackageManifestSchema = Schema.Struct({ version: Schema.NonEmptyString });

export type ProviderCompatibilityCase = {
  directory: string;
  name: string;
  version: string;
  advertisedMinimumCoreVersion: string;
  verifiedMinimumCoreVersion: string;
  agentic: boolean;
  providerExportName: string;
  externalPeers: Record<string, string>;
  coordinatedCore: boolean;
};

export type CompatibilityLane = {
  id: string;
  core:
    | { kind: 'workspace' }
    | { kind: 'workspace-prerelease'; version: string }
    | { kind: 'registry'; specifier: string };
  providerNames: string[];
  // The release-blocking workspace lane installs exactly as a consumer does so install-time
  // lifecycle failures cannot pass the gate; the other lanes skip that cost.
  lifecycleScripts: 'run' | 'skip';
};

const decodeJson = <S extends Schema.Top>(filePath: string, schema: S, contents: string) =>
  Schema.decodeUnknownEffect(Schema.fromJsonString(schema))(contents).pipe(
    Effect.mapError(
      error =>
        new ScriptError({
          message: `Invalid JSON in ${path.relative(repoRoot, filePath)}: ${error.message}`,
        })
    )
  );

const readJsonFile = <S extends Schema.Top>(filePath: string, schema: S) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;

    return yield* decodeJson(filePath, schema, yield* fs.readFileString(filePath));
  });

function installedPeerManifestPath(providerDirectory: string, peerName: string): string {
  return path.join(providerDirectory, 'node_modules', ...peerName.split('/'), 'package.json');
}

const readInstalledPeerVersion = (providerDirectory: string, peerName: string) =>
  readJsonFile(
    installedPeerManifestPath(providerDirectory, peerName),
    InstalledPackageManifestSchema
  ).pipe(
    Effect.map(manifest => manifest.version),
    Effect.mapError(
      () =>
        new ScriptError({
          message: `Could not resolve installed peer ${peerName} for ${path.relative(repoRoot, providerDirectory)}. Run pnpm install first.`,
        })
    )
  );

const discoverProviders = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const entries = yield* fs.readDirectoryEntries(providersDir);
  const core = yield* readJsonFile(path.join(coreDir, 'package.json'), PackageManifestSchema);
  const providers: ProviderCompatibilityCase[] = [];

  for (const entry of entries) {
    if (entry.type !== 'Directory') continue;

    const directory = path.join(providersDir, entry.name);
    const manifestPath = path.join(directory, 'package.json');

    if (!(yield* fs.exists(manifestPath))) continue;

    const manifest = yield* readJsonFile(manifestPath, PackageManifestSchema);
    const coreRange = manifest.peerDependencies['@composio/core'];

    if (!coreRange) {
      return yield* fail(`${manifest.name} must declare @composio/core as a peer dependency`);
    }

    const minimumCore = yield* attempt(() =>
      semver.minVersion(resolveCorePeerRange(coreRange, core.version))
    );

    if (!minimumCore) {
      return yield* fail(`${manifest.name} has an invalid @composio/core peer range: ${coreRange}`);
    }

    const contract = PROVIDER_CONTRACTS.get(manifest.name);

    if (!contract) {
      return yield* fail(`${manifest.name} must define a packed consumer contract`);
    }

    const externalPeers: Record<string, string> = {};

    for (const peerName of Object.keys(manifest.peerDependencies).sort()) {
      if (peerName === '@composio/core') continue;

      externalPeers[peerName] = yield* readInstalledPeerVersion(directory, peerName);
    }

    providers.push({
      directory,
      name: manifest.name,
      version: manifest.version,
      advertisedMinimumCoreVersion: minimumCore.version,
      verifiedMinimumCoreVersion: minimumCore.version,
      coordinatedCore: coreRange === 'workspace:^',
      agentic: contract.agentic,
      providerExportName: contract.exportName,
      externalPeers,
    });
  }

  if (providers.length === 0) {
    return yield* fail('No provider packages were found');
  }

  return providers.sort((left, right) => left.name.localeCompare(right.name));
});

export const discoverProviderCases = (): Promise<ProviderCompatibilityCase[]> =>
  runPromise(discoverProviders);

export function buildCompatibilityPlan(
  providers: ProviderCompatibilityCase[],
  prereleaseVersion = DEFAULT_PRERELEASE_VERSION
): CompatibilityLane[] {
  const providerNames = providers.map(provider => provider.name);
  const lanes: CompatibilityLane[] = [
    {
      id: 'workspace-current',
      core: { kind: 'workspace' },
      providerNames,
      lifecycleScripts: 'run',
    },
  ];

  for (const provider of providers) {
    lanes.push({
      id: `verified-minimum-core-${provider.verifiedMinimumCoreVersion}-${provider.name.replace('@', '').replace('/', '-')}`,
      core: provider.coordinatedCore
        ? { kind: 'workspace' }
        : { kind: 'registry', specifier: provider.verifiedMinimumCoreVersion },
      providerNames: [provider.name],
      lifecycleScripts: 'skip',
    });
  }

  lanes.push({
    id: 'workspace-major-prerelease',
    core: { kind: 'workspace-prerelease', version: prereleaseVersion },
    providerNames,
    lifecycleScripts: 'skip',
  });

  return lanes;
}

const LANE_CATEGORIES = ['current', 'minimum', 'beta'] as const;

type LaneCategory = (typeof LANE_CATEGORIES)[number];

/** The lanes to run: every lane when none is named. */
export const selectedLanes = (lanes: ReadonlyArray<LaneCategory>): Set<LaneCategory> =>
  new Set(lanes.length > 0 ? lanes : LANE_CATEGORIES);

function laneCategory(lane: CompatibilityLane): LaneCategory {
  if (lane.id === 'workspace-current') return 'current';

  if (lane.id === 'workspace-major-prerelease') return 'beta';

  return 'minimum';
}

const run = (command: string, args: string[], cwd = repoRoot) =>
  spawn(command, args, {
    cwd,
    env: { FORCE_COLOR: '0', NO_COLOR: '1', npm_config_update_notifier: 'false' },
  }).pipe(
    Effect.flatMap(result => {
      if (result.exitCode === 0) return Effect.succeed(result.stdout.trim());

      const output = [result.stdout, result.stderr].filter(Boolean).join('\n').trim();
      const lines = output.split('\n');
      const relevantOutput =
        lines.length > 120
          ? [
              ...lines.slice(0, 40),
              `... ${lines.length - 120} lines omitted ...`,
              ...lines.slice(-80),
            ].join('\n')
          : output;

      return fail(
        [`Command failed: ${command} ${args.join(' ')}`, relevantOutput].filter(Boolean).join('\n')
      );
    })
  );

function packageTarballName(packageName: string, version: string): string {
  return `${packageName.replace(/^@/, '').replaceAll('/', '-')}-${version}.tgz`;
}

const packPackage = (
  packageDirectory: string,
  packageName: string,
  version: string,
  artifactDirectory: string
) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;

    yield* run(pnpmBin, [
      '--dir',
      packageDirectory,
      'pack',
      '--pack-destination',
      artifactDirectory,
      '--silent',
    ]);
    const tarballPath = path.join(artifactDirectory, packageTarballName(packageName, version));

    yield* fs.access(tarballPath);

    const contents = yield* run('tar', ['-tzf', tarballPath]);

    for (const requiredPath of [
      'package/package.json',
      'package/dist/index.mjs',
      'package/dist/index.d.mts',
    ]) {
      if (!contents.split('\n').includes(requiredPath)) {
        return yield* fail(`${packageName} tarball is missing ${requiredPath}`);
      }
    }

    return tarballPath;
  });

const packWorkspaceArtifacts = (
  providers: ProviderCompatibilityCase[],
  artifactDirectory: string,
  prereleaseVersion: string
) =>
  Effect.gen(function* () {
    const coreManifest = yield* readJsonFile(
      path.join(coreDir, 'package.json'),
      PackageManifestSchema
    );
    const jsonSchemaManifest = yield* readJsonFile(
      path.join(jsonSchemaToZodDir, 'package.json'),
      PackageManifestSchema
    );
    const tarballs = new Map<string, string>();
    const jsonSchemaTarball = yield* packPackage(
      jsonSchemaToZodDir,
      jsonSchemaManifest.name,
      jsonSchemaManifest.version,
      artifactDirectory
    );
    const packedCore = yield* packPackage(
      coreDir,
      coreManifest.name,
      coreManifest.version,
      artifactDirectory
    );

    tarballs.set(
      coreManifest.name,
      yield* repack(packedCore, coreManifest.name, {
        version: coreManifest.version,
        jsonSchemaTarball,
        artifactDirectory: path.join(artifactDirectory, 'core-workspace'),
      })
    );
    tarballs.set(
      `${coreManifest.name}@prerelease`,
      yield* repack(packedCore, coreManifest.name, {
        version: prereleaseVersion,
        jsonSchemaTarball,
        artifactDirectory: path.join(artifactDirectory, 'core-prerelease'),
      })
    );

    for (const provider of providers) {
      const packedProvider = yield* packPackage(
        provider.directory,
        provider.name,
        provider.version,
        artifactDirectory
      );
      const providerManifest = yield* readJsonFile(
        path.join(provider.directory, 'package.json'),
        PackageManifestSchema
      );

      // A provider that imports the helper directly needs the workspace build too: the
      // registry copy of the same version may predate the entry point it imports.
      tarballs.set(
        provider.name,
        providerManifest.dependencies[JSON_SCHEMA_TO_ZOD]
          ? yield* repack(packedProvider, provider.name, {
              version: provider.version,
              jsonSchemaTarball,
              artifactDirectory: path.join(
                artifactDirectory,
                `provider-${path.basename(provider.directory)}`
              ),
            })
          : packedProvider
      );

      if (provider.coordinatedCore) {
        tarballs.set(
          `${provider.name}@prerelease`,
          yield* repack(packedProvider, provider.name, {
            version: provider.version,
            jsonSchemaTarball,
            corePeerRange: `^${prereleaseVersion}`,
            artifactDirectory: path.join(
              artifactDirectory,
              `provider-prerelease-${path.basename(provider.directory)}`
            ),
          })
        );
      }
    }

    return tarballs;
  });

type RepackOptions = {
  version: string;
  jsonSchemaTarball: string;
  artifactDirectory: string;
  corePeerRange?: string;
};

const repack = (tarballPath: string, packageName: string, options: RepackOptions) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    // Consumers install core and providers only, so the unpublished workspace helper must reach
    // them through core's own dependency declaration. A release gate also cannot depend on a
    // prerelease that has not been published yet, so the same repack re-versions the exact
    // workspace tarball for the prerelease peer lane.
    const stagingDirectory = path.join(options.artifactDirectory, 'staging');

    yield* fs.makeDirectory(stagingDirectory, { recursive: true });
    yield* run('tar', ['-xzf', tarballPath, '-C', stagingDirectory]);

    const manifestPath = path.join(stagingDirectory, 'package/package.json');
    const manifest = yield* readJsonFile(manifestPath, PackageManifestSchema);

    if (!manifest.dependencies[JSON_SCHEMA_TO_ZOD]) {
      return yield* fail(
        `${packageName} packed manifest must declare ${JSON_SCHEMA_TO_ZOD} as a dependency`
      );
    }

    const peerDependencies =
      options.corePeerRange === undefined
        ? manifest.peerDependencies
        : { ...manifest.peerDependencies, '@composio/core': options.corePeerRange };

    yield* fs.writeFileString(
      manifestPath,
      `${JSON.stringify(
        {
          ...manifest,
          version: options.version,
          peerDependencies,
          dependencies: {
            ...manifest.dependencies,
            [JSON_SCHEMA_TO_ZOD]: `file:${options.jsonSchemaTarball}`,
          },
        },
        null,
        2
      )}\n`
    );

    const repackedTarball = path.join(
      options.artifactDirectory,
      packageTarballName(packageName, options.version)
    );

    yield* run('tar', ['-czf', repackedTarball, '-C', stagingDirectory, 'package']);
    return repackedTarball;
  });

export const repackCoreTarball = (
  tarballPath: string,
  packageName: string,
  options: RepackOptions
): Promise<string> => runPromise(repack(tarballPath, packageName, options));

function mergeExternalPeers(providers: ProviderCompatibilityCase[]): Record<string, string> {
  const peers: Record<string, string> = {};

  for (const provider of providers) {
    for (const [peerName, version] of Object.entries(provider.externalPeers)) {
      const existingVersion = peers[peerName];

      if (existingVersion && existingVersion !== version) {
        throw new Error(
          `${peerName} resolves to both ${existingVersion} and ${version} across provider fixtures`
        );
      }

      peers[peerName] = version;
    }
  }

  return peers;
}

const writeConsumerFixture = (
  fixtureDirectory: string,
  lane: CompatibilityLane,
  providers: ProviderCompatibilityCase[],
  tarballs: Map<string, string>
) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const externalPeers = yield* attempt(() => mergeExternalPeers(providers));
    const typescript = yield* readJsonFile(
      path.join(repoRoot, 'node_modules/typescript/package.json'),
      InstalledPackageManifestSchema
    );
    const dependencies = new Map(Object.entries(externalPeers)).set(
      'typescript',
      typescript.version
    );

    for (const provider of providers) {
      const tarball = tarballs.get(
        lane.core.kind === 'workspace-prerelease' && provider.coordinatedCore
          ? `${provider.name}@prerelease`
          : provider.name
      );

      if (!tarball) return yield* fail(`Missing packed artifact for ${provider.name}`);

      dependencies.set(provider.name, `file:${tarball}`);
    }

    if (lane.core.kind !== 'registry') {
      const coreTarball = tarballs.get(
        lane.core.kind === 'workspace' ? '@composio/core' : '@composio/core@prerelease'
      );

      if (!coreTarball) {
        return yield* fail('Missing packed core workspace artifact');
      }

      dependencies.set('@composio/core', `file:${coreTarball}`);
    } else {
      dependencies.set('@composio/core', lane.core.specifier);
    }

    const imports = providers.map((provider, index) => ({
      identifier: `provider${index}`,
      name: provider.name,
      exportName: provider.providerExportName,
      agentic: provider.agentic,
    }));

    yield* fs.writeFileString(
      path.join(fixtureDirectory, 'package.json'),
      `${JSON.stringify({ private: true, type: 'module', dependencies: Object.fromEntries(dependencies) }, null, 2)}\n`
    );
    yield* fs.writeFileString(
      path.join(fixtureDirectory, 'index.ts'),
      `import type { ExecuteToolFn, Tool } from '@composio/core';\n${imports
        .map(item => `import { ${item.exportName} as ${item.identifier} } from '${item.name}';`)
        .join(
          '\n'
        )}\nconst tool: Tool = { slug: 'COMPATIBILITY_CHECK', name: 'Compatibility check', description: 'Checks packed provider conversion', inputParameters: { type: 'object', properties: { value: { type: 'string' } }, required: ['value'] }, toolkit: { slug: 'compatibility', name: 'Compatibility' }, tags: [] };\nconst executeTool: ExecuteToolFn = async () => ({ data: {}, error: null, successful: true });\n${imports
        .map(
          item =>
            `const ${item.identifier}Instance = new ${item.identifier}();\nconst ${item.identifier}Tool = ${item.identifier}Instance.wrapTool(tool${item.agentic ? ', executeTool' : ''});\nvoid ${item.identifier}Tool;`
        )
        .join('\n')}\n`
    );
    yield* fs.writeFileString(
      path.join(fixtureDirectory, 'index.mjs'),
      `const providerContracts = ${JSON.stringify(imports.map(item => [item.name, item.exportName, item.agentic]))};\nconst tool = { slug: 'COMPATIBILITY_CHECK', name: 'Compatibility check', description: 'Checks packed provider conversion', inputParameters: { type: 'object', properties: { value: { type: 'string' } }, required: ['value'] }, toolkit: { slug: 'compatibility', name: 'Compatibility' }, tags: [] };\nconst executeTool = async () => ({ data: {}, error: null, successful: true });\nfor (const [packageName, exportName, agentic] of providerContracts) {\n  const packageExports = await import(packageName);\n  const Provider = packageExports[exportName];\n  if (typeof Provider !== 'function') throw new Error(\`\${packageName} does not export \${exportName}\`);\n  const provider = new Provider();\n  const wrappedTool = provider.wrapTool(tool, ...(agentic ? [executeTool] : []));\n  if ((typeof wrappedTool !== 'object' || wrappedTool === null) && typeof wrappedTool !== 'function') throw new Error(\`\${packageName} did not wrap a minimal tool\`);\n}\nconst core = JSON.parse(await (await import('node:fs/promises')).readFile(new URL('./node_modules/@composio/core/package.json', import.meta.url), 'utf8'));\nconsole.log(\`${lane.id}: wrapped a tool with \${providerContracts.length} providers and @composio/core@\${core.version}\`);\n`
    );
    yield* fs.writeFileString(
      path.join(fixtureDirectory, 'tsconfig.json'),
      `${JSON.stringify(
        {
          compilerOptions: {
            strict: true,
            noEmit: true,
            // This aggregate fixture owns Composio's package boundary. Provider-specific
            // strict fixtures own upstream declaration compatibility so unrelated framework
            // internals cannot make every provider's packaging result unreadable.
            skipLibCheck: true,
            target: 'ES2022',
            module: 'NodeNext',
            moduleResolution: 'NodeNext',
          },
          include: ['index.ts'],
        },
        null,
        2
      )}\n`
    );
  });

const runLane = (
  lane: CompatibilityLane,
  allProviders: ProviderCompatibilityCase[],
  tarballs: Map<string, string>,
  runDirectory: string
) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const providers: ProviderCompatibilityCase[] = [];

    for (const name of lane.providerNames) {
      const provider = allProviders.find(candidate => candidate.name === name);

      if (!provider) return yield* fail(`Unknown provider in compatibility plan: ${name}`);

      providers.push(provider);
    }

    const fixtureDirectory = path.join(runDirectory, lane.id);

    yield* fs.makeDirectory(fixtureDirectory, { recursive: true });
    yield* writeConsumerFixture(fixtureDirectory, lane, providers, tarballs);

    const installArgs = [
      'install',
      ...(lane.lifecycleScripts === 'skip' ? ['--ignore-scripts'] : []),
      '--package-lock=false',
      '--no-audit',
      '--no-fund',
    ];

    yield* Console.log(
      `${lane.id}: installing ${providers.length} packed provider package(s), lifecycle scripts: ${lane.lifecycleScripts}`
    );
    yield* run(npmBin, installArgs, fixtureDirectory);
    yield* run(
      path.join(fixtureDirectory, 'node_modules/.bin/tsc'),
      ['--noEmit'],
      fixtureDirectory
    );
    // The fixture is a Node consumer, so it runs under Node rather than the script's runtime.
    const result = yield* run('node', ['index.mjs'], fixtureDirectory);

    yield* Console.log(result);
  });

const main = Effect.fnUntraced(function* (options: {
  readonly lanes: Set<LaneCategory>;
  readonly planOnly: boolean;
}) {
  const providers = yield* discoverProviders;
  const prereleaseVersion =
    (yield* Config.String('COMPOSIO_CORE_PRERELEASE_VERSION').pipe(Config.withDefault(''))) ||
    DEFAULT_PRERELEASE_VERSION;
  const plan = buildCompatibilityPlan(providers, prereleaseVersion).filter(lane =>
    options.lanes.has(laneCategory(lane))
  );

  if (options.planOnly) {
    yield* Console.log(JSON.stringify({ providers, lanes: plan }, null, 2));
    return;
  }

  const deferredFloorCorrections = providers.filter(
    provider => provider.advertisedMinimumCoreVersion !== provider.verifiedMinimumCoreVersion
  );

  if (deferredFloorCorrections.length > 0) {
    yield* Console.log(
      `Using verified core floors without changing published 0.x ranges: ${deferredFloorCorrections
        .map(
          provider =>
            `${provider.name} ${provider.advertisedMinimumCoreVersion}→${provider.verifiedMinimumCoreVersion}`
        )
        .join(', ')}`
    );
  }

  yield* Effect.scoped(
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const runDirectory = yield* fs.makeTempDirectoryScoped({
        prefix: 'composio-provider-compatibility-',
      });
      const artifactDirectory = path.join(runDirectory, 'artifacts');

      yield* fs.makeDirectory(artifactDirectory, { recursive: true });
      const tarballs = yield* packWorkspaceArtifacts(
        providers,
        artifactDirectory,
        prereleaseVersion
      );

      yield* Console.log(
        `Checking ${providers.length} providers across ${plan.length} compatibility lanes...`
      );
      const failures: string[] = [];

      for (const lane of plan) {
        yield* runLane(lane, providers, tarballs, runDirectory).pipe(
          Effect.catch(error =>
            Effect.gen(function* () {
              yield* Console.error(`${lane.id}: failed\n${error.message}`);
              failures.push(lane.id);
            })
          )
        );
      }

      if (failures.length > 0) {
        return yield* fail(
          `Provider compatibility failed in ${failures.length} lane(s): ${failures.join(', ')}`
        );
      }

      yield* Console.log('Packed provider compatibility checks passed.');
    })
  );
});

const command = Command.make(
  'check-provider-compatibility',
  {
    lanes: Flag.Literals('lane', LANE_CATEGORIES).pipe(
      Flag.withDescription('Run only this lane. Repeat to run several; the default is every lane.'),
      Flag.atLeast(0)
    ),
    planOnly: Flag.Boolean('plan').pipe(
      Flag.withDescription('Print the providers and lanes as JSON without installing anything.'),
      Flag.withDefault(false)
    ),
  },
  ({ lanes, planOnly }) => main({ lanes: selectedLanes(lanes), planOnly })
).pipe(
  Command.withDescription('Install the packed providers against each supported core version.')
);

if (import.meta.main) runCommand(command, { annotate: false, print: 'message' });
