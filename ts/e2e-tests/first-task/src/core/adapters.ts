/** The controlled runner's model and tool boundaries. */
import { Data, type Effect } from 'effect';
import type { ModelTurn, ToolDefinition, ToolResult, JsonObject } from './trace';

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

/** The SDK entry point failed outside a tool's own result (spawn, protocol, HTTP). */
export class SdkDriverError extends Data.TaggedError('first-task/SdkDriverError')<{
  readonly entryPoint: string;
  readonly operation: string;
  readonly message: string;
  readonly cause?: unknown;
}> {}

/** The result of executing one session tool, exactly as the SDK returned it. */
export interface SdkToolOutcome {
  /** The SDK's response serialized as JSON: what a developer's tool loop hands the model. */
  readonly content: string;
  /** False when the SDK reported an error or a failed result. */
  readonly successful: boolean;
}

/** The tool surface a controlled eval can reach. An SDK session implements this directly. */
export interface JourneySession {
  readonly tools: Effect.Effect<ReadonlyArray<ToolDefinition>, SdkDriverError>;
  readonly execute: (
    name: string,
    args: JsonObject
  ) => Effect.Effect<SdkToolOutcome, SdkDriverError>;
}
