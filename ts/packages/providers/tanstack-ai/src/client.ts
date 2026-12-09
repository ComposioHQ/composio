/**
 * Browser helper for answering a Composio approval pause. It imports nothing
 * from `@composio/core`.
 */
import {
  COMPOSIO_APPROVAL_META_KEY,
  COMPOSIO_APPROVAL_REASON,
  type ComposioApprovalAnswer,
  type ComposioApprovalCall,
  TANSTACK_INTERRUPT_PAYLOAD_KEY,
  isRecord,
} from './wire';

export type { ComposioApprovalAnswer, ComposioApprovalCall } from './wire';
export { COMPOSIO_APPROVAL_REASON } from './wire';

/** A Composio approval pause, ready to show and answer. */
export interface ComposioApproval {
  /** Text to show the person. */
  message: string;
  /** Name of the tool the model called. */
  toolName: string;
  /** Actions the call would take, including the tools nested in a batch. */
  calls: ComposioApprovalCall[];
  /** Why the call is asking again, when it is. */
  notice?: string;
  /** The answer that lets this call run once. */
  approve(): ComposioApprovalAnswer;
  /** The answer that stops this call. The reason reaches the model. */
  deny(reason?: string): ComposioApprovalAnswer;
}

/** The interrupt fields this helper reads. */
export interface InterruptLike {
  reason?: string;
  metadata?: Record<string, unknown>;
}

/**
 * Reads a TanStack AI interrupt raised by a Composio approval pause. Returns
 * `undefined` for any other interrupt. Pass the answer from `approve()` or
 * `deny()` to `resolveInterrupt`.
 */
export function readComposioApproval(interrupt: InterruptLike): ComposioApproval | undefined {
  if (interrupt.reason !== COMPOSIO_APPROVAL_REASON) return undefined;
  const payload = interrupt.metadata?.[TANSTACK_INTERRUPT_PAYLOAD_KEY];
  const request = isRecord(payload) ? payload.request : undefined;
  if (!isRecord(request) || typeof request.message !== 'string' || !isRecord(request._meta)) {
    return undefined;
  }
  const details = request._meta[COMPOSIO_APPROVAL_META_KEY];
  if (
    !isRecord(details) ||
    typeof details.ticket !== 'string' ||
    typeof details.toolName !== 'string' ||
    !Array.isArray(details.calls)
  ) {
    return undefined;
  }
  const ticket = details.ticket;
  return {
    message: request.message,
    toolName: details.toolName,
    calls: details.calls as ComposioApprovalCall[],
    ...(typeof details.notice === 'string' && { notice: details.notice }),
    approve: () => ({ decision: 'approve', ticket }),
    deny: reason => ({ decision: 'deny', ticket, ...(reason && { reason }) }),
  };
}
