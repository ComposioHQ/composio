import {
  httpActionGeneric,
  type GenericActionCtx,
  type GenericDataModel,
  type HttpRouter,
} from 'convex/server';
import { z } from 'zod';
import type { ComponentApi } from '../component/_generated/component.js';
import {
  capString,
  clampChars,
  DEFAULT_MAX_PAYLOAD_CHARS,
  parseTimestamp,
} from '../component/shared.js';

/** Default replay window for `webhook-timestamp`, in seconds. */
export const DEFAULT_WEBHOOK_TOLERANCE_SECONDS = 300;

// Envelope fields every V3 event carries. Provider-controlled objects
// (`data`, `metadata`) stay loose so new fields never fail verification.
const envelope = { id: z.string(), timestamp: z.string() };

const connectedAccountData = z.looseObject({
  id: z.string(),
  user_id: z.string(),
  status: z.string(),
  toolkit: z.looseObject({ slug: z.string() }),
  auth_config: z.looseObject({ id: z.string() }),
});

/** The four Composio V3 webhook events, validated after the signature check. */
export const ComposioWebhookEventSchema = z.discriminatedUnion('type', [
  z.object({
    ...envelope,
    type: z.literal('composio.trigger.message'),
    metadata: z.looseObject({
      log_id: z.string(),
      trigger_slug: z.string(),
      toolkit_slug: z.string().optional(),
      trigger_id: z.string(),
      connected_account_id: z.string(),
      auth_config_id: z.string().optional(),
      user_id: z.string().nullable(),
    }),
    data: z.record(z.string(), z.unknown()),
  }),
  z.object({
    ...envelope,
    type: z.literal('composio.trigger.disabled'),
    metadata: z.looseObject({}),
    data: z.looseObject({
      id: z.string(),
      connected_account_id: z.string(),
      trigger_name: z.string(),
      user_id: z.string().nullable(),
      disabled_at: z.string().optional(),
      disabled_reason: z.string().optional(),
    }),
  }),
  z.object({
    ...envelope,
    type: z.literal('composio.connected_account.activated'),
    metadata: z.looseObject({}),
    data: connectedAccountData,
  }),
  z.object({
    ...envelope,
    type: z.literal('composio.connected_account.expired'),
    metadata: z.looseObject({}),
    data: connectedAccountData,
  }),
]);

export type ComposioWebhookEvent = z.infer<typeof ComposioWebhookEventSchema>;
export type ComposioWebhookEventType = ComposioWebhookEvent['type'];

type WebhookCtx = GenericActionCtx<GenericDataModel>;

export type WebhookEventHandlers = {
  [Type in ComposioWebhookEventType]?: (
    ctx: WebhookCtx,
    event: Extract<ComposioWebhookEvent, { type: Type }>
  ) => Promise<void> | void;
};

export type RegisterRoutesOptions = {
  /** Route path. Defaults to `/composio/webhook`. */
  path?: string;
  /** Replay window for `webhook-timestamp`, in seconds. Defaults to 300. */
  toleranceSeconds?: number;
  /** Cap for the stored payload, in characters. Defaults to 256,000. */
  maxPayloadChars?: number;
  /** Handlers per event type. Make side effects idempotent by `webhook-id`. */
  events?: WebhookEventHandlers;
  /** Runs for every new event, after the matching `events` handler. */
  onEvent?: (ctx: WebhookCtx, event: ComposioWebhookEvent) => Promise<void> | void;
};

const json = (status: number, body: Record<string, string>) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

const base64ToBytes = (value: string): Uint8Array<ArrayBuffer> | null => {
  try {
    const binary = atob(value);
    const bytes = new Uint8Array(binary.length);

    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);

    return bytes;
  } catch {
    return null;
  }
};

/**
 * Verifies a Standard Webhooks style V3 signature with Web Crypto.
 *
 * The signed content is `${webhookId}.${webhookTimestamp}.${rawBody}`, keyed
 * with the UTF-8 bytes of the secret. `webhook-signature` may hold several
 * space-separated `v1,<base64>` entries during secret rotation; any match
 * passes. `crypto.subtle.verify` compares in constant time.
 */
export const verifyWebhookSignature = async (args: {
  secret: string;
  webhookId: string;
  webhookTimestamp: string;
  signatureHeader: string;
  rawBody: string;
}): Promise<boolean> => {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(args.secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify']
  );
  const content = encoder.encode(`${args.webhookId}.${args.webhookTimestamp}.${args.rawBody}`);

  for (const entry of args.signatureHeader.split(' ')) {
    const [version, value] = entry.split(',', 2);

    if (version !== 'v1' || !value) continue;

    const signature = base64ToBytes(value);

    if (signature && (await crypto.subtle.verify('HMAC', key, signature, content))) return true;
  }

  return false;
};

const isFresh = (webhookTimestamp: string, toleranceSeconds: number): boolean => {
  if (!/^\d+$/.test(webhookTimestamp)) return false;

  const ageSeconds = Math.abs(Date.now() / 1000 - Number(webhookTimestamp));

  return ageSeconds <= toleranceSeconds;
};

const parseJson = (text: string): unknown => {
  try {
    const parsed: unknown = JSON.parse(text);

    return parsed;
  } catch {
    return undefined;
  }
};

