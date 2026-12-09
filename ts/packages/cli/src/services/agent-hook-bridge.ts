import type { BridgeConfig } from '../../agent-hook-bridge/extension';
import { BRIDGE_SOURCE } from 'src/generated/agent-hook-bridge-source';

export type { BridgeConfig };
export { BRIDGE_SOURCE };

/** The first line of the bridge source, which marks an installed file as Composio's. */
export const MANAGED_BRIDGE_HEADER = '// Managed by Composio CLI\n';

/** The one line of the bridge source that `renderBridge` rewrites for each installation. */
export const BRIDGE_CONFIG_LINE = /^const config: BridgeConfig = .*;$/mu;

/** The extension file `composio setup hooks` writes for Pi or OpenCode. */
export const renderBridge = (config: BridgeConfig): string =>
  BRIDGE_SOURCE.replace(
    BRIDGE_CONFIG_LINE,
    () => `const config: BridgeConfig = ${JSON.stringify(config)};`
  );
