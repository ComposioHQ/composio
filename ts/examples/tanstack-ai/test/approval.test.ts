import { describe, expect, test } from 'bun:test';
import { runApprovalExample } from '../src/approval';

const STAR = 'GITHUB_STAR_A_REPOSITORY_FOR_THE_AUTHENTICATED_USER';

describe('TanStack AI approve-and-resume', () => {
  test('pauses the protected call while the read runs, then runs it once after approval', async () => {
    const run = await runApprovalExample('approve');

    expect(run.interruptIds).toEqual(['mcp_input_call_star']);
    expect(run.approval.toolName).toBe(STAR);
    expect(run.approval.calls).toEqual([
      { slug: STAR, arguments: { owner: 'composiohq', repo: 'composio' } },
    ]);
    expect(Object.keys(run.firstResults)).toEqual(['call_read']);
    expect(JSON.parse(run.firstResults.call_read!)).toMatchObject({ successful: true });
    expect(Object.keys(run.resumedResults)).toEqual(['call_star']);
    expect(JSON.parse(run.resumedResults.call_star!)).toMatchObject({ successful: true });
    expect(run.executed).toEqual(['HACKERNEWS_GET_USER', STAR]);
    expect(run.reply).toContain('Paul Graham');
  });

  test('a denied call never reaches the executor', async () => {
    const run = await runApprovalExample('deny');

    expect(run.resumedResults.call_star).toContain('did not run');
    expect(run.executed).toEqual(['HACKERNEWS_GET_USER']);
  });
});
