import { describe, expect, test } from 'bun:test';
import { Cause, Effect, Exit, Layer, Option } from 'effect';
import { StepOutputs } from '../scripts/lib/actions.ts';
import { GitHubApiError } from '../scripts/lib/github.ts';
import { Issues, WORKFLOW_BOT, type Issue } from '../scripts/issue-triage/issues.ts';
import { Jev, JevError, type JevAnswers } from '../scripts/issue-triage/jev.ts';
import { Unreachable } from '../scripts/issue-triage/http.ts';
import { REDIRECT_COMMENT, REDIRECT_PENDING, REDIRECTED } from '../scripts/issue-triage/route.ts';
import {
  admission,
  apply,
  REQUEST_LABELS,
  authorize,
  classify,
  WorkflowRun,
  type Classification,
  type EventPayload,
} from '../scripts/issue-triage/workflow.ts';
import { answers } from './issue-triage-harness.ts';

type Step = {
  id?: string;
  uses?: string;
  run?: string;
  env?: Record<string, string>;
  with?: Record<string, unknown>;
};
type Job = {
  environment?: string;
  concurrency?: { group: string; 'cancel-in-progress': boolean; queue?: string };
  strategy?: { 'fail-fast': boolean; matrix: { batch: string } };
  permissions: Record<string, string>;
  steps: Step[];
  needs?: string;
  if?: string;
  'timeout-minutes'?: number | string;
};
type Workflow = {
  permissions: Record<string, string>;
  jobs: Record<'authorize' | 'classify' | 'apply', Job> & {
    'report-failure': {
      needs: string[];
      if: string;
      permissions: Record<string, string>;
      uses: string;
    };
  };
  on: {
    issues: { types: string[] };
    issue_comment: { types: string[] };
    workflow_dispatch: { inputs: { issue_number: { required: boolean } } };
  };
};

const rawWorkflow = await Bun.file(
  new URL('../.github/workflows/issue-triage.yml', import.meta.url)
).text();
const workflow = Bun.YAML.parse(rawWorkflow) as Workflow;
const scriptStep = (job: Job) =>
  job.steps.find(step => step.run?.startsWith('bun scripts/issue-triage/main.ts'));

