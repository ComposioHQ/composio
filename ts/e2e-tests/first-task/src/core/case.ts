import type { Effect } from 'effect';
import type { JsonObject, Trace } from './trace';

/** How a tool call is treated before it runs. */
export type GuardDecision =
  { readonly allow: true } | { readonly allow: false; readonly reason: string };

/** A controlled evaluation supplies its own verdict shape and grader dependencies. */
export interface EvaluationCase<Verdict, E = never, R = never> {
  readonly id: string;
  readonly userTurns: ReadonlyArray<string>;
  readonly guard: (name: string, args: JsonObject) => GuardDecision;
  readonly grade: (trace: Trace) => Effect.Effect<Verdict, E, R>;
}
