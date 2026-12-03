/**
 * The service boundaries of the suite. Live, record and replay runs differ only in which
 * layers stand behind these three services; the agent loop and the graders never know.
 */
import { Context, Data, type Effect, type Scope } from 'effect';
import type { HostCondition, HostConfig, ModelConfig, SdkEntryPointConfig } from './config';
import type { JsonObject, ModelTurn, ToolDefinition, ToolResult, Trace } from './domain';

/** A model request that could not produce a turn. `kind` separates infrastructure from the model. */
export class ModelError extends Data.TaggedError('first-task/ModelError')<{
  readonly kind:
    | 'missing-credential'
    | 'model-not-found'
    | 'timeout'
    | 'rate-limited'
    | 'provider-error'
    | 'no-fixture-match'
    | 'malformed-response';
  readonly model: string;
  readonly status: number | null;
  readonly message: string;
  readonly cause?: unknown;
}> {}

/**
 * One conversation with one model. The adapter owns the provider-native transcript, so
 * provider state that must be echoed back (thinking blocks, reasoning items, thought
 * signatures) never passes through a lossy neutral form.
 */
export interface ModelConversation {
  readonly user: (text: string) => Effect.Effect<ModelTurn, ModelError>;
  readonly toolResults: (
    results: ReadonlyArray<ToolResult>
  ) => Effect.Effect<ModelTurn, ModelError>;
}

export interface ModelClientShape {
  readonly open: (params: {
    readonly model: ModelConfig;
    readonly system: string | null;
    readonly tools: ReadonlyArray<ToolDefinition>;
    readonly maxOutputTokens: number;
    /** Forces every response of the conversation to call this one tool. Omitted, the model chooses. */
    readonly toolChoice?: { readonly tool: string };
  }) => Effect.Effect<ModelConversation, ModelError>;
}

export class ModelClient extends Context.Service<ModelClient, ModelClientShape>()(
  'first-task/ModelClient'
) {}

/** The SDK entry point failed outside a tool's own result (spawn, protocol, HTTP). */
export class SdkDriverError extends Data.TaggedError('first-task/SdkDriverError')<{
  readonly entryPoint: string;
  readonly operation: string;
  readonly message: string;
  readonly cause?: unknown;
}> {}

/** What an SDK entry point reports about itself and the session it created. */
export interface SdkSessionInfo {
  readonly sessionId: string;
  readonly userId: string;
  readonly sdkName: string;
  readonly sdkVersion: string;
  readonly artifact: 'published' | 'checkout';
  /** The backend origin the SDK client is actually configured with. */
  readonly effectiveBaseUrl: string;
}

/** The result of executing one session tool, exactly as the SDK returned it. */
export interface SdkToolOutcome {
  /** The SDK's response serialized as JSON: what a developer's tool loop hands the model. */
  readonly content: string;
  /** False when the SDK reported an error or a failed result. */
  readonly successful: boolean;
}

/**
 * One tool-router session opened through one SDK entry point. Every entry point speaks
 * this same interface, so a model's behavior can be compared across the three.
 */
export interface SdkSession {
  readonly info: SdkSessionInfo;
  /** The session's tools as raw JSON Schema definitions, with no provider wrapping. */
  readonly tools: Effect.Effect<ReadonlyArray<ToolDefinition>, SdkDriverError>;
  /** Executes a session tool (a meta tool such as COMPOSIO_SEARCH_TOOLS) by name. */
  readonly execute: (
    name: string,
    args: JsonObject
  ) => Effect.Effect<SdkToolOutcome, SdkDriverError>;
}

export interface SdkSessionOptions {
  readonly userId: string;
  /** Restrict the session to these toolkits. `null` leaves the catalog open. */
  readonly toolkits: ReadonlyArray<string> | null;
  /** `false` sends the documented update that turns COMPOSIO_SEARCH_TOOLS off. */
  readonly search: boolean;
}

export interface SdkDriverShape {
  /** Starts the entry point's own process and opens a session. Closed with the scope. */
  readonly open: (
    entryPoint: SdkEntryPointConfig,
    options: SdkSessionOptions
  ) => Effect.Effect<SdkSession, SdkDriverError, Scope.Scope>;
}

export class SdkDriver extends Context.Service<SdkDriver, SdkDriverShape>()(
  'first-task/SdkDriver'
) {}

/** A host cell could not be driven. A wrong answer is not an error: it is a graded trace. */
export class HostError extends Data.TaggedError('first-task/HostError')<{
  readonly host: string;
  readonly kind:
    | 'not-installed'
    | 'version-mismatch'
    | 'missing-credential'
    | 'cannot-run-unattended'
    | 'setup-failed'
    | 'timeout'
    | 'malformed-output';
  readonly message: string;
  readonly cause?: unknown;
}> {}

/** What one real-host run produced, before grading. */
export interface HostRun {
  /** Shell commands appear as `tool` events named `shell`, with their exit status. */
  readonly trace: Trace;
  /**
   * Everything the condition consisted of, by name or version only: host, CLI binary and
   * checksum, plugin revision and whether the session loaded it, standalone skills, hooks,
   * MCP servers, permission mode, credential names.
   */
  readonly artifacts: Readonly<Record<string, string>>;
  /** Exit status of the last `composio` invocation the host made, or null if it made none. */
  readonly cliExitStatus: number | null;
  readonly observedModelId: string | null;
  readonly costReported: number | null;
  /**
   * Wall-clock bounds of each user turn, in epoch milliseconds, as the runner measured them
   * around the host process. Hosts report no comparable per-call durations of their own.
   */
  readonly turnTimings?: ReadonlyArray<{
    readonly turn: number;
    readonly startedAtMs: number;
    readonly endedAtMs: number;
  }>;
}

export interface HostCell {
  readonly host: HostConfig;
  readonly model: ModelConfig;
  readonly condition: HostCondition;
  readonly userTurns: ReadonlyArray<string>;
}

export interface HostRunnerShape {
  /**
   * Installs the host's clean home, follows the published Composio setup for the condition,
   * proves the plugin loaded (or is absent), runs every user turn in one session, and
   * returns the normalized trace.
   */
  readonly run: (cell: HostCell) => Effect.Effect<HostRun, HostError, Scope.Scope>;
}

export class HostRunner extends Context.Service<HostRunner, HostRunnerShape>()(
  'first-task/HostRunner'
) {}

/** Where the Composio backend and the model providers are reached for this run. */
export interface EndpointsShape {
  readonly mode: 'live' | 'record' | 'replay';
  /** Origin SDK entry points and the CLI are pointed at: staging, or a local recorder. */
  readonly composioBaseUrl: string;
  /** The Composio web app the CLI sends a person to for login; hosts receive it unchanged in every mode. */
  readonly composioWebUrl: string;
  /** Base URL per provider: the provider itself, or the local AIMock. */
  readonly providerBaseUrl: (provider: ModelConfig['provider']) => string;
  /**
   * The credential to send for a provider. In record mode this is an AIMock placeholder
   * and the real key stays in the recorder; in replay there is none.
   */
  readonly providerCredential: (
    provider: ModelConfig['provider']
  ) => Effect.Effect<string, ModelError>;
  /** The Composio project key to hand an SDK entry point (a placeholder in replay). */
  readonly composioProjectKey: Effect.Effect<string, SdkDriverError>;
  /** The Composio user key the CLI needs (a placeholder in replay). Fails when it is not configured. */
  readonly composioUserKey: Effect.Effect<string, HostError>;
}

export class Endpoints extends Context.Service<Endpoints, EndpointsShape>()(
  'first-task/Endpoints'
) {}
