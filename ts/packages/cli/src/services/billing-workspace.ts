import type { ComposioClientShape } from '@composio/client/effect';
import type { OrgListResponse } from '@composio/client/resources/org';
import { Effect, Option, Schema } from 'effect';
import { decode, idempotent, validated } from './composio-request';
import type { BillingRecovery, BillingRefusal } from './billing-refusal';

export type BillingRefusalContext = {
  readonly orgId: string;
  readonly projectMode: 'consumer' | 'developer';
};

type Organization = OrgListResponse['organizations'][number];
type BillingReason = BillingRefusal['details']['code'];
type WorkspaceRole = 'ADMIN' | 'DEVELOPER' | 'MEMBER' | 'VIEWER';

const BillingSession = Schema.Struct({
  project: Schema.NullOr(
    Schema.Struct({
      org: Schema.Struct({
        id: Schema.String,
        name: Schema.String,
        plan: Schema.optional(Schema.String),
      }),
    })
  ),
  org_member: Schema.Struct({ role: Schema.String }),
});

type BillingWorkspace =
  | {
      readonly kind: 'verified';
      readonly name: string;
      readonly role: WorkspaceRole;
      readonly plan?: string;
    }
  | { readonly kind: 'unverified'; readonly name?: string };

const PAGES = {
  addFunds: '/~/connect/team/budget?add-funds=true',
  budget: '/~/connect/team/budget',
  billing: '/~/settings/billing',
  members: '/~/settings/members',
} as const;

type BillingAction = {
  readonly instruction: string;
  readonly page: keyof typeof PAGES;
};

const PAID_PLANS: ReadonlySet<string> = new Set(['STARTER', 'GROWTH', 'ENTERPRISE', 'PRO']);
// URL path syntax left unescaped by encodeURIComponent.
const RESERVED_SEGMENTS: ReadonlySet<string> = new Set(['.', '..', '~']);

export const billingDashboardUrl = (
  webURL: string,
  name: string,
  page: BillingAction['page']
): string | undefined => {
  const url = URL.parse(webURL);

  if (
    !url ||
    (url.protocol !== 'https:' && url.protocol !== 'http:') ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !name.isWellFormed() ||
    RESERVED_SEGMENTS.has(name)
  ) {
    return undefined;
  }

  return `${url.origin}${url.pathname.replace(/\/+$/, '')}/${encodeURIComponent(name)}${PAGES[page]}`;
};

const listOrganizations = (client: ComposioClientShape) =>
  Effect.gen(function* () {
    const organizations: Organization[] = [];
    const seen = new Set<string>();

    let cursor: string | undefined;

    do {
      const page = yield* client.org.list({ limit: 100, cursor }, { ...idempotent, ...validated });

      organizations.push(...page.organizations);
      cursor = page.next_cursor ?? undefined;

      if (cursor && seen.has(cursor)) return Option.none();

      if (cursor) seen.add(cursor);
    } while (cursor);

    return Option.some(organizations);
  });

const matchWorkspace = (
  orgId: string,
  session: typeof BillingSession.Type,
  organizations: ReadonlyArray<Organization>
): BillingWorkspace => {
  const org = session.project?.org;

  // The dashboard routes by case-insensitive name. project.org.id is the org nano ID.
  if (org?.id !== orgId || !org.name.trim()) return { kind: 'unverified' };

  const matching = organizations.filter(item => item.name.toLowerCase() === org.name.toLowerCase());

  if (matching.length !== 1 || matching[0]?.id !== orgId || matching[0].name !== org.name) {
    return { kind: 'unverified', name: org.name };
  }

  const role = session.org_member.role.trim().toUpperCase();

  if (role !== 'ADMIN' && role !== 'DEVELOPER' && role !== 'MEMBER' && role !== 'VIEWER') {
    return { kind: 'unverified', name: org.name };
  }

  return { kind: 'verified', name: org.name, role, plan: org.plan?.trim().toUpperCase() };
};

const verifyBillingWorkspace = (client: ComposioClientShape, orgId: string) => {
  const fallback = { kind: 'unverified' } as const;

  return Effect.all(
    [
      listOrganizations(client),
      client.auth.session
        .retrieveInfo({ ...idempotent, headers: { 'x-org-id': orgId } })
        .pipe(Effect.flatMap(decode(BillingSession, { operation: 'auth.session.retrieveInfo' }))),
    ],
    { concurrency: 2 }
  ).pipe(
    Effect.map(([organizations, session]) =>
      Option.match(organizations, {
        onNone: () => fallback,
        onSome: list => matchWorkspace(orgId, session, list),
      })
    ),
    // Keep the original execution failure visible if the follow-up reads stall.
    Effect.timeout('2 seconds'),
    Effect.catch(() => Effect.succeed(fallback)),
    Effect.catchDefect(() => Effect.succeed(fallback))
  );
};

const adminTask = (
  reason: BillingReason,
  projectMode: BillingRefusalContext['projectMode'],
  plan?: string
): string => {
  switch (reason) {
    case 5509:
      return 'upgrade to Pro in Billing';
    case 5510:
      return 'review the spend limit in Billing';
    case 5508:
      if (projectMode === 'consumer') return 'add credits to the wallet';

      if (plan === 'HOBBY') return 'upgrade to Pro in Billing before buying credits';

      return plan && PAID_PLANS.has(plan)
        ? 'add credits on the billing page'
        : 'check the plan and wallet options in Billing';
  }
};

const actionFor = (
  reason: BillingReason,
  projectMode: BillingRefusalContext['projectMode'],
  { name, role, plan }: Extract<BillingWorkspace, { kind: 'verified' }>
): BillingAction => {
  if (reason === 5508 && projectMode === 'consumer' && role !== 'VIEWER') {
    return role === 'ADMIN'
      ? {
          instruction: `Add credits to the wallet of the "${name}" workspace, then retry.`,
          page: 'addFunds',
        }
      : {
          instruction: `Claim the free $2 starter credit for the "${name}" workspace if available. If it has already been claimed, ask a workspace admin to add credits.`,
          page: 'budget',
        };
  }

  const task = adminTask(reason, projectMode, plan);

  return role === 'ADMIN'
    ? { instruction: `In the "${name}" workspace, ${task}, then retry.`, page: 'billing' }
    : {
        instruction: `Ask an admin of the "${name}" workspace to ${task}, then retry.`,
        page: 'members',
      };
};

export const billingRecoveryWith = (params: {
  readonly client: Option.Option<ComposioClientShape>;
  readonly refusal: BillingRefusal;
  readonly context: BillingRefusalContext;
  readonly webURL: string;
}): Effect.Effect<BillingRecovery> => {
  const { orgId, projectMode } = params.context;
  const { code, message: headline } = params.refusal.details;

  return Option.match(params.client, {
    onNone: () => Effect.succeed<BillingWorkspace>({ kind: 'unverified' }),
    onSome: client => verifyBillingWorkspace(client, orgId),
  }).pipe(
    Effect.map(workspace => {
      if (workspace.kind === 'verified') {
        const { instruction, page } = actionFor(code, projectMode, workspace);
        const url = billingDashboardUrl(params.webURL, workspace.name, page);

        if (url !== undefined) return { headline, instruction, url };
      }

      const label =
        workspace.name === undefined
          ? `the Composio workspace this call ran in (org ID ${orgId})`
          : `the "${workspace.name}" Composio workspace (org ID ${orgId})`;

      return {
        headline,
        instruction: `Open ${label} in the Composio dashboard and ask a workspace admin to ${adminTask(code, projectMode)}.`,
      };
    })
  );
};
