import { expect, test } from 'bun:test';
import { parseAgentHookInput } from 'src/services/agent-hook-input';

test.each(['', '   '])('a blank session_id (%p) names no session', sessionId => {
  expect(
    parseAgentHookInput(JSON.stringify({ session_id: sessionId }), 'claude').sessionId
  ).toBeUndefined();
});

test('a session_id names the session', () => {
  expect(parseAgentHookInput('{"session_id":"chat-1"}', 'codex').sessionId).toBe('chat-1');
});
