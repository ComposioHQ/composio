import { expect, test } from 'bun:test';
import { Effect } from 'effect';
import { checkHostPlatform, HOST_DESCRIPTORS } from '../src/hosts/descriptors';
import { turnCommand } from '../src/hosts/invocation';
import type { HostId } from '../src/config';

const prompt = 'Read "one record" & summarize it.';
const session = 'session-123';
const request = {
  prepared: { modelId: 'test-model', extraArgs: ['-c', 'model_provider="first-task"'] },
  prompt,
  remainingBudget: 1.234,
  wallSeconds: 59.95,
};

const cases = [
  {
    id: 'claude',
    stdin: prompt,
    resumeAt: 12,
    resumeArgs: ['--resume', session],
    args: [
      '--print',
      '--model',
      'test-model',
      '--output-format',
      'stream-json',
      '--verbose',
      '--include-hook-events',
      '--permission-mode',
      'dontAsk',
      '--allowedTools=Bash,WebSearch,WebFetch',
      '--max-budget-usd',
      '1.23',
    ],
  },
  {
    id: 'codex',
    stdin: prompt,
    resumeAt: 1,
    resumeArgs: ['resume', session],
    args: [
      'exec',
      '--json',
      '--skip-git-repo-check',
      '-c',
      'sandbox_mode="danger-full-access"',
      '-m',
      'test-model',
      ...request.prepared.extraArgs,
      '-',
    ],
  },
  {
    id: 'pi',
    stdin: undefined,
    resumeAt: 5,
    resumeArgs: ['--session', session],
    args: ['--print', '--mode', 'json', '--model', 'test-model', '--', prompt],
  },
  {
    id: 'agy',
    stdin: undefined,
    resumeAt: 9,
    resumeArgs: ['--conversation', session],
    args: [
      '--print',
      prompt,
      '--output-format',
      'stream-json',
      '--model',
      'test-model',
      '--dangerously-skip-permissions',
      '--print-timeout',
      '59s',
    ],
  },
] as const satisfies ReadonlyArray<{
  readonly id: HostId;
  readonly stdin: string | undefined;
  readonly resumeAt: number;
  readonly resumeArgs: ReadonlyArray<string>;
  readonly args: ReadonlyArray<string>;
}>;

for (const { id, args, stdin, resumeAt, resumeArgs } of cases) {
  test(`${id} keeps its first-turn and resume argv and prompt transport`, () => {
    const descriptor = HOST_DESCRIPTORS[id];
    const first = turnCommand(descriptor, { ...request, sessionId: null });
    const resumed = turnCommand(descriptor, { ...request, sessionId: session });

    expect(first.args).toEqual(args);
    expect(first.stdin).toBe(stdin);
    expect(resumed.args).toEqual([
      ...args.slice(0, resumeAt),
      ...resumeArgs,
      ...args.slice(resumeAt),
    ]);
    expect(resumed.stdin).toBe(stdin);
  });
}

test('platform admission uses the supported operating systems and architectures', async () => {
  const host = HOST_DESCRIPTORS.claude;

  await Effect.runPromise(checkHostPlatform(host, 'darwin', 'arm64'));
  await Effect.runPromise(checkHostPlatform(host, 'linux', 'x64'));
  const unsupportedOs = await Effect.runPromise(
    Effect.flip(checkHostPlatform(host, 'win32', 'x64'))
  );

  expect(unsupportedOs.message).toContain('unsupported platform win32/x64');
  const unsupportedArch = await Effect.runPromise(
    Effect.flip(checkHostPlatform(host, 'linux', 'ia32'))
  );

  expect(unsupportedArch.message).toContain('unsupported platform linux/ia32');
});
