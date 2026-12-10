/** Arguments are passed directly to the host process as argv. */
export const argument = {
  model: { slot: 'model' },
  prompt: { slot: 'prompt' },
  resume: { slot: 'resume' },
  permissions: { slot: 'permissions' },
  extra: { slot: 'extra' },
  budget: { slot: 'budget' },
  timeout: { slot: 'timeout' },
} as const;

type Slot = (typeof argument)[keyof typeof argument];

export interface HostInvocation {
  readonly args: ReadonlyArray<string | Slot>;
  readonly prompt: 'stdin' | 'argument';
  /** The words that precede the session ID. Omitted from the first turn. */
  readonly resume: ReadonlyArray<string>;
}

export interface HostPermissions {
  /** What the host's sandbox is configured to enforce. */
  readonly sandbox: 'host-default' | 'danger-full-access' | 'none';
  /** Null when the host uses its own tool set without an explicit list. */
  readonly preApprovedTools: {
    readonly flag: string;
    readonly names: ReadonlyArray<string>;
  } | null;
  readonly args: ReadonlyArray<string>;
  readonly description: string;
}

export interface TurnRequest {
  readonly prepared: {
    readonly modelId: string;
    readonly extraArgs: ReadonlyArray<string>;
  };
  readonly prompt: string;
  readonly sessionId: string | null;
  readonly remainingBudget: number;
  readonly wallSeconds: number;
}

export const turnCommand = (
  host: { readonly invocation: HostInvocation; readonly permissions: HostPermissions },
  request: TurnRequest
): { readonly args: ReadonlyArray<string>; readonly stdin?: string } => {
  const { invocation, permissions } = host;
  const values: Record<Slot['slot'], ReadonlyArray<string>> = {
    model: [request.prepared.modelId],
    prompt: [request.prompt],
    resume: request.sessionId === null ? [] : [...invocation.resume, request.sessionId],
    permissions:
      permissions.preApprovedTools === null
        ? permissions.args
        : [
            ...permissions.args,
            `${permissions.preApprovedTools.flag}=${permissions.preApprovedTools.names.join(',')}`,
          ],
    extra: request.prepared.extraArgs,
    budget: [request.remainingBudget.toFixed(2)],
    timeout: [`${Math.max(1, Math.floor(request.wallSeconds))}s`],
  };
  const args = invocation.args.flatMap(arg => (typeof arg === 'string' ? [arg] : values[arg.slot]));

  return invocation.prompt === 'stdin' ? { args, stdin: request.prompt } : { args };
};
