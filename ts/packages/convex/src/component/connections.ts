import { ConvexError, v, type Infer } from 'convex/values';
import { internal } from './_generated/api.js';
import type { Doc } from './_generated/dataModel.js';
import {
  action,
  internalMutation,
  internalQuery,
  mutation,
  query,
  type ActionCtx,
  type MutationCtx,
  type QueryCtx,
} from './_generated/server.js';
import { assertOwnedSession, ensureSession } from './sessions.js';
import {
  collectPages,
  composioCall,
  createComposioClient,
  parseTimestamp,
  type ComposioApi,
} from './shared.js';
import {
  connectLink,
  connection,
  connectionStatus,
  credentials,
  sessionConfig,
  type Connection,
} from './validators.js';

/** Flows that have not finished yet; `expireStaleConnections` sweeps them. */
const PENDING_STATUSES = ['INITIATED', 'INITIALIZING'] as const;
const DEFAULT_PENDING_MAX_AGE_MS = 10 * 60 * 1000;
const DEFAULT_EXPIRE_BATCH_SIZE = 500;
/** Outlives in-flight syncs (Convex actions stop after 10 minutes) and delayed webhook retries. */
const REMOVAL_RETENTION_MS = 24 * 60 * 60 * 1000;
const REMOVAL_PRUNE_BATCH_SIZE = 100;

const toConnection = (row: Doc<'connectedAccounts'>): Connection => ({
  userId: row.userId,
  connectedAccountId: row.connectedAccountId,
  toolkitSlug: row.toolkitSlug,
  ...(row.authConfigId !== undefined && { authConfigId: row.authConfigId }),
  status: row.status,
  ...(row.redirectUrl !== undefined && { redirectUrl: row.redirectUrl }),
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
});

export const findByAccountId = (ctx: { db: QueryCtx['db'] }, connectedAccountId: string) =>
  ctx.db
    .query('connectedAccounts')
    .withIndex('by_connected_account_id', q => q.eq('connectedAccountId', connectedAccountId))
    .first();

const upsertFields = v.object({
  userId: v.string(),
  connectedAccountId: v.string(),
  toolkitSlug: v.string(),
  authConfigId: v.optional(v.string()),
  status: v.string(),
  redirectUrl: v.optional(v.string()),
  createdAt: v.optional(v.number()),
});

const findRemoval = (ctx: { db: QueryCtx['db'] }, connectedAccountId: string) =>
  ctx.db
    .query('removedConnectedAccounts')
    .withIndex('by_connected_account_id', q => q.eq('connectedAccountId', connectedAccountId))
    .first();

/** Remembers that Composio no longer has the account, pruning records past retention. */
const recordRemoval = async (
  ctx: MutationCtx,
  account: { connectedAccountId: string; userId: string },
  removedAt: number
) => {
  const previous = await findRemoval(ctx, account.connectedAccountId);

  if (previous) {
    await ctx.db.patch(previous._id, { removedAt: Math.max(previous.removedAt, removedAt) });
  } else {
    await ctx.db.insert('removedConnectedAccounts', {
      connectedAccountId: account.connectedAccountId,
      userId: account.userId,
      removedAt,
    });
  }

  const expired = await ctx.db
    .query('removedConnectedAccounts')
    .withIndex('by_removed_at', q => q.lt('removedAt', Date.now() - REMOVAL_RETENTION_MS))
    .take(REMOVAL_PRUNE_BATCH_SIZE);

  for (const removal of expired) await ctx.db.delete(removal._id);
};

/**
 * Inserts or updates the row for a connected account. Never moves a row to a
 * different user: a mismatch means the caller has the wrong account.
 *
 * An API snapshot (`snapshotStartedAt`) applies only when it started after
 * the stored state was last known true, and never recreates a row removed
 * after it started. A webhook never touches an account Composio no longer
 * has. Returns `null` when a removal wins.
 */
