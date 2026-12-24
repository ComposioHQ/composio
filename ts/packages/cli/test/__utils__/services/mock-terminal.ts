// DO NOT MODIFY THIS FILE.
// Adapted from https://github.com/Effect-TS/effect/blob/main/packages/effect/test/unstable/cli/services/MockTerminal.ts

import * as Array from 'effect/Array';
import type * as Cause from 'effect/Cause';
import * as Console from 'effect/Console';
import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as Queue from 'effect/Queue';
import * as Terminal from 'effect/Terminal';

// =============================================================================
// Models
// =============================================================================

export interface MockTerminal extends Terminal.Terminal {
  readonly inputText: (text: string) => Effect.Effect<void>;
  readonly inputKey: (
    key: string,
    modifiers?: Partial<MockTerminal.Modifiers>
  ) => Effect.Effect<void>;
}

export declare namespace MockTerminal {
  export interface Modifiers {
    readonly ctrl: boolean;
    readonly meta: boolean;
    readonly shift: boolean;
  }
}

// =============================================================================
// Context
// =============================================================================

// Reuse `Terminal.Terminal`'s key so this aliases into the same context slot.
export const MockTerminal = Context.Service<Terminal.Terminal, MockTerminal>()(
  Terminal.Terminal.key
);

// =============================================================================
// Constructors
// =============================================================================

export const make = Effect.gen(function* () {
  const queue = yield* Effect.acquireRelease(Queue.make<Terminal.UserInput, Cause.Done>(), queue =>
    Queue.shutdown(queue)
  );

  const inputText: MockTerminal['inputText'] = (text: string) => {
    const inputs = Array.map(text.split(''), key => toUserInput(key));

    return Queue.offerAll(queue, inputs).pipe(Effect.asVoid);
  };

  const inputKey: MockTerminal['inputKey'] = (
    key: string,
    modifiers?: Partial<MockTerminal.Modifiers>
  ) => {
    const input = toUserInput(key, modifiers);

    return shouldQuit(input) ? Queue.end(queue) : Queue.offer(queue, input).pipe(Effect.asVoid);
  };

  const display: MockTerminal['display'] = input => Console.log(input);

  const readInput: MockTerminal['readInput'] = Effect.succeed(Queue.asDequeue(queue));
  const size: MockTerminal['size'] = Effect.gen(function* () {
    const queue = yield* Queue.make<Terminal.Size, Cause.Done>();

    yield* Queue.offer(queue, { columns: 80, rows: 24 });
    return queue;
  });
  const terminal = Terminal.make({
    columns: Effect.succeed(80),
    rows: Effect.succeed(24),
    size,
    display,
    readInput,
    readLine: Effect.succeed(''),
  });

  return Object.assign(terminal, { inputKey, inputText });
});

// =============================================================================
// Layer
// =============================================================================

export const layer = Layer.effect(MockTerminal, make);

// =============================================================================
// Accessors
// =============================================================================

export const columns = Effect.flatMap(MockTerminal, terminal => terminal.columns);
export const readInput = Effect.flatMap(MockTerminal, terminal => terminal.readInput);
export const readLine = Effect.flatMap(MockTerminal, terminal => terminal.readLine);
export const inputKey = (key: string, modifiers?: Partial<MockTerminal.Modifiers>) =>
  Effect.flatMap(MockTerminal, terminal => terminal.inputKey(key, modifiers));
export const inputText = (text: string) =>
  Effect.flatMap(MockTerminal, terminal => terminal.inputText(text));

// =============================================================================
// Utilities
// =============================================================================

const shouldQuit = (input: Terminal.UserInput): boolean =>
  input.key.ctrl && (input.key.name === 'c' || input.key.name === 'd');

const toUserInput = (
  key: string,
  modifiers: Partial<MockTerminal.Modifiers> = {}
): Terminal.UserInput => {
  const { ctrl = false, meta = false, shift = false } = modifiers;

  return {
    input: Option.some(key),
    key: { name: key, ctrl, meta, shift },
  };
};
