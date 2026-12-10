import { expect, test } from 'bun:test';
import { Effect, Result } from 'effect';
import type { EvaluationCase } from '../src/core/case';
import { evaluate } from '../src/core/evaluate';
import { decodeRecording, recordTrace, replayGrade } from '../src/core/recording';
import type { ModelTurn } from '../src/core/trace';

const kase: EvaluationCase<{ readonly passed: boolean }> = {
  id: 'look-up-status',
  userTurns: ['What is the status?'],
  guard: name => (name === 'get_status' ? { allow: true } : { allow: false, reason: 'read only' }),
  grade: trace =>
    Effect.sync(() => {
      const executed = trace.events.some(
        event => event.type === 'tool' && event.outcome === 'executed'
      );
      const grounded = trace.events.some(event => event.type === 'final' && event.text === 'Ready');

      return { passed: executed && grounded };
    }),
};
const modelTurn: ModelTurn = {
  text: '',
  toolCalls: [],
  stop: 'end',
  observedModelId: 'scripted',
  usage: { inputTokens: 0, outputTokens: 0 },
};

test('a standalone case can evaluate tools, record redacted evidence, and regrade it', async () => {
  const result = await Effect.runPromise(
    evaluate(kase, {
      conversation: {
        user: () =>
          Effect.succeed({
            ...modelTurn,
            stop: 'tool_use',
            toolCalls: [{ id: 'lookup', name: 'get_status', arguments: {} }],
          }),
        toolResults: results =>
          Effect.succeed({ ...modelTurn, text: results[0]?.content.split(' ')[0] ?? '' }),
      },
      session: {
        tools: Effect.succeed([
          { name: 'get_status', description: 'Read status', inputSchema: {} },
        ]),
        execute: () => Effect.succeed({ content: 'Ready private-value', successful: true }),
      },
      limits: { maxModelCallsPerTurn: 3, variantWallTimeMs: 1_000, maxVariantCost: 0 },
      costOf: () => 0,
    })
  );
  const recorded = recordTrace(kase, result.trace, trace => ({
    events: trace.events.map(event =>
      event.type === 'tool' ? { ...event, result: 'Ready' } : event
    ),
  }));
  const text = JSON.stringify(recorded);

  expect(text).not.toContain('private-value');
  const decoded = await Effect.runPromise(decodeRecording(text));
  const replayed = await Effect.runPromise(replayGrade(kase, decoded));

  expect(replayed.passed).toBe(true);
  expect(result.verdict).toEqual(Result.succeed(replayed));
  const wrongCase = await Effect.runPromise(
    Effect.flip(replayGrade({ ...kase, id: 'different-case' }, decoded))
  );

  expect(wrongCase).toMatchObject({ expected: 'different-case', recorded: kase.id });
});
