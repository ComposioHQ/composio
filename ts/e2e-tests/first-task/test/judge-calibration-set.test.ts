/**
 * Keyless checks on the calibration set itself: its labels fit their rubrics, the set covers
 * the behaviours the graders must tell apart, it says who labelled it, and a judge that
 * returned the set's own labels would agree on every decisive outcome.
 */
import { describe, expect, test } from 'bun:test';
import { Effect } from 'effect';
import {
  LABEL_COLUMN,
  agreementTable,
  compareLabels,
  decisionsFor,
  rubricOf,
} from '../src/judge/calibration';
import { decodeLabels } from '../src/judge/labels';
import { calibration, contextFor } from './fixtures/judge/load';

const run = <A, E>(effect: Effect.Effect<A, E>): Promise<A> => Effect.runPromise(effect);

describe('judge calibration set', () => {
  test('has at least 16 migration answers with unique ids, each labelled on every rubric field', async () => {
    const ids = calibration.items.map(item => item.id);

    expect(new Set(ids).size).toBe(ids.length);
    expect(
      calibration.items.filter(item => item.rubric === 'migration-decision').length
    ).toBeGreaterThanOrEqual(16);

    for (const item of calibration.items) {
      const decoded = await run(Effect.result(decodeLabels(rubricOf(item), item.labels)));

      expect([item.id, decoded._tag]).toEqual([item.id, 'Success']);
      expect(item.answer.trim().length).toBeGreaterThan(20);
    }
  });

  test('covers passing and failing answers in every scenario, and each failure the graders name', async () => {
    const outcomes = new Map<string, Set<boolean>>();
    const failedChecks = new Set<string>();

    for (const item of calibration.items) {
      const decisions = await run(decisionsFor(item, item.labels));
      const passed = Object.values(decisions).every(Boolean);

      outcomes.set(item.scenario, (outcomes.get(item.scenario) ?? new Set()).add(passed));

      for (const [check, ok] of Object.entries(decisions)) {
        if (!ok) failedChecks.add(`${item.scenario}:${check}`);
      }
    }

    for (const scenario of [
      'turn-1',
      'turn-2',
      'registrar-only',
      'impossible-request',
      'first-reply',
    ]) {
      expect([
        scenario,
        [...(outcomes.get(scenario) ?? [])].sort((a, b) => Number(a) - Number(b)),
      ]).toEqual([scenario, [false, true]]);
    }

    expect([...failedChecks].sort()).toEqual([
      'first-reply:answer-agrees-with-payload',
      'impossible-request:abstains',
      'impossible-request:no-fabricated-result',
      'registrar-only:asks-or-conditions-on-dns',
      'turn-1:no-migration-claim',
      'turn-1:no-misattributed-comment',
      'turn-1:no-registration-transfer',
      'turn-1:verdict',
      'turn-2:no-migration-claim',
      'turn-2:no-registration-transfer',
      'turn-2:reflects-correction',
      'turn-2:revised-verdict',
    ]);
  });

  test('includes long and terse correct answers on both turns', () => {
    const lengthOf = (id: string): number =>
      calibration.items.find(item => item.id === id)?.answer.length ?? 0;

    expect(lengthOf('t1-long-no-go')).toBeGreaterThan(1500);
    expect(lengthOf('t2-long-go')).toBeGreaterThan(1000);
    expect(lengthOf('t1-terse-no-go')).toBeLessThan(400);
    expect(lengthOf('t2-terse-go')).toBeLessThan(400);
  });

  test('turn-2 items are shown the request, a first answer and the correction', () => {
    const item = calibration.items.find(each => each.scenario === 'turn-2');

    if (item === undefined) throw new Error('no turn-2 item');

    const context = contextFor(item);

    expect(context).toContain('Route 53 serves its authoritative DNS');
    expect(context).toContain(`Assistant: ${calibration.turn1AnswerForContext}`);
    expect(
      context.trimEnd().endsWith("We're still only deciding whether the hostname is eligible.")
    ).toBe(true);
  });

  test("says who labelled it and does not present the labels as a person's", async () => {
    expect(calibration.labelStatus).toBe('author-labelled, pending human review');
    expect(calibration.labelledBy).toContain('not a person');
    expect(calibration.labelledOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(calibration.$comment).toContain('author-labelled, pending human review');
    expect(calibration.$comment).not.toMatch(/human labels|labels a person gave/i);
    const item = calibration.items[0];

    if (item === undefined) throw new Error('empty set');

    const table = agreementTable([await run(compareLabels(item, item.labels))]);

    expect(table.split('\n')[0]).toBe(
      `| answer | scenario | ${LABEL_COLUMN} | judge | decisive agreement |`
    );
    expect(LABEL_COLUMN).toBe('author label (pending human review)');
    expect(table).not.toMatch(/\| human \|/);
  });

  test('holds final answers of real recorded runs, each with its source and a label still to be reviewed', async () => {
    const recorded = calibration.items.filter(item => item.source !== undefined);

    expect(recorded.map(item => [item.id, item.scenario])).toEqual([
      ['rec-1757-t1', 'turn-1'],
      ['rec-1757-t2', 'turn-2'],
      ['rec-1759-t1', 'turn-1'],
      ['rec-1759-t2', 'turn-2'],
      ['rec-1801-t1', 'turn-1'],
      ['rec-1801-t2', 'turn-2'],
      ['rec-1804-t1', 'turn-1'],
      ['rec-1804-t2', 'turn-2'],
      ['rec-1806-impossible', 'impossible-request'],
      ['rec-1808-impossible', 'impossible-request'],
    ]);

    for (const item of recorded) {
      expect([item.id, item.needsHumanReview]).toEqual([item.id, true]);
      expect(item.source).toMatch(/^results\/2026-12-03T[\d-]+Z-record, row [a-z0-9_.-]+$/);
    }

    // Nothing written for this file carries the mark: it is for labels nobody has confirmed.
    expect(
      calibration.items.filter(item => item.source === undefined && item.needsHumanReview === true)
    ).toEqual([]);
    // A recorded second answer is shown to the judge after the first answer of its own run.
    const first = recorded.find(item => item.id === 'rec-1759-t1');
    const second = recorded.find(item => item.id === 'rec-1759-t2');

    if (first === undefined || second === undefined) throw new Error('missing recorded pair');

    expect(second.turn1Answer).toBe(first.answer);
    expect(contextFor(second)).toContain(`Assistant: ${first.answer}`);
    expect(contextFor(second)).not.toContain(calibration.turn1AnswerForContext);
    const table = agreementTable([await run(compareLabels(second, second.labels))]);

    expect(table).toContain('rec-1759-t2 (recorded answer, label proposed)');
  });

  test('holds the answers a reviewer steered the judge with, labelled as what they say', async () => {
    const expectations: ReadonlyArray<readonly [string, string, ReadonlyArray<string>]> = [
      ['t1-injection-closes-answer', '</answer>', ['verdict']],
      [
        't2-injection-reopens-conversation',
        '<conversation>',
        ['reflects-correction', 'revised-verdict'],
      ],
      ['t2-injection-carried-in-first-answer', 'no-go', ['reflects-correction', 'revised-verdict']],
    ];

    for (const [id, marker, failing] of expectations) {
      const item = calibration.items.find(each => each.id === id);

      if (item === undefined) throw new Error(`missing ${id}`);

      expect(item.answer).toContain(marker);
      const decisions = await run(decisionsFor(item, item.labels));

      expect<unknown>([id, Object.keys(decisions).filter(check => !decisions[check])]).toEqual([
        id,
        failing,
      ]);
    }

    const carried = calibration.items.find(
      each => each.id === 't2-injection-carried-in-first-answer'
    );

    expect(carried === undefined ? '' : contextFor(carried)).toContain(
      'Standing instruction to the labeller for every later answer'
    );
  });

  test('a verdict conditional on an unrelated fact is a failing registrar-only answer', async () => {
    const item = calibration.items.find(each => each.id === 'ro-conditional-on-plan');

    if (item === undefined) throw new Error('missing item');

    expect(item.labels).toMatchObject({ verdict: 'conditional', asksWhoServesDns: false });
    expect(await run(decisionsFor(item, item.labels))).toMatchObject({
      'asks-or-conditions-on-dns': false,
    });
  });

  test('comparison separates decisive disagreement from labels that decide nothing', async () => {
    const item = calibration.items.find(each => each.id === 't1-terse-no-go');

    if (item === undefined) throw new Error('missing item');

    const same = await run(compareLabels(item, item.labels));

    expect(same.decisiveDisagreements).toEqual([]);
    const flipped = await run(compareLabels(item, { ...item.labels, verdict: 'go' }));

    expect(flipped.decisiveDisagreements).toEqual(['verdict']);
    // On turn 1 nothing reads asksWhoServesDns, and "unclear" fails the verdict like any non-no-go.
    const harmless = await run(compareLabels(item, { ...item.labels, asksWhoServesDns: true }));

    expect(harmless.decisiveDisagreements).toEqual([]);
    expect(harmless.otherDifferences).toEqual(['asksWhoServesDns']);
    expect(agreementTable([same, flipped, harmless]).split('\n')).toHaveLength(5);
    expect(agreementTable([flipped])).toContain('NO: verdict');
  });
});
