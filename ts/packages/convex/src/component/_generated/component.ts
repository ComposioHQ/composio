/* eslint-disable */
/**
 * Generated `ComponentApi` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type { FunctionReference } from "convex/server";

/**
 * A utility for referencing a Convex component's exposed API.
 *
 * Useful when expecting a parameter like `components.myComponent`.
 * Usage:
 * ```ts
 * async function myFunction(ctx: QueryCtx, component: ComponentApi) {
 *   return ctx.runQuery(component.someFile.someQuery, { ...args });
 * }
 * ```
 */
export type ComponentApi<Name extends string | undefined = string | undefined> =
  {
    connections: {
      createConnectLink: FunctionReference<
        "action",
        "internal",
        {
          alias?: string;
          apiKey: string;
          baseURL?: string;
          callbackUrl?: string;
          target:
            | { authConfigId: string; kind: "authConfig" }
            | {
                config?: {
                  authConfigs?: Record<string, string>;
                  connectedAccounts?: Record<string, Array<string>>;
                  manageConnections?:
                    | boolean
                    | {
                        callbackUrl?: string;
                        enable?: boolean;
                        waitForConnections?: boolean;
                      };
                  multiAccount?: {
                    enable?: boolean;
                    maxAccountsPerToolkit?: number;
                    requireExplicitSelection?: boolean;
                  };
                  preload?: "all" | Array<string>;
                  sessionPreset?: "direct_tools";
                  tags?: Array<
                    | "readOnlyHint"
                    | "createHint"
                    | "updateHint"
                    | "destructiveHint"
                    | "idempotentHint"
                    | "openWorldHint"
                  >;
                  toolkits?:
                    | Array<string>
                    | { enable: Array<string> }
                    | { disable: Array<string> };
                  tools?: Record<
                    string,
                    | Array<string>
                    | { enable: Array<string> }
                    | { disable: Array<string> }
                  >;
                  workbench?: {
                    autoOffloadThreshold?: number;
                    enable?: boolean;
                  };
                };
                kind: "toolkit";
                sessionId?: string;
                toolkit: string;
              };
          userId: string;
        },
        { connectedAccountId: string; redirectUrl: string; status: string },
        Name
      >;
      disconnectAccount: FunctionReference<
        "action",
        "internal",
        {
          apiKey: string;
          baseURL?: string;
          connectedAccountId: string;
          deleteLocal?: boolean;
          revokeOnDelete?: boolean;
          userId: string;
        },
        { revokeJobId: string | null; success: boolean },
        Name
      >;
      expireStaleConnections: FunctionReference<
        "mutation",
        "internal",
        { batchSize?: number; maxAgeMs?: number },
        { expiredCount: number; hasMore: boolean },
        Name
      >;
      listConnections: FunctionReference<
        "query",
        "internal",
        { status?: string; toolkitSlug?: string; userId: string },
        Array<{
          authConfigId?: string;
          connectedAccountId: string;
          createdAt: number;
          redirectUrl?: string;
          status: string;
          toolkitSlug: string;
          updatedAt: number;
          userId: string;
        }>,
        Name
      >;
      syncConnection: FunctionReference<
        "action",
        "internal",
        {
          apiKey: string;
          baseURL?: string;
          connectedAccountId: string;
          userId: string;
        },
        {
          authConfigId?: string;
          connectedAccountId: string;
          createdAt: number;
          redirectUrl?: string;
          status: string;
          toolkitSlug: string;
          updatedAt: number;
          userId: string;
        },
        Name
      >;
      syncUserConnections: FunctionReference<
        "action",
        "internal",
        {
          apiKey: string;
          baseURL?: string;
          statuses?: Array<
            | "INITIALIZING"
            | "INITIATED"
            | "ACTIVE"
            | "FAILED"
            | "EXPIRED"
            | "INACTIVE"
            | "REVOKED"
          >;
          toolkitSlugs?: Array<string>;
          userId: string;
        },
        {
          connections: Array<{
            authConfigId?: string;
            connectedAccountId: string;
            createdAt: number;
            redirectUrl?: string;
            status: string;
            toolkitSlug: string;
            updatedAt: number;
            userId: string;
          }>;
          removedCount: number;
        },
        Name
      >;
    };
    sessions: {
      executeSessionTool: FunctionReference<
        "action",
        "internal",
        {
          account?: string;
          apiKey: string;
          argumentsJson?: string;
          baseURL?: string;
          inputResponsesJson?: string;
          maxOutputChars?: number;
          requestState?: string;
          sessionId: string;
          toolSlug: string;
          userId: string;
        },
        | {
            dataJson: string;
            error: string | null;
            logId: string | null;
            resultType: "completed" | "failed";
            successful: boolean;
            truncated: boolean;
          }
        | {
            logId: string | null;
            message: string;
            reason: string;
            reasonJson: string;
            resultType: "blocked";
          }
        | {
            inputRequestsJson: string;
            requestState: string | null;
            resultType: "input_required";
            truncated: boolean;
          },
        Name
      >;
      getOrCreateSession: FunctionReference<
        "action",
        "internal",
        {
          apiKey: string;
          baseURL?: string;
          config?: {
            authConfigs?: Record<string, string>;
            connectedAccounts?: Record<string, Array<string>>;
            manageConnections?:
              | boolean
              | {
                  callbackUrl?: string;
                  enable?: boolean;
                  waitForConnections?: boolean;
                };
            multiAccount?: {
              enable?: boolean;
              maxAccountsPerToolkit?: number;
              requireExplicitSelection?: boolean;
            };
            preload?: "all" | Array<string>;
            sessionPreset?: "direct_tools";
            tags?: Array<
              | "readOnlyHint"
              | "createHint"
              | "updateHint"
              | "destructiveHint"
              | "idempotentHint"
              | "openWorldHint"
            >;
            toolkits?:
              | Array<string>
              | { enable: Array<string> }
              | { disable: Array<string> };
            tools?: Record<
              string,
              | Array<string>
              | { enable: Array<string> }
              | { disable: Array<string> }
            >;
            workbench?: { autoOffloadThreshold?: number; enable?: boolean };
          };
          forceNew?: boolean;
          userId: string;
        },
        { configKey: string; created: boolean; sessionId: string },
        Name
      >;
      getSession: FunctionReference<
        "query",
        "internal",
        {
          config?: {
            authConfigs?: Record<string, string>;
            connectedAccounts?: Record<string, Array<string>>;
            manageConnections?:
              | boolean
              | {
                  callbackUrl?: string;
                  enable?: boolean;
                  waitForConnections?: boolean;
                };
            multiAccount?: {
              enable?: boolean;
              maxAccountsPerToolkit?: number;
              requireExplicitSelection?: boolean;
            };
            preload?: "all" | Array<string>;
            sessionPreset?: "direct_tools";
            tags?: Array<
              | "readOnlyHint"
              | "createHint"
              | "updateHint"
              | "destructiveHint"
              | "idempotentHint"
              | "openWorldHint"
            >;
            toolkits?:
              | Array<string>
              | { enable: Array<string> }
              | { disable: Array<string> };
            tools?: Record<
              string,
              | Array<string>
              | { enable: Array<string> }
              | { disable: Array<string> }
            >;
            workbench?: { autoOffloadThreshold?: number; enable?: boolean };
          };
          userId: string;
        },
        {
          configKey: string;
          createdAt: number;
          sessionId: string;
          updatedAt: number;
          userId: string;
        } | null,
        Name
      >;
      invalidateSession: FunctionReference<
        "mutation",
        "internal",
        {
          allConfigs?: boolean;
          config?: {
            authConfigs?: Record<string, string>;
            connectedAccounts?: Record<string, Array<string>>;
            manageConnections?:
              | boolean
              | {
                  callbackUrl?: string;
                  enable?: boolean;
                  waitForConnections?: boolean;
                };
            multiAccount?: {
              enable?: boolean;
              maxAccountsPerToolkit?: number;
              requireExplicitSelection?: boolean;
            };
            preload?: "all" | Array<string>;
            sessionPreset?: "direct_tools";
            tags?: Array<
              | "readOnlyHint"
              | "createHint"
              | "updateHint"
              | "destructiveHint"
              | "idempotentHint"
              | "openWorldHint"
            >;
            toolkits?:
              | Array<string>
              | { enable: Array<string> }
              | { disable: Array<string> };
            tools?: Record<
              string,
              | Array<string>
              | { enable: Array<string> }
              | { disable: Array<string> }
            >;
            workbench?: { autoOffloadThreshold?: number; enable?: boolean };
          };
          userId: string;
        },
        { deletedCount: number },
        Name
      >;
      listSessionTools: FunctionReference<
        "action",
        "internal",
        {
          apiKey: string;
          baseURL?: string;
          sessionId: string;
          userId?: string;
        },
        Array<{
          description: string;
          inputParametersJson: string;
          name: string;
          slug: string;
          toolkitSlug: string;
        }>,
        Name
      >;
    };
    tools: {
      executeTool: FunctionReference<
        "action",
        "internal",
        {
          apiKey: string;
          argumentsJson?: string;
          baseURL?: string;
          connectedAccountId?: string;
          maxOutputChars?: number;
          text?: string;
          toolSlug: string;
          userId?: string;
          version?: string;
        },
        {
          dataJson: string;
          error: string | null;
          logId: string | null;
          successful: boolean;
          truncated: boolean;
        },
        Name
      >;
      getTool: FunctionReference<
        "action",
        "internal",
        {
          apiKey: string;
          baseURL?: string;
          toolSlug: string;
          version?: string;
        },
        {
          description: string;
          inputParametersJson: string;
          name: string;
          noAuth: boolean;
          outputParametersJson: string;
          slug: string;
          tags: Array<string>;
          toolkitSlug: string;
          version: string;
        },
        Name
      >;
      listTools: FunctionReference<
        "action",
        "internal",
        {
          apiKey: string;
          baseURL?: string;
          cursor?: string;
          limit?: number;
          search?: string;
          tags?: Array<string>;
          toolSlugs?: Array<string>;
          toolkitSlug?: string;
        },
        {
          items: Array<{
            description: string;
            inputParametersJson: string;
            name: string;
            slug: string;
            toolkitSlug: string;
          }>;
          nextCursor: string | null;
        },
        Name
      >;
    };
    triggers: {
      createTrigger: FunctionReference<
        "action",
        "internal",
        {
          apiKey: string;
          baseURL?: string;
          connectedAccountId?: string;
          slug: string;
          triggerConfigJson?: string;
          userId: string;
          version?: string;
        },
        {
          fallbackReason: string | null;
          pollingInterval: number | null;
          triggerId: string;
          type: string | null;
        },
        Name
      >;
      deleteTrigger: FunctionReference<
        "action",
        "internal",
        { apiKey: string; baseURL?: string; triggerId: string; userId: string },
        { triggerId: string },
        Name
      >;
      disableTrigger: FunctionReference<
        "action",
        "internal",
        { apiKey: string; baseURL?: string; triggerId: string; userId: string },
        { status: "disable"; triggerId: string },
        Name
      >;
      enableTrigger: FunctionReference<
        "action",
        "internal",
        { apiKey: string; baseURL?: string; triggerId: string; userId: string },
        { status: "enable"; triggerId: string },
        Name
      >;
      listActiveTriggers: FunctionReference<
        "action",
        "internal",
        {
          apiKey: string;
          baseURL?: string;
          connectedAccountIds?: Array<string>;
          cursor?: string;
          limit?: number;
          showDisabled?: boolean;
          triggerIds?: Array<string>;
          triggerNames?: Array<string>;
          userIds?: Array<string>;
        },
        {
          items: Array<{
            connectedAccountId: string;
            disabledAt: string | null;
            triggerConfigJson: string;
            triggerId: string;
            triggerSlug: string;
            type: string;
            updatedAt: string;
            userId: string;
            version: string;
          }>;
          nextCursor: string | null;
        },
        Name
      >;
      listTriggerTypes: FunctionReference<
        "action",
        "internal",
        {
          apiKey: string;
          baseURL?: string;
          cursor?: string;
          limit?: number;
          toolkitSlugs?: Array<string>;
        },
        {
          items: Array<{
            configJson: string;
            description: string;
            instructions: string;
            name: string;
            payloadJson: string;
            slug: string;
            toolkitSlug: string;
            type: string;
            version: string;
          }>;
          nextCursor: string | null;
        },
        Name
      >;
    };
    webhooks: {
      completeWebhookEvent: FunctionReference<
        "mutation",
        "internal",
        { claimedAt: number; eventId: string },
        boolean,
        Name
      >;
      listTriggerEvents: FunctionReference<
        "query",
        "internal",
        { limit?: number; userId: string },
        Array<{
          connectedAccountId?: string;
          eventId: string;
          eventType: string;
          payloadJson: string;
          receivedAt: number;
          toolkitSlug?: string;
          triggerId?: string;
          triggerSlug?: string;
          truncated: boolean;
          userId?: string;
          webhookId: string;
        }>,
        Name
      >;
      pruneTriggerEvents: FunctionReference<
        "mutation",
        "internal",
        { batchSize?: number; olderThanMs?: number },
        { deletedCount: number; hasMore: boolean },
        Name
      >;
      recordWebhookEvent: FunctionReference<
        "mutation",
        "internal",
        {
          authConfigId?: string;
          connectedAccountId?: string;
          eventTimestampMs?: number;
          eventType: string;
          maxPayloadChars?: number;
          payloadJson: string;
          toolkitSlug?: string;
          triggerId?: string;
          triggerSlug?: string;
          truncated?: boolean;
          userId?: string;
          webhookId: string;
        },
        | { claimedAt: number; eventId: string; status: "claimed" }
        | { status: "completed" | "inFlight" | "stale" },
        Name
      >;
      releaseWebhookEvent: FunctionReference<
        "mutation",
        "internal",
        { claimedAt: number; eventId: string },
        null,
        Name
      >;
    };
  };
