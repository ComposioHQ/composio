import { internal } from './_generated/api';
import { internalMutation } from './_generated/server';
import { composio } from './composio';

// Both component calls work in bounded batches and report `hasMore`, so each
// job reschedules itself until the backlog is gone.

/** Marks connect flows the user abandoned as `EXPIRED`. */
export const expireStaleConnections = internalMutation({
  args: {},
  handler: async ctx => {
    const { hasMore } = await composio.expireStaleConnections(ctx);

    if (hasMore) {
      await ctx.scheduler.runAfter(0, internal.housekeeping.expireStaleConnections, {});
    }
  },
});

/** Deletes webhook events older than the component's retention window. */
export const pruneTriggerEvents = internalMutation({
  args: {},
  handler: async ctx => {
    const { hasMore } = await composio.pruneTriggerEvents(ctx);

    if (hasMore) {
      await ctx.scheduler.runAfter(0, internal.housekeeping.pruneTriggerEvents, {});
    }
  },
});
