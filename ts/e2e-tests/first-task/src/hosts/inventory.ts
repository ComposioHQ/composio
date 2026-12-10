/**
 * What a host would load from a variant's home: plugins, standalone skills, hooks, MCP servers.
 *
 * The inventory is taken before and after the published installer runs. The difference is
 * exactly what setup added, which is how a condition's side inputs (a standalone skill, a
 * session-start hook that runs `composio` commands) become visible next to the plugin itself.
 */
import { Effect, Option, Predicate, Schema } from 'effect';
import * as FileSystem from 'effect/FileSystem';
import type { ChildProcessSpawner } from 'effect/process';
import { firstTaskConfig, type HostCondition, type HostConfig, type HostId } from '../config';
import type { PublishedSetupStep } from './blocked';
import { baseEnvironment, hostConfigDirectory, type HostLayout } from './environment';
import { run } from '../process';

type Platform = FileSystem.FileSystem | ChildProcessSpawner.ChildProcessSpawner;

export interface PluginFact {
  readonly id: string;
  readonly version: string | null;
  /** The git commit the plugin was installed from, when the host records one. */
  readonly revision: string | null;
  readonly enabled: boolean;
}

export interface HostInventory {
  /**
   * False when the host's own plugin listing gave no readable answer, so an empty `plugins`
   * says nothing about what is installed.
   */
  readonly listed: boolean;
  readonly plugins: ReadonlyArray<PluginFact>;
  readonly marketplaces: ReadonlyArray<string>;
  /** Skills installed on their own, outside any plugin. */
  readonly skills: ReadonlyArray<string>;
  /** `<owner>:<event>`, where the owner is a plugin id or `settings`. */
  readonly hooks: ReadonlyArray<string>;
  readonly mcpServers: ReadonlyArray<string>;
  /** Shell startup files present in the home. */
  readonly shellProfiles: ReadonlyArray<string>;
}

export const emptyInventory: HostInventory = {
  listed: true,
  plugins: [],
  marketplaces: [],
  skills: [],
  hooks: [],
  mcpServers: [],
  shellProfiles: [],
};

const sorted = (values: Iterable<string>): Array<string> => [...new Set(values)].sort();

/** Entries of a directory, or none when it does not exist. Dot files are skipped. */
const entries = (fs: FileSystem.FileSystem, directory: string): Effect.Effect<Array<string>> =>
  fs.readDirectory(directory).pipe(
    Effect.map(found => found.filter(name => !name.startsWith('.'))),
    Effect.orElseSucceed((): Array<string> => [])
  );

const readJson = <S extends Schema.ConstraintDecoder<unknown>>(
  fs: FileSystem.FileSystem,
  file: string,
  schema: S
): Effect.Effect<Option.Option<S['Type']>> =>
  fs.readFileString(file).pipe(
    Effect.map(Schema.decodeUnknownOption(Schema.fromJsonString(schema))),
    Effect.orElseSucceed(() => Option.none())
  );

/** The keys of the object stored under `key` in a JSON file; none when either is missing. */
const keysOf = (
  fs: FileSystem.FileSystem,
  file: string,
  key: string
): Effect.Effect<Array<string>> =>
  readJson(fs, file, Schema.Record(Schema.String, Schema.Unknown)).pipe(
    Effect.map(decoded =>
      Option.match(decoded, {
        onNone: (): Array<string> => [],
        onSome: value => {
          const inner = value[key];

          return Predicate.isObject(inner) ? Object.keys(inner) : [];
        },
      })
    )
  );

/** The hook events a plugin directory declares in `hooks/hooks.json`. */
const pluginHooks = (fs: FileSystem.FileSystem, pluginId: string, directory: string) =>
  keysOf(fs, `${directory}/hooks/hooks.json`, 'hooks').pipe(
    Effect.map(events => events.map(event => `${pluginId}:${event}`))
  );

