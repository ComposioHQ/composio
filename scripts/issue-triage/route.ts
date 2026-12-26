import type { JevAnswers, SdkArea } from './jev.ts';
import { SDK_AREAS } from './jev.ts';

export const SUPPORT_LABEL = 'support';
export const TRIAGE_LABEL = 'triage';
export const REDIRECT_PENDING = 'triage: redirect pending';
export const REDIRECTED = 'support: redirected';
export const NEEDS_HUMAN = 'support: needs human';
export const SUPPORT_STATE_LABELS = [REDIRECTED, NEEDS_HUMAN] as const;
export type SupportStateLabel = (typeof SUPPORT_STATE_LABELS)[number];
// Left by the old Plain forwarding; issues carrying them are left alone.
export const LEGACY_FORWARD_LABELS = ['support: forwarded', 'support: forward failed'] as const;

export const LABEL_METADATA = {
  [SUPPORT_LABEL]: { color: '0e8a16', description: 'Needs support team follow-up' },
  [REDIRECT_PENDING]: {
    color: 'cfd3d7',
    description: 'Redirect started; apply can finish it on retry',
  },
  [REDIRECTED]: { color: 'cfd3d7', description: 'Redirected to the dashboard Support page' },
  [NEEDS_HUMAN]: {
    color: 'fbca04',
    description: 'Support signal unclear; needs maintainer triage',
  },
} satisfies Readonly<Record<string, { readonly color: string; readonly description: string }>>;
export const ASSIGNEES: Readonly<Record<SdkArea, readonly string[]>> = {
  docs: ['Sushmithamallesh'],
  py: ['jkomyno'],
  ts: ['jkomyno'],
  cli: [],
};

export const DASHBOARD_SUPPORT_URL = 'https://dashboard.composio.dev/~/org/support';
export const SUPPORT_EMAIL = 'support@composio.dev';
export const SECURITY_EMAIL = 'security@composio.dev';
// Deterministic marker so a retried redirect can detect that its comment was already posted.
export const REDIRECT_MARKER = '<!-- composio-support-redirected -->';
export const REDIRECT_COMMENT = [
  REDIRECT_MARKER,
  `Thanks for reporting this. We're taking a look, but this looks like a support request, and you're more likely to get a faster response by emailing ${SUPPORT_EMAIL} or opening a ticket from the Support page in your Composio dashboard: ${DASHBOARD_SUPPORT_URL}. Tickets filed there are tied to your account, so the team can inspect your connections and logs and reply directly.`,
  '',
  `If this is a security concern, please don't share details in a public issue. Email ${SECURITY_EMAIL} instead.`,
  '',
  'This repository is only for issues with the code in it, such as the SDKs, the CLI, and the docs. If you believe this is not a support request, reply here and this issue will be reopened for a maintainer to look at.',
].join('\n');

export const TOOL_REQUEST_COMMENT = [
  '🤖 beep boop — hey, I think this is a tool request! Please file it at https://request.composio.dev/boards/tool-requests so the team can track and prioritize it.',
  '',
  "I've tagged this as `tool-request` and closed it here.",
  '',
  'If you think I got this wrong, feel free to reopen the issue.',
].join('\n');

export const MISSING_DETAILS_COMMENT =
  '🤖 Automated triage note: this issue is missing details needed to investigate it. Please add the steps to reproduce, the expected and actual behavior, your environment (package or CLI version, runtime, OS), and any relevant logs or screenshots. This automated note cannot reply in a conversation.';

// Historical calibration reported recall 0.955, precision against SDK-labeled negatives 0.922, and 0 false redirects.
// Re-score the cohort with title and body only before comparing with these figures.
// Every boundary uses >= so a score equal to a threshold activates that branch.
export const THRESHOLDS = {
  // Catches account-only login/org issues (#3321 at 0.80, #5173 at 0.78) above the highest hosted issue (#3930 at 0.76).
  accountRedirect: 0.78,
  // Holds borderline account-vs-hosted issues (0.65–0.77) for human triage instead of auto-closing.
  accountUnclear: 0.65,
  // Redirects clear hosted toolkit and backend defects to support while keeping the unclear band small.
  hostedRedirect: 0.6,
  // Holds moderate hosted signals (0.50–0.59) in support: needs human for maintainer review.
  hostedUnclear: 0.5,
  // Minimum choice probability to assign an SDK area label (90/91 agreement on non-support SDK issues).
  sdkArea: 0.5,
  // Bar for adding the bug label.
  isBug: 0.5,
  // Bar for adding feature-request and protecting feature requests from tool-request auto-close.
  featureRequest: 0.5,
  // Bar for labeling tool-request and closing with the request-board note when neither bug nor feature-request.
  newToolkit: 0.7,
  // Bar for posting the fixed missing-details note on non-support, non-tool-request issues.
  missingDetails: 0.65,
} as const;

export type Thresholds = Readonly<{ [K in keyof typeof THRESHOLDS]: number }>;

