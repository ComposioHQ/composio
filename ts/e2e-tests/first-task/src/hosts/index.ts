/**
 * The host surface: Claude Code, Codex, Pi and Antigravity run as real agents in clean homes
 * with the published Composio CLI setup.
 */
export { ADAPTERS, type HostAdapter, missingFlags } from './adapters';
export {
  cellNameOf,
  HostBlock,
  type HostBlockReason,
  hostBlockOf,
  type PublishedSetupStep,
  publishedSetupFailed,
  publishedSetupFailureOf,
} from './blocked';
export {
  actionableBadArgument,
  actionableUnknownTool,
  CLI_OPERATION_IDS,
  type CliAttempt,
  type CliDirectReport,
  type CliOperationId,
  cliOperationGroup,
  type OperationOutcome,
  type OperationResult,
  runCliDirect,
} from './cli-direct';
export {
  CONDITION_ARTIFACTS,
  type ConditionState,
  conditionStateOf,
  type PluginLoaded,
  pluginLoadedOf,
} from './condition';
export {
  allowedVariables,
  type ComposioTarget,
  hostEnvironment,
  type HostLayout,
  type NamedSecret,
  scrubber,
} from './environment';
export {
  type CliInstall,
  createLayout,
  hostsCacheRoot,
  installCli,
  linkHostBinary,
  publishedInstallCommand,
  releaseFacts,
} from './home';
export {
  conditionDifferences,
  type HostInventory,
  pluginSetupFault,
  takeInventory,
} from './inventory';
export {
  type HostPreflight,
  type ModelPreflight,
  preflightAll,
  preflightHost,
  type PreflightOptions,
} from './preflight';
export {
  cellLogsDirectory,
  defaultHostRunOptions,
  HostRunnerLive,
  hostRunnerLayer,
  type HostRunOptions,
  runHostCell,
} from './runner';
export {
  type ComposioInvocation,
  composioCommandsIn,
  composioInvocations,
  composioSegmentsIn,
  lastCliExitStatus,
  type ParsedTurn,
} from './trace';
