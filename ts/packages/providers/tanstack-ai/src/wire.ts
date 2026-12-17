import * as z from 'zod/mini';

/**
 * Shapes shared by the server tools and the browser helper. This module must
 * not import `@composio/core`, so the browser bundle stays small.
 */

/** The interrupt reason a Composio approval pause carries. */
export const COMPOSIO_APPROVAL_REASON = 'composio_approval';

/** Key under which a pause's form request carries Composio's approval data. */
export const COMPOSIO_APPROVAL_META_KEY = 'composio/approval';

/** TanStack AI stores a paused tool's request in interrupt metadata under this key. */
export const TANSTACK_INTERRUPT_PAYLOAD_KEY = 'tanstack:interruptPayload';

/** One action the paused call would take. */
export interface ComposioApprovalCall {
  /** Tool slug, for example `GMAIL_SEND_EMAIL`. */
  slug: string;
  /** Arguments the tool would run with, when they can be read. */
  arguments?: Record<string, unknown>;
  /** Why the action could not be read, for a malformed batch entry. */
  problem?: string;
}

/** Approval data in the pause's MCP form request. */
export interface ComposioApprovalDetails {
  /** Signed ticket the answer must return unchanged. */
  ticket: string;
  /** Name of the tool the model called. */
  toolName: string;
  /** Actions the call would take, including the tools nested in a batch. */
  calls: ComposioApprovalCall[];
  /** Why the call is asking again, when it is. */
  notice?: string;
}

/** The MCP form request a paused call raises. */
export interface ComposioApprovalRequest {
  mode: 'form';
  message: string;
  requestedSchema: {
    type: 'object';
    properties: {
      decision: {
        type: 'string';
        title: string;
        oneOf: Array<{ const: 'approve' | 'deny'; title: string }>;
      };
      reason: { type: 'string'; title: string; description: string };
    };
    required: ['decision'];
  };
  _meta: { [COMPOSIO_APPROVAL_META_KEY]: ComposioApprovalDetails };
}

/**
 * The answer to a pause. It matches the form's fields and carries the
 * pause's ticket back unchanged. Cancelling the interrupt also denies.
 */
export interface ComposioApprovalAnswer {
  decision: 'approve' | 'deny';
  reason?: string;
  ticket: string;
}

/** A pause's approval data, as the browser reads it back from the interrupt. */
export const ApprovalDetailsSchema = z.object({
  ticket: z.string(),
  toolName: z.string(),
  calls: z.array(
    z.object({
      slug: z.string(),
      arguments: z.optional(z.record(z.string(), z.unknown())),
      problem: z.optional(z.string()),
    })
  ),
  notice: z.optional(z.string()),
});

/** TanStack's `ctx.inputResponse` for a resumed pause. */
export const InputResponseSchema = z.union([
  z.object({ status: z.literal('cancelled') }),
  z.object({
    status: z.literal('resolved'),
    payload: z.object({
      decision: z.enum(['approve', 'deny']),
      reason: z.catch(z.optional(z.string()), undefined),
      ticket: z.optional(z.unknown()),
    }),
  }),
]);
