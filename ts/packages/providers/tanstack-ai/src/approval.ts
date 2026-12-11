import type { ToolCallTarget } from '@composio/core';
import * as z from 'zod/mini';
import {
  COMPOSIO_APPROVAL_META_KEY,
  type ComposioApprovalCall,
  type ComposioApprovalRequest,
  InputResponseSchema,
} from './wire';

/**
 * Records which paused calls were answered, shared by every process that
 * shares the signing secret.
 */
export interface ApprovalStore {
  /**
   * Records an ID until `expiresAt`, in milliseconds. Return `true` the first
   * time an ID is claimed and `false` after that, atomically.
   */
  claim(id: string, expiresAt: number): boolean | Promise<boolean>;
  /** Whether an ID is still recorded. */
  has(id: string): boolean | Promise<boolean>;
}

/**
 * A store kept in this process's memory. It enforces single use only inside
 * one process, so pass it explicitly only when one process serves every
 * request, for example in development.
 */
export function inMemoryStore(): ApprovalStore {
  const claimed = new Map<string, number>();

  const prune = () => {
    const now = Date.now();

    for (const [key, expiry] of claimed) if (expiry <= now) claimed.delete(key);
  };

  return {
    claim(id, expiresAt) {
      prune();

      if (claimed.has(id)) return false;

      claimed.set(id, expiresAt);

      return true;
    },
    has(id) {
      prune();

      return claimed.has(id);
    },
  };
}

/** Settings for the signed tickets that bind an approval to one call. */
export interface ApprovalSettings {
  /**
   * Key that signs approval tickets. Set it, together with `store`, when more
   * than one process serves the same conversations. Without both, each
   * provider instance uses a random key and an in-memory store.
   */
  secret?: string | Uint8Array;
  /** Records answered calls, so each paused call is answered once. Required when `secret` is set. */
  store?: ApprovalStore;
  /** How long a person has to answer, in seconds. Defaults to 900. */
  ttlSeconds?: number;
}

/** The call a pause belongs to. */
export interface PausedCall {
  threadId: string;
  toolCallId: string;
  toolName: string;
}

/** The fields a ticket binds: the call and its arguments. */
export interface TicketBinding extends PausedCall {
  argsDigest: string;
}

interface TicketClaims extends TicketBinding {
  v: 1;
  exp: number;
}

export type TicketCheck =
  { status: 'valid' | 'expired' | 'mismatch' | 'unreadable' } | { status: 'foreign' };

const encoder = new TextEncoder();

const TicketClaimsSchema = z.object({
  v: z.literal(1),
  exp: z.number(),
  threadId: z.string(),
  toolCallId: z.string(),
  toolName: z.string(),
  argsDigest: z.string(),
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const DEFAULT_TTL_SECONDS = 900;

const toBase64Url = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');

const fromBase64Url = (text: string): Uint8Array<ArrayBuffer> => {
  const base64 = text.replaceAll('-', '+').replaceAll('_', '/');
  const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
  const bytes = new Uint8Array(binary.length);

  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);

  return bytes;
};

// Sorted keys, so equal arguments always give the same digest.
const canonicalJson = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;

  if (isRecord(value)) {
    return `{${Object.keys(value)
      .sort()
      .filter(key => value[key] !== undefined)
      .map(key => `${JSON.stringify(key)}:${canonicalJson(value[key])}`)
      .join(',')}}`;
  }

  return JSON.stringify(value) ?? 'null';
};

/** SHA-256 of the arguments' canonical JSON, base64url-encoded. */
export async function digestArguments(args: Record<string, unknown>): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', encoder.encode(canonicalJson(args)));

  return toBase64Url(new Uint8Array(hash));
}

const callId = async ({ threadId, toolCallId, toolName }: PausedCall) =>
  `call:${await digestArguments({ threadId, toolCallId, toolName })}`;

/** Mints and checks approval tickets with one HMAC-SHA256 key. */
export class ApprovalTickets {
  private readonly key: Promise<CryptoKey>;
  private readonly store: ApprovalStore;
  private readonly ttlMs: number;

  constructor(settings: ApprovalSettings = {}) {
    if (settings.secret !== undefined && settings.store === undefined) {
      throw new Error(
        'TanStackAIProvider: approvals.secret needs approvals.store. A shared key with a ' +
          "store kept in each process's memory would let one approval run once per process. " +
          'Pass a store backed by shared storage, or inMemoryStore() if one process serves every request.'
      );
    }

    let secret = crypto.getRandomValues(new Uint8Array(32));

    if (typeof settings.secret === 'string') secret = encoder.encode(settings.secret);
    else if (settings.secret !== undefined) secret = new Uint8Array(settings.secret);

    this.key = crypto.subtle.importKey('raw', secret, { name: 'HMAC', hash: 'SHA-256' }, false, [
      'sign',
      'verify',
    ]);
    this.store = settings.store ?? inMemoryStore();
    this.ttlMs = (settings.ttlSeconds ?? DEFAULT_TTL_SECONDS) * 1000;
  }