describe('workflow', () => {
  test('permissions, environments, secrets, triggers, and checkouts are strictly scoped', () => {
    const { authorize: auth, classify: cls, apply: app } = workflow.jobs;

    expect(workflow.permissions).toEqual({});
    expect(auth.permissions).toEqual({ contents: 'read' });
    expect(cls.permissions).toEqual({ issues: 'read', contents: 'read' });
    expect(cls.environment).toBe('issue-triage');
    expect(app.environment).toBeUndefined();
    expect(app.permissions).toEqual({ issues: 'write', contents: 'read' });

    expect(scriptStep(auth)?.run).toBe('bun scripts/issue-triage/main.ts authorize');
    expect(scriptStep(cls)?.run).toBe('bun scripts/issue-triage/main.ts classify');
    expect(scriptStep(app)?.run).toBe('bun scripts/issue-triage/main.ts apply');
    expect(Object.keys(scriptStep(auth)?.env ?? {})).toEqual(['GITHUB_TOKEN']);
    expect(Object.keys(scriptStep(cls)?.env ?? {}).sort()).toEqual([
      'GITHUB_TOKEN',
      'TYPESAFE_API_KEY',
    ]);
    expect(Object.keys(scriptStep(app)?.env ?? {}).sort()).toEqual([
      'CLASSIFICATION',
      'GITHUB_TOKEN',
      'ISSUE_NUMBERS',
    ]);
    expect(rawWorkflow).not.toContain('PLAIN_API_KEY');
    expect(rawWorkflow).not.toContain('ANTHROPIC_API_KEY');
    expect(rawWorkflow).not.toContain('actions/github-script');

    expect(workflow.on.issues.types).toEqual(['opened', 'reopened', 'edited', 'labeled']);
    expect(workflow.on.issue_comment.types).toEqual(['created']);
    expect(workflow.on.workflow_dispatch.inputs.issue_number.required).toBe(true);

    for (const job of [auth, cls, app]) {
      const checkout = job.steps.find(step => step.uses?.startsWith('actions/checkout@'));

      expect(checkout?.with).toEqual({ ref: 'next', 'persist-credentials': false });
      expect(
        job.steps.some(step => step.run === 'pnpm install --frozen-lockfile --ignore-scripts')
      ).toBe(true);
    }
  });

  test('apply runs per issue group, serialized, and never cancels a sibling batch', () => {
    const app = workflow.jobs.apply;
    // The job-level pre-filter must match the script's admission rule.

    expect(workflow.jobs.authorize.if).toContain(
      `contains(github.event.issue.labels.*.name, '${REDIRECTED}')`
    );
    expect(workflow.jobs.authorize.if).toContain(
      `contains(fromJSON('${JSON.stringify(REQUEST_LABELS)}'), github.event.label.name)`
    );
    expect(app.needs).toBe('classify');
    expect(app.if).toBe("needs.classify.outputs.classification != ''");
    expect(app.concurrency).toEqual({
      group: 'issue-triage-apply-${{ matrix.batch.group }}',
      'cancel-in-progress': false,
      queue: 'max',
    });
    expect(app.strategy?.['fail-fast']).toBe(false);
    expect(app.strategy?.matrix.batch).toContain('fromJSON(needs.classify.outputs.batches');
    expect(scriptStep(app)?.env?.ISSUE_NUMBERS).toBe('${{ toJSON(matrix.batch.numbers) }}');
  });

  test('a failed run opens or updates the shared workflow failure issue', async () => {
    const report = workflow.jobs['report-failure'];

    expect(report).toEqual({
      needs: ['authorize', 'classify', 'apply'],
      if: 'failure()',
      permissions: { issues: 'write' },
      uses: './.github/workflows/report-workflow-failure.yml',
    });
    expect(
      await Bun.file(
        new URL('../.github/workflows/report-workflow-failure.yml', import.meta.url)
      ).exists()
    ).toBe(true);
  });
});

// --- In-memory GitHub with real routing ---

type Fail = (op: string, arg: string) => GitHubApiError | undefined;
const boom = (status = 500) =>
  new GitHubApiError({ status, method: 'POST', path: '/mock', message: 'mock write failure' });

interface WorldInit {
  readonly state?: 'open' | 'closed';
  readonly labels?: string[];
  readonly closedBy?: string;
  readonly pullRequest?: boolean;
  readonly permission?: boolean | GitHubApiError;
  readonly reporterReplied?: boolean;
}

const noFailure = (): Fail | undefined => undefined;

