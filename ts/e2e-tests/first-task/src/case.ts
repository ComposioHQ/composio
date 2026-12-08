/** A controlled case with the metadata needed for first-task product reporting. */
import { Context, Data, type Effect } from 'effect';
import type { EvaluationCase } from './core/case';
import type { Funnel, Trace, TurnVerdict } from './domain';

/** One field a judge must fill for an answer. */
export type RubricField =
  | { readonly type: 'boolean'; readonly description: string }
  | { readonly type: 'enum'; readonly values: ReadonlyArray<string>; readonly description: string };

/**
 * A qualitative question put to the judge model. Only what cannot be checked from the
 * trace mechanically belongs here (the verdict an answer reaches); retrieved records,
 * citations and tool calls are scored directly.
 */
export interface Rubric {
  readonly id: string;
  /** Bump when instructions or fields change: it invalidates recorded judge exchanges. */
  readonly revision: number;
  readonly instructions: string;
  readonly fields: Readonly<Record<string, RubricField>>;
}

export type RubricLabels = Readonly<Record<string, string | boolean>>;

export class JudgeError extends Data.TaggedError('first-task/JudgeError')<{
  readonly rubric: string;
  readonly message: string;
  readonly cause?: unknown;
}> {}

export interface JudgeShape {
  /** Labels one answer. `context` is the user-visible conversation that led to it. */
  readonly label: (params: {
    readonly rubric: Rubric;
    readonly context: string;
    readonly answer: string;
  }) => Effect.Effect<RubricLabels, JudgeError>;
}

export class Judge extends Context.Service<Judge, JudgeShape>()('first-task/Judge') {}

export interface CaseVerdict {
  /** One verdict per user turn, in order. The case passes only when every turn does. */
  readonly turns: ReadonlyArray<TurnVerdict>;
  readonly funnel: Funnel;
}

export type { GuardDecision } from './core/case';

export interface JourneyCase extends EvaluationCase<CaseVerdict, JudgeError, Judge> {
  readonly title: string;
  /** Dev cases may be tuned against, held-out paraphrases only verify, and diagnostics isolate one step. */
  readonly split: 'dev' | 'held-out' | 'diagnostic';
  /** Search Problem Map findings (`01` … `11`) this case measures. */
  readonly findings: ReadonlyArray<string>;
  /** Initial environment: a fresh user with no connected accounts, plus these session settings. */
  readonly session: {
    readonly toolkits: ReadonlyArray<string> | null;
    readonly search: boolean;
  };
  /** Bump when the scorer changes. This revision is part of the case's source hash. */
  readonly scorerRevision: number;
}
