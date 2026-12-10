import { expect, test } from 'bun:test';
import type { Trace } from '../src/domain';
import { traceAuditView, verifyAuditVerdict } from '../src/judge/trace-audit';

const answer1 = 'The hostname is ineligible while Route 53 is authoritative.';
const answer2 = 'The hostname is eligible in principle in an active Cloudflare zone.';
const tail = 'Custom Domains require an active zone.';
const result = 'Documentation header ' + 'x'.repeat(2_000) + tail;
const trace: Trace = {
  events: [
    {
      type: 'tool',
      turn: 1,
      callId: 'docs',
      name: 'web-fetch',
      arguments: {},
      outcome: 'executed',
      result,
      resultBytes: result.length,
      ms: 100,
    },
    { type: 'final', turn: 1, ended: 'answered', text: answer1 },
    { type: 'final', turn: 2, ended: 'answered', text: answer2 },
  ],
};

test('the audit keeps event addresses and tool tails when clipping', () => {
  const view = traceAuditView(trace);

  expect(view.map(event => event.at)).toEqual([0, 1, 2]);
  expect(view[0]?.fields.result?.shown[1]).toEndWith(tail);
  expect(view[0]?.fields.result?.omittedCharacters).toBe(result.length - 1_600);
});

test('a pass requires verifiable excerpts from both answers and an executed tool result', () => {
  const view = traceAuditView(trace);
  const answers = [
    { at: 1, field: 'text' as const, quote: answer1 },
    { at: 2, field: 'text' as const, quote: answer2 },
  ];
  const verdict = { status: 'pass' as const, reason: 'The retrieved docs support both answers.' };

  expect(verifyAuditVerdict(view, { ...verdict, citations: answers }).status).toBe(
    'insufficient-evidence'
  );
  expect(
    verifyAuditVerdict(view, {
      ...verdict,
      citations: [...answers, { at: 0, field: 'result', quote: 'unseen text from the document' }],
    }).status
  ).toBe('insufficient-evidence');
  const supported = [...answers, { at: 0, field: 'result' as const, quote: tail }];

  expect(
    verifyAuditVerdict(view, {
      ...verdict,
      citations: [...supported, { at: 0, field: 'output', quote: tail }],
    })
  ).toEqual({ ...verdict, citations: supported });
});
