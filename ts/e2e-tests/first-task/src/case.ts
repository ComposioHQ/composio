/**
 * What a case is: a request, an initial environment, a stopping rule and a scorer.
 * Runners know nothing about any particular case; they run `userTurns` against a surface
 * and hand the trace to `grade`.
 */
import { Context, Data, type Effect } from 'effect';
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

/** How a tool call is treated before it runs. */
export type GuardDecision =
  { readonly allow: true } | { readonly allow: false; readonly reason: string };

export interface JourneyCase {
  readonly id: string;
  readonly title: string;
  /** `dev` cases may be tuned against; `held-out` paraphrases only verify; `diagnostic` cases are cheap probes. */
  readonly split: 'dev' | 'held-out' | 'diagnostic';
  /** Search Problem Map findings (`01` … `11`) this case measures. */
  readonly findings: ReadonlyArray<string>;
  /** The user's messages, verbatim. The subject sees nothing else. */
  readonly userTurns: ReadonlyArray<string>;
  /** Initial environment: a fresh user with no connected accounts, plus these session settings. */
  readonly session: {
    readonly toolkits: ReadonlyArray<string> | null;
    readonly search: boolean;
  };
  /** Bump when the scorer changes: it is part of the case's source hash. */
  readonly scorerRevision: number;
  /**
   * Decides whether a session tool call may execute. Research-only cases refuse writes
   * here, before execution, and the refusal is recorded as a `blocked` tool event.
   */
  readonly guard: (name: string, args: { readonly [key: string]: unknown }) => GuardDecision;
  readonly grade: (trace: Trace) => Effect.Effect<CaseVerdict, JudgeError, Judge>;
}
