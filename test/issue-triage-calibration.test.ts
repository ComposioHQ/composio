import { describe, expect, test } from 'bun:test';
import { Effect } from 'effect';
import { evaluate, readScoreCache, type ScoredIssue } from '../scripts/issue-triage/calibrate.ts';
import { JEV_MODEL } from '../scripts/issue-triage/jev.ts';
import { THRESHOLDS } from '../scripts/issue-triage/route.ts';
import { answers } from './issue-triage-harness.ts';

describe('calibration metrics', () => {
  const scored = (
    number: number,
    labels: string[],
    overrides: Parameters<typeof answers>[0]
  ): ScoredIssue => ({
    number,
    labels,
    answers: answers(overrides),
  });

  test('support precision is scoped to SDK-labeled negatives; other labels never become negatives', () => {
    const result = evaluate(
      [
        scored(1, ['support'], { hosted_problem: 0.9 }), // true positive
        scored(2, ['ts'], { hosted_problem: 0.9 }), // SDK-labeled negative flagged as support
        scored(3, ['py'], {}), // SDK-labeled negative, correctly not support
        scored(4, ['bug'], { hosted_problem: 0.9 }), // a bug label does not establish a support negative
        scored(5, ['support'], { account_specific: 0.7 }),
        scored(6, ['tool-request'], { hosted_problem: 0.9 }),
      ],
      {},
      THRESHOLDS
    );

    expect(result).toMatchObject({
      scored: 6,
      tp: 2,
      fp: 1,
      fn: 0,
      sdkTotal: 2,
      precisionVsSdkLabeledNegatives: 2 / 3,
      needsHuman: 1,
      badSupportForwards: [2, 6],
    });
    expect('precision' in result).toBe(false);
  });

  test('rejects scores from before the projection fix or from another model', async () => {
    const scores = [scored(1, ['support'], {})];

    await expect(
      Effect.runPromise(readScoreCache(JSON.stringify(scores), JEV_MODEL))
    ).rejects.toThrow('Incompatible calibration cache');
    const cached = JSON.stringify({ version: 1, model: JEV_MODEL, scores });

    await expect(Effect.runPromise(readScoreCache(cached, 'jev-1.14.0'))).rejects.toThrow(
      `Calibration cache is for ${JEV_MODEL}`
    );
    expect(await Effect.runPromise(readScoreCache(cached, JEV_MODEL))).toEqual(scores);
  });
});
