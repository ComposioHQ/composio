/**
 * @internal
 * One provider-facing session call runs its configured `beforeExecute` once on the
 * full input before dispatch, and `afterExecute` once on the returned result.
 *
 * The `COMPOSIO_MULTI_EXECUTE_TOOL` batch, a directly dispatched local tool, and an
 * ordinary remote session tool all share this so that contract cannot drift between
 * them, and so a batch's remote sub-call never applies the modifiers a second time.
 */
import type { MetaToolArguments, SessionExecuteMetaModifiers } from '../types/modifiers.types';
import type { ToolExecuteResponse } from '../types/tool.types';

/** The tool identity a provider-facing session call reports to its modifiers. */
export type SessionExecuteModifierContext = {
  /** Canonical slug of the tool the provider sees, not the caller's spelling. */
  toolSlug: string;
  /** Toolkit the emitted schema advertises, or `'custom'` for a standalone local tool. */
  toolkitSlug: string;
  sessionId: string;
};

/**
 * Apply the session execution modifiers around `execute`.
 *
 * A rejected hook rejects the call: `execute` does not run when `beforeExecute`
 * rejects, and the hook's own error reaches the caller untouched.
 */
export async function executeWithSessionModifiers(
  modifiers: SessionExecuteMetaModifiers | undefined,
  context: SessionExecuteModifierContext,
  params: MetaToolArguments,
  execute: (params: MetaToolArguments) => Promise<ToolExecuteResponse>
): Promise<ToolExecuteResponse> {
  const modifiedParams = modifiers?.beforeExecute
    ? await modifiers.beforeExecute({ ...context, params })
    : params;

  const result = await execute(modifiedParams);

  return modifiers?.afterExecute ? await modifiers.afterExecute({ ...context, result }) : result;
}
