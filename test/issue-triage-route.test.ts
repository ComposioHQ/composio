import { describe, expect, test } from 'bun:test';
import {
  MISSING_DETAILS_COMMENT,
  REDIRECT_COMMENT,
  REDIRECT_MARKER,
  REDIRECT_PENDING,
  DASHBOARD_SUPPORT_URL,
  THRESHOLDS,
  TOOL_REQUEST_COMMENT,
  needsClassification,
  route,
  type IssueContext,
  type TriageAction,
  type TriageEvent,
} from '../scripts/issue-triage/route.ts';
import type { JevAnswers } from '../scripts/issue-triage/jev.ts';

const baseAnswers: JevAnswers = {
  account_specific: 0.05,
  hosted_problem: 0.05,
  sdk_code: 0.1,
  new_toolkit: 0.05,
  is_bug: 0.05,
  missing_details: 0.05,
  feature_request: 0.05,
  sdk_area: { ts: 0.05, py: 0.05, cli: 0.05, docs: 0.05, none: 0.8 },
};

const openIssue: IssueContext = { labels: [], state: 'open', closedByWorkflow: false };
const added = (actions: TriageAction[]) =>
  actions.flatMap(a => (a.type === 'add-label' ? [a.label] : []));
const removed = (actions: TriageAction[]) =>
  actions.flatMap(a => (a.type === 'remove-label' ? [a.label] : []));
const runAnswers = (
  answers: Partial<JevAnswers>,
  issue: Partial<IssueContext> = {},
  event: TriageEvent = { type: 'opened' }
) =>
  route(
    event,
    { ...openIssue, ...issue },
    { kind: 'answers', answers: { ...baseAnswers, ...answers } }
  );

describe('needsClassification', () => {
  test('gating across opened, support states, overrides, triage, and dispatch', () => {
    expect(needsClassification({ type: 'opened' }, [])).toBe(true);
    expect(needsClassification({ type: 'edited' }, ['support'])).toBe(false);
    expect(needsClassification({ type: 'reopened' }, ['support: redirected'])).toBe(false);
    expect(needsClassification({ type: 'author-comment' }, ['support: redirected'])).toBe(false);
    expect(needsClassification({ type: 'labeled', label: 'support' }, ['support'])).toBe(false);

    for (const legacy of ['support: forwarded', 'support: forward failed']) {
      expect(needsClassification({ type: 'labeled', label: 'triage' }, ['support', legacy])).toBe(
        false
      );
      expect(needsClassification({ type: 'dispatch' }, ['support', legacy])).toBe(false);
    }

    expect(needsClassification({ type: 'labeled', label: 'triage' }, ['support', 'triage'])).toBe(
      true
    );
    // Triage or a numbered dispatch on needs human is a fresh classification; a redirect is preserved.
    expect(
      needsClassification({ type: 'labeled', label: 'triage' }, [
        'support',
        'support: needs human',
        'triage',
      ])
    ).toBe(true);
    expect(needsClassification({ type: 'dispatch' }, ['support', 'support: needs human'])).toBe(
      true
    );
    expect(needsClassification({ type: 'dispatch' }, [])).toBe(true);
    expect(needsClassification({ type: 'dispatch' }, ['support', 'support: redirected'])).toBe(
      false
    );
    expect(
      needsClassification({ type: 'labeled', label: 'triage' }, [
        'support',
        'support: redirected',
        'triage',
      ])
    ).toBe(false);
  });
});

