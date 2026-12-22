import { z } from 'zod/v3';
import { AuthSchemeTypes } from './authConfigs.types';
import { ConnectionStatuses } from './connectedAccountAuthStates.types';

// =============================================================================
// WEBHOOK EVENT TYPES
// =============================================================================

export const WebhookEventTypes = {
  CONNECTION_EXPIRED: 'composio.connected_account.expired',
  CONNECTION_ACTIVATED: 'composio.connected_account.activated',
  TRIGGER_MESSAGE: 'composio.trigger.message',
  TRIGGER_DISABLED: 'composio.trigger.disabled',
} as const;

export type WebhookEventType = (typeof WebhookEventTypes)[keyof typeof WebhookEventTypes];

// =============================================================================
// CONNECTED ACCOUNT DATA SCHEMA (matches GET /api/v3/connected_accounts/{id})
// =============================================================================

/**
 * Auth config schema for webhook payloads (raw API format, snake_case).
 *
 * This intentionally does NOT reuse ConnectedAccountAuthConfigSchema from
 * connectedAccounts.types.ts because:
 * - Webhook payloads arrive in raw snake_case (is_composio_managed, is_disabled)
 *   while the SDK schema uses camelCase (isComposioManaged, isDisabled)
 * - Webhook payloads include additional fields (auth_scheme, deprecated)
 *   not present in the SDK schema
 *
 * Uses .passthrough() to accept unknown fields the API may add in the future.
 *
 * @see ConnectedAccountAuthConfigSchema in connectedAccounts.types.ts for the camelCase SDK version
 */
export const WebhookConnectedAccountAuthConfigSchema = z
  .object({
    /** The nano ID of the auth config */
    id: z.string(),
    /** @deprecated - use state.authScheme instead */
    auth_scheme: z.nativeEnum(AuthSchemeTypes),
    /** Whether this auth config is managed by Composio */
    is_composio_managed: z.boolean(),
    /** Whether the auth config is disabled */
    is_disabled: z.boolean(),
    /** @deprecated */
    deprecated: z
      .object({
        uuid: z.string(),
      })
      .optional(),
  })
  .passthrough();

export type WebhookConnectedAccountAuthConfig = z.infer<
  typeof WebhookConnectedAccountAuthConfigSchema
>;

/**
 * Simplified connection state schema for webhook payloads (raw API format).
 *
 * This intentionally does NOT reuse ConnectionDataSchema from
 * connectedAccountAuthStates.types.ts because:
 * - ConnectionDataSchema is a discriminated union requiring typed `val`
 *   per auth scheme (e.g., Oauth2ConnectionDataSchema)
 * - Webhook payloads need loose validation (z.record(z.unknown()))
 *   since the connection state varies and isn't the focus of event handling
 *
 * Uses .passthrough() to accept unknown fields the API may add in the future.
 *
 * @see ConnectionDataSchema in connectedAccountAuthStates.types.ts for the full typed version
 */
export const WebhookConnectionStateSchema = z
  .object({
    /** The auth scheme type (e.g., 'OAUTH2', 'API_KEY') */
    authScheme: z.nativeEnum(AuthSchemeTypes),
    /** Connection state values - varies by auth scheme */
    val: z.record(z.unknown()),
  })
  .passthrough();

export type WebhookConnectionState = z.infer<typeof WebhookConnectionStateSchema>;

/**
 * Connected account data schema for webhook payloads (raw API format, snake_case).
 *
 * This is the snake_case equivalent of ConnectedAccountRetrieveResponseSchema
 * from connectedAccounts.types.ts. It intentionally does NOT reuse that schema because:
 * - Webhook payloads arrive in raw snake_case (auth_config, user_id, created_at, etc.)
 *   while the SDK schema uses camelCase (authConfig, createdAt, etc.)
 * - The SDK applies a transformation layer (utils/transformers/connectedAccounts.ts)
 *   before validation; webhooks are validated directly by the user
 * - Webhook payloads include user_id, which the SDK schema omits
 *
 * Uses .passthrough() to accept unknown fields the API may add in the future.
 *
 * @see ConnectedAccountRetrieveResponseSchema in connectedAccounts.types.ts for the camelCase SDK version
 * @see utils/transformers/connectedAccounts.ts for the snake-to-camel transformation
 */
