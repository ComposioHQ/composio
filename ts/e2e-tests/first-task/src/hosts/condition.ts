/**
 * Whether a host run really was the condition its row is filed under. A `plugin` row whose
 * session did not load the plugin, or a `no-plugin` row whose session did, would compare a
 * condition with itself; so would a session that does not say either way.
 */
import { Option, Schema } from 'effect';
import type { HostCondition } from '../config';

/** The artifact keys a host run writes about its condition. The report reads the same keys. */
export const CONDITION_ARTIFACTS = {
  pluginId: 'pluginId',
  /** `true`, `false`, `unknown`, or `not-applicable` for a host with no Composio plugin. */
  pluginLoaded: 'pluginLoadedInSession',
  /** Where the loaded state was read from. */
  pluginLoadedSource: 'pluginLoadedSource',
  /** The unattended mode the runner asked for. */
  permissionMode: 'permissionMode',
  /** The mode the session itself reported, for hosts that report one. */
  sessionPermissionMode: 'sessionPermissionMode',
  /** A JSON list of everything setup added besides the plugin entry. */
  conditionDifferences: 'conditionDifferences',
} as const;

export type PluginLoaded = 'true' | 'false' | 'unknown' | 'not-applicable';

export const pluginLoadedOf = (pluginId: string | null, loaded: boolean | null): PluginLoaded => {
  if (pluginId === null) return 'not-applicable';

  return loaded === null ? 'unknown' : `${loaded}`;
};

/** Why a session's reported plugin state does not establish the condition its row is filed under. */
const conditionMismatch = (
  condition: HostCondition,
  pluginLoaded: PluginLoaded,
  plugin: string
): string => {
  if (pluginLoaded === 'unknown') {
    return `the ${condition} condition could not be confirmed: the session did not report whether ${plugin} was loaded`;
  }

  if (pluginLoaded === 'not-applicable') {
    return `the ${condition} condition needs a plugin and this host has none configured`;
  }

  return `the variant is filed under ${condition} and the session reported ${plugin} as ${
    pluginLoaded === 'true' ? 'loaded' : 'not loaded'
  }`;
};

const Differences = Schema.fromJsonString(Schema.Array(Schema.String));

export interface ConditionState {
  readonly condition: HostCondition;
  readonly pluginId: string | null;
  readonly pluginLoaded: PluginLoaded;
  readonly pluginLoadedSource: string;
  readonly permissionMode: string;
  readonly sessionPermissionMode: string | null;
  readonly conditionDifferences: ReadonlyArray<string>;
  /** True when what the session reported is what the condition stands for. */
  readonly established: boolean;
  /** One sentence on why the condition is not established; empty when it is. */
  readonly detail: string;
  /** What the session and the home reported, by name only. */
  readonly evidence: string;
}

const EXPECTED: Readonly<Record<HostCondition, PluginLoaded>> = {
  plugin: 'true',
  'no-plugin': 'false',
  skills: 'not-applicable',
  'no-skills': 'not-applicable',
};

const isPluginLoaded = (value: string | undefined): value is PluginLoaded =>
  value === 'true' || value === 'false' || value === 'unknown' || value === 'not-applicable';

/** Reads the condition a run established from its artifacts. Missing facts read as unknown. */
export const conditionStateOf = (
  condition: HostCondition,
  artifacts: Readonly<Record<string, string>>
): ConditionState => {
  const read = (key: keyof typeof CONDITION_ARTIFACTS): string | undefined =>
    artifacts[CONDITION_ARTIFACTS[key]];

  const reported = read('pluginLoaded');
  const pluginLoaded: PluginLoaded = isPluginLoaded(reported) ? reported : 'unknown';
  const pluginId =
    read('pluginId') === undefined || read('pluginId') === 'none'
      ? null
      : (read('pluginId') ?? null);
  const source = read('pluginLoadedSource') ?? 'not reported by host';
  const established = pluginLoaded === EXPECTED[condition];
  const plugin = pluginId ?? 'the Composio plugin';
  const detail = established ? '' : conditionMismatch(condition, pluginLoaded, plugin);
  const evidence = [
    `${CONDITION_ARTIFACTS.pluginLoaded}=${pluginLoaded} (${source})`,
    ...[
      'sessionPlugins',
      'promptInputPluginSkills',
      'pluginInstalled',
      'pluginEnabled',
      'pluginVersion',
    ].flatMap(key => (artifacts[key] === undefined ? [] : [`${key}=${artifacts[key]}`])),
  ].join('; ');

  return {
    condition,
    pluginId,
    pluginLoaded,
    pluginLoadedSource: source,
    permissionMode: read('permissionMode') ?? 'unknown',
    sessionPermissionMode: read('sessionPermissionMode') ?? null,
    conditionDifferences: Option.getOrElse(
      Schema.decodeUnknownOption(Differences)(read('conditionDifferences') ?? '[]'),
      (): ReadonlyArray<string> => []
    ),
    established,
    detail,
    evidence,
  };
};
