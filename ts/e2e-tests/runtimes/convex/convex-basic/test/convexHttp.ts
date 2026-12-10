import { getFunctionName, type FunctionArgs, type FunctionReference } from 'convex/server';
import { z } from 'zod';

/**
 * Calls Convex functions through the deployment's public HTTP API
 * (`POST /api/{query,mutation,action}`). With the admin key it can call
 * internal functions, the way the dashboard and `npx convex run` do.
 */

const FunctionResult = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('success'),
    value: z.unknown(),
    logLines: z.array(z.string()).default([]),
  }),
  z.object({
    status: z.literal('error'),
    errorMessage: z.string(),
    errorData: z.unknown().optional(),
  }),
]);

export type FunctionResult = z.infer<typeof FunctionResult>;

type Kind = 'query' | 'mutation' | 'action';

export const createConvexCaller = (url: string, adminKey: string) => {
  const call = async <Ref extends FunctionReference<Kind, 'public' | 'internal'>>(
    kind: Ref['_type'],
    ref: Ref,
    args: FunctionArgs<Ref>,
    auth: 'admin' | 'anonymous' = 'admin'
  ): Promise<FunctionResult> => {
    const response = await fetch(`${url}/api/${kind}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(auth === 'admin' && { authorization: `Convex ${adminKey}` }),
      },
      body: JSON.stringify({ path: getFunctionName(ref), args, format: 'json' }),
    });

    return FunctionResult.parse(await response.json());
  };

  /** Runs a function as admin and parses its return value with `schema`. */
  const value = async <Ref extends FunctionReference<Kind, 'public' | 'internal'>, T>(
    kind: Ref['_type'],
    ref: Ref,
    args: FunctionArgs<Ref>,
    schema: z.ZodType<T>
  ): Promise<T> => {
    const result = await call(kind, ref, args);

    if (result.status === 'error') {
      throw new Error(`${getFunctionName(ref)} failed: ${result.errorMessage}`);
    }

    return schema.parse(result.value);
  };

  return { call, value };
};