export const upsertConnectionRow = async (
  ctx: MutationCtx,
  fields: {
    userId: string;
    connectedAccountId: string;
    toolkitSlug: string;
    authConfigId?: string;
    status: string;
    redirectUrl?: string;
    lastWebhookEventAt?: number;
    createdAt?: number;
    updatedAt?: number;
  },
  snapshotStartedAt?: number
): Promise<Connection | null> => {
  const now = Date.now();
  const updatedAt = fields.updatedAt ?? now;
  const stateAsOf = snapshotStartedAt ?? now;
  const existing = await findByAccountId(ctx, fields.connectedAccountId);
  const removal = await findRemoval(ctx, fields.connectedAccountId);
  const recentRemoval = removal !== null && removal.removedAt > now - REMOVAL_RETENTION_MS;

  if (existing) {
    if (existing.userId !== fields.userId) {
      throw new ConvexError({
        code: 'FORBIDDEN',
        message: 'Connected account belongs to a different user',
      });
    }

    const newerStateStored =
      snapshotStartedAt === undefined ? recentRemoval : existing.stateAsOf >= snapshotStartedAt;

    if (newerStateStored) {
      return toConnection(existing);
    }

    if (removal && snapshotStartedAt !== undefined) await ctx.db.delete(removal._id);

    await ctx.db.patch(existing._id, {
      toolkitSlug: fields.toolkitSlug,
      status: fields.status,
      updatedAt,
      stateAsOf,
      ...(fields.authConfigId !== undefined && { authConfigId: fields.authConfigId }),
      ...(fields.redirectUrl !== undefined && { redirectUrl: fields.redirectUrl }),
      ...(fields.lastWebhookEventAt !== undefined && {
        lastWebhookEventAt: fields.lastWebhookEventAt,
      }),
    });
    const updated = await ctx.db.get(existing._id);

    if (!updated) throw new Error('Connected account row vanished during update');

    return toConnection(updated);
  }

  if (removal) {
    const removalWins =
      snapshotStartedAt === undefined ? recentRemoval : snapshotStartedAt <= removal.removedAt;

    if (removalWins) return null;

    await ctx.db.delete(removal._id);
  }

  const { createdAt, updatedAt: _ignoredUpdatedAt, ...rest } = fields;
  const id = await ctx.db.insert('connectedAccounts', {
    ...rest,
    createdAt: createdAt ?? now,
    updatedAt,
    stateAsOf,
  });
  const inserted = await ctx.db.get(id);

  if (!inserted) throw new Error('Connected account row vanished after insert');

  return toConnection(inserted);
};

export const upsertConnection = internalMutation({
  args: { ...upsertFields.fields, snapshotStartedAt: v.number() },
  returns: v.union(connection, v.null()),
  handler: async (ctx, { snapshotStartedAt, ...fields }) =>
    upsertConnectionRow(ctx, fields, snapshotStartedAt),
});

export const getConnectionRow = internalQuery({
  args: { connectedAccountId: v.string() },
  returns: v.union(connection, v.null()),
  handler: async (ctx, args) => {
    const row = await findByAccountId(ctx, args.connectedAccountId);

    return row ? toConnection(row) : null;
  },
});

type RemoteAccount = Awaited<ReturnType<ComposioApi['connectedAccounts']['retrieve']>>;

type AccountSummary = Pick<RemoteAccount, 'id' | 'status'> & {
  toolkit: { slug: string };
  auth_config: { id: string };
};

const remoteFields = (account: AccountSummary, userId: string) => ({
  userId,
  connectedAccountId: account.id,
  toolkitSlug: account.toolkit.slug,
  authConfigId: account.auth_config.id,
  status: account.status,
});

const accountRemoved = () =>
  new ConvexError({ code: 'NOT_FOUND', message: 'Connected account was removed' });

/**
 * Checks `userId` owns the account: from the local row, or from the API
 * when no row exists.
 */
export const assertOwnedAccount = async (
  ctx: Pick<ActionCtx, 'runQuery'>,
  client: ComposioApi,
  userId: string,
  connectedAccountId: string
): Promise<void> => {
  const local = await ctx.runQuery(internal.connections.getConnectionRow, { connectedAccountId });

  if (!local) {
    await retrieveOwnedAccount(client, userId, connectedAccountId);
  } else if (local.userId !== userId) {
    throw new ConvexError({
      code: 'FORBIDDEN',
      message: 'Connected account belongs to a different user',
    });
  }
};

