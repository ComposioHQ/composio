/**
 * Claude Code gets the same web policy as the other hosts: Codex, Antigravity CLI and Pi all
 * keep their web tools, so Claude's unattended mode allows WebSearch and WebFetch next to Bash.
 * A denied web tool reads to the model like a user policy, which no case asks for.
 */
import { describe, expect, test } from 'bun:test';
import { HOST_DESCRIPTORS } from '../src/hosts/descriptors';

import { turnCommand } from '../src/hosts/invocation';

const command = turnCommand(HOST_DESCRIPTORS.claude, {
  prepared: { modelId: 'claude-haiku-5-5', extraArgs: [] },
  prompt: 'the request',
  sessionId: null,
  remainingBudget: 1,
  wallSeconds: 60,
});

describe('Claude Code runs with its web tools allowed', () => {
  test('the turn allows Bash, WebSearch and WebFetch without asking', () => {
    const args = command.args;

    expect(
      args.slice(args.indexOf('--permission-mode'), args.indexOf('--permission-mode') + 2)
    ).toEqual(['--permission-mode', 'dontAsk']);
    expect(args.filter(arg => arg.startsWith('--allowedTools'))).toEqual([
      '--allowedTools=Bash,WebSearch,WebFetch',
    ]);
  });

  test('the report shows the same tools the turn allows', () => {
    expect(HOST_DESCRIPTORS.claude.permissions.description).toBe(
      'dontAsk + allowedTools=Bash,WebSearch,WebFetch'
    );
  });
});
