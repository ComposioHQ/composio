/**
 * One server request, run in its own process: `node step.mjs <step> <name> <dir>`.
 * `pause` starts a turn whose model calls GMAIL_SEND_EMAIL and saves what the
 * browser would receive. `approve`, `deny` and `cancel` answer that pause
 * the way the browser would and resume the run. `batch` runs a batch that
 * holds no protected tool.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readComposioApproval } from '@composio/tanstack-ai/client';
import { MULTI, assistantCalling, readExecuted, runTurn, userMessage } from './lib.mjs';

const [step, name, dir] = process.argv.slice(2);
const statePath = join(dir, `${name}.json`);
const threadId = `thread_${name}`;
const executedBefore = readExecuted(dir).length;
const report = ({ interrupts, ...run }) =>
  console.log(
    `RESULT ${JSON.stringify({
      pid: process.pid,
      ...run,
      interrupts: interrupts.map(({ id, reason }) => ({ id, reason })),
      executed: readExecuted(dir).slice(executedBefore),
    })}`
  );

if (step === 'pause') {
  const calls = [
    { id: `call_${name}`, name: 'GMAIL_SEND_EMAIL', input: { to: `${name}@acme.com` } },
  ];
  const run = await runTurn({ dir, threadId, responses: [{ toolCalls: calls }] });
  writeFileSync(statePath, JSON.stringify({ calls, runId: run.runId, interrupts: run.interrupts }));
  const approval = run.interrupts[0] && readComposioApproval(run.interrupts[0]);
  report({
    ...run,
    approval: approval && {
      message: approval.message,
      toolName: approval.toolName,
      calls: approval.calls,
    },
  });
} else if (step === 'batch') {
  const input = { tools: [{ tool_slug: 'HACKERNEWS_GET_USER', arguments: { username: 'pg' } }] };
  report(
    await runTurn({
      dir,
      threadId,
      responses: [{ toolCalls: [{ id: `call_${name}`, name: MULTI, input }] }, { text: 'Done.' }],
    })
  );
} else {
  const { calls, runId, interrupts } = JSON.parse(readFileSync(statePath, 'utf8'));
  const [interrupt] = interrupts;
  const approval = readComposioApproval(interrupt);
  if (!approval) throw new Error(`${name}: the pause is not a Composio approval`);
  const resume =
    step === 'cancel'
      ? { interruptId: interrupt.id, status: 'cancelled' }
      : {
          interruptId: interrupt.id,
          status: 'resolved',
          payload: step === 'approve' ? approval.approve() : approval.deny('Wrong recipient'),
        };
  report(
    await runTurn({
      dir,
      threadId,
      responses: [{ text: 'Done.' }],
      messages: [userMessage, assistantCalling(calls)],
      parentRunId: runId,
      resume: [resume],
    })
  );
}