// The API trims and comma-splits each user_ids query value. Ownership checks
// require the filter to name exactly the supplied user.
const ownerFilter = (userId: string) => {
  if (!userId || userId !== userId.trim() || userId.includes(',')) {
    throw new ConvexError({ code: 'INVALID_ARGUMENT', message: 'Expected a single user ID' });
  }

  return { user_ids: [userId], account_type: 'ALL' as const };
};

export const retrieveOwnedAccount = async (
  client: ComposioApi,
  userId: string,
  connectedAccountId: string
): Promise<RemoteAccount> => {
  const account = await composioCall('connectedAccounts.retrieve', () =>
    client.connectedAccounts.retrieve(connectedAccountId)
  );

  if (account.user_id === userId) return account;

  if (account.user_id === undefined) {
    const page = await composioCall('connectedAccounts.list', () =>
      client.connectedAccounts.list({
        ...ownerFilter(userId),
        connected_account_ids: [connectedAccountId],
        auth_config_ids: [account.auth_config.id],
      })
    );

    if (
      page.items.some(item => item.id === connectedAccountId && (item.user_id ?? userId) === userId)
    ) {
      return account;
    }
  }

  throw new ConvexError({
    code: 'FORBIDDEN',
    message: 'Connected account belongs to a different user',
  });
};

/**
 * Starts a Composio connect flow and returns the saved account status.
 *
 * `kind: 'authConfig'` links against a specific auth config. `kind: 'toolkit'`
 * links through a Tool Router session (the given `sessionId`, or the user's
 * cached session for `config`), which picks the auth config for you.
 */
export const createConnectLink = action({
  args: {
    ...credentials,
    userId: v.string(),
    callbackUrl: v.optional(v.string()),
    alias: v.optional(v.string()),
    target: v.union(
      v.object({ kind: v.literal('authConfig'), authConfigId: v.string() }),
      v.object({
        kind: v.literal('toolkit'),
        toolkit: v.string(),
        sessionId: v.optional(v.string()),
        config: v.optional(sessionConfig),
      })
    ),
  },
  returns: connectLink,
  handler: async (ctx, args): Promise<Infer<typeof connectLink>> => {
    const snapshotStartedAt = Date.now();
    const client = createComposioClient(args);
    const optional = {
      ...(args.alias !== undefined && { alias: args.alias }),
      ...(args.callbackUrl !== undefined && { callback_url: args.callbackUrl }),
    };
    const target = args.target;

    let link: { connected_account_id: string; redirect_url: string };

    switch (target.kind) {
      case 'authConfig': {
        link = await composioCall('link.create', () =>
          client.link.create({
            auth_config_id: target.authConfigId,
            user_id: args.userId,
            ...optional,
          })
        );
        break;
      }
      case 'toolkit': {
        let sessionId: string;

        if (target.sessionId !== undefined) {
          await assertOwnedSession(ctx, client, args.userId, target.sessionId);
          sessionId = target.sessionId;
        } else {
          sessionId = (
            await ensureSession(ctx, client, { userId: args.userId, config: target.config })
          ).sessionId;
        }

        link = await composioCall('toolRouter.session.link', () =>
          client.toolRouter.session.link(sessionId, { toolkit: target.toolkit, ...optional })
        );
        break;
      }
      default: {
        const unexpected: never = target;

        throw new Error(`Unexpected connect target: ${JSON.stringify(unexpected)}`);
      }
    }

    const account = await retrieveOwnedAccount(client, args.userId, link.connected_account_id);
    const saved: Connection | null = await ctx.runMutation(internal.connections.upsertConnection, {
      snapshotStartedAt,
      ...remoteFields(account, args.userId),
      redirectUrl: link.redirect_url,
    });

    if (!saved) throw accountRemoved();

    return {
      connectedAccountId: saved.connectedAccountId,
      redirectUrl: link.redirect_url,
      status: saved.status,
    };
  },
});