/** Columns stored alongside each event so it can be queried by user. */
const eventColumns = (event: ComposioWebhookEvent) => {
  switch (event.type) {
    case 'composio.trigger.message':
      return {
        triggerSlug: event.metadata.trigger_slug,
        toolkitSlug: event.metadata.toolkit_slug,
        triggerId: event.metadata.trigger_id,
        userId: event.metadata.user_id ?? undefined,
        connectedAccountId: event.metadata.connected_account_id,
        authConfigId: event.metadata.auth_config_id,
      };
    case 'composio.trigger.disabled':
      return {
        triggerSlug: event.data.trigger_name,
        triggerId: event.data.id,
        userId: event.data.user_id ?? undefined,
        connectedAccountId: event.data.connected_account_id,
      };
    case 'composio.connected_account.activated':
    case 'composio.connected_account.expired':
      return {
        toolkitSlug: event.data.toolkit.slug,
        userId: event.data.user_id,
        connectedAccountId: event.data.id,
        authConfigId: event.data.auth_config.id,
      };
    default: {
      const unexpected: never = event;

      throw new Error(`Unexpected webhook event: ${JSON.stringify(unexpected)}`);
    }
  }
};

const runTypedHandler = async (
  handlers: WebhookEventHandlers | undefined,
  ctx: WebhookCtx,
  event: ComposioWebhookEvent
) => {
  switch (event.type) {
    case 'composio.trigger.message':
      return handlers?.[event.type]?.(ctx, event);
    case 'composio.trigger.disabled':
      return handlers?.[event.type]?.(ctx, event);
    case 'composio.connected_account.activated':
      return handlers?.[event.type]?.(ctx, event);
    case 'composio.connected_account.expired':
      return handlers?.[event.type]?.(ctx, event);
    default: {
      const unexpected: never = event;

      throw new Error(`Unexpected webhook event: ${JSON.stringify(unexpected)}`);
    }
  }
};

const SUPPORTED_WEBHOOK_EVENT_TYPES = new Set<string>([
  'composio.trigger.message',
  'composio.trigger.disabled',
  'composio.connected_account.activated',
  'composio.connected_account.expired',
]);

const SignedEventEnvelope = z.looseObject({ type: z.string() });

/**
 * Mounts the Composio V3 webhook endpoint on `http`.
 *
 * Order of checks: required headers, timestamp window, signature over the raw
 * body, then JSON and schema validation. Any header, timestamp, or signature
 * failure returns 401 before the body is parsed.
 */
export const registerWebhookRoutes = (
  http: HttpRouter,
  component: ComponentApi,
  resolveSecret: () => string | undefined,
  options: RegisterRoutesOptions = {}
) => {
  const tolerance = options.toleranceSeconds ?? DEFAULT_WEBHOOK_TOLERANCE_SECONDS;

  http.route({
    path: options.path ?? '/composio/webhook',
    method: 'POST',
    handler: httpActionGeneric(async (ctx, request) => {
      const secret = resolveSecret();

      if (!secret) {
        // Convex logs the error and answers 500, so Composio retries once it is set.
        throw new Error(
          '@composio/convex: set the COMPOSIO_WEBHOOK_SECRET environment variable or pass `webhookSecret` to new Composio() to receive webhooks.'
        );
      }

      const webhookId = request.headers.get('webhook-id');
      const webhookTimestamp = request.headers.get('webhook-timestamp');
      const signatureHeader = request.headers.get('webhook-signature');

      if (!webhookId || !webhookTimestamp || !signatureHeader) {
        return json(401, { error: 'Missing webhook signature headers' });
      }

      if (!isFresh(webhookTimestamp, tolerance)) {
        return json(401, { error: 'Webhook timestamp is outside the tolerance window' });
      }

      const rawBody = await request.text();
      const verified = await verifyWebhookSignature({
        secret,
        webhookId,
        webhookTimestamp,
        signatureHeader,
        rawBody,
      });

      if (!verified) return json(401, { error: 'Invalid webhook signature' });

      const parsedJson = parseJson(rawBody);
      const parsed = ComposioWebhookEventSchema.safeParse(parsedJson);

      if (!parsed.success) {
        const envelopeResult = SignedEventEnvelope.safeParse(parsedJson);

        if (
          envelopeResult.success &&
          !SUPPORTED_WEBHOOK_EVENT_TYPES.has(envelopeResult.data.type)
        ) {
          return json(202, { status: 'ignored' });
        }

        return json(400, { error: 'Unsupported or malformed webhook event' });
      }

      const event = parsed.data;
      const maxChars = clampChars(options.maxPayloadChars, DEFAULT_MAX_PAYLOAD_CHARS);
      const capped = capString(rawBody, maxChars);
      const eventTimestampMs = parseTimestamp(event.timestamp, Number.NaN);
      const recorded = await ctx.runMutation(component.webhooks.recordWebhookEvent, {
        webhookId,
        eventType: event.type,
        // Convex drops `undefined` fields when it serializes arguments.
        ...eventColumns(event),
        payloadJson: capped.json,
        truncated: capped.truncated,
        ...(Number.isNaN(eventTimestampMs) ? {} : { eventTimestampMs }),
        ...(options.maxPayloadChars !== undefined && { maxPayloadChars: options.maxPayloadChars }),
      });

      if (recorded.status !== 'claimed') {
        switch (recorded.status) {
          case 'completed':
            return json(200, { status: 'duplicate' });
          case 'inFlight':
            return json(503, { status: 'in_flight' });
          case 'stale':
            return json(202, { status: 'ignored' });
        }
      }

      const claim = { eventId: recorded.eventId, claimedAt: recorded.claimedAt };

      try {
        await runTypedHandler(options.events, ctx, event);
        await options.onEvent?.(ctx, event);
      } catch (error) {
        await ctx.runMutation(component.webhooks.releaseWebhookEvent, claim);
        throw error;
      }

      if (!(await ctx.runMutation(component.webhooks.completeWebhookEvent, claim))) {
        return json(503, { status: 'superseded' });
      }

      return json(202, { status: 'accepted' });
    }),
  });
};
