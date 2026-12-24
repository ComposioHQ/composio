import { describe, expect, it } from 'vitest';
import {
  answerInputRequests,
  targetsRequiringApproval,
  toolCallTargets,
  type ToolCallTarget,
} from '../../src/lib/toolApproval';
import type { ToolRouterInputRequest } from '../../src/errors/ToolRouterErrors';

const multiExecute = (tools: unknown) => toolCallTargets('COMPOSIO_MULTI_EXECUTE_TOOL', { tools });

describe('toolCallTargets', () => {
  it('returns one tool target for a direct call, upper-cased', () => {
    expect(toolCallTargets('gmail_send_email', { to: 'a@b.c' })).toEqual([
      { kind: 'tool', slug: 'GMAIL_SEND_EMAIL', arguments: { to: 'a@b.c' } },
    ]);
  });

  it('returns one target per nested tool of a multi-execute call', () => {
    expect(
      multiExecute([
        { tool_slug: 'GMAIL_SEND_EMAIL', arguments: { to: 'a@b.c' } },
        { tool_slug: 'hackernews_get_user', arguments: { username: 'pg' } },
      ])
    ).toEqual([
      { kind: 'tool', slug: 'GMAIL_SEND_EMAIL', arguments: { to: 'a@b.c' } },
      { kind: 'tool', slug: 'HACKERNEWS_GET_USER', arguments: { username: 'pg' } },
    ]);
  });

  it.each(['COMPOSIO_REMOTE_WORKBENCH', 'COMPOSIO_REMOTE_BASH_TOOL', 'COMPOSIO_PROXY_EXECUTE'])(
    'marks %s as opaque, directly and nested',
    slug => {
      expect(toolCallTargets(slug, { code: 'x' })).toEqual([
        { kind: 'opaque', slug, arguments: { code: 'x' } },
      ]);
      expect(multiExecute([{ tool_slug: slug, arguments: {} }])[0]?.kind).toBe('opaque');
    }
  );

  it('marks a batch nested in a batch as opaque, so a slug list always gates it', () => {
    const targets = multiExecute([
      {
        tool_slug: 'composio_multi_execute_tool',
        arguments: { tools: [{ tool_slug: 'GMAIL_SEND_EMAIL', arguments: {} }] },
      },
    ]);

    expect(targets.map(target => target.kind)).toEqual(['opaque']);
    expect(targetsRequiringApproval(targets, ['GMAIL_SEND_EMAIL'])).toEqual(targets);
  });

  it('marks unreadable multi-execute arguments as malformed', () => {
    expect(multiExecute('GMAIL_SEND_EMAIL')).toEqual([
      expect.objectContaining({ kind: 'malformed', slug: 'COMPOSIO_MULTI_EXECUTE_TOOL' }),
    ]);
    expect(
      multiExecute([{ arguments: {} }, 'GMAIL_SEND_EMAIL']).map(target => target.kind)
    ).toEqual(['malformed', 'malformed']);
  });
});

describe('targetsRequiringApproval', () => {
  const batch = multiExecute([
    { tool_slug: 'GMAIL_SEND_EMAIL', arguments: {} },
    { tool_slug: 'HACKERNEWS_GET_USER', arguments: {} },
  ]);

  it('flags listed slugs case-insensitively and leaves the rest', () => {
    expect(targetsRequiringApproval(batch, ['gmail_send_email']).map(t => t.slug)).toEqual([
      'GMAIL_SEND_EMAIL',
    ]);
    expect(targetsRequiringApproval(batch, ['SLACK_SEND_MESSAGE'])).toEqual([]);
  });

  it('flags opaque and malformed targets under any slug list', () => {
    const targets = [
      ...toolCallTargets('COMPOSIO_REMOTE_WORKBENCH', {}),
      ...multiExecute('broken'),
    ];

    expect(targetsRequiringApproval(targets, []).map(t => t.kind)).toEqual(['opaque', 'malformed']);
  });

  it('lets a predicate decide every target except malformed ones', () => {
    const targets = [...toolCallTargets('COMPOSIO_REMOTE_WORKBENCH', {}), ...multiExecute(null)];

    const never = (_target: ToolCallTarget) => false;

    expect(targetsRequiringApproval(targets, never).map(t => t.kind)).toEqual(['malformed']);
    expect(
      targetsRequiringApproval(batch, target => target.slug.startsWith('GMAIL_')).map(t => t.slug)
    ).toEqual(['GMAIL_SEND_EMAIL']);
  });

  it('matches a custom tool by its local name or its original slug', () => {
    const local = toolCallTargets('LOCAL_DEV_TOOLS_TRANSFER_FUNDS', {});
    const nestedOriginal = multiExecute([{ tool_slug: 'TRANSFER_FUNDS', arguments: {} }]);

    expect(targetsRequiringApproval(local, ['TRANSFER_FUNDS'])).toHaveLength(1);
    expect(
      targetsRequiringApproval(nestedOriginal, ['LOCAL_DEV_TOOLS_TRANSFER_FUNDS'])
    ).toHaveLength(1);
    expect(targetsRequiringApproval(local, ['FUNDS_REPORT'])).toEqual([]);
  });
});

const approvalForm = (choices: string[]): ToolRouterInputRequest => ({
  type: 'elicitation',
  mode: 'form',
  message: 'Allow GMAIL_SEND_EMAIL?',
  requestedSchema: {
    type: 'object',
    properties: { decision: { type: 'string', oneOf: choices.map(c => ({ const: c })) } },
  },
});

describe('answerInputRequests', () => {
  const approval = approvalForm(['approve', 'always_approve', 'deny']);

  it('approves every approval question with a one-time approve', () => {
    expect(answerInputRequests({ a: approval, b: approval }, 'approve')).toEqual({
      a: { action: 'accept', content: { decision: 'approve' } },
      b: { action: 'accept', content: { decision: 'approve' } },
    });
  });

  it('declines every approval question on deny', () => {
    expect(answerInputRequests({ a: approval }, 'deny')).toEqual({ a: { action: 'decline' } });
  });

  it('reads choices from an enum too', () => {
    const enumForm: ToolRouterInputRequest = {
      ...approval,
      requestedSchema: {
        type: 'object',
        properties: { decision: { type: 'string', enum: ['approve', 'deny'] } },
      },
    };

    expect(answerInputRequests({ a: enumForm }, 'approve')).toEqual({
      a: { action: 'accept', content: { decision: 'approve' } },
    });
  });

  it('answers nothing when any question is not an approval offering approve', () => {
    const other: ToolRouterInputRequest = {
      ...approval,
      requestedSchema: { type: 'object', properties: { approved: { type: 'boolean' } } },
    };

    expect(answerInputRequests({ a: approval, b: other }, 'approve')).toBeUndefined();
    expect(
      answerInputRequests({ a: approvalForm(['always_approve', 'deny']) }, 'approve')
    ).toBeUndefined();
    expect(answerInputRequests({}, 'approve')).toBeUndefined();
  });
});