const shellProfiles = (fs: FileSystem.FileSystem, home: string): Effect.Effect<Array<string>> =>
  Effect.forEach(['.zshrc', '.zprofile', '.bashrc', '.bash_profile', '.profile'], name =>
    fs.exists(`${home}/${name}`).pipe(
      Effect.orElseSucceed(() => false),
      Effect.map(present => (present ? [name] : []))
    )
  ).pipe(Effect.map(found => found.flat()));

/** Runs a host's own listing command in the variant; a failure reads as empty output. */
const hostOutput = (
  layout: HostLayout,
  host: HostConfig,
  args: ReadonlyArray<string>
): Effect.Effect<string, never, ChildProcessSpawner.ChildProcessSpawner> =>
  run({
    command: host.binary,
    args,
    env: baseEnvironment(layout, host.id),
    cwd: layout.work,
    timeout: '60 seconds',
  }).pipe(
    Effect.map(completed => (completed.exitCode === 0 ? completed.stdout : '')),
    Effect.orElseSucceed(() => '')
  );

const ClaudePluginList = Schema.Array(
  Schema.Struct({
    id: Schema.String,
    version: Schema.optional(Schema.String),
    enabled: Schema.optional(Schema.Boolean),
    installPath: Schema.optional(Schema.String),
  })
);

const ClaudeInstalled = Schema.Struct({
  plugins: Schema.Record(
    Schema.String,
    Schema.Array(Schema.Struct({ gitCommitSha: Schema.optional(Schema.String) }))
  ),
});

const claudeInventory = (
  layout: HostLayout,
  host: HostConfig
): Effect.Effect<HostInventory, never, Platform> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const config = hostConfigDirectory(layout, host.id);
    const listed = Schema.decodeUnknownOption(Schema.fromJsonString(ClaudePluginList))(
      yield* hostOutput(layout, host, ['plugin', 'list', '--json'])
    );
    // Claude Code ships its own `@builtin` plugins; they are part of the host, not of setup.
    const installed = Option.getOrElse(listed, () => []).filter(
      plugin => !plugin.id.endsWith('@builtin')
    );
    const revisions = yield* readJson(
      fs,
      `${config}/plugins/installed_plugins.json`,
      ClaudeInstalled
    );

    const revisionOf = (id: string): string | null =>
      Option.getOrNull(Option.map(revisions, file => file.plugins[id]?.[0]?.gitCommitSha ?? null));

    const hooks = yield* Effect.forEach(installed, plugin =>
      plugin.installPath === undefined
        ? Effect.succeed([])
        : pluginHooks(fs, plugin.id, plugin.installPath)
    );
    const pluginServers = yield* Effect.forEach(installed, plugin =>
      plugin.installPath === undefined
        ? Effect.succeed([])
        : keysOf(fs, `${plugin.installPath}/.mcp.json`, 'mcpServers')
    );

    return {
      listed: Option.isSome(listed),
      plugins: installed.map(plugin => ({
        id: plugin.id,
        version: plugin.version ?? null,
        revision: revisionOf(plugin.id),
        enabled: plugin.enabled ?? false,
      })),
      marketplaces: sorted(
        Option.match(
          yield* readJson(
            fs,
            `${config}/plugins/known_marketplaces.json`,
            Schema.Record(Schema.String, Schema.Unknown)
          ),
          {
            onNone: () => [],
            onSome: Object.keys,
          }
        )
      ),
      skills: sorted([
        ...(yield* entries(fs, `${config}/skills`)),
        ...(yield* entries(fs, `${layout.home}/.agents/skills`)),
      ]),
      hooks: sorted([
        ...hooks.flat(),
        ...(yield* keysOf(fs, `${config}/settings.json`, 'hooks')).map(
          event => `settings:${event}`
        ),
      ]),
      mcpServers: sorted([
        ...pluginServers.flat(),
        ...(yield* keysOf(fs, `${config}/.claude.json`, 'mcpServers')),
      ]),
      shellProfiles: yield* shellProfiles(fs, layout.home),
    };
  });

