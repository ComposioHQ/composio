import { v } from 'convex/values';
import { mutation, query } from './_generated/server.js';
import { findByAccountId, upsertConnectionRow } from './connections.js';
import { capString, clampChars, DEFAULT_MAX_PAYLOAD_CHARS } from './shared.js';
import { triggerEvent } from './validators.js';

const DEFAULT_EVENT_LIMIT = 20;
const MAX_EVENT_LIMIT = 100;
const DEFAULT_PRUNE_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const DEFAULT_PRUNE_BATCH_SIZE = 25;
const MAX_PRUNE_BATCH_SIZE = 100;
/**
 * Maximum total payload code units read in a single query/mutation.
 * At most 3 UTF-8 bytes per code unit -> <= 12 MiB, safely under Convex's 16 MiB read cap.
 */
const MAX_READ_CHARS = 4_000_000;
/** How long an uncompleted webhook claim blocks concurrent retries before being reclaimed. */
const WEBHOOK_LEASE_MS = 60_000;

/**
 * Records a verified webhook event once per `webhookId`.
 *
 * The duplicate check and the insert run in one transaction, so concurrent
 * redeliveries record a single event. Connection lifecycle events also update
 * `connectedAccounts`: `activated` upserts an `ACTIVE` row, `expired` marks
 * the existing row `EXPIRED`. Event ordering is tracked with
 * `lastWebhookEventAt` separately from local `updatedAt`, so local sweeps like
 * `expireStaleConnections` never drop a later activation webhook.
 *
 * Unfinished deliveries whose lease expired (e.g. from an HTTP action crash or
 * timeout) are reclaimed on retry so handlers are not permanently lost.
 *
 * Call it only after checking the webhook signature; `registerRoutes` does.
 */
export const recordWebhookEvent = mutation({
  args: {
    webhookId: v.string(),
    eventType: v.string(),
    triggerSlug: v.optional(v.string()),
    toolkitSlug: v.optional(v.string()),
    triggerId: v.optional(v.string()),
    userId: v.optional(v.string()),
    connectedAccountId: v.optional(v.string()),
    authConfigId: v.optional(v.string()),
    payloadJson: v.string(),
    truncated: v.optional(v.boolean()),
    eventTimestampMs: v.optional(v.number()),
    maxPayloadChars: v.optional(v.number()),
  },
  returns: v.object({
    duplicate: v.boolean(),
    stale: v.boolean(),
    eventId: v.id('triggerEvents'),
  }),
  handler: async (ctx, args) => {
    const now = Date.now();
    const existing = await ctx.db
      .query('triggerEvents')
      .withIndex('by_webhook_id', q => q.eq('webhookId', args.webhookId))
      .first();
    if (existing) {
      const completed = existing.completedAt !== undefined;
      const inFlight =
        existing.claimedAt !== undefined && now - existing.claimedAt < WEBHOOK_LEASE_MS;
      if (completed || inFlight) {
        return { duplicate: true, stale: false, eventId: existing._id };
      }
      // Previous attempt crashed or timed out before completing; reclaim lease.
      await ctx.db.patch(existing._id, { claimedAt: now });
      return { duplicate: false, stale: false, eventId: existing._id };
    }

    const payload = capString(
      args.payloadJson,
      clampChars(args.maxPayloadChars, DEFAULT_MAX_PAYLOAD_CHARS)
    );
    const eventId = await ctx.db.insert('triggerEvents', {
      webhookId: args.webhookId,
      eventType: args.eventType,
      ...(args.triggerSlug !== undefined && { triggerSlug: args.triggerSlug }),
      ...(args.toolkitSlug !== undefined && { toolkitSlug: args.toolkitSlug }),
      ...(args.triggerId !== undefined && { triggerId: args.triggerId }),
      ...(args.userId !== undefined && { userId: args.userId }),
      ...(args.connectedAccountId !== undefined && {
        connectedAccountId: args.connectedAccountId,
      }),
      payloadJson: payload.json,
      truncated: args.truncated === true || payload.truncated,
      receivedAt: now,
      claimedAt: now,
    });

    const { connectedAccountId, userId, toolkitSlug, eventTimestampMs } = args;
    if (
      args.eventType === 'composio.connected_account.activated' &&
      connectedAccountId !== undefined &&
      userId !== undefined &&
      toolkitSlug !== undefined
    ) {
      const owner = await findByAccountId(ctx, connectedAccountId);
      // A row owned by another user is never reassigned from a webhook.
      if (owner && owner.userId !== userId) {
        await ctx.db.patch(eventId, { completedAt: now });
        return { duplicate: false, stale: true, eventId };
      }
      // Skip stale out-of-order deliveries older than the latest webhook event applied.
      if (
        owner?.lastWebhookEventAt !== undefined &&
        eventTimestampMs !== undefined &&
        eventTimestampMs < owner.lastWebhookEventAt
      ) {
        await ctx.db.patch(eventId, { completedAt: now });
        return { duplicate: false, stale: true, eventId };
      }
      await upsertConnectionRow(ctx, {
        userId,
        connectedAccountId,
        toolkitSlug,
        ...(args.authConfigId !== undefined && { authConfigId: args.authConfigId }),
        status: 'ACTIVE',
        ...(eventTimestampMs !== undefined && { lastWebhookEventAt: eventTimestampMs }),
      });
    } else if (
      args.eventType === 'composio.connected_account.expired' &&
      connectedAccountId !== undefined
    ) {
      const row = await findByAccountId(ctx, connectedAccountId);
      if (
        row?.lastWebhookEventAt !== undefined &&
        eventTimestampMs !== undefined &&
        eventTimestampMs < row.lastWebhookEventAt
      ) {
        await ctx.db.patch(eventId, { completedAt: now });
        return { duplicate: false, stale: true, eventId };
      }
      if (row) {
        await ctx.db.patch(row._id, {
          status: 'EXPIRED',
          updatedAt: now,
          ...(eventTimestampMs !== undefined && { lastWebhookEventAt: eventTimestampMs }),
        });
      }
    }
    return { duplicate: false, stale: false, eventId };
  },
});

