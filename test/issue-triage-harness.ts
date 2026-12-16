import { Effect } from 'effect';
import { FetchHttpClient } from 'effect/http';
import type { JevAnswers } from '../scripts/issue-triage/jev.ts';

export type Fetch = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

export const baseAnswers: JevAnswers = {
  account_specific: 0.05,
  hosted_problem: 0.05,
  sdk_code: 0.1,
  new_toolkit: 0.05,
  is_bug: 0.05,
  missing_details: 0.05,
  feature_request: 0.05,
  sdk_area: { ts: 0.05, py: 0.05, cli: 0.05, docs: 0.05, none: 0.8 },
};
export const answers = (overrides: Partial<JevAnswers>): JevAnswers => ({
  ...baseAnswers,
  ...overrides,
});

export const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status });

/** Runs an effect with fetch replaced, returning its exit so tests can inspect typed failures. */
export const runWith = <A, E>(effect: Effect.Effect<A, E>, fetch: Fetch) =>
  Effect.runPromise(
    Effect.exit(
      effect.pipe(Effect.provideService(FetchHttpClient.Fetch, fetch as typeof globalThis.fetch))
    )
  );