const CodexPluginList = Schema.Struct({
  installed: Schema.Array(
    Schema.Struct({
      pluginId: Schema.String,
      name: Schema.optional(Schema.String),
      marketplaceName: Schema.optional(Schema.String),
      version: Schema.optional(Schema.String),
      installed: Schema.optional(Schema.Boolean),
      enabled: Schema.optional(Schema.Boolean),
    })
  ),
});

const codexInventory = (
  layout: HostLayout,
  host: HostConfig
): Effect.Effect<HostInventory, never, Platform> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const config = hostConfigDirectory(layout, host.id);
    const listed = Schema.decodeUnknownOption(Schema.fromJsonString(CodexPluginList))(
      yield* hostOutput(layout, host, ['plugin', 'list', '--json'])
    );
    const installed = Option.match(listed, {
      onNone: () => [],
      onSome: list => list.installed,
    }).filter(plugin => plugin.installed !== false);
    const toml = yield* fs
      .readFileString(`${config}/config.toml`)
      .pipe(Effect.orElseSucceed(() => ''));
    const facts = yield* Effect.forEach(installed, plugin =>
      Effect.gen(function* () {
        const marketplace = plugin.marketplaceName ?? '';
        const directory = `${config}/plugins/cache/${marketplace}/${plugin.name ?? ''}/${plugin.version ?? ''}`;
        // Codex keeps the marketplace as a git clone; its HEAD is the revision that was installed.
        const head = yield* run({
          command: '/usr/bin/git',
          args: ['-C', `${config}/.tmp/marketplaces/${marketplace}`, 'rev-parse', 'HEAD'],
          env: baseEnvironment(layout, host.id),
          cwd: layout.work,
          timeout: '20 seconds',
        }).pipe(
          Effect.map(completed => (completed.exitCode === 0 ? completed.stdout.trim() : null)),
          Effect.orElseSucceed(() => null)
        );

        return {
          plugin: {
            id: plugin.pluginId,
            version: plugin.version ?? null,
            revision: head,
            enabled: plugin.enabled ?? false,
          },
          hooks: yield* pluginHooks(fs, plugin.pluginId, directory),
          // A plugin's `.app.json` points at a hosted, MCP-backed app.
          apps: (yield* fs.exists(`${directory}/.app.json`).pipe(Effect.orElseSucceed(() => false)))
            ? [`app:${plugin.pluginId}`]
            : [],
        };
      })
    );

    return {
      listed: Option.isSome(listed),
      plugins: facts.map(fact => fact.plugin),
      marketplaces: sorted(
        [...toml.matchAll(/^\[marketplaces\.([^\]]+)\]/gm)].flatMap(match => match[1] ?? [])
      ),
      skills: sorted([
        ...(yield* entries(fs, `${config}/skills`)),
        ...(yield* entries(fs, `${layout.home}/.agents/skills`)),
      ]),
      hooks: sorted(facts.flatMap(fact => fact.hooks)),
      mcpServers: sorted([
        ...[...toml.matchAll(/^\[mcp_servers\.([^\].]+)/gm)].flatMap(match => match[1] ?? []),
        ...facts.flatMap(fact => fact.apps),
      ]),
      shellProfiles: yield* shellProfiles(fs, layout.home),
    };
  });

/** Pi and agy have no Composio plugin; what matters is that setup left their homes alone. */
const plainInventory =
  (mcpFile: string, mcpKey: string, skillDirectories: ReadonlyArray<string>) =>
  (layout: HostLayout, host: HostConfig): Effect.Effect<HostInventory, never, Platform> =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const config = hostConfigDirectory(layout, host.id);
      const skills = yield* Effect.forEach(
        [
          ...skillDirectories.map(directory => `${config}/${directory}`),
          `${layout.home}/.agents/skills`,
        ],
        directory => entries(fs, directory)
      );

      return {
        ...emptyInventory,
        skills: sorted(skills.flat()),
        mcpServers: sorted(yield* keysOf(fs, `${layout.home}/${mcpFile}`, mcpKey)),
        shellProfiles: yield* shellProfiles(fs, layout.home),
      };
    });

