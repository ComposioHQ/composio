import { v } from 'convex/values';
import { action } from './_generated/server.js';
import { composioCall, createComposioClient, parseJsonObject } from './shared.js';
import { activeTrigger, credentials, nextCursor, triggerType } from './validators.js';

/** Lists trigger types, optionally for some toolkits, one page at a time. */
export const listTriggerTypes = action({
  args: {
    ...credentials,
    toolkitSlugs: v.optional(v.array(v.string())),
    limit: v.optional(v.number()),
    cursor: v.optional(v.string()),
  },
  returns: v.object({ items: v.array(triggerType), nextCursor }),
  handler: async (_ctx, args) => {
    const client = createComposioClient(args);
    const page = await composioCall('triggersTypes.list', () =>
      client.triggersTypes.list({
        ...(args.toolkitSlugs !== undefined && { toolkit_slugs: args.toolkitSlugs }),
        ...(args.limit !== undefined && { limit: args.limit }),
        ...(args.cursor !== undefined && { cursor: args.cursor }),
      })
    );
    return {
      items: page.items.map(item => ({
        slug: item.slug,
        name: item.name,
        description: item.description,
        instructions: item.instructions,
        type: item.type,
        toolkitSlug: item.toolkit.slug,
        version: item.version,
        configJson: JSON.stringify(item.config ?? {}),
        payloadJson: JSON.stringify(item.payload ?? {}),
      })),
      nextCursor: page.next_cursor ?? null,
    };
  },
});

/** Creates a trigger instance, or updates the matching one. */
export const createTrigger = action({
  args: {
    ...credentials,
    slug: v.string(),
    userId: v.optional(v.string()),
    connectedAccountId: v.optional(v.string()),
    /** JSON object string matching the trigger type's config schema. */
    triggerConfigJson: v.optional(v.string()),
    version: v.optional(v.string()),
  },
  returns: v.object({
    triggerId: v.string(),
    type: v.union(v.string(), v.null()),
    fallbackReason: v.union(v.string(), v.null()),
    pollingInterval: v.union(v.number(), v.null()),
  }),
  handler: async (_ctx, args) => {
    const client = createComposioClient(args);
    const triggerConfig = parseJsonObject(args.triggerConfigJson, 'triggerConfigJson');
    const result = await composioCall('triggerInstances.upsert', () =>
      client.triggerInstances.upsert(args.slug, {
        ...(args.userId !== undefined && { user_id: args.userId }),
        ...(args.connectedAccountId !== undefined && {
          connected_account_id: args.connectedAccountId,
        }),
        ...(triggerConfig !== undefined && { trigger_config: triggerConfig }),
        ...(args.version !== undefined && { version: args.version }),
      })
    );
    return {
      triggerId: result.trigger_id,
      type: result.type ?? null,
      fallbackReason: result.fallback_reason ?? null,
      pollingInterval: result.polling_interval ?? null,
    };
  },
});

/** Lists active (and, with `showDisabled`, disabled) trigger instances. */
export const listActiveTriggers = action({
  args: {
    ...credentials,
    userIds: v.optional(v.array(v.string())),
    connectedAccountIds: v.optional(v.array(v.string())),
    triggerIds: v.optional(v.array(v.string())),
    triggerNames: v.optional(v.array(v.string())),
    showDisabled: v.optional(v.boolean()),
    limit: v.optional(v.number()),
    cursor: v.optional(v.string()),
  },
  returns: v.object({ items: v.array(activeTrigger), nextCursor }),
  handler: async (_ctx, args) => {
    const client = createComposioClient(args);
    const page = await composioCall('triggerInstances.listActive', () =>
      client.triggerInstances.listActive({
        ...(args.userIds !== undefined && { user_ids: args.userIds }),
        ...(args.connectedAccountIds !== undefined && {
          connected_account_ids: args.connectedAccountIds,
        }),
        ...(args.triggerIds !== undefined && { trigger_ids: args.triggerIds }),
        ...(args.triggerNames !== undefined && { trigger_names: args.triggerNames }),
        ...(args.showDisabled !== undefined && { show_disabled: args.showDisabled }),
        ...(args.limit !== undefined && { limit: args.limit }),
        ...(args.cursor !== undefined && { cursor: args.cursor }),
      })
    );
    return {
      items: page.items.map(item => ({
        triggerId: item.id,
        triggerSlug: item.trigger_name,
        connectedAccountId: item.connected_account_id,
        userId: item.user_id,
        type: item.type,
        version: item.version,
        triggerConfigJson: JSON.stringify(item.trigger_config ?? {}),
        disabledAt: item.disabled_at ?? null,
        updatedAt: item.updated_at,
      })),
      nextCursor: page.next_cursor ?? null,
    };
  },
});

const setTriggerStatus = (status: 'enable' | 'disable') =>
  action({
    args: { ...credentials, triggerId: v.string() },
    returns: v.object({ triggerId: v.string(), status: v.literal(status) }),
    handler: async (_ctx, args) => {
      const client = createComposioClient(args);
      await composioCall(`triggerInstances.manage.update(${status})`, () =>
        client.triggerInstances.manage.update(args.triggerId, { status })
      );
      return { triggerId: args.triggerId, status };
    },
  });

/** Turns a trigger instance back on. */
export const enableTrigger = setTriggerStatus('enable');

/** Pauses a trigger instance without deleting it. */
export const disableTrigger = setTriggerStatus('disable');

/** Deletes a trigger instance. */
export const deleteTrigger = action({
  args: { ...credentials, triggerId: v.string() },
  returns: v.object({ triggerId: v.string() }),
  handler: async (_ctx, args) => {
    const client = createComposioClient(args);
    const result = await composioCall('triggerInstances.manage.delete', () =>
      client.triggerInstances.manage.delete(args.triggerId)
    );
    return { triggerId: result.trigger_id };
  },
});