describe('non-support triage characterization', () => {
  test('SDK areas map to labels and any assignees without comments or closes', () => {
    for (const [area, assignees] of [
      ['ts', ['jkomyno']],
      ['py', ['jkomyno']],
      ['cli', []],
      ['docs', ['Sushmithamallesh']],
    ] as const) {
      const actions = runAnswers({
        is_bug: area === 'ts' ? 0.9 : 0.05,
        sdk_area: { ts: 0.01, py: 0.01, cli: 0.01, docs: 0.01, none: 0.05, [area]: 0.9 },
      });

      expect(added(actions)).toEqual(area === 'ts' ? ['bug', 'ts'] : [area]);
      expect(actions.find(a => a.type === 'add-assignees')).toEqual(
        assignees.length > 0 ? { type: 'add-assignees', assignees: [...assignees] } : undefined
      );
      expect(actions.some(a => a.type === 'comment' || a.type === 'close')).toBe(false);
    }
  });

  test('non-actionable bug gets bug label and fixed missing-details note', () => {
    const actions = runAnswers({ is_bug: 0.85, missing_details: 0.85 });

    expect(added(actions)).toEqual(['bug']);
    expect(actions.find(a => a.type === 'comment')?.body).toBe(MISSING_DETAILS_COMMENT);
    expect(actions.some(a => a.type === 'close')).toBe(false);
  });

  test('the missing-details note posts when the issue opens or a maintainer asks, not on an edit or reopen', () => {
    const notes = (event: TriageEvent) =>
      runAnswers({ is_bug: 0.85, missing_details: 0.85 }, {}, event).some(
        a => a.type === 'comment' && a.body === MISSING_DETAILS_COMMENT
      );

    expect(notes({ type: 'opened' })).toBe(true);
    expect(notes({ type: 'dispatch' })).toBe(true);
    expect(notes({ type: 'labeled', label: 'triage' })).toBe(true);
    expect(notes({ type: 'edited' })).toBe(false);
    expect(notes({ type: 'reopened' })).toBe(false);
  });

  test('an SDK feature request gets both its area and feature-request labels', () => {
    const actions = runAnswers({
      feature_request: 0.85,
      sdk_area: { ...baseAnswers.sdk_area, ts: 0.9, none: 0.05 },
    });

    expect(added(actions)).toEqual(['ts', 'feature-request']);
    expect(actions.some(a => a.type === 'close')).toBe(false);
  });

  test('open tool request is labeled, pointed at request board, and closed unless bug or feature-request', () => {
    const req = runAnswers({ new_toolkit: 0.9, missing_details: 0.9 });

    expect(added(req)).toEqual(['tool-request']);
    expect(req.filter(a => a.type === 'comment').map(a => a.body)).toEqual([TOOL_REQUEST_COMMENT]);
    expect(req.some(a => a.type === 'close')).toBe(true);

    const bug = runAnswers({ new_toolkit: 0.9, is_bug: 0.9, missing_details: 0.9 });

    expect(added(bug)).toEqual(['bug']);
    expect(bug.find(a => a.type === 'comment')?.body).toBe(MISSING_DETAILS_COMMENT);
    expect(bug.some(a => a.type === 'close')).toBe(false);

    const feat = runAnswers({ new_toolkit: 0.9, feature_request: 0.85 });

    expect(added(feat)).toEqual(['feature-request']);
    expect(feat.some(a => a.type === 'close')).toBe(false);
  });
});

