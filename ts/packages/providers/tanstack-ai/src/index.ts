/**
 * TanStack AI Provider
 *
 * Wraps Composio tools as TanStack AI server tools for `chat()`.
 *
 * Reference: https://tanstack.com/ai
 *
 * @packageDocumentation
 * @module providers/tanstack-ai
 */
export {
  TanStackAIProvider,
  type ComposioToolInputSchema,
  type TanStackAIProviderOptions,
  type TanStackAITool,
  type TanStackAIToolCollection,
} from './provider';
export { inMemoryStore, type ApprovalStore, type ApprovalSettings } from './approval';
export type { ToolApprovalPolicy, ToolCallTarget } from '@composio/core';
