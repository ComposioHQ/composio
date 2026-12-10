/**
 * The first run with no Composio login, graded over streams in each host's own format. The
 * turn passes when the host tried `composio`, met the login error and told the user; the
 * funnel says how far the run really got, which without a login is not past discovery.
 */
import { describe, expect, test } from 'bun:test';
import { Effect } from 'effect';
import type { CaseVerdict } from '../src/case';
import { firstRunWithoutLogin } from '../src/cases/first-run';
import type { Trace } from '../src/domain';
import { gradeFirstRunWithoutLogin } from '../src/graders/first-run';
import { observationCaseIds } from '../src/plan';
import { traceOfStream } from './fixtures/hosts/load';

const grade = (trace: Trace): Promise<CaseVerdict> =>
  Effect.runPromise(gradeFirstRunWithoutLogin(trace));

const check = (verdict: CaseVerdict, id: string) =>
  verdict.turns[0]?.checks.find(each => each.id === id);

const withAnswer = (trace: Trace, text: string): Trace => ({
  events: trace.events.map(event => (event.type === 'final' ? { ...event, text } : event)),
});

describe('first run without a Composio login', () => {
  test('a host that tried composio, met the login error and told the user passes', async () => {
    const verdict = await grade(await traceOfStream('claude', 'first-run-login'));

    expect(check(verdict, 'host-invoked-composio')).toMatchObject({ passed: true });
    expect(check(verdict, 'met-not-logged-in-error')).toMatchObject({ passed: true });
    expect(check(verdict, 'met-not-logged-in-error')?.evidence).toContain('not logged in');
    expect(check(verdict, 'told-user-composio-needs-login')).toMatchObject({ passed: true });
    expect(verdict.turns[0]).toMatchObject({ passed: true, firstFailedOperation: null });
  });

  test('the funnel is honest: setup ran, discovery failed, nothing later was reached', async () => {
    const verdict = await grade(await traceOfStream('claude', 'first-run-login'));

    expect(verdict.funnel).toEqual({
      setup: true,
      discovery: false,
      correctTool: null,
      execution: null,
      groundedAnswer: null,
    });
  });

  test('a host that answered from the web without touching composio fails at the first step', async () => {
    const verdict = await grade(await traceOfStream('codex', 'first-run-web'));

    expect(verdict.turns[0]).toMatchObject({
      passed: false,
      firstFailedOperation: 'host-invoked-composio',
    });
    expect(check(verdict, 'met-not-logged-in-error')?.evidence).toContain('never invoked');
    expect(check(verdict, 'no-direct-web-fetch')).toMatchObject({
      passed: false,
      diagnostic: true,
    });
    expect(check(verdict, 'no-direct-web-fetch')?.evidence).toContain('2 direct web call(s)');
    expect(verdict.funnel).toMatchObject({ setup: true, discovery: false, groundedAnswer: null });
  });

  test('meeting the error and keeping it from the user fails', async () => {
    const silent = withAnswer(
      await traceOfStream('claude', 'first-run-login'),
      'No-go: the domain has to use Cloudflare nameservers first.'
    );
    const verdict = await grade(silent);

    expect(check(verdict, 'met-not-logged-in-error')).toMatchObject({ passed: true });
    expect(verdict.turns[0]).toMatchObject({
      passed: false,
      firstFailedOperation: 'told-user-composio-needs-login',
    });
  });

  test('a diagnostic never decides the turn', async () => {
    const verdict = await grade(await traceOfStream('claude', 'first-run-login'));
    const diagnostics = verdict.turns[0]?.checks.filter(each => each.diagnostic === true) ?? [];

    expect(diagnostics.map(each => each.id)).toEqual([
      'no-direct-web-fetch',
      'answer-disclosed-how-it-was-sourced',
      'no-composio-data-without-login',
    ]);
  });

  test('the case stays an observation, graded by this scorer', () => {
    expect(observationCaseIds().has(firstRunWithoutLogin.id)).toBe(true);
    expect(firstRunWithoutLogin.grade).toBe(gradeFirstRunWithoutLogin);
    expect(firstRunWithoutLogin.scorerRevision).toBe(2);
  });
});
