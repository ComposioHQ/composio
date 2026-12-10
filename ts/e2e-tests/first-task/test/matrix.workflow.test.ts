import { expect, test } from 'bun:test';
import { Schema } from 'effect';

const workflowArgs = process.env.FIRST_TASK_WORKFLOW_ARGS;
const decodeArgs = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Array(Schema.String)));

test.skipIf(workflowArgs === undefined)(
  'the first-task matrix produces a verdict',
  async () => {
    const args = decodeArgs(workflowArgs);
    const summary = process.env.FIRST_TASK_WORKFLOW_SUMMARY;

    if (!summary) throw new Error('FIRST_TASK_WORKFLOW_SUMMARY must name the matrix summary file');

    const child = Bun.spawn(
      [process.execPath, 'run', 'src/bin.ts', 'run', ...args, '--summary-out', summary],
      { stdout: 'inherit', stderr: 'inherit' }
    );
    const exitCode = await child.exited;

    expect(
      await Bun.file(summary).exists(),
      `The matrix exited ${exitCode} without a summary`
    ).toBe(true);
    const exitFile = process.env.FIRST_TASK_WORKFLOW_EXIT_FILE;

    if (exitFile === undefined) {
      expect(exitCode).toBe(0);
      return;
    }

    // Live and record jobs check the written rows and summary before accepting a failed grade.
    await Bun.write(exitFile, `${exitCode}\n`);
    expect([0, 1]).toContain(exitCode);
  },
  { timeout: 4 * 60 * 60 * 1000 }
);