/**
 * Refreshes one connection from the Composio API, the source of truth.
 *
 * Call it when the OAuth flow returns to your app. Redirect query parameters
 * are unsigned, so they only tell you which account to sync, never its state.
 * Rejects accounts that belong to a different user.
 */
export const syncConnection = action({
  args: { ...credentials, userId: v.string(), connectedAccountId: v.string() },
  returns: connection,
  handler: async (ctx, args): Promise<Connection> => {
    const snapshotStartedAt = Date.now();
    const client = createComposioClient(args);
    const account = await retrieveOwnedAccount(client, args.userId, args.connectedAccountId);
    const saved: Connection | null = await ctx.runMutation(internal.connections.upsertConnection, {
      snapshotStartedAt,
      ...remoteFields(account, args.userId),
      createdAt: parseTimestamp(account.created_at, Date.now()),
    });

    if (!saved) throw accountRemoved();

    return saved;
  },
});

export const reconcileUserConnections = internalMutation({
  args: {
    userId: v.string(),
    accounts: v.array(upsertFields),
    snapshotStartedAt: v.number(),
    /** Remove local rows the API no longer returns (only for unfiltered status syncs). */
    removeMissing: v.boolean(),
    toolkitSlugs: v.optional(v.array(v.string())),
  },
  returns: v.object({ connections: v.array(connection), removedCount: v.number() }),
  handler: async (ctx, args) => {
    const connections: Connection[] = [];

    for (const account of args.accounts) {
      if (account.userId !== args.userId) continue;

      const saved = await upsertConnectionRow(ctx, account, args.snapshotStartedAt);

      if (saved) connections.push(saved);
    }

    let removedCount = 0;

    if (args.removeMissing) {
      const seen = new Set(args.accounts.map(account => account.connectedAccountId));
      const local = await ctx.db
        .query('connectedAccounts')
        .withIndex('by_user', q => q.eq('userId', args.userId))
        .collect();

      for (const row of local) {
        const inScope = !args.toolkitSlugs || args.toolkitSlugs.includes(row.toolkitSlug);
        const pending = (PENDING_STATUSES as readonly string[]).includes(row.status);

        if (
          inScope &&
          !pending &&
          row.stateAsOf < args.snapshotStartedAt &&
          !seen.has(row.connectedAccountId)
        ) {
          await ctx.db.delete(row._id);
          await recordRemoval(ctx, row, args.snapshotStartedAt);
          removedCount++;
        }
      }
    }

    return { connections, removedCount };
  },
});

/**
 * Pulls every connected account of a user from the API and reconciles the
 * local rows. Without a `statuses` filter, local rows the API no longer
 * returns are removed, except flows still pending.
 */
export const syncUserConnections = action({
  args: {
    ...credentials,
    userId: v.string(),
    toolkitSlugs: v.optional(v.array(v.string())),
    statuses: v.optional(v.array(connectionStatus)),
  },
  returns: v.object({ connections: v.array(connection), removedCount: v.number() }),
  handler: async (ctx, args): Promise<{ connections: Connection[]; removedCount: number }> => {
    const snapshotStartedAt = Date.now();
    const client = createComposioClient(args);
    const { items: accounts, capped } = await collectPages(cursor =>
      composioCall('connectedAccounts.list', () =>
        client.connectedAccounts.list({
          ...ownerFilter(args.userId),
          ...(args.toolkitSlugs !== undefined && { toolkit_slugs: args.toolkitSlugs }),
          ...(args.statuses !== undefined && { statuses: args.statuses }),
          ...(cursor !== undefined && { cursor }),
        })
      )
    );

    return ctx.runMutation(internal.connections.reconcileUserConnections, {
      snapshotStartedAt,
      userId: args.userId,
      accounts: accounts.map(account => ({
        ...remoteFields(account, account.user_id ?? args.userId),
        createdAt: parseTimestamp(account.created_at, Date.now()),
      })),
      removeMissing: args.statuses === undefined && !capped,
      ...(args.toolkitSlugs !== undefined && { toolkitSlugs: args.toolkitSlugs }),
    });
  },
});

