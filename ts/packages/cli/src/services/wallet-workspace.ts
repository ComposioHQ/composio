import type { ComposioClientShape } from '@composio/client/effect';
import type { SessionRetrieveInfoResponse } from '@composio/client/resources/auth';
import type { OrgListResponse } from '@composio/client/resources/org';
import { Effect, Option } from 'effect';
import { idempotent, validated } from './composio-request';
import {
  walletRecoveryFor,
  type WalletProjectMode,
  type WalletRecovery,
  type WalletRecoveryAction,
  type WalletRefusal,
} from './wallet-refusal';

export type WalletRefusalContext = {
  readonly orgId: string;
  readonly projectMode: WalletProjectMode;
};

type Organization = OrgListResponse['organizations'][number];

const readOptions = { ...idempotent, ...validated };

const listOrganizations = (client: ComposioClientShape) =>
  Effect.gen(function* () {
    const organizations: Organization[] = [];
    const seen = new Set<string>();
    let cursor: string | undefined;
    do {
      const page = yield* client.org.list({ limit: 100, cursor }, readOptions);
      organizations.push(...page.organizations);
      cursor = page.next_cursor ?? undefined;
      if (cursor && seen.has(cursor)) return Option.none();
      if (cursor) seen.add(cursor);
    } while (cursor);
    return Option.some(organizations);
  });

const manual = (orgId: string, workspace = Option.none<string>()): WalletRecoveryAction => ({
  kind: 'manual',
  orgId,
  workspace,
});

const actionFor = (
  { orgId, projectMode }: WalletRefusalContext,
  session: SessionRetrieveInfoResponse,
  organizations: ReadonlyArray<Organization>
): WalletRecoveryAction => {
  const org = session.project?.org;
  // The dashboard routes by case-insensitive name. Session scope uses the nano ID in
  // project.org.id, while project.org_id holds an unrelated database UUID.
  if (org?.id !== orgId || !org.name.trim()) return manual(orgId);
  const workspace = org.name;
  const matching = organizations.filter(
    item => item.name.toLowerCase() === workspace.toLowerCase()
  );
  if (matching.length !== 1 || matching[0]?.id !== orgId || matching[0].name !== workspace) {
    return manual(orgId, Option.some(workspace));
  }

  const role = session.org_member.role.trim().toUpperCase();
  if (role === 'VIEWER') return { kind: 'ask-admin', workspace };
  if (role === 'ADMIN' || role === 'DEVELOPER' || role === 'MEMBER') {
    if (projectMode === 'developer') return { kind: 'billing', workspace };
    return { kind: role === 'ADMIN' ? 'add-credits' : 'ask-admin-budget', workspace };
  }
  return manual(orgId, Option.some(workspace));
};

const verifyWalletWorkspace = (client: ComposioClientShape, context: WalletRefusalContext) => {
  const fallback = manual(context.orgId);
  return Effect.all(
    [
      listOrganizations(client),
      client.auth.session.retrieveInfo({ ...readOptions, headers: { 'x-org-id': context.orgId } }),
    ],
    { concurrency: 2 }
  ).pipe(
    Effect.map(([organizations, session]) =>
      Option.match(organizations, {
        onNone: () => fallback,
        onSome: list => actionFor(context, session, list),
      })
    ),
    // A slow or failed billing lookup must leave the original execution failure visible.
    Effect.timeout('2 seconds'),
    Effect.catch(() => Effect.succeed(fallback)),
    Effect.catchDefect(() => Effect.succeed(fallback))
  );
};

/**
 * The recovery for a wallet refusal, linking pages of the dashboard at `webURL`. Called only after
 * the refusal; with no client (no user key, or one the CLI could not build), the manual direction.
 */
export const walletRecoveryWith = (params: {
  readonly client: Option.Option<ComposioClientShape>;
  readonly refusal: WalletRefusal;
  readonly context: WalletRefusalContext;
  readonly webURL: string;
}): Effect.Effect<WalletRecovery> =>
  Option.match(params.client, {
    onNone: () => Effect.succeed(manual(params.context.orgId)),
    onSome: client => verifyWalletWorkspace(client, params.context),
  }).pipe(
    Effect.map(action =>
      walletRecoveryFor({
        refusal: params.refusal,
        action,
        orgId: params.context.orgId,
        webURL: params.webURL,
      })
    )
  );
