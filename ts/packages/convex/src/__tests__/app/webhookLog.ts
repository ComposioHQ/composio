import type { ComposioWebhookEvent } from '../../client/index.js';

/** Events the test webhook handlers saw, in order. */
export const handled: { handler: string; event: ComposioWebhookEvent }[] = [];

/** Event ids whose first delivery throws inside the handler, to test retries. */
export const failOnceIds = new Set<string>();