const INVENTORY: Readonly<
  Record<
    HostId,
    (layout: HostLayout, host: HostConfig) => Effect.Effect<HostInventory, never, Platform>
  >
> = {
  claude: claudeInventory,
  codex: codexInventory,
  pi: plainInventory('.pi/agent/mcp.json', 'mcpServers', ['skills']),
  agy: plainInventory('.gemini/config/mcp_config.json', 'mcpServers', ['skills']),
  opencode: plainInventory('.config/opencode/opencode.json', 'mcp', ['skills']),
};

export const takeInventory = (
  layout: HostLayout,
  host: HostConfig
): Effect.Effect<HostInventory, never, Platform> => INVENTORY[host.id](layout, host);

/**
 * Everything setup added besides the plugin entry itself, as `kind:name` strings. An empty
 * list means the condition differs from a bare home by the plugin alone (or by nothing).
 */
export const conditionDifferences = (
  before: HostInventory,
  after: HostInventory,
  pluginId: string | null
): ReadonlyArray<string> => {
  const added = (kind: string, was: ReadonlyArray<string>, is: ReadonlyArray<string>) =>
    is.filter(name => !was.includes(name)).map(name => `${kind}:${name}`);

  return [
    ...added(
      'plugin',
      before.plugins.map(plugin => plugin.id),
      after.plugins.map(plugin => plugin.id).filter(id => id !== pluginId)
    ),
    ...added('marketplace', before.marketplaces, after.marketplaces),
    ...added('standalone-skill', before.skills, after.skills),
    ...added('hook', before.hooks, after.hooks),
    ...added('mcp-server', before.mcpServers, after.mcpServers),
    ...added('shell-profile', before.shellProfiles, after.shellProfiles),
  ];
};

/**
 * Whether the published setup left the plugin in the state the condition stands for: installed
 * and enabled after the default install, absent after the documented opt-out. Returns the setup
 * step that failed, or null when the home is as published (or the host could not say).
 */
export const pluginSetupFault = (
  condition: HostCondition,
  pluginId: string | null,
  after: HostInventory
): { readonly step: PublishedSetupStep; readonly detail: string } | null => {
  if (pluginId === null || !after.listed) return null;

  const plugin = after.plugins.find(candidate => candidate.id === pluginId);

  if (condition === 'plugin' && (plugin === undefined || !plugin.enabled)) {
    return {
      step: 'plugin-setup',
      detail: `the installer exited 0 and the host lists ${pluginId} as ${
        plugin === undefined ? 'not installed' : 'installed but disabled'
      }`,
    };
  }

  if (condition === 'no-plugin' && plugin !== undefined) {
    return {
      step: 'plugin-opt-out',
      detail: `${firstTaskConfig.cli.pluginOptOutEnv}=0 was set for the installer and the host still lists ${pluginId}`,
    };
  }

  return null;
};

/** The inventory as report artifacts: names and versions only. */
export const inventoryArtifacts = (
  inventory: HostInventory,
  pluginId: string | null
): Record<string, string> => {
  const plugin = inventory.plugins.find(candidate => candidate.id === pluginId) ?? null;

  return {
    pluginId: pluginId ?? 'none',
    pluginInstalled: String(plugin !== null),
    pluginVersion: plugin?.version ?? 'none',
    pluginRevision: plugin?.revision ?? 'none',
    pluginEnabled: String(plugin?.enabled ?? false),
    plugins: JSON.stringify(
      inventory.plugins.map(fact => `${fact.id}#${fact.version ?? 'unknown'}`)
    ),
    standaloneSkills: JSON.stringify(inventory.skills),
    hooks: JSON.stringify(inventory.hooks),
    mcpServers: JSON.stringify(inventory.mcpServers),
  };
};
