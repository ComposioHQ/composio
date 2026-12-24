import ComposioClient, { APIError, Auth, type SessionCreateParams } from '@composio/client';
import { ConvexError } from 'convex/values';
import { z } from 'zod';
import type { SessionConfig } from './validators.js';

/** Default cap for tool output stored or returned by the component. */
export const DEFAULT_MAX_OUTPUT_CHARS = 200_000;
/** Default cap for a stored webhook payload. */
export const DEFAULT_MAX_PAYLOAD_CHARS = 256_000;
/**
 * Hard ceiling for any capped JSON string. A UTF-16 code unit encodes to at
 * most 3 UTF-8 bytes, so 300k code units stay below Convex's 1 MiB document
 * and value limits with room for the surrounding fields.
 */
export const MAX_JSON_CHARS = 300_000;

/** Builds a Composio API client for one call. Keys are never cached or stored. */
export const createComposioClient = (args: { apiKey: string; baseURL?: string }) =>
  new ComposioClient({
    auth: Auth.project(args.apiKey),
    ...(args.baseURL !== undefined && { baseURL: args.baseURL }),
  });

export type ComposioApi = ReturnType<typeof createComposioClient>;

/**
 * Runs one Composio API call and turns API failures into a `ConvexError` the
 * calling app can read across the component boundary.
 */
export const composioCall = async <T>(operation: string, run: () => Promise<T>): Promise<T> => {
  try {
    return await run();
  } catch (error) {
    if (error instanceof APIError) {
      throw new ConvexError({
        code: 'COMPOSIO_API_ERROR',
        operation,
        status: error.status ?? null,
        message: error.message,
      });
    }

    throw error;
  }
};

/** Clamps a requested character cap to `[1, MAX_JSON_CHARS]`. */
export const clampChars = (requested: number | undefined, fallback: number): number =>
  Math.max(1, Math.min(MAX_JSON_CHARS, Math.floor(requested ?? fallback)));

/**
 * JSON-encodes `value` and cuts it to `maxChars` code units. A cut never splits
 * a surrogate pair, so the result is always a valid Convex string.
 */
export const capJson = (value: unknown, maxChars: number): { json: string; truncated: boolean } => {
  const json = JSON.stringify(value) ?? 'null';

  return capString(json, maxChars);
};

export const capString = (text: string, maxChars: number): { json: string; truncated: boolean } => {
  if (text.length <= maxChars) return { json: text, truncated: false };

  const end = isHighSurrogate(text.charCodeAt(maxChars - 1)) ? maxChars - 1 : maxChars;

  return { json: text.slice(0, end), truncated: true };
};

const isHighSurrogate = (code: number) => code >= 0xd800 && code <= 0xdbff;

const JsonObjectString = z
  .string()
  .transform((text, ctx) => {
    try {
      const parsed: unknown = JSON.parse(text);

      return parsed;
    } catch {
      ctx.addIssue({ code: 'custom', message: 'Expected a JSON string' });
      return z.NEVER;
    }
  })
  .pipe(z.record(z.string(), z.unknown()));

/** Parses a JSON object string from the app, such as tool arguments. */
export const parseJsonObject = (text: string | undefined, field: string) => {
  if (text === undefined) return undefined;

  const parsed = JsonObjectString.safeParse(text);

  if (!parsed.success) {
    throw new ConvexError({
      code: 'INVALID_ARGUMENT',
      message: `${field} must be a JSON object string`,
    });
  }

  return parsed.data;
};

/** Sorted-key JSON, so equal configs always serialize the same way. */
export const canonicalJson = (value: unknown): string => JSON.stringify(sortKeys(value));

const sortKeys = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(sortKeys);

  if (value === null || typeof value !== 'object') return value;

  return Object.fromEntries(
    Object.entries(value)
      .filter(([, entry]) => entry !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([key, entry]) => [key, sortKeys(entry)])
  );
};