/** Reactive list of a user's connections, optionally filtered. */
export const listConnections = query({
  args: {
    userId: v.string(),
    toolkitSlug: v.optional(v.string()),
    status: v.optional(v.string()),
  },
  returns: v.array(connection),
  handler: async (ctx, args) => {
    const toolkitSlug = args.toolkitSlug;
    const rows =
      toolkitSlug === undefined
        ? await ctx.db
            .query('connectedAccounts')
            .withIndex('by_user', q => q.eq('userId', args.userId))
            .collect()
        : await ctx.db
            .query('connectedAccounts')
            .withIndex('by_user_toolkit', q =>
              q.eq('userId', args.userId).eq('toolkitSlug', toolkitSlug)
            )
            .collect();

    return rows
      .filter(row => args.status === undefined || row.status === args.status)
      .map(toConnection);
  },
});

export const finishDisconnect = internalMutation({
  args: { userId: v.string(), connectedAccountId: v.string(), deleteLocal: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const row = await findByAccountId(ctx, args.connectedAccountId);

    if (row && row.userId !== args.userId) return null;

    const now = Date.now();

    await recordRemoval(ctx, args, now);

    if (!row) return null;

    if (args.deleteLocal) {
      await ctx.db.delete(row._id);
    } else {
      await ctx.db.patch(row._id, { status: 'REVOKED', updatedAt: now, stateAsOf: now });
    }

    return null;
  },
});

/**
 * Deletes a connected account at Composio after checking the user owns it.
 *
 * Ownership comes from the local row, or from the API when no row exists.
 * The local row is then marked `REVOKED`, or removed when `deleteLocal` is set.
 */
export const disconnectAccount = action({
  args: {
    ...credentials,
    userId: v.string(),
    connectedAccountId: v.string(),
    revokeOnDelete: v.optional(v.boolean()),
    deleteLocal: v.optional(v.boolean()),
  },
  returns: v.object({ success: v.boolean(), revokeJobId: v.union(v.string(), v.null()) }),
  handler: async (ctx, args) => {
    const client = createComposioClient(args);

    await assertOwnedAccount(ctx, client, args.userId, args.connectedAccountId);
    const result = await composioCall('connectedAccounts.delete', () =>
      client.connectedAccounts.delete(
        args.connectedAccountId,
        args.revokeOnDelete === undefined ? {} : { revoke_on_delete: args.revokeOnDelete }
      )
    );

    await ctx.runMutation(internal.connections.finishDisconnect, {
      userId: args.userId,
      connectedAccountId: args.connectedAccountId,
      deleteLocal: args.deleteLocal ?? false,
    });
    return { success: result.success, revokeJobId: result.revoke_job_id ?? null };
  },
});

/**
 * Marks `INITIATED` and `INITIALIZING` rows older than `maxAgeMs` (default
 * 10 minutes) as `EXPIRED`, `batchSize` rows per status at a time. Run it
 * from a cron; `hasMore` means another run has work left.
 */
export const expireStaleConnections = mutation({
  args: { maxAgeMs: v.optional(v.number()), batchSize: v.optional(v.number()) },
  returns: v.object({ expiredCount: v.number(), hasMore: v.boolean() }),
  handler: async (ctx, args) => {
    const now = Date.now();
    const cutoff = now - (args.maxAgeMs ?? DEFAULT_PENDING_MAX_AGE_MS);
    const batchSize = Math.max(1, Math.floor(args.batchSize ?? DEFAULT_EXPIRE_BATCH_SIZE));

    let expiredCount = 0;
    let hasMore = false;

    for (const status of PENDING_STATUSES) {
      const rows = await ctx.db
        .query('connectedAccounts')
        .withIndex('by_status_created_at', q => q.eq('status', status).lt('createdAt', cutoff))
        .take(batchSize + 1);

      if (rows.length > batchSize) hasMore = true;

      for (const row of rows.slice(0, batchSize)) {
        await ctx.db.patch(row._id, { status: 'EXPIRED', updatedAt: now });
        expiredCount++;
      }
    }

    return { expiredCount, hasMore };
  },
});
