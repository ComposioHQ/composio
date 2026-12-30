/**
 * Browser helper for answering a Composio approval pause. It imports nothing
 * from `@composio/core`.
 */
import * as z from 'zod/mini';
import {
  ApprovalDetailsSchema,
  COMPOSIO_APPROVAL_META_KEY,
  COMPOSIO_APPROVAL_REASON,
  type ComposioApprovalAnswer,
  type ComposioApprovalCall,
  TANSTACK_INTERRUPT_PAYLOAD_KEY,
} from './wire';

const InterruptPayloadSchema = z.object({
  request: z.object({
    message: z.string(),
    _meta: z.object({ [COMPOSIO_APPROVAL_META_KEY]: ApprovalDetailsSchema }),
  }),
});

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

  const parsed = InterruptPayloadSchema.safeParse(
    interrupt.metadata?.[TANSTACK_INTERRUPT_PAYLOAD_KEY]
  );

  if (!parsed.success) return undefined;

  const { message, _meta } = parsed.data.request;
  const details = _meta[COMPOSIO_APPROVAL_META_KEY];
  const ticket = details.ticket;

  return {
    message,
    toolName: details.toolName,
    calls: details.calls,
    ...(details.notice !== undefined && { notice: details.notice }),
    approve: () => ({ decision: 'approve', ticket }),
    deny: reason => ({ decision: 'deny', ticket, ...(reason && { reason }) }),
  };
}