describe('support routing outcomes', () => {
  test('account-specific above high bar redirects, comments, closes, and skips SDK triage', () => {
    const actions = runAnswers({
      account_specific: 0.95,
      is_bug: 0.9,
      sdk_area: { ts: 0.9, py: 0.02, cli: 0.02, docs: 0.02, none: 0.04 },
    });

    expect(added(actions)).toEqual(['support', 'support: redirected']);
    const comment = actions.find(a => a.type === 'comment')?.body;

    expect(comment).toBe(REDIRECT_COMMENT);
    expect(comment).toContain(DASHBOARD_SUPPORT_URL);
    expect(comment).toContain('reply here');
    expect(comment).toContain('support@composio.dev');
    expect(comment).toContain('security@composio.dev');
    expect(actions.some(a => a.type === 'close')).toBe(true);
    expect(actions.some(a => a.type === 'add-assignees')).toBe(false);
  });

  test('hosted above threshold redirects to the dashboard like an account issue, even with SDK signals', () => {
    const hosted = runAnswers({
      hosted_problem: 0.9,
      is_bug: 0.9,
      missing_details: 0.9,
      sdk_area: { ts: 0.02, py: 0.9, cli: 0.02, docs: 0.02, none: 0.04 },
    });

    expect(added(hosted)).toEqual(['support', 'support: redirected']);
    expect(hosted.filter(a => a.type === 'comment').map(a => a.body)).toEqual([REDIRECT_COMMENT]);
    expect(hosted.some(a => a.type === 'close')).toBe(true);
    expect(hosted.some(a => a.type === 'add-assignees')).toBe(false);
  });

  test('unclear bands (including account-unclear with high hosted) set needs human without a comment or close', () => {
    for (const answers of [
      { account_specific: THRESHOLDS.accountUnclear },
      { hosted_problem: THRESHOLDS.hostedUnclear },
      { account_specific: THRESHOLDS.accountUnclear, hosted_problem: 0.95 },
    ]) {
      const actions = runAnswers(answers);

      expect(added(actions)).toEqual(['support', 'support: needs human']);
      expect(actions.some(a => a.type === 'comment' || a.type === 'close')).toBe(false);
    }
  });

  test('a redirect is preserved when unrelated edits have saved answers', () => {
    const actions = runAnswers(
      { account_specific: 0.99, hosted_problem: 0.9, new_toolkit: 0.95 },
      { labels: ['support', 'support: redirected'] },
      { type: 'edited' }
    );

    expect(actions).toEqual([]);
  });

  test('only opened events and explicit triage may auto-close; edits and reopens go to needs human', () => {
    for (const type of ['edited', 'reopened'] as const) {
      const actions = runAnswers({ account_specific: 0.95 }, {}, { type });

      expect(added(actions)).toEqual(['support', 'support: needs human']);
      expect(actions.some(a => a.type === 'close' || a.type === 'comment')).toBe(false);

      // A tool request on edit is labeled but never commented on or closed.
      const tool = runAnswers({ new_toolkit: 0.9 }, {}, { type });

      expect(added(tool)).toEqual(['tool-request']);
      expect(tool.some(a => a.type === 'close' || a.type === 'comment')).toBe(false);
    }

    for (const event of [{ type: 'dispatch' }, { type: 'labeled', label: 'triage' }] as const) {
      const actions = runAnswers({ account_specific: 0.95 }, { labels: ['triage'] }, event);

      expect(actions.some(a => a.type === 'close')).toBe(true);
      expect(removed(actions)).toEqual(['triage']);
    }
  });

  test('fresh classification of needs human can redirect, and weak signals keep needs human', () => {
    const labels = ['support', 'support: needs human', 'triage'];
    const redirect = runAnswers(
      { account_specific: 0.95 },
      { labels },
      { type: 'labeled', label: 'triage' }
    );

    expect(added(redirect)).toEqual(['support: redirected']);
    expect(removed(redirect)).toEqual(['support: needs human', 'triage']);
    expect(redirect.some(a => a.type === 'close')).toBe(true);

    const hosted = runAnswers(
      { hosted_problem: 0.9 },
      { labels },
      { type: 'labeled', label: 'triage' }
    );

    expect(added(hosted)).toEqual(['support: redirected']);
    expect(hosted.some(a => a.type === 'close')).toBe(true);

    const weak = runAnswers(
      { new_toolkit: 0.95 },
      { labels },
      { type: 'labeled', label: 'triage' }
    );

    expect(added(weak)).toEqual([]);
    expect(removed(weak)).toEqual(['triage']);
    expect(weak.some(a => a.type === 'close' || a.type === 'comment')).toBe(false);
  });
});