function createWorld(init: WorldInit = {}) {
  const w = {
    state: init.state ?? 'open',
    labels: new Set(init.labels ?? []),
    closedBy: init.closedBy ?? (init.state === 'closed' ? WORKFLOW_BOT : ''),
    comments: new Array<string>(),
    repoLabels: new Set<string>(),
    calls: new Array<string>(),
    permissionChecks: 0,
    failOn: noFailure(),
    outputs: new Map<string, string>(),
  };

  const hit = (op: string, arg = '', effect: () => void = () => {}) =>
    Effect.suspend(() => {
      w.calls.push(arg ? `${op}:${arg}` : op);
      const error = w.failOn?.(op, arg);

      return error ? Effect.fail(error) : Effect.sync(effect);
    });

  const issue = (number: number): Issue => ({
    number,
    title: 'Synthetic title',
    body: 'Synthetic body',
    state: w.state,
    labels: [...w.labels],
    author: 'reporter',
    closedByWorkflow: w.closedBy === WORKFLOW_BOT,
    isPullRequest: init.pullRequest === true,
  });

  const issues = Layer.succeed(
    Issues,
    Issues.of({
      get: number => {
        const error = w.failOn?.('get', String(number));

        return error ? Effect.fail(error) : Effect.sync(() => issue(number));
      },
      canWrite: () =>
        Effect.suspend(() => {
          w.permissionChecks++;
          const permission = init.permission ?? false;

          return typeof permission === 'boolean'
            ? Effect.succeed(permission)
            : Effect.fail(permission);
        }),
      ensureLabel: ({ name }) =>
        w.repoLabels.has(name)
          ? Effect.void
          : hit('createLabel', name, () => w.repoLabels.add(name)),
      addLabels: (_, labels) =>
        hit('addLabels', labels.join(','), () => labels.forEach(label => w.labels.add(label))),
      removeLabel: (_, label) => hit('removeLabel', label, () => w.labels.delete(label)),
      hasWorkflowComment: (_, marker) =>
        Effect.sync(() => w.comments.some(body => body.includes(marker))),
      repliedAfter: () =>
        hit('repliedAfter', '', () => {}).pipe(Effect.as(init.reporterReplied === true)),
      comment: (_, body) => hit('comment', '', () => w.comments.push(body)),
      setState: (_, state) =>
        hit(state === 'closed' ? 'close' : 'reopen', '', () => {
          w.state = state;
          w.closedBy = state === 'closed' ? WORKFLOW_BOT : '';
        }),
      assign: () => hit('assign'),
    })
  );

  const run = async <A, E>(
    effect: Effect.Effect<A, E, Issues | Jev | WorkflowRun | StepOutputs>,
    options: {
      eventName?: string;
      payload?: EventPayload;
      actor?: string;
      attempt?: number;
      jev?: (title: string) => Effect.Effect<JevAnswers, JevError>;
    } = {}
  ) => {
    w.outputs.clear();
    const layer = Layer.mergeAll(
      issues,
      StepOutputs.memory(w.outputs),
      Layer.succeed(
        Jev,
        Jev.of({ classify: ({ title }) => options.jev?.(title) ?? Effect.succeed(answers({})) })
      ),
      Layer.succeed(
        WorkflowRun,
        WorkflowRun.of({
          eventName: options.eventName ?? 'workflow_dispatch',
          payload: options.payload ?? {},
          actor: options.actor ?? 'maintainer',
          attempt: options.attempt ?? 1,
        })
      )
    );
    const exit = await Effect.runPromise(Effect.exit(effect.pipe(Effect.provide(layer))));

    return Exit.isSuccess(exit) ? undefined : Option.getOrThrow(Cause.findErrorOption(exit.cause));
  };

  return { ...w, world: w, run, sorted: () => [...w.labels].sort() };
}

const opened = { eventName: 'issues', payload: { action: 'opened' } } as const;
const triageLabeled = {
  eventName: 'issues',
  payload: { action: 'labeled', label: { name: 'triage' } },
} as const;
const reply = { eventName: 'issue_comment', payload: { action: 'created' } } as const;
const fresh = (overrides: Partial<JevAnswers>): Classification => ({
  kind: 'answers',
  answers: answers(overrides),
});
const none: Classification = { kind: 'none' };

describe('authorize', () => {
  const issuePayload = (login: string, labels: string[], extra: object = {}): EventPayload => ({
    action: 'created',
    issue: { number: 1, user: { login }, labels: labels.map(name => ({ name })), ...extra },
  });

  test('admits opened issues and reporter replies on redirected issues without a permission check', () => {
    expect(admission('issues', { action: 'opened' }, 'outsider')).toBe('allow');
    expect(
      admission('issue_comment', issuePayload('reporter', ['support: redirected']), 'reporter')
    ).toBe('allow');

    for (const payload of [
      issuePayload('other', ['support: redirected']),
      issuePayload('reporter', ['support: needs human']),
      issuePayload('reporter', ['support: redirected'], { pull_request: {} }),
    ]) {
      expect(admission('issue_comment', payload, 'reporter')).toBe('deny');
    }
  });

  test.each([
    ['triage', 'check-permission'],
    ['support', 'check-permission'],
    ['support: forwarded', 'deny'],
    ['bug', 'deny'],
  ])('a %p label event needs %p', (name, expected) => {
    expect(admission('issues', { action: 'labeled', label: { name } }, 'maintainer')).toBe(
      expected
    );
  });

  test('labels, edits, reopens, and dispatch need write access; lookup errors fail the job', async () => {
    for (const permission of [true, false]) {
      const w = createWorld({ permission });

      expect(await w.run(authorize, { eventName: 'workflow_dispatch' })).toBeUndefined();
      expect(w.outputs.get('allowed')).toBe(String(permission));
      expect(w.world.permissionChecks).toBe(1);
    }

    const errored = createWorld({ permission: boom(403) });

    expect(
      await errored.run(authorize, { eventName: 'issues', payload: { action: 'edited' } })
    ).toMatchObject({ status: 403 });
    expect(errored.outputs.has('allowed')).toBe(false);
  });
});

