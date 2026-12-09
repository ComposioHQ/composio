import type { MetaToolArguments, SessionExecuteMetaModifiers } from '../types/modifiers.types';
import type { ToolExecuteResponse } from '../types/tool.types';

type SessionExecuteModifierContext = {
  toolSlug: string;
  toolkitSlug: string;
  sessionId: string;
};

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