/** Marks a recorded webhook event as finished after its handlers succeed. */
export const completeWebhookEvent = mutation({
  args: { eventId: v.id('triggerEvents') },
  returns: v.null(),
  handler: async (ctx, args) => {
    const existing = await ctx.db.get(args.eventId);
    if (existing && existing.completedAt === undefined) {
      await ctx.db.patch(args.eventId, { completedAt: Date.now() });
    }
    return null;
  },
});

/**
 * Removes a recorded webhook event by id so a failed handler does not cause
 * subsequent Composio retries to be dropped as duplicates.
 */
export const forgetWebhookEvent = mutation({
  args: { eventId: v.id('triggerEvents') },
  returns: v.null(),
  handler: async (ctx, args) => {
    const existing = await ctx.db.get(args.eventId);
    if (existing) await ctx.db.delete(args.eventId);
    return null;
  },
});

/** Reactive list of a user's trigger events, newest first, bounded by count and size. */
export const listTriggerEvents = query({
  args: { userId: v.string(), limit: v.optional(v.number()) },
  returns: v.array(triggerEvent),
  handler: async (ctx, args) => {
    const limit = Math.max(
      1,
      Math.min(MAX_EVENT_LIMIT, Math.floor(args.limit ?? DEFAULT_EVENT_LIMIT))
    );
    const results = [];
    let charsRead = 0;
    const stream = ctx.db
      .query('triggerEvents')
      .withIndex('by_user_received_at', q => q.eq('userId', args.userId))
      .order('desc');
    for await (const doc of stream) {
      if (results.length >= limit) break;
      if (results.length > 0 && charsRead + doc.payloadJson.length > MAX_READ_CHARS) break;
      charsRead += doc.payloadJson.length;
      const { _id, _creationTime, claimedAt: _claimedAt, completedAt: _completedAt, ...row } = doc;
      results.push({ eventId: _id, ...row });
    }
    return results;
  },
});

/**
 * Deletes events received more than `olderThanMs` ago (default 7 days),
 * bounded by both `batchSize` (default 25, max 100) and total bytes read so
 * large payloads cannot hit Convex's 16 MiB transaction read limit. Run it
 * from a cron, or again while `hasMore` is true.
 */
export const pruneTriggerEvents = mutation({
  args: { olderThanMs: v.optional(v.number()), batchSize: v.optional(v.number()) },
  returns: v.object({ deletedCount: v.number(), hasMore: v.boolean() }),
  handler: async (ctx, args) => {
    const cutoff = Date.now() - (args.olderThanMs ?? DEFAULT_PRUNE_AGE_MS);
    const batchSize = Math.max(
      1,
      Math.min(MAX_PRUNE_BATCH_SIZE, Math.floor(args.batchSize ?? DEFAULT_PRUNE_BATCH_SIZE))
    );
    let deletedCount = 0;
    let charsRead = 0;
    let hasMore = false;
    const stream = ctx.db
      .query('triggerEvents')
      .withIndex('by_received_at', q => q.lt('receivedAt', cutoff));
    for await (const row of stream) {
      if (
        deletedCount >= batchSize ||
        (deletedCount > 0 && charsRead + row.payloadJson.length > MAX_READ_CHARS)
      ) {
        hasMore = true;
        break;
      }
      charsRead += row.payloadJson.length;
      await ctx.db.delete(row._id);
      deletedCount++;
    }
    return { deletedCount, hasMore };
  },
});
