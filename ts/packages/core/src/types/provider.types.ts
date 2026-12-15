import { ExecuteToolModifiers } from './modifiers.types';
import {
  CustomAuthParams,
  Tool,
  ToolExecuteParams,
  ToolExecuteResponse,
  ToolListParams,
} from './tool.types';
import { CustomConnectionData } from './connectedAccountAuthStates.types';
import type { ToolRouterInputResponse, ToolRouterSessionExecuteResponse } from './toolRouter.types';
import type { ToolRouterInputRequest } from '../errors/ToolRouterErrors';

/**
 * Base provider implementation, which needs to be implemented by the extended class.
 * This class is used to create a base provider by implementing this class.
 * This class also extends InstrumentedInstance, so that the telemetry can be instrumented for the provider.
 */
export interface Provider<TTool, TToolCollection> {
  wrapTool: (tool: Tool) => TTool;
  getTools: (params?: ToolListParams) => Promise<TToolCollection>;
}

export type ExecuteToolFnOptions = {
  connectedAccountId?: string;
  customAuthParams?: CustomAuthParams;
  customConnectionData?: CustomConnectionData;
};

/**
 * Minimal public contract required to execute model tool calls through a Tool Router session.
 * {@link ToolRouterSession} satisfies this interface.
 */
export interface ToolCallSession {
  execute(
    toolSlug: string,
    arguments_?: Record<string, unknown>
  ): Promise<ToolRouterSessionExecuteResponse>;
}

/** Direct user execution or execution bound to a Tool Router session. */
export type ToolCallExecutionTarget = string | ToolCallSession;

/**
 * This type is used to infer the wrapped tool type from the provider.
 * It checks if the provider has a method `_wrapTool` and infers the return type.
 */
export type ExecuteToolFn = (
  toolSlug: string,
  input: Record<string, unknown>,
  options?: ExecuteToolCallOptions
) => Promise<ToolExecuteResponse>;

/**
 * Options a provider can pass when it executes a model's tool call.
 * @experimental
 */
export interface ExecuteToolCallOptions {
  /**
   * Called when a session asks for the user's input (an approval, for example)
   * before the call can run. Return answers keyed by request ID to send them
   * with the same call, or `undefined` to let the
   * `ComposioToolInputRequiredError` reach the caller. The session's
   * continuation state stays inside the SDK. Answers are sent once: if the
   * session asks again after answering, that request is thrown.
   *
   * Only session tools can ask for input; tools executed directly ignore it.
   */
  onInputRequired?: (
    requests: Record<string, ToolRouterInputRequest>
  ) =>
    | Record<string, ToolRouterInputResponse>
    | undefined
    | Promise<Record<string, ToolRouterInputResponse> | undefined>;
}

export type GlobalExecuteToolFn = (
  slug: string,
  body: ToolExecuteParams,
  modifiers?: ExecuteToolModifiers
) => Promise<ToolExecuteResponse>;