  /** Mints a ticket for the call, or returns `undefined` when it was already answered. */
  async mint(binding: TicketBinding): Promise<string | undefined> {
    // The expiry is fixed before the check, so an answer recorded after the
    // check outlives this ticket.
    const exp = Date.now() + this.ttlMs;

    if (await this.store.has(await callId(binding))) return undefined;

    const claims: TicketClaims = { v: 1, exp, ...binding };
    const body = toBase64Url(encoder.encode(JSON.stringify(claims)));
    const signature = await crypto.subtle.sign('HMAC', await this.key, encoder.encode(body));

    return `${body}.${toBase64Url(new Uint8Array(signature))}`;
  }

  /**
   * Records the answer to a paused call. Returns `false` when the call was
   * already answered, so an approval runs it at most once and a denial or a
   * cancellation stops a later approval of the same call. The record lasts one
   * ticket lifetime from now, so it outlives every ticket already minted for
   * the call, including ones from a later pause than the answered ticket.
   */
  async answer(call: PausedCall): Promise<boolean> {
    return this.store.claim(await callId(call), Date.now() + this.ttlMs);
  }

  async check(ticket: unknown, binding: TicketBinding): Promise<TicketCheck> {
    if (typeof ticket !== 'string') return { status: 'unreadable' };

    const [body, signature, ...rest] = ticket.split('.');

    if (!body || !signature || rest.length > 0) return { status: 'unreadable' };

    let signed: boolean;

    try {
      signed = await crypto.subtle.verify(
        'HMAC',
        await this.key,
        fromBase64Url(signature),
        encoder.encode(body)
      );
    } catch {
      return { status: 'unreadable' };
    }

    if (!signed) return { status: 'foreign' };

    let decoded: unknown;

    try {
      decoded = JSON.parse(new TextDecoder().decode(fromBase64Url(body)));
    } catch {
      return { status: 'unreadable' };
    }

    const parsed = TicketClaimsSchema.safeParse(decoded);

    if (!parsed.success) return { status: 'unreadable' };

    const claims = parsed.data;

    if (claims.exp <= Date.now()) return { status: 'expired' };

    // SAFETY: binding is a TicketBinding, so each of its own keys is a TicketBinding key.
    const bound = (Object.keys(binding) as Array<keyof TicketBinding>).every(
      field => claims[field] === binding[field]
    );

    return { status: bound ? 'valid' : 'mismatch' };
  }
}

/** A person's answer to a pause, read from TanStack's `ctx.inputResponse`. */
export type ApprovalAnswer =
  | { kind: 'none' }
  | { kind: 'approved'; ticket: unknown }
  | { kind: 'declined'; reason?: string }
  | { kind: 'unreadable' };

/** Reads TanStack's `ctx.inputResponse` into one of a closed set of answers. */
export function readApprovalAnswer(inputResponse: unknown): ApprovalAnswer {
  if (inputResponse === undefined) return { kind: 'none' };

  const parsed = InputResponseSchema.safeParse(inputResponse);

  if (!parsed.success) return { kind: 'unreadable' };

  if (parsed.data.status === 'cancelled') return { kind: 'declined' };

  const { decision, reason, ticket } = parsed.data.payload;

  if (decision === 'deny') return { kind: 'declined', ...(reason && { reason }) };

  return { kind: 'approved', ticket };
}

const describeTarget = (target: ToolCallTarget): ComposioApprovalCall =>
  target.kind === 'malformed'
    ? { slug: target.slug, problem: target.reason }
    : { slug: target.slug, arguments: target.arguments };

/** Builds the MCP form request a paused call raises. */
export function approvalRequest(options: {
  toolName: string;
  targets: readonly ToolCallTarget[];
  ticket: string;
  serverMessages?: readonly string[];
  notice?: string;
}): ComposioApprovalRequest {
  const calls = options.targets.map(describeTarget);
  const lines = [
    options.notice,
    `Approve ${options.toolName}? It will run ${calls.map(call => call.slug).join(', ') || 'no tools'}.`,
    ...(options.serverMessages ?? []),
  ].filter((line): line is string => Boolean(line));

  return {
    mode: 'form',
    message: lines.join('\n'),
    requestedSchema: {
      type: 'object',
      properties: {
        decision: {
          type: 'string',
          title: 'Decision',
          oneOf: [
            { const: 'approve', title: 'Approve' },
            { const: 'deny', title: 'Deny' },
          ],
        },
        reason: {
          type: 'string',
          title: 'Reason',
          description: 'Optional note for the assistant when you deny the call',
        },
      },
      required: ['decision'],
    },
    _meta: {
      [COMPOSIO_APPROVAL_META_KEY]: {
        ticket: options.ticket,
        toolName: options.toolName,
        calls,
        ...(options.notice && { notice: options.notice }),
      },
    },
  };
}
