import type { BridgeConfig } from '../../agent-hook-bridge/extension';
import { readBridgeSource } from '../../agent-hook-bridge/source' with { type: 'macro' };

export type { BridgeConfig };

/** The first line of the bridge source, which marks an installed file as Composio's. */
export const MANAGED_BRIDGE_HEADER = '// Managed by Composio CLI\n';

/** The one line of the bridge source that `renderBridge` rewrites for each installation. */
export const BRIDGE_CONFIG_LINE = /^const config: BridgeConfig = .*;$/mu;

/** The bridge's source, inlined when the CLI is bundled. */
export const BRIDGE_SOURCE: string = readBridgeSource();

/** The extension file `composio setup hooks` writes for Pi or OpenCode. */
export const renderBridge = (config: BridgeConfig): string =>
  BRIDGE_SOURCE.replace(
    BRIDGE_CONFIG_LINE,
    () => `const config: BridgeConfig = ${JSON.stringify(config)};`
  );