export const SingleConnectedAccountDetailedResponseSchema = z
  .object({
    /** Toolkit information */
    toolkit: z
      .object({
        slug: z.string().describe('The slug of the toolkit'),
      })
      .passthrough(),
    /** Auth config details */
    auth_config: WebhookConnectedAccountAuthConfigSchema,
    /** The nano ID of the connected account */
    id: z.string(),
    /**
     * @deprecated - user ID of the connection owner. The platform's webhook contract marks it
     * optional and plans to stop sending it, so read it only when present.
     */
    user_id: z.string().optional(),
    /** Connection status */
    status: z.nativeEnum(ConnectionStatuses),
    /** ISO-8601 timestamp of creation */
    created_at: z.string(),
    /** ISO-8601 timestamp of last update */
    updated_at: z.string(),
    /** Connection state data (auth scheme + state values) */
    state: WebhookConnectionStateSchema,
    /** @deprecated - use state instead */
    data: z.record(z.unknown()),
    /** @deprecated - use state instead */
    params: z.record(z.unknown()),
    /** Reason for the current status (e.g., expiration reason) */
    status_reason: z.string().nullable(),
    /** Whether the connection is disabled */
    is_disabled: z.boolean(),
    /** Endpoint for making test requests */
    test_request_endpoint: z.string().optional(),
    /** @deprecated */
    deprecated: z
      .object({
        labels: z.array(z.string()),
        uuid: z.string(),
      })
      .optional(),
  })
  .passthrough();

export type SingleConnectedAccountDetailedResponse = z.infer<
  typeof SingleConnectedAccountDetailedResponseSchema
>;

// =============================================================================
// CONNECTION EXPIRED WEBHOOK EVENT SCHEMA
// =============================================================================

/**
 * Webhook metadata for connection events.
 * Note: This differs from the trigger webhook metadata in WebhookTriggerPayloadV3Schema.
 *
 * Uses .passthrough() to accept unknown fields the API may add in the future.
 */
export const WebhookConnectionMetadataSchema = z
  .object({
    /** Project nano ID */
    project_id: z.string(),
    /** Organization UUID */
    org_id: z.string(),
  })
  .passthrough();

export type WebhookConnectionMetadata = z.infer<typeof WebhookConnectionMetadataSchema>;

/**
 * Connection expired webhook event payload.
 * Emitted when a connected account expires due to authentication refresh failure.
 *
 * Uses .passthrough() to accept unknown fields the API may add in the future.
 *
 * @example
 * ```typescript
 * import { ConnectionExpiredEventSchema } from '@composio/core';
 *
 * // In your webhook handler
 * const result = ConnectionExpiredEventSchema.safeParse(webhookPayload);
 * if (result.success) {
 *   const { data, metadata } = result.data;
 *   console.log(`Connection ${data.id} expired`);
 *   console.log(`Toolkit: ${data.toolkit.slug}`);
 *   console.log(`Project: ${metadata.project_id}`);
 * }
 * ```
 */
export const ConnectionExpiredEventSchema = z
  .object({
    /** Unique message ID (e.g., "msg_847cdfcd-d219-4f18-a6dd-91acd42ca94a") */
    id: z.string(),
    /** ISO-8601 timestamp of when the event was emitted */
    timestamp: z.string(),
    /** Event type identifier */
    type: z.literal(WebhookEventTypes.CONNECTION_EXPIRED),
    /** Connected account data (same as GET /api/v3/connected_accounts/{id}) */
    data: SingleConnectedAccountDetailedResponseSchema,
    /** Event metadata */
    metadata: WebhookConnectionMetadataSchema,
  })
  .passthrough();

export type ConnectionExpiredEvent = z.infer<typeof ConnectionExpiredEventSchema>;

// =============================================================================
// CONNECTION ACTIVATED AND TRIGGER DISABLED WEBHOOK EVENT SCHEMAS
// =============================================================================

/**
 * Webhook metadata for events scoped to a project only, without the organization ID.
 *
 * Uses .passthrough() to accept unknown fields the API may add in the future.
 */
export const WebhookProjectMetadataSchema = z
  .object({
    /** Project nano ID */
    project_id: z.string(),
  })
  .passthrough();

export type WebhookProjectMetadata = z.infer<typeof WebhookProjectMetadataSchema>;