/**
 * The deterministic `configKey` for a session config: a 106-bit hash of its
 * sorted-key JSON. Lookups always pair it with the user id, so a collision can
 * only ever reuse another session of the same user.
 */
export const sessionConfigKey = (config: SessionConfig | undefined): string => {
  const json = canonicalJson(config ?? {});

  return `v1_${cyrb53(json, 0x9e3779b1)}${cyrb53(json, 0x85ebca6b)}`;
};

// cyrb53 by bryc (public domain): a fast, well-distributed 53-bit string hash.
const cyrb53 = (text: string, seed: number): string => {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;

  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);

    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }

  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0');
};

type ToolFilter = string[] | { enable: string[] } | { disable: string[] };

const toFilter = (filter: ToolFilter) => (Array.isArray(filter) ? { enable: filter } : filter);

/** `direct_tools` turns a meta feature off unless the config sets it. */
const directToolsOff = (directTools: boolean) => (directTools ? { enable: false } : undefined);

const manageConnectionsBody = (value: SessionConfig['manageConnections'], directTools: boolean) => {
  if (value === undefined) return directToolsOff(directTools);

  if (typeof value === 'boolean') return { enable: value };

  return {
    enable: value.enable,
    callback_url: value.callbackUrl,
    enable_wait_for_connections: value.waitForConnections,
  };
};

/** Maps the camelCase session config to the Tool Router create body. */
export const sessionCreateBody = (
  userId: string,
  config: SessionConfig = {}
): SessionCreateParams => {
  const directTools = config.sessionPreset === 'direct_tools';
  const manageConnections = manageConnectionsBody(config.manageConnections, directTools);
  const workbench =
    config.workbench === undefined
      ? directToolsOff(directTools)
      : {
          enable: config.workbench.enable,
          auto_offload_threshold: config.workbench.autoOffloadThreshold,
        };
  const preload = config.preload ?? (directTools ? 'all' : undefined);

  return {
    user_id: userId,
    toolkits: config.toolkits === undefined ? undefined : toFilter(config.toolkits),
    tools:
      config.tools === undefined
        ? undefined
        : Object.fromEntries(
            Object.entries(config.tools).map(([toolkit, filter]) => [toolkit, toFilter(filter)])
          ),
    tags: config.tags,
    auth_configs: config.authConfigs,
    connected_accounts: config.connectedAccounts,
    manage_connections: manageConnections,
    workbench,
    multi_account:
      config.multiAccount === undefined
        ? undefined
        : {
            enable: config.multiAccount.enable,
            max_accounts_per_toolkit: config.multiAccount.maxAccountsPerToolkit,
            require_explicit_selection: config.multiAccount.requireExplicitSelection,
          },
    preload: preload === undefined ? undefined : { tools: preload },
    ...(directTools && {
      search: { enable: false },
      execute: { enable_multi_execute: false },
    }),
  };
};

/** Upper bound on pages fetched by any paginating helper. */
export const MAX_PAGES = 50;

/** Fetches every page of a cursor-paginated Composio list. */
export const collectPages = async <T>(
  fetchPage: (
    cursor: string | undefined
  ) => Promise<{ items: T[]; next_cursor?: string | null | undefined }>
): Promise<{ items: T[]; capped: boolean }> => {
  const items: T[] = [];

  let cursor: string | undefined;

  for (let page = 0; page < MAX_PAGES; page++) {
    const result = await fetchPage(cursor);

    items.push(...result.items);

    if (!result.next_cursor) return { items, capped: false };

    cursor = result.next_cursor;
  }

  return { items, capped: true };
};

/** Parses an ISO timestamp from the API, falling back to `fallback`. */
export const parseTimestamp = (value: string | undefined, fallback: number): number => {
  const parsed = value === undefined ? Number.NaN : Date.parse(value);

  return Number.isNaN(parsed) ? fallback : parsed;
};
