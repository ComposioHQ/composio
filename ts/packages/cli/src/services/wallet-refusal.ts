import { isWalletBalanceExhausted } from '@composio/client/effect';
import { Option, type Predicate } from 'effect';

export type WalletRefusal = Predicate.Refinement.Out<typeof isWalletBalanceExhausted>;

/** Inspect client errors and their causes without interpreting a tool's returned data. */
export const findWalletRefusal = (error: unknown): Option.Option<WalletRefusal> => {
  let current = error;
  const seen = new Set<Error>();
  while (current instanceof Error && !seen.has(current)) {
    seen.add(current);
    if (isWalletBalanceExhausted(current)) return Option.some(current);
    current = current.cause;
  }
  return Option.none();
};

export type WalletProjectMode = 'consumer' | 'developer';

export type WalletRecoveryAction =
  | {
      readonly kind: 'add-credits' | 'ask-admin-budget' | 'ask-admin' | 'billing';
      readonly workspace: string;
    }
  | { readonly kind: 'manual'; readonly orgId: string; readonly workspace: Option.Option<string> };

export type WalletRecovery = {
  readonly headline: string;
  readonly instruction: string;
  readonly url: Option.Option<string>;
};

type DashboardPage = 'add-funds' | 'budget' | 'billing';

const PAGE_PATHS: Record<DashboardPage, string> = {
  'add-funds': '/~/connect/team/budget?add-funds=true',
  budget: '/~/connect/team/budget',
  billing: '/~/settings/billing',
};

// Names `encodeURIComponent` leaves as path syntax: `.` and `..` would be resolved away, and the
// dashboard routes `~` itself.
const RESERVED_SEGMENTS: ReadonlySet<string> = new Set(['.', '..', '~']);

/**
 * The page of the workspace named `workspace` on the configured dashboard, with the name encoded
 * as one path segment; none when `webURL` is not a plain `http(s)` base URL, or when the name
 * cannot be one segment of its own.
 */
export const walletDashboardUrl = (
  webURL: string,
  workspace: string,
  page: DashboardPage
): Option.Option<string> =>
  Option.fromNullishOr(URL.parse(webURL)).pipe(
    Option.filter(
      url =>
        (url.protocol === 'https:' || url.protocol === 'http:') &&
        !url.username &&
        !url.password &&
        !url.search &&
        !url.hash &&
        workspace.isWellFormed() &&
        !RESERVED_SEGMENTS.has(workspace)
    ),
    Option.map(
      url =>
        `${url.origin}${url.pathname.replace(/\/+$/, '')}/${encodeURIComponent(workspace)}${PAGE_PATHS[page]}`
    )
  );

const destination = {
  'add-credits': 'add-funds',
  'ask-admin-budget': 'budget',
  billing: 'billing',
} as const;

const instructionOf = (action: WalletRecoveryAction): string => {
  switch (action.kind) {
    case 'add-credits':
      return `Add credits to the wallet of the "${action.workspace}" workspace, then retry.`;
    case 'ask-admin-budget':
      return `Only a workspace admin can add credits. Ask an admin of the "${action.workspace}" workspace to add credits to its wallet, then retry.`;
    case 'ask-admin':
      return `Ask an admin of the "${action.workspace}" workspace to add credits to its wallet, then retry.`;
    case 'billing':
      return `If you manage billing for the "${action.workspace}" workspace, add credits on its billing page; otherwise ask a workspace admin to. Then retry.`;
    case 'manual': {
      const workspace = Option.match(action.workspace, {
        onNone: () => `the Composio workspace this call ran in (org ID ${action.orgId})`,
        onSome: name => `the "${name}" Composio workspace (org ID ${action.orgId})`,
      });
      return `Add credits to the wallet of ${workspace} in the Composio dashboard, or ask a workspace admin to, then retry.`;
    }
  }
};

/**
 * The recovery for `action` in the org `orgId`, linking its page on the dashboard at `webURL`.
 * A page the configured dashboard URL cannot link to falls back to the manual direction.
 */
export const walletRecoveryFor = (params: {
  readonly refusal: WalletRefusal;
  readonly action: WalletRecoveryAction;
  readonly orgId: string;
  readonly webURL: string;
}): WalletRecovery => {
  const { action } = params;
  const headline = params.refusal.details.message;
  if (action.kind === 'manual' || action.kind === 'ask-admin') {
    return { headline, instruction: instructionOf(action), url: Option.none() };
  }
  const url = walletDashboardUrl(params.webURL, action.workspace, destination[action.kind]);
  if (Option.isNone(url)) {
    return {
      headline,
      instruction: instructionOf({
        kind: 'manual',
        orgId: params.orgId,
        workspace: Option.some(action.workspace),
      }),
      url,
    };
  }
  return { headline, instruction: instructionOf(action), url };
};

/** The recovery as one text: the message, what to do, and `Open: <url>` on a line of its own. */
export const walletRecoveryText = (recovery: WalletRecovery): string =>
  [recovery.headline, walletRecoveryAction(recovery)].join('\n');

/** What to do and `Open: <url>`, without the message: printed once under the failure itself. */
export const walletRecoveryAction = (recovery: WalletRecovery): string =>
  Option.match(recovery.url, {
    onNone: () => recovery.instruction,
    onSome: url => `${recovery.instruction}\nOpen: ${url}`,
  });
