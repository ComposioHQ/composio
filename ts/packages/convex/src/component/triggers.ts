import { ConvexError, v } from 'convex/values';
import { action } from './_generated/server.js';
import { assertOwnedAccount } from './connections.js';
import { composioCall, createComposioClient, parseJsonObject, type ComposioApi } from './shared.js';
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

const assertOwnedTrigger = async (client: ComposioApi, userId: string, triggerId: string) => {
  const page = await composioCall('triggerInstances.listActive', () =>
    client.triggerInstances.listActive({ trigger_ids: [triggerId], show_disabled: true })
  );
  const trigger = page.items.find(item => item.id === triggerId);

  if (!trigger) {
    throw new ConvexError({ code: 'NOT_FOUND', message: 'Trigger instance not found' });
  }

  if (trigger.user_id !== userId) {
    throw new ConvexError({
      code: 'FORBIDDEN',
      message: 'Trigger instance belongs to a different user',
    });
  }
};

/**
 * Creates a trigger instance for `userId`, or updates the matching one. A
 * `connectedAccountId` must belong to `userId`.
 */
export const createTrigger = action({
  args: {
    ...credentials,
    slug: v.string(),
    userId: v.string(),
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
  handler: async (ctx, args) => {
    const client = createComposioClient(args);
    const triggerConfig = parseJsonObject(args.triggerConfigJson, 'triggerConfigJson');

    if (args.connectedAccountId !== undefined) {
      await assertOwnedAccount(ctx, client, args.userId, args.connectedAccountId);
    }

    const result = await composioCall('triggerInstances.upsert', () =>
      client.triggerInstances.upsert(args.slug, {
        user_id: args.userId,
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
    args: { ...credentials, userId: v.string(), triggerId: v.string() },
    returns: v.object({ triggerId: v.string(), status: v.literal(status) }),
    handler: async (_ctx, args) => {
      const client = createComposioClient(args);

      await assertOwnedTrigger(client, args.userId, args.triggerId);
      await composioCall(`triggerInstances.manage.update(${status})`, () =>
        client.triggerInstances.manage.update(args.triggerId, { status })
      );
      return { triggerId: args.triggerId, status };
    },
  });

/** Turns a trigger instance of `userId` back on. */
export const enableTrigger = setTriggerStatus('enable');

/** Pauses a trigger instance of `userId` without deleting it. */
export const disableTrigger = setTriggerStatus('disable');

/** Deletes a trigger instance of `userId`. */
export const deleteTrigger = action({
  args: { ...credentials, userId: v.string(), triggerId: v.string() },
  returns: v.object({ triggerId: v.string() }),
  handler: async (_ctx, args) => {
    const client = createComposioClient(args);

    await assertOwnedTrigger(client, args.userId, args.triggerId);
    const result = await composioCall('triggerInstances.manage.delete', () =>
      client.triggerInstances.manage.delete(args.triggerId)
    );

    return { triggerId: result.trigger_id };
  },
});
