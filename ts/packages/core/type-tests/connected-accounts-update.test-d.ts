/**
 * Type-level tests for `composio.connectedAccounts.update()`.
 *
 * These fail the build (tsconfig.type-tests.json) when the runtime schema
 * drifts from the generated client's PATCH body, or when the overloads start
 * accepting a status change mixed with an alias or credential update.
 */
import type { ConnectedAccountPatchParams } from '@composio/client/resources/connected-accounts';
import type { z } from 'zod/v3';
import {
  PatchConnectedAccountParamsSchema,
  type Composio,
  type PatchConnectedAccountParams,
  type UpdateConnectedAccountParams,
} from '../src';

type Equals<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;

const schemaMatchesClient: Equals<
  z.infer<typeof PatchConnectedAccountParamsSchema>,
  Omit<ConnectedAccountPatchParams, 'experimental'>
> = true;
void schemaMatchesClient;

declare const composio: Composio;

async function calls(): Promise<void> {
  const patchParams: PatchConnectedAccountParams = { alias: 'work' };
  const patched: { success: boolean; id: string; status: string } =
    await composio.connectedAccounts.update('ca_1', patchParams);

  void patched;
  await composio.connectedAccounts.update('ca_1', {
    connection: { state: { authScheme: 'API_KEY', val: { generic_api_key: 'key' } } },
  });

  const statusParams: UpdateConnectedAccountParams = { enabled: false };
  const legacy: { success: boolean } = await composio.connectedAccounts.update(
    'ca_1',
    statusParams
  );

  void legacy;

  // @ts-expect-error a status change cannot be mixed with an alias update
  await composio.connectedAccounts.update('ca_1', { enabled: true, alias: 'work' });

  const mixed = { enabled: true, alias: 'work' };

  // @ts-expect-error not even through a widened variable
  await composio.connectedAccounts.update('ca_1', mixed);

  await composio.connectedAccounts.update('ca_1', {
    // @ts-expect-error experimental belongs to updateAcl()
    experimental: { acl_config_for_shared: { allow_all_users: true } },
  });
}

void calls;
