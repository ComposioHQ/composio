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
 * Claims a verified event in the same transaction that records it and
 * applies any connection status change. The claim timestamp identifies the
 * attempt, including when an unfinished claim is replaced after its lease.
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
  returns: v.union(
    v.object({
      status: v.literal('claimed'),
      eventId: v.id('triggerEvents'),
      claimedAt: v.number(),
    }),
    v.object({
      status: v.union(v.literal('completed'), v.literal('inFlight'), v.literal('stale')),
    })
  ),
  handler: async (ctx, args) => {
    const now = Date.now();
    const existing = await ctx.db
      .query('triggerEvents')
      .withIndex('by_webhook_id', q => q.eq('webhookId', args.webhookId))
      .first();

    if (existing) {
      if (existing.completedAt !== undefined) return { status: 'completed' as const };

      if (existing.claimedAt !== undefined && now - existing.claimedAt < WEBHOOK_LEASE_MS) {
        return { status: 'inFlight' as const };
      }

      await ctx.db.patch(existing._id, { claimedAt: now });
      return { status: 'claimed' as const, eventId: existing._id, claimedAt: now };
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
    const status =
      args.eventType === 'composio.connected_account.activated'
        ? 'ACTIVE'
        : args.eventType === 'composio.connected_account.expired'
          ? 'EXPIRED'
          : undefined;

    if (status !== undefined && connectedAccountId !== undefined) {
      const row = await findByAccountId(ctx, connectedAccountId);
      const foreignOwner = row && userId !== undefined && row.userId !== userId;
      const olderThanLastEvent =
        row?.lastWebhookEventAt !== undefined &&
        eventTimestampMs !== undefined &&
        eventTimestampMs < row.lastWebhookEventAt;

      if (foreignOwner || olderThanLastEvent) {
        await ctx.db.patch(eventId, { completedAt: now });
        return { status: 'stale' as const };
      }

      const owner = userId ?? row?.userId;
      const toolkit = toolkitSlug ?? row?.toolkitSlug;

      if (owner !== undefined && toolkit !== undefined) {
        await upsertConnectionRow(ctx, {
          userId: owner,
          connectedAccountId,
          toolkitSlug: toolkit,
          ...(args.authConfigId !== undefined && { authConfigId: args.authConfigId }),
          status,
          ...(eventTimestampMs !== undefined && { lastWebhookEventAt: eventTimestampMs }),
        });
      }
    }

    return { status: 'claimed' as const, eventId, claimedAt: now };
  },
});

const webhookClaim = { eventId: v.id('triggerEvents'), claimedAt: v.number() };

export const completeWebhookEvent = mutation({
  args: webhookClaim,
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const existing = await ctx.db.get(args.eventId);

    if (existing?.claimedAt !== args.claimedAt) return false;

    if (existing.completedAt === undefined) {
      await ctx.db.patch(args.eventId, { completedAt: Date.now() });
    }

    return true;
  },
});

/**
 * Releases a failed attempt's claim. The record stays, so the retry reclaims
 * it and reruns the handlers without reapplying its account status, even
 * after a newer account event has arrived.
 */
export const releaseWebhookEvent = mutation({
  args: webhookClaim,
  returns: v.null(),
  handler: async (ctx, args) => {
    const existing = await ctx.db.get(args.eventId);

    if (existing?.claimedAt === args.claimedAt && existing.completedAt === undefined) {
      await ctx.db.patch(args.eventId, { claimedAt: undefined });
    }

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