export type TriageEvent =
  | { readonly type: 'opened' | 'reopened' | 'edited' | 'author-comment' | 'dispatch' }
  | { readonly type: 'labeled'; readonly label: string };
export type IssueContext = {
  readonly labels: readonly string[];
  readonly state: 'open' | 'closed';
  readonly closedByWorkflow: boolean;
  readonly rerun?: boolean;
  /** The reporter replied after the redirect comment; read only on reruns. */
  readonly handedOff?: boolean;
};
export type ClassificationInput =
  | { readonly kind: 'answers'; readonly answers: JevAnswers }
  | { readonly kind: 'failed' }
  | { readonly kind: 'none' };
export type TriageAction =
  | { readonly type: 'add-label' | 'remove-label'; readonly label: string }
  | { readonly type: 'add-assignees'; readonly assignees: readonly string[] }
  | { readonly type: 'comment'; readonly body: string }
  | { readonly type: 'close'; readonly reason?: 'completed' | 'not_planned' }
  | { readonly type: 'reopen' };

export const isSupportStateLabel = (label: string): label is SupportStateLabel =>
  (SUPPORT_STATE_LABELS as readonly string[]).includes(label);

const add = (label: string): TriageAction => ({ type: 'add-label', label });
const remove = (label: string): TriageAction => ({ type: 'remove-label', label });
const addMissing = (labels: readonly string[], label: string): TriageAction[] =>
  labels.includes(label) ? [] : [add(label)];
const removePresent = (labels: readonly string[], label: string): TriageAction[] =>
  labels.includes(label) ? [remove(label)] : [];

/** Moves the issue into exactly one support state. */
const moveTo = (labels: readonly string[], target: SupportStateLabel): TriageAction[] => [
  ...addMissing(labels, SUPPORT_LABEL),
  ...labels.filter(label => isSupportStateLabel(label) && label !== target).map(remove),
  ...addMissing(labels, target),
];
/** Hands a redirected issue to a maintainer; the pending marker may have been added after `labels` was read. */
const handoff = (labels: readonly string[]): TriageAction[] => [
  ...moveTo(labels, NEEDS_HUMAN),
  remove(REDIRECT_PENDING),
  ...removePresent(labels, TRIAGE_LABEL),
];
const redirect = (labels: readonly string[]): TriageAction[] => [
  ...moveTo(labels, REDIRECTED),
  { type: 'comment', body: REDIRECT_COMMENT },
  { type: 'close', reason: 'not_planned' },
  ...removePresent(labels, TRIAGE_LABEL),
];

// An explicit maintainer request: the triage label or a numbered dispatch.
const isTriageRequest = (event: TriageEvent) =>
  event.type === 'dispatch' || (event.type === 'labeled' && event.label === TRIAGE_LABEL);

export function needsClassification(event: TriageEvent, labels: readonly string[]): boolean {
  if (event.type === 'author-comment') return false;

  if (LEGACY_FORWARD_LABELS.some(label => labels.includes(label))) return false;

  const states = labels.filter(isSupportStateLabel);
  // Triage on needs human requests a fresh classification; a redirect is preserved.

  if (isTriageRequest(event)) return states.every(label => label === NEEDS_HUMAN);

  if (event.type === 'labeled') return false;

  return !labels.includes(SUPPORT_LABEL) && states.length === 0;
}

/** Support bands, checked in order: the first answer at or above its threshold decides the state. */
const SUPPORT_BANDS = [
  { signal: 'account_specific', threshold: 'accountRedirect', state: REDIRECTED },
  { signal: 'account_specific', threshold: 'accountUnclear', state: NEEDS_HUMAN },
  { signal: 'hosted_problem', threshold: 'hostedRedirect', state: REDIRECTED },
  { signal: 'hosted_problem', threshold: 'hostedUnclear', state: NEEDS_HUMAN },
] as const satisfies ReadonlyArray<{
  signal: keyof JevAnswers;
  threshold: keyof Thresholds;
  state: SupportStateLabel;
}>;

function supportState(
  answers: JevAnswers,
  labels: readonly string[],
  canClose: boolean,
  thresholds: Thresholds
) {
  const band = SUPPORT_BANDS.find(
    ({ signal, threshold }) => answers[signal] >= thresholds[threshold]
  );

  if (!band && !labels.includes(SUPPORT_LABEL)) return null;

  const state = band?.state ?? (labels.includes(NEEDS_HUMAN) ? NEEDS_HUMAN : REDIRECTED);
  // Only an opened issue or an explicit request may close; anything else waits for a human.

  return state === REDIRECTED && !canClose ? NEEDS_HUMAN : state;
}

function pickSdkArea(probabilities: JevAnswers['sdk_area'], threshold: number): SdkArea | null {
  const best = SDK_AREAS.reduce((left, right) =>
    probabilities[right] > probabilities[left] ? right : left
  );

  return probabilities[best] >= threshold && probabilities[best] >= probabilities.none
    ? best
    : null;
}

