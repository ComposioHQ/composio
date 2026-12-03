import { defineSchema, defineTable } from 'convex/server';
import { v } from 'convex/values';

/**
 * Composio component tables.
 *
 * No table stores the Composio API key or Tool Router MCP headers: the app
 * passes the key to each action call, and session rows keep only the session
 * id.
 */
export default defineSchema({
  /** One Tool Router session per user and session config. */
  sessions: defineTable({
    userId: v.string(),
    /** Deterministic hash of the session config, see `sessionConfigKey`. */
    configKey: v.string(),
    sessionId: v.string(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_user_config', ['userId', 'configKey'])
    .index('by_session_id', ['sessionId']),

  /** Local mirror of the Composio connected accounts this app has seen. */
  connectedAccounts: defineTable({
    userId: v.string(),
    connectedAccountId: v.string(),
    toolkitSlug: v.string(),
    authConfigId: v.optional(v.string()),
    status: v.string(),
    redirectUrl: v.optional(v.string()),
    /** Latest Composio webhook event timestamp applied to this row, separate from local writes. */
    lastWebhookEventAt: v.optional(v.number()),
    /**
     * When the stored status was last known true: the start of the API fetch
     * that produced it, or the write time of a webhook or disconnect. Local
     * expiry leaves it unchanged, so a later API snapshot still wins.
     */
    stateAsOf: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_user', ['userId'])
    .index('by_user_toolkit', ['userId', 'toolkitSlug'])
    .index('by_connected_account_id', ['connectedAccountId'])
    .index('by_status_created_at', ['status', 'createdAt']),

  /**
   * Connected accounts Composio no longer has (disconnected here, or missing
   * from a full sync), kept for a day so an API snapshot that started earlier
   * cannot recreate them and a delayed webhook cannot change them.
   */
  removedConnectedAccounts: defineTable({
    connectedAccountId: v.string(),
    userId: v.string(),
    removedAt: v.number(),
  })
    .index('by_connected_account_id', ['connectedAccountId'])
    .index('by_removed_at', ['removedAt']),

  /** Verified inbound V3 webhook events, deduplicated by `webhook-id`. */
  triggerEvents: defineTable({
    webhookId: v.string(),
    eventType: v.string(),
    triggerSlug: v.optional(v.string()),
    toolkitSlug: v.optional(v.string()),
    triggerId: v.optional(v.string()),
    userId: v.optional(v.string()),
    connectedAccountId: v.optional(v.string()),
    payloadJson: v.string(),
    truncated: v.boolean(),
    receivedAt: v.number(),
    /** Timestamp when an HTTP action last claimed delivery for handler execution. */
    claimedAt: v.optional(v.number()),
    /** Timestamp when handlers finished; undefined means delivery is in flight or crashed. */
    completedAt: v.optional(v.number()),
  })
    .index('by_webhook_id', ['webhookId'])
    .index('by_user_received_at', ['userId', 'receivedAt'])
    .index('by_received_at', ['receivedAt']),
});