/**
 * Connection activated webhook event payload.
 * Emitted when a connected account becomes active.
 *
 * Uses .passthrough() to accept unknown fields the API may add in the future.
 *
 * @example
 * ```typescript
 * import { ConnectionActivatedEventSchema } from '@composio/core';
 *
 * // In your webhook handler
 * const result = ConnectionActivatedEventSchema.safeParse(webhookPayload);
 * if (result.success) {
 *   const { data, metadata } = result.data;
 *   console.log(`Connection ${data.id} is active`);
 *   console.log(`Toolkit: ${data.toolkit.slug}`);
 *   console.log(`Project: ${metadata.project_id}`);
 * }
 * ```
 */
export const ConnectionActivatedEventSchema = z
  .object({
    /** Unique message ID (e.g., "msg_8b7a6d5e-4f3a-4b2c-9d1e-0f8a7b6c5d4e") */
    id: z.string(),
    /** ISO-8601 timestamp of when the event was emitted */
    timestamp: z.string(),
    /** Event type identifier */
    type: z.literal(WebhookEventTypes.CONNECTION_ACTIVATED),
    /** Connected account data (same as GET /api/v3/connected_accounts/{id}) */
    data: SingleConnectedAccountDetailedResponseSchema,
    /** Event metadata */
    metadata: WebhookProjectMetadataSchema,
  })
  .passthrough();

export type ConnectionActivatedEvent = z.infer<typeof ConnectionActivatedEventSchema>;

/**
 * Data of a trigger disabled webhook event: the trigger instance Composio disabled.
 *
 * Uses .passthrough() to accept unknown fields the API may add in the future.
 */
export const TriggerDisabledDataSchema = z
  .object({
    /** ID of the trigger instance that was disabled */
    id: z.string(),
    /** ID of the connected account the trigger belonged to */
    connected_account_id: z.string(),
    /** The trigger that was disabled (e.g., "GITHUB_COMMIT_EVENT") */
    trigger_name: z.string(),
    /** ID of the user for this connection, or null if not set */
    user_id: z.string().nullable(),
    /** Trigger configuration */
    trigger_config: z.record(z.unknown()),
    /** ISO-8601 timestamp of when the trigger was disabled */
    disabled_at: z.string(),
    /** Human-readable reason the trigger was disabled */
    disabled_reason: z.string(),
  })
  .passthrough();

export type TriggerDisabledData = z.infer<typeof TriggerDisabledDataSchema>;

/**
 * Trigger disabled webhook event payload.
 * Emitted when Composio disables a trigger on its own, for example because the
 * connected account's authentication expired. Not emitted when you disable the
 * trigger or its connected account yourself.
 *
 * Uses .passthrough() to accept unknown fields the API may add in the future.
 *
 * @example
 * ```typescript
 * import { TriggerDisabledEventSchema } from '@composio/core';
 *
 * // In your webhook handler
 * const result = TriggerDisabledEventSchema.safeParse(webhookPayload);
 * if (result.success) {
 *   const { data } = result.data;
 *   console.log(`Trigger ${data.id} (${data.trigger_name}) disabled: ${data.disabled_reason}`);
 * }
 * ```
 */
export const TriggerDisabledEventSchema = z
  .object({
    /** Unique message ID (e.g., "msg_7b3a1c2d-4e5f-4a6b-8c9d-0e1f2a3b4c5d") */
    id: z.string(),
    /** ISO-8601 timestamp of when the event was emitted */
    timestamp: z.string(),
    /** Event type identifier */
    type: z.literal(WebhookEventTypes.TRIGGER_DISABLED),
    /** The disabled trigger instance */
    data: TriggerDisabledDataSchema,
    /** Event metadata */
    metadata: WebhookProjectMetadataSchema,
  })
  .passthrough();

export type TriggerDisabledEvent = z.infer<typeof TriggerDisabledEventSchema>;

// =============================================================================
// UNION TYPE FOR ALL WEBHOOK EVENTS
// =============================================================================

/**
 * Union of all typed webhook event schemas.
 * Extend this as new event types are added.
 *
 * Note: This covers specific known event types with strict validation.
 * For unknown or new event types, use WebhookPayloadV3Schema from
 * triggers.types.ts which accepts any composio.* event with loose validation.
 *
 * Trigger events (composio.trigger.message) are handled through the
 * WebhookTriggerPayloadV3Schema in triggers.types.ts and the TriggerEvent type.
 */
export const WebhookEventSchema = z.discriminatedUnion('type', [
  ConnectionExpiredEventSchema,
  ConnectionActivatedEventSchema,
  TriggerDisabledEventSchema,
]);

export type WebhookEvent = z.infer<typeof WebhookEventSchema>;