/** Bug, area, feature-request, tool-request, and missing-details handling for a classified issue. */
function issueTriage(
  answers: JevAnswers,
  labels: readonly string[],
  isSupport: boolean,
  canClose: boolean,
  thresholds: Thresholds
): TriageAction[] {
  const isBug = answers.is_bug >= thresholds.isBug;
  const isFeatureRequest = answers.feature_request >= thresholds.featureRequest;
  const area = pickSdkArea(answers.sdk_area, thresholds.sdkArea);
  const toolRequest =
    !isSupport &&
    !isBug &&
    !isFeatureRequest &&
    !area &&
    answers.new_toolkit >= thresholds.newToolkit;
  // Like the tool-request note, it posts only when the issue opens or a maintainer asks, so an
  // edit or a rerun of an already-triaged issue never repeats it.
  const missingDetails =
    !isSupport && !toolRequest && canClose && answers.missing_details >= thresholds.missingDetails;

  return [
    ...(isBug ? addMissing(labels, 'bug') : []),
    ...(area ? addMissing(labels, area) : []),
    ...(area && ASSIGNEES[area].length > 0
      ? [{ type: 'add-assignees' as const, assignees: ASSIGNEES[area] }]
      : []),
    ...(toolRequest ? addMissing(labels, 'tool-request') : []),
    ...(toolRequest && canClose
      ? [
          { type: 'comment' as const, body: TOOL_REQUEST_COMMENT },
          { type: 'close' as const, reason: 'not_planned' as const },
        ]
      : []),
    ...(!isBug && isFeatureRequest ? addMissing(labels, 'feature-request') : []),
    ...(missingDetails ? [{ type: 'comment' as const, body: MISSING_DETAILS_COMMENT }] : []),
  ];
}

/**
 * A reporter's reply hands a redirect to a maintainer: one the workflow closed, or an open one
 * still marked pending because a close or an earlier handoff was interrupted.
 */
function replyRecovery({ labels, state, closedByWorkflow }: IssueContext): TriageAction[] {
  const resumable =
    labels.includes(REDIRECTED) &&
    (state === 'closed' ? closedByWorkflow : labels.includes(REDIRECT_PENDING));

  if (!resumable) return [];

  return [...(state === 'closed' ? [{ type: 'reopen' as const }] : []), ...handoff(labels)];
}

/** Without fresh answers: clear a reopened redirect, or redirect an issue a maintainer labeled `support`. */
function withoutAnswers(event: TriageEvent, labels: readonly string[]): TriageAction[] {
  if (event.type === 'reopened') return removePresent(labels, REDIRECT_PENDING);
  // A redirect still marked pending was interrupted, so a rerun of the label's job finishes it.

  const manualRedirect =
    event.type === 'labeled' &&
    event.label === SUPPORT_LABEL &&
    labels.includes(SUPPORT_LABEL) &&
    (!labels.includes(REDIRECTED) || labels.includes(REDIRECT_PENDING));

  return manualRedirect ? redirect(labels) : [];
}

export function route(
  event: TriageEvent,
  issue: IssueContext,
  input: ClassificationInput,
  thresholds: Thresholds = THRESHOLDS
): TriageAction[] {
  const { labels } = issue;
  const unfinishedRedirect = labels.includes(REDIRECTED) && labels.includes(REDIRECT_PENDING);

  if (event.type === 'author-comment') return replyRecovery(issue);

  if (issue.state === 'closed') {
    // A rerun only finishes the cleanup of a redirect it already closed.
    const cleanup = issue.rerun === true && issue.closedByWorkflow && unfinishedRedirect;

    return cleanup ? [...removePresent(labels, TRIAGE_LABEL), remove(REDIRECT_PENDING)] : [];
  }
  // A rerun replays an event from before the reporter's reply, so it completes that handoff instead of
  // redirecting again. A new maintainer request is not a rerun and may still reclassify.

  if (issue.rerun === true && issue.handedOff === true) return handoff(labels);

  if (input.kind === 'failed') return addMissing(labels, TRIAGE_LABEL);

  const explicit = isTriageRequest(event);
  const canClose = event.type === 'opened' || explicit;

  if (canClose && unfinishedRedirect) return redirect(labels);

  if (input.kind === 'none') return withoutAnswers(event, labels);

  // A redirect is preserved, and so is a handoff to a maintainer unless one asks for a fresh classification.
  const kept = labels.includes(REDIRECTED) || (!explicit && labels.includes(NEEDS_HUMAN));
  const state = kept ? null : supportState(input.answers, labels, canClose, thresholds);

  if (state === REDIRECTED) return redirect(labels);

  return [
    ...(state === NEEDS_HUMAN ? moveTo(labels, NEEDS_HUMAN) : []),
    ...issueTriage(input.answers, labels, state !== null || kept, canClose, thresholds),
    ...removePresent(labels, TRIAGE_LABEL),
  ];
}