describe('classify', () => {
  test('a numbered dispatch on a redirected issue skips Jev and keeps its issue group', async () => {
    const w = createWorld({ labels: ['support', 'support: redirected'] });

    expect(await w.run(classify, { payload: { inputs: { issue_number: '106' } } })).toBeUndefined();
    expect(JSON.parse(w.outputs.get('classification') ?? '')).toEqual({ kind: 'none' });
    expect(JSON.parse(w.outputs.get('batches') ?? '')).toEqual([{ group: 42, numbers: [106] }]);
  });

  test('a Jev failure is handed to apply as failed', async () => {
    const w = createWorld();

    const jev = () => Effect.fail(new JevError({ reason: new Unreachable() }));

    expect(
      await w.run(classify, {
        ...opened,
        payload: { action: 'opened', issue: { number: 42, user: null, labels: [] } },
        jev,
      })
    ).toBeUndefined();
    expect(JSON.parse(w.outputs.get('classification') ?? '')).toEqual({ kind: 'failed' });
  });

  test('closed issues produce nothing; bad numbers and pull requests fail with typed errors', async () => {
    const closed = createWorld({ state: 'closed' });

    expect(
      await closed.run(classify, { payload: { inputs: { issue_number: '42' } } })
    ).toBeUndefined();
    expect(closed.outputs.size).toBe(0);

    for (const input of ['', 'abc', '0', '-1', '1.5']) {
      expect(
        await createWorld().run(classify, { payload: { inputs: { issue_number: input } } })
      ).toMatchObject({
        _tag: 'InvalidIssueNumber',
        input,
      });
    }

    expect(
      await createWorld({ pullRequest: true }).run(classify, {
        payload: { inputs: { issue_number: '42' } },
      })
    ).toMatchObject({
      _tag: 'NotAnIssue',
      number: 42,
    });
  });
});