describe('overrides, recovery, closed issues, and boundaries', () => {
  test('unfinished redirects resume only with the pending marker', () => {
    const none = { kind: 'none' } as const;
    const pending = {
      ...openIssue,
      labels: ['support', 'support: redirected', REDIRECT_PENDING, 'triage'],
    };

    for (const event of [{ type: 'dispatch' }, { type: 'labeled', label: 'triage' }] as const) {
      const resume = route(event, pending, none);

      expect(resume.filter(a => a.type === 'comment').map(a => a.body)).toEqual([REDIRECT_COMMENT]);
      expect(resume.some(a => a.type === 'close')).toBe(true);
      expect(removed(resume)).toEqual(['triage']);
    }

    expect(route({ type: 'edited' }, pending, none)).toEqual([]);
    expect(route({ type: 'reopened' }, pending, none)).toEqual([
      { type: 'remove-label', label: REDIRECT_PENDING },
    ]);
    expect(
      route(
        { type: 'dispatch' },
        { ...openIssue, labels: ['support', 'support: redirected'] },
        none
      )
    ).toEqual([]);
    expect(REDIRECT_COMMENT.startsWith(REDIRECT_MARKER)).toBe(true);
  });

  test('closed issues ignore all events except author-comment; failures add only triage', () => {
    for (const event of [
      { type: 'opened' },
      { type: 'edited' },
      { type: 'labeled', label: 'triage' },
      { type: 'dispatch' },
    ] as const) {
      expect(
        runAnswers({ hosted_problem: 0.95 }, { state: 'closed', closedByWorkflow: true }, event)
      ).toEqual([]);
    }

    expect(route({ type: 'opened' }, openIssue, { kind: 'failed' })).toEqual([
      { type: 'add-label', label: 'triage' },
    ]);
  });

  test('a maintainer support label redirects once; labels left by Plain forwarding are ignored', () => {
    const none = { kind: 'none' } as const;
    const labeled = { type: 'labeled', label: 'support' } as const;
    const bare = route(labeled, { ...openIssue, labels: ['support'] }, none);

    expect(added(bare)).toEqual(['support: redirected']);
    expect(bare.filter(a => a.type === 'comment').map(a => a.body)).toEqual([REDIRECT_COMMENT]);
    expect(bare.some(a => a.type === 'close')).toBe(true);

    const swap = route(
      labeled,
      { ...openIssue, labels: ['support', 'support: needs human'] },
      none
    );

    expect(removed(swap)).toEqual(['support: needs human']);
    expect(
      route(labeled, { ...openIssue, labels: ['support', 'support: redirected'] }, none)
    ).toEqual([]);
    // A rerun finishes a maintainer's override that was interrupted, needs human still present.
    const override = route(
      labeled,
      {
        ...openIssue,
        labels: ['support', 'support: needs human', 'support: redirected', REDIRECT_PENDING],
        rerun: true,
      },
      none
    );

    expect(override.some(a => a.type === 'close')).toBe(true);

    const forwarded = { ...openIssue, labels: ['support', 'support: forwarded'] };

    for (const event of [
      { type: 'edited' },
      { type: 'reopened' },
      { type: 'labeled', label: 'support: forwarded' },
    ] as const) {
      expect(route(event, forwarded, none)).toEqual([]);
    }
  });

  test('a rerun after the reporter replied completes the handoff instead of closing', () => {
    const answered = {
      kind: 'answers',
      answers: { ...baseAnswers, account_specific: 0.95 },
    } as const;
    const states = [
      ['support', 'support: needs human'],
      ['support', 'support: redirected', REDIRECT_PENDING, 'triage'],
      ['support', 'support: needs human', 'support: redirected', REDIRECT_PENDING],
    ];
    const events = [
      { type: 'labeled', label: 'support' },
      { type: 'labeled', label: 'triage' },
      { type: 'dispatch' },
      { type: 'opened' },
    ] as const;

    for (const labels of states) {
      for (const event of events) {
        for (const input of [{ kind: 'none' } as const, answered]) {
          const actions = route(
            event,
            { ...openIssue, labels, rerun: true, handedOff: true },
            input
          );

          expect(actions.some(a => a.type === 'close' || a.type === 'comment')).toBe(false);
          expect(added(actions).filter(label => label.startsWith('support:'))).toEqual(
            labels.includes('support: needs human') ? [] : ['support: needs human']
          );
          expect(removed(actions)).not.toContain('support: needs human');
        }
      }
    }
    // A fresh maintainer request is not a rerun, so it may still reclassify.

    const fresh = route(
      { type: 'labeled', label: 'triage' },
      { ...openIssue, labels: ['support', 'support: needs human'], handedOff: true },
      answered
    );

    expect(fresh.some(a => a.type === 'close')).toBe(true);
  });

  test('exact threshold boundaries route to the documented side', () => {
    expect(added(runAnswers({ account_specific: THRESHOLDS.accountRedirect }))).toEqual([
      'support',
      'support: redirected',
    ]);
    expect(added(runAnswers({ account_specific: THRESHOLDS.accountRedirect - 0.001 }))).toEqual([
      'support',
      'support: needs human',
    ]);
    expect(added(runAnswers({ hosted_problem: THRESHOLDS.hostedRedirect }))).toEqual([
      'support',
      'support: redirected',
    ]);
    expect(added(runAnswers({ hosted_problem: THRESHOLDS.hostedRedirect - 0.001 }))).toEqual([
      'support',
      'support: needs human',
    ]);
  });
});
