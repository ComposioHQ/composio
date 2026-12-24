import { Predicate } from 'effect';
import {
  extractApiErrorDetails,
  extractMessage,
  type ApiErrorDetails,
} from 'src/utils/api-error-extraction';
import { guessToolkitFromToolSlug } from 'src/utils/toolkit-from-tool-slug';
import { DashboardToolExecutionError } from 'src/services/dashboard-tool-execution';

const NO_CONNECTION_SLUGS: ReadonlySet<string> = new Set([
  'ActionExecute_ConnectedAccountNotFound',
  'ToolRouterV2_NoActiveConnection',
]);

export const normalizeCliError = (error: unknown): unknown => {
  let current: unknown = error;
  const seen = new Set<unknown>();

  while (Predicate.isObject(current) && !seen.has(current)) {
    seen.add(current);

    if (current instanceof Error) {
      return current;
    }

    if (Predicate.hasProperty(current, 'error')) {
      current = current.error;
      continue;
    }

    if (Predicate.hasProperty(current, 'cause')) {
      current = current.cause;
      continue;
    }

    break;
  }

  return current;
};

export const isNoConnectionSlug = (slug: string | undefined | null): boolean =>
  slug != null && NO_CONNECTION_SLUGS.has(slug);

export const isNoActiveConnectionApiError = (
  details: { code?: number; slug?: string } | undefined
): boolean => details?.code === 4302 || isNoConnectionSlug(details?.slug);

/** The command tree the failing command ran in; connections do not carry over between the two. */
type ConnectionTree = 'root' | 'dev';

/**
 * The link command of the tree the failure happened in. A root-tree link
 * connects the consumer user, which leaves a `dev` command failing as before.
 */
const linkStep = (toolkit: string, tree: ConnectionTree): string =>
  tree === 'dev'
    ? `Run \`composio dev connected-accounts link ${toolkit}\` (with the same \`--user-id\`, if you passed one), then retry.`
    : `Run \`composio link ${toolkit}\`, then retry.`;

export const buildNoActiveConnectionMessage = (params: {
  readonly toolkit?: string;
  readonly toolSlug?: string;
  readonly tree?: ConnectionTree;
}) => {
  const tree = params.tree ?? 'root';

  if (params.toolkit) {
    return `No active connection found for toolkit "${params.toolkit}". ${linkStep(params.toolkit, tree)}`;
  }

  if (params.toolSlug) {
    // Best-effort fallback for callers that could not resolve the toolkit.
    // `guessToolkitFromToolSlug` returns the whole slug lowercased when there
    // is no underscore, so keep the explicit 'composio' guard for the
    // bare-slug case.
    const toolkit = guessToolkitFromToolSlug(params.toolSlug);

    if (toolkit && toolkit !== 'composio') {
      return `No active connection found for toolkit "${toolkit}". ${linkStep(toolkit, tree)}`;
    }
  }

  return 'No active connection found for this tool call. Link the required toolkit/app, then retry.';
};

export class ComposioNoActiveConnectionError extends Error {
  readonly details: unknown;
  readonly apiDetails?: ApiErrorDetails;
  readonly toolkit?: string;
  readonly toolSlug?: string;
  readonly tree: ConnectionTree;

  constructor(params: {
    readonly details: unknown;
    readonly apiDetails?: ApiErrorDetails;
    readonly toolkit?: string;
    readonly toolSlug?: string;
    readonly tree?: ConnectionTree;
  }) {
    super(
      buildNoActiveConnectionMessage({
        toolkit: params.toolkit,
        toolSlug: params.toolSlug,
        tree: params.tree,
      })
    );
    this.name = 'ComposioNoActiveConnectionError';
    this.details = params.details;
    this.apiDetails = params.apiDetails;
    this.toolkit = params.toolkit;
    this.toolSlug = params.toolSlug;
    this.tree = params.tree ?? 'root';
  }
}

export const mapComposioError = (params: {
  readonly error: unknown;
  readonly toolkit?: string;
  readonly toolSlug?: string;
  /** The tree of the command reporting the failure; the root tree when omitted. */
  readonly tree?: ConnectionTree;
}) => {
  const normalized = normalizeCliError(params.error);
  const apiDetails =
    extractApiErrorDetails(params.error) ??
    (normalized instanceof ComposioNoActiveConnectionError ? normalized.apiDetails : undefined);
  const slugValue = apiDetails?.slug;

  if (
    normalized instanceof ComposioNoActiveConnectionError ||
    isNoActiveConnectionApiError(apiDetails)
  ) {
    const tree = params.tree ?? 'root';
    // The executor raises this error without knowing the tree; the command
    // that reports it does, and its message has to name that tree's link.
    const mapped =
      normalized instanceof ComposioNoActiveConnectionError
        ? normalized.tree === tree
          ? normalized
          : new ComposioNoActiveConnectionError({
              details: normalized.details,
              apiDetails: normalized.apiDetails,
              toolkit: normalized.toolkit ?? params.toolkit,
              toolSlug: normalized.toolSlug ?? params.toolSlug,
              tree,
            })
        : new ComposioNoActiveConnectionError({
            details: apiDetails ?? params.error,
            apiDetails,
            toolkit: params.toolkit,
            toolSlug: params.toolSlug,
            tree,
          });

    return {
      normalized: mapped,
      apiDetails,
      slugValue,
      message: mapped.message,
      override: {
        kind: 'no_active_connection' as const,
        error: mapped,
      },
    };
  }

  return {
    normalized,
    apiDetails,
    slugValue,
    message:
      // Its own message names the Dashboard and what to do next; the cause it
      // wraps (a transport or decode failure) does not.
      normalized instanceof DashboardToolExecutionError
        ? normalized.message
        : (extractMessage(apiDetails) ?? extractMessage(normalized) ?? 'Unknown error'),
    override: null,
  };
};

export const mapOnlyComposioOverrideError = (params: {
  readonly error: unknown;
  readonly toolkit?: string;
  readonly toolSlug?: string;
}): unknown => {
  const mapped = mapComposioError(params);

  return mapped.override ? mapped.normalized : params.error;
};