describe('apply', () => {
  const applyOne = (classification: Classification, numbers: number[] = [42]) =>
    apply(classification, numbers);

  test('redirect persists its labels before commenting or closing, then clears the pending marker', async () => {
    const w = createWorld();

    expect(await w.run(applyOne(fresh({ account_specific: 0.95 })), opened)).toBeUndefined();
    const labelWrite = w.calls.findIndex(
      call => call.startsWith('addLabels:') && call.includes('support: redirected')
    );

    expect(labelWrite).toBeGreaterThanOrEqual(0);
    expect(labelWrite).toBeLessThan(w.calls.indexOf('comment'));
    expect(w.calls.indexOf('comment')).toBeLessThan(w.calls.indexOf('close'));
    expect(w.calls.at(-1)).toBe(`removeLabel:${REDIRECT_PENDING}`);
    expect(w.world.state).toBe('closed');
    expect(w.sorted()).toEqual(['support', 'support: redirected']);
    expect(w.comments).toHaveLength(1);
  });

  test('a failed redirect label write posts nothing and closes nothing', async () => {
    const w = createWorld();

    w.world.failOn = op => (op === 'addLabels' ? boom() : undefined);
    expect(await w.run(applyOne(fresh({ account_specific: 0.95 })), opened)).toMatchObject({
      _tag: 'ApplyFailed',
    });
    expect(w.calls).not.toContain('comment');
    expect(w.calls).not.toContain('close');
    expect(w.world.state).toBe('open');
  });

  test.each(['comment', 'close'])(
    're-running after a failed %s finishes the redirect without a duplicate comment',
    async failing => {
      const w = createWorld();
      const classification = fresh({ account_specific: 0.95 });

      w.world.failOn = op => (op === failing ? boom() : undefined);
      expect(await w.run(applyOne(classification), opened)).toBeDefined();
      expect(w.world.state).toBe('open');
      expect(
        w.world.labels.has('support: redirected') && w.world.labels.has(REDIRECT_PENDING)
      ).toBe(true);

      w.world.failOn = undefined;
      expect(await w.run(applyOne(classification), { ...opened, attempt: 2 })).toBeUndefined();
      expect(w.comments).toHaveLength(1);
      expect(w.world.state).toBe('closed');
      expect(w.sorted()).toEqual(['support', 'support: redirected']);
    }
  );

  test('re-running apply finishes cleanup on an already closed redirect', async () => {
    const w = createWorld();
    const classification = fresh({ account_specific: 0.95 });

    w.world.failOn = (op, arg) =>
      op === 'removeLabel' && arg === REDIRECT_PENDING ? boom() : undefined;
    expect(await w.run(applyOne(classification), opened)).toBeDefined();
    expect(w.world.state).toBe('closed');
    expect(w.world.labels.has(REDIRECT_PENDING)).toBe(true);

    w.world.failOn = undefined;
    expect(await w.run(applyOne(classification), { ...opened, attempt: 2 })).toBeUndefined();
    expect(w.sorted()).toEqual(['support', 'support: redirected']);
    expect(w.comments).toHaveLength(1);
  });

  test('maintainer reopen or dispatch on a finished redirect never closes it again; edits never auto-close', async () => {
    const w = createWorld({ labels: ['support', 'support: redirected'] });

    await w.run(applyOne(none), { eventName: 'issues', payload: { action: 'reopened' } });
    await w.run(applyOne(none));
    w.world.labels.add('triage');
    await w.run(applyOne(none), triageLabeled);
    expect(w.calls).toEqual([]);
    expect(w.world.state).toBe('open');

    const edited = createWorld();

    await edited.run(applyOne(fresh({ account_specific: 0.95 })), {
      eventName: 'issues',
      payload: { action: 'edited' },
    });
    expect(edited.world.state).toBe('open');
    expect(edited.sorted()).toEqual(['support', 'support: needs human']);
    expect(edited.comments).toHaveLength(0);
  });

  test('triage on a needs human issue is a fresh classification', async () => {
    const w = createWorld({ labels: ['support', 'support: needs human', 'triage'] });

    expect(await w.run(applyOne(fresh({ hosted_problem: 0.9 })), triageLabeled)).toBeUndefined();
    expect(w.sorted()).toEqual(['support', 'support: redirected']);
    expect(w.comments).toEqual([REDIRECT_COMMENT]);
    expect(w.world.state).toBe('closed');
  });

  test('a classification failure records the triage label and fails the job', async () => {
    const w = createWorld();
    const error = await w.run(applyOne({ kind: 'failed' }), opened);

    expect(error).toMatchObject({ _tag: 'ApplyFailed', failures: [{ issue: 42 }] });
    expect(w.sorted()).toEqual(['triage']);
  });

  test('a maintainer support label redirects the issue to the dashboard', async () => {
    const w = createWorld({ labels: ['support'] });

    expect(
      await w.run(applyOne(none), {
        eventName: 'issues',
        payload: { action: 'labeled', label: { name: 'support' } },
      })
    ).toBeUndefined();
    expect(w.comments).toEqual([REDIRECT_COMMENT]);
    expect(w.world.state).toBe('closed');
    expect(w.sorted()).toEqual(['support', 'support: redirected']);
  });

  test('a reporter reply reopens a workflow-closed redirect for a maintainer, never a human-closed one', async () => {
    const redirected = { state: 'closed' as const, labels: ['support', 'support: redirected'] };
    const w = createWorld(redirected);

    expect(await w.run(applyOne(none), reply)).toBeUndefined();
    expect(w.calls.indexOf(`addLabels:${REDIRECT_PENDING}`)).toBeLessThan(
      w.calls.indexOf('reopen')
    );
    expect(w.world.state).toBe('open');
    expect(w.sorted()).toEqual(['support', 'support: needs human']);
    expect(w.comments).toEqual([]);

    const human = createWorld({ ...redirected, closedBy: 'synthetic-maintainer' });

    expect(await human.run(applyOne(none), reply)).toBeUndefined();
    expect(human.calls).toEqual([]);
    expect(human.world.state).toBe('closed');
  });

  test('a reporter reply resumes a handoff or a redirect that an earlier failure left open', async () => {
    // The label write fails after the reopen: the pending marker lets the next reply finish.
    const w = createWorld({ state: 'closed', labels: ['support', 'support: redirected'] });

    w.world.failOn = (op, arg) =>
      op === 'addLabels' && arg === 'support: needs human' ? boom() : undefined;
    expect(await w.run(applyOne(none), reply)).toBeDefined();
    expect(w.world.state).toBe('open');
    expect(w.sorted()).toEqual(['support', 'support: redirected', REDIRECT_PENDING]);
    w.world.failOn = undefined;
    expect(await w.run(applyOne(none), reply)).toBeUndefined();
    expect(w.sorted()).toEqual(['support', 'support: needs human']);

    // The close fails after the comment: a reply hands it over, and a rerun of the first job does not close it.
    const stuck = createWorld();
    const classification = fresh({ account_specific: 0.95 });

    stuck.world.failOn = op => (op === 'close' ? boom() : undefined);
    expect(await stuck.run(applyOne(classification), opened)).toBeDefined();
    stuck.world.failOn = undefined;
    expect(await stuck.run(applyOne(none), reply)).toBeUndefined();
    expect(stuck.sorted()).toEqual(['support', 'support: needs human']);
    expect(await stuck.run(applyOne(classification), { ...opened, attempt: 2 })).toBeUndefined();
    expect(stuck.world.state).toBe('open');
    expect(stuck.sorted()).toEqual(['support', 'support: needs human']);

    // A redirect a maintainer reopened carries no marker, so a reply leaves it alone.
    const reopened = createWorld({ labels: ['support', 'support: redirected'] });

    expect(await reopened.run(applyOne(none), reply)).toBeUndefined();
    expect(reopened.calls).toEqual([]);
  });

  test('re-running a failed support-label redirect finishes it', async () => {
    const labeled = {
      eventName: 'issues',
      payload: { action: 'labeled', label: { name: 'support' } },
    } as const;
    const w = createWorld({ labels: ['support'] });

    w.world.failOn = op => (op === 'close' ? boom() : undefined);
    expect(await w.run(applyOne(none), labeled)).toBeDefined();
    expect(w.world.state).toBe('open');
    w.world.failOn = undefined;
    expect(await w.run(applyOne(none), { ...labeled, attempt: 2 })).toBeUndefined();
    expect(w.world.state).toBe('closed');
    expect(w.comments).toHaveLength(1);
    expect(w.sorted()).toEqual(['support', 'support: redirected']);
  });

  test('a rerun after the reporter replied keeps the handoff', async () => {
    const w = createWorld({
      labels: ['support', 'support: needs human'],
      reporterReplied: true,
    });
    const labeled = {
      eventName: 'issues',
      payload: { action: 'labeled', label: { name: 'support' } },
    } as const;

    expect(await w.run(applyOne(none), { ...labeled, attempt: 2 })).toBeUndefined();
    expect(w.world.state).toBe('open');
    expect(w.comments).toEqual([]);
    expect(w.sorted()).toEqual(['support', 'support: needs human']);

    const first = createWorld({ labels: ['support'], reporterReplied: true });

    expect(await first.run(applyOne(none), labeled)).toBeUndefined();
    expect(first.calls).not.toContain('repliedAfter');
  });

  test('a batch keeps going after an issue fails to load', async () => {
    const w = createWorld();

    w.world.failOn = (op, arg) => (op === 'get' && arg === '106' ? boom() : undefined);
    const error = await w.run(applyOne(fresh({ is_bug: 0.9 }), [106, 42]), opened);

    expect(error).toMatchObject({
      _tag: 'ApplyFailed',
      failures: [{ issue: 106, message: 'mock write failure' }],
    });
    expect(w.sorted()).toEqual(['bug']);
  });
});
