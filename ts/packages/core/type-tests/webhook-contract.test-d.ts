/**
 * The SDK's webhook schemas accept every trigger message, connection, and trigger-disabled
 * payload the platform's webhook contract describes, and cover every field it names in
 * trigger data and event metadata.
 */
import type {
  ComposioConnectedAccountActivatedWebhookPayload,
  ComposioConnectedAccountExpiredWebhookPayload,
  ComposioTriggerDisabledWebhookPayload,
  ComposioTriggerMessageV2WebhookPayload,
  ComposioTriggerMessageWebhookPayload,
} from '@composio/client/webhooks';
import type { z } from 'zod/v3';
import type {
  WebhookPayloadV2Schema,
  WebhookTriggerPayloadV3Schema,
} from '../src/types/triggers.types';
import type {
  ConnectionActivatedEventSchema,
  ConnectionExpiredEventSchema,
  TriggerDisabledEventSchema,
} from '../src/types/webhookEvents.types';

type Expect<T extends true> = T;
type IsAssignable<From, To> = [From] extends [To] ? true : false;
type IsNever<T> = [T] extends [never] ? true : false;
/** The named keys of `T`, without its index signature. */
type NamedKeys<T> = keyof { [K in keyof T as string extends K ? never : K]: T[K] };
type UncoveredKeys<Contract, Schema extends z.AnyZodObject> = Exclude<
  NamedKeys<Contract>,
  keyof Schema['shape']
>;

type V3Schema = typeof WebhookTriggerPayloadV3Schema;
type V2Schema = typeof WebhookPayloadV2Schema;
type ActivatedSchema = typeof ConnectionActivatedEventSchema;
type TriggerDisabledSchema = typeof TriggerDisabledEventSchema;

export type ContractChecks = [
  Expect<IsAssignable<ComposioTriggerMessageWebhookPayload, z.input<V3Schema>>>,
  Expect<IsAssignable<ComposioTriggerMessageV2WebhookPayload, z.input<V2Schema>>>,
  Expect<
    IsAssignable<
      ComposioConnectedAccountExpiredWebhookPayload,
      z.input<typeof ConnectionExpiredEventSchema>
    >
  >,
  Expect<
    IsNever<
      UncoveredKeys<ComposioTriggerMessageWebhookPayload['metadata'], V3Schema['shape']['metadata']>
    >
  >,
  Expect<
    IsNever<
      UncoveredKeys<ComposioTriggerMessageV2WebhookPayload['data'], V2Schema['shape']['data']>
    >
  >,
  Expect<IsAssignable<ComposioConnectedAccountActivatedWebhookPayload, z.input<ActivatedSchema>>>,
  Expect<IsAssignable<ComposioTriggerDisabledWebhookPayload, z.input<TriggerDisabledSchema>>>,
  Expect<
    IsNever<
      UncoveredKeys<
        ComposioConnectedAccountActivatedWebhookPayload['metadata'],
        ActivatedSchema['shape']['metadata']
      >
    >
  >,
  Expect<
    IsNever<
      UncoveredKeys<
        ComposioTriggerDisabledWebhookPayload['data'],
        TriggerDisabledSchema['shape']['data']
      >
    >
  >,
  Expect<
    IsNever<
      UncoveredKeys<
        ComposioTriggerDisabledWebhookPayload['metadata'],
        TriggerDisabledSchema['shape']['metadata']
      >
    >
  >,
];
