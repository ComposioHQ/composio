/**
 * The SDK's webhook schemas accept every trigger message, connection, trigger-disabled, and
 * session hook payload the platform's webhook contract describes, and cover every field it
 * names in event data and metadata.
 */
import type {
  ComposioConnectedAccountActivatedWebhookPayload,
  ComposioConnectedAccountExpiredWebhookPayload,
  ComposioSessionHookAfterExecuteWebhookPayload,
  ComposioSessionHookBeforeExecuteWebhookPayload,
  ComposioTriggerDisabledWebhookPayload,
  ComposioTriggerMessageV2WebhookPayload,
  ComposioTriggerMessageWebhookPayload,
} from '@composio/client/webhooks';
import type { z } from 'zod/v3';
import type {
  WebhookPayloadV2Schema,
  WebhookTriggerPayloadV3Schema,
} from '../src/types/triggers.types';
import type { SessionWebhookEventSchema } from '../src/types/sessionWebhooks.types';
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

/** `Contract`'s named keys are all in `Schema`'s shape, and `Schema` was found. */
type CoversKeys<Contract, Schema extends z.AnyZodObject> = [Schema] extends [never]
  ? false
  : IsNever<UncoveredKeys<Contract, Schema>>;
/** The member of a discriminated union of zod objects whose `type` is `T`. */
type Variant<Union, T extends string> =
  Union extends z.ZodDiscriminatedUnion<'type', infer Options>
    ? Extract<Options[number], { shape: { type: z.ZodLiteral<T> } }>
    : never;

type V3Schema = typeof WebhookTriggerPayloadV3Schema;
type V2Schema = typeof WebhookPayloadV2Schema;
type ActivatedSchema = typeof ConnectionActivatedEventSchema;
type TriggerDisabledSchema = typeof TriggerDisabledEventSchema;

type BeforeExecute = ComposioSessionHookBeforeExecuteWebhookPayload;
type AfterExecute = ComposioSessionHookAfterExecuteWebhookPayload;
type BeforeExecuteSchema = Variant<typeof SessionWebhookEventSchema, BeforeExecute['type']>;
type AfterExecuteSchema = Variant<typeof SessionWebhookEventSchema, AfterExecute['type']>;
type BeforeToolCall = Extract<BeforeExecute['data'], { type: 'tool_execute' }>;
type BeforeProxyCall = Extract<BeforeExecute['data'], { type: 'proxy_execute' }>;
type AfterToolCall = Extract<AfterExecute['data'], { type: 'tool_execute' }>;
type AfterProxyCall = Extract<AfterExecute['data'], { type: 'proxy_execute' }>;
type BeforeToolCallSchema = Variant<BeforeExecuteSchema['shape']['data'], 'tool_execute'>;
type BeforeProxyCallSchema = Variant<BeforeExecuteSchema['shape']['data'], 'proxy_execute'>;
type AfterToolCallSchema = Variant<AfterExecuteSchema['shape']['data'], 'tool_execute'>;
type AfterProxyCallSchema = Variant<AfterExecuteSchema['shape']['data'], 'proxy_execute'>;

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
  Expect<IsAssignable<BeforeExecute, z.input<BeforeExecuteSchema>>>,
  Expect<IsAssignable<AfterExecute, z.input<AfterExecuteSchema>>>,
  Expect<CoversKeys<BeforeExecute['metadata'], BeforeExecuteSchema['shape']['metadata']>>,
  Expect<CoversKeys<AfterExecute['metadata'], AfterExecuteSchema['shape']['metadata']>>,
  Expect<CoversKeys<BeforeToolCall, BeforeToolCallSchema>>,
  Expect<CoversKeys<BeforeToolCall['tool_call'], BeforeToolCallSchema['shape']['tool_call']>>,
  Expect<CoversKeys<BeforeProxyCall, BeforeProxyCallSchema>>,
  Expect<
    CoversKeys<BeforeProxyCall['http_request'], BeforeProxyCallSchema['shape']['http_request']>
  >,
  Expect<CoversKeys<AfterToolCall, AfterToolCallSchema>>,
  Expect<CoversKeys<AfterToolCall['tool_call'], AfterToolCallSchema['shape']['tool_call']>>,
  Expect<CoversKeys<AfterToolCall['tool_response'], AfterToolCallSchema['shape']['tool_response']>>,
  Expect<CoversKeys<AfterProxyCall, AfterProxyCallSchema>>,
  Expect<CoversKeys<AfterProxyCall['http_request'], AfterProxyCallSchema['shape']['http_request']>>,
  Expect<
    CoversKeys<AfterProxyCall['http_response'], AfterProxyCallSchema['shape']['http_response']>
  >,
];
