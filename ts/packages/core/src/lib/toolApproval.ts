/**
 * @fileoverview Framework-neutral pieces for gating tool calls on a person's approval.
 *
 * Providers use them to decide which calls must wait for approval, including
 * the app calls nested inside a Composio meta tool, and to answer the
 * approval questions a session asks when its "Ask first" policy fires.
 */
import type { ToolRouterInputRequest } from '../errors/ToolRouterErrors';
import type { ToolRouterInputResponse } from '../types/toolRouter.types';
import { z } from 'zod';
import { LOCAL_TOOL_PREFIX } from '../models/CustomTool';

const MULTI_EXECUTE_TOOL_SLUG = 'COMPOSIO_MULTI_EXECUTE_TOOL';

// These meta tools run model-written code or raw HTTP against any connected
// app, so a slug list cannot tell which action they take.
const OPAQUE_TOOL_SLUGS: ReadonlySet<string> = new Set([
  'COMPOSIO_REMOTE_WORKBENCH',
  'COMPOSIO_REMOTE_BASH_TOOL',
  'COMPOSIO_PROXY_EXECUTE',
]);

/**
 * One action a tool call would take.
 *
 * - `tool`: a call to a single tool, direct or nested in a multi-execute batch.
 * - `opaque`: a meta tool whose effect a slug cannot describe (remote workbench,
 *   remote bash, proxy execute).
 * - `malformed`: a multi-execute call whose arguments cannot be read.
 *
 * @experimental
 */
export type ToolCallTarget =
  | { kind: 'tool'; slug: string; arguments: Record<string, unknown> }
  | { kind: 'opaque'; slug: string; arguments: Record<string, unknown> }
  | { kind: 'malformed'; slug: string; reason: string };

/**
 * Which tool calls need a person's approval: a list of tool slugs, or a
 * predicate over each target a call would run.
 *
 * @experimental
 */
export type ToolApprovalPolicy = readonly string[] | ((target: ToolCallTarget) => boolean);

/** A person's answer to an approval prompt. @experimental */
export type ToolApprovalDecision = 'approve' | 'deny';

const BatchInput = z.object({ tools: z.array(z.unknown()) });
const BatchItem = z.object({
  tool_slug: z.string(),
  arguments: z.record(z.string(), z.unknown()).catch({}),
});
const DecisionChoice = z.object({ const: z.string() });
const DecisionForm = z.object({
  properties: z.object({
    decision: z.object({
      oneOf: z.array(z.unknown()).optional().catch(undefined),
      enum: z.array(z.unknown()).optional().catch(undefined),
    }),
  }),
});

const classify = (slug: string, args: Record<string, unknown>): ToolCallTarget =>
  OPAQUE_TOOL_SLUGS.has(slug)
    ? { kind: 'opaque', slug, arguments: args }
    : { kind: 'tool', slug, arguments: args };

/**
 * Lists the actions a tool call would take. A `COMPOSIO_MULTI_EXECUTE_TOOL`
 * call yields one target per nested tool; any other call yields one target.
 * Slugs are upper-cased.
 *
 * @experimental
 */
export function toolCallTargets(
  toolSlug: string,
  input: Record<string, unknown>
): ToolCallTarget[] {
  const slug = toolSlug.toUpperCase();

  if (slug !== MULTI_EXECUTE_TOOL_SLUG) return [classify(slug, input)];

  const batch = BatchInput.safeParse(input);

  if (!batch.success) {
    return [{ kind: 'malformed', slug, reason: '`tools` is not an array' }];
  }

  return batch.data.tools.map((raw, index): ToolCallTarget => {
    const item = BatchItem.safeParse(raw);

    if (!item.success) {
      return { kind: 'malformed', slug, reason: `\`tools[${index}]\` has no tool_slug` };
    }

    const nestedSlug = item.data.tool_slug.toUpperCase();
    const args = item.data.arguments;

    // A batch inside a batch hides its tools from a slug list, so treat it like
    // the other meta tools whose action a slug cannot describe.
    return nestedSlug === MULTI_EXECUTE_TOOL_SLUG
      ? { kind: 'opaque', slug: nestedSlug, arguments: args }
      : classify(nestedSlug, args);
  });
}

// A custom tool is exposed as LOCAL_[TOOLKIT_]SLUG and also runs under its
// original SLUG, so either spelling in a policy matches a call made with the
// other. Matching on the suffix can over-match, which only adds a prompt.
const slugMatches = (listed: string, called: string): boolean => {
  if (listed === called) return true;

  const listedIsLocal = listed.startsWith(LOCAL_TOOL_PREFIX);
  const calledIsLocal = called.startsWith(LOCAL_TOOL_PREFIX);

  if (calledIsLocal && !listedIsLocal) return called.endsWith(`_${listed}`);

  if (listedIsLocal && !calledIsLocal) return listed.endsWith(`_${called}`);

  return false;
};

/**
 * Returns the targets that need a person's approval under `policy`.
 *
 * Malformed targets always need approval. With a slug list, opaque targets
 * need approval too, and tool slugs match case-insensitively; a custom tool
 * matches by its `LOCAL_` name or its original slug. A predicate decides for
 * every target that is not malformed.
 *
 * @experimental
 */
export function targetsRequiringApproval(
  targets: readonly ToolCallTarget[],
  policy: ToolApprovalPolicy
): ToolCallTarget[] {
  if (typeof policy === 'function') {
    return targets.filter(target => target.kind === 'malformed' || policy(target));
  }

  const listed = policy.map(slug => slug.toUpperCase());

  return targets.filter(
    target => target.kind !== 'tool' || listed.some(slug => slugMatches(slug, target.slug))
  );
}

const decisionChoices = (request: ToolRouterInputRequest): string[] => {
  const form = DecisionForm.safeParse(request.requestedSchema);

  if (!form.success) return [];

  const { oneOf, enum: values } = form.data.properties.decision;

  if (oneOf) {
    return oneOf.flatMap(choice => {
      const parsed = DecisionChoice.safeParse(choice);

      return parsed.success ? [parsed.data.const] : [];
    });
  }

  return (values ?? []).flatMap(value => {
    const parsed = z.string().safeParse(value);

    return parsed.success ? [parsed.data] : [];
  });
};

/**
 * Answers a session's approval questions with one decision.
 *
 * Approve is sent as `approve`, never `always_approve`, so one prompt grants
 * one call. Deny declines each question. Returns `undefined` when any question
 * is not an approval form offering `approve`, because a single decision cannot
 * answer it.
 *
 * @experimental
 */
export function answerInputRequests(
  requests: Readonly<Record<string, ToolRouterInputRequest>>,
  decision: ToolApprovalDecision
): Record<string, ToolRouterInputResponse> | undefined {
  const entries = Object.entries(requests);

  if (entries.length === 0) return undefined;

  if (
    entries.some(
      ([, request]) => request.mode !== 'form' || !decisionChoices(request).includes('approve')
    )
  ) {
    return undefined;
  }

  const answer: ToolRouterInputResponse =
    decision === 'approve'
      ? { action: 'accept', content: { decision: 'approve' } }
      : { action: 'decline' };

  return Object.fromEntries(entries.map(([id]) => [id, answer]));
}
