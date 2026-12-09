import { describe, expect, it } from '@voila.dev/effect-bun-test';
import { Effect, Option } from 'effect';
import { parseAgentHookInput, readAgentHookInput } from 'src/services/agent-hook-input';
import { makeStreamStdin, Stdin } from 'src/services/stdin';
import { PassThrough } from 'node:stream';

describe('parseAgentHookInput', () => {
  it('reads the string fields of a hook payload', () => {
    const raw = JSON.stringify({
      session_id: 'abc',
      source: 'compact',
      prompt: 'hello',
      hook_event_name: 'SessionStart',
    });
    expect(parseAgentHookInput(raw)).toStrictEqual({
      raw,
      sessionId: 'abc',
      source: 'compact',
      prompt: 'hello',
    });
  });

  it('keeps valid fields when another field has the wrong type', () => {
    const raw = '{"session_id":"abc","source":null,"prompt":"hello"}';
    expect(parseAgentHookInput(raw)).toStrictEqual({
      raw,
      sessionId: 'abc',
      source: undefined,
      prompt: 'hello',
    });
  });

  it.each([
    { raw: '' },
    { raw: 'not json' },
    { raw: 'null' },
    { raw: '"a string"' },
    { raw: '{"session_id":1,"source":null,"prompt":["x"]}' },
  ])('reads no field from $raw', ({ raw }) => {
    expect(parseAgentHookInput(raw)).toStrictEqual({
      raw,
      sessionId: undefined,
      source: undefined,
      prompt: undefined,
    });
  });
});

describe('readAgentHookInput', () => {
  const read = (stdin: Stdin) => readAgentHookInput.pipe(Effect.provideService(Stdin, stdin));

  it.effect('[Given] a terminal [Then] it reads nothing and does not wait', () =>
    Effect.gen(function* () {
      const stream = new PassThrough();
      const input = yield* read(makeStreamStdin(stream, () => true));
      expect(input.raw).toBe('');
    })
  );

  it.live('[Given] a piped payload [Then] it reads it', () =>
    Effect.gen(function* () {
      const stream = new PassThrough();
      stream.end('{"session_id":"abc"}');
      const input = yield* read(makeStreamStdin(stream, () => false));
      expect(input.sessionId).toBe('abc');
    })
  );

  it.effect('[Given] a failing stdin [Then] it reads an empty payload', () =>
    Effect.gen(function* () {
      const input = yield* read(
        Stdin.of({
          isTTY: () => false,
          readAll: () => Effect.fail(new Error('boom')),
          readAllUnlessSilent: () => Effect.fail(new Error('boom')),
        })
      );
      expect(input).toStrictEqual(parseAgentHookInput(''));
    })
  );

  it.effect('[Given] a silent stdin [Then] it reads an empty payload', () =>
    Effect.gen(function* () {
      const input = yield* read(
        Stdin.of({
          isTTY: () => false,
          readAll: () => Effect.never,
          readAllUnlessSilent: () => Effect.succeed(Option.none()),
        })
      );
      expect(input.raw).toBe('');
    })
  );
});
