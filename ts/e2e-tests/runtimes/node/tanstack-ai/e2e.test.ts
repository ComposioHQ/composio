/**
 * @composio/tanstack-ai installed from packed tarballs next to @tanstack/ai
 * from npm, with no API keys: fakeText() stands in for the model and a fake
 * executor for Composio. Each request of the approval round trip runs in its
 * own Node process, so the suite checks that a pause can be answered by a
 * process that did not raise it, that the approval runs the call once, and
 * that a denied or cancelled call never reaches Composio.
 */
import { e2e, type E2ETestResultWithSetup } from '@e2e-tests/utils';
import { describe, it, expect, beforeAll } from 'bun:test';
import { z } from 'zod';

const Executed = z.object({
  pid: z.number(),
  slug: z.string(),
  args: z.record(z.string(), z.unknown()),
});

const StepResult = z.object({
  pid: z.number(),
  interrupts: z.array(z.object({ id: z.string(), reason: z.string() })),
  results: z.array(z.object({ toolCallId: z.string(), content: z.string() })),
  executed: z.array(Executed),
  approval: z.optional(
    z.object({ message: z.string(), toolName: z.string(), calls: z.array(z.unknown()) })
  ),
});

const ToolResult = z.object({ successful: z.boolean(), error: z.string().nullable() });

/** The JSON a fixture printed after `label`, checked against `schema`. */
const labelled = <T extends z.ZodType>(schema: T, stdout: string, label: string): z.infer<T> => {
  const found = stdout.split('\n').find(entry => entry.startsWith(`${label} `));

  if (!found) throw new Error(`${label} missing from fixture output`);

  return schema.parse(JSON.parse(found.slice(label.length + 1)));
};

const line = (stdout: string, label: string) => labelled(StepResult, stdout, label);

const toolResult = (request: z.infer<typeof StepResult>) => {
  const [result] = request.results;

  expect(request.results).toHaveLength(1);

  return ToolResult.parse(JSON.parse(result?.content ?? 'null'));
};

e2e(import.meta.url, {
  // @composio/tanstack-ai requires Node.js 22.22.3 or later.
  versions: { node: ['22.23.5', '24.22.3', '26.13.1'] },
  usesFixtures: true,
  defineTests: ({ runFixture }) => {
    let result: E2ETestResultWithSetup;

    beforeAll(async () => {
      result = await runFixture({
        filename: 'index.mjs',
        // `install:tanstack-ai` packs and installs the provider tarball, which reifies
        // the full fixture dependency tree, so no separate `npm install` is needed.
        setup: 'npm run install:tanstack-ai && npm run typecheck',
      });
    }, 600_000);

    describe('setup', () => {
      it('installs and typechecks successfully', () => {
        expect(result.setup.exitCode).toBe(0);
        expect(result.setup.stdout).toContain('tanstack ai typecheck passed');
      });
    });

    it('exits successfully', () => {
      expect(result.exitCode).toBe(0);
    });

    describe('approval in a fresh process', () => {
      it('pauses the protected call before it reaches Composio', () => {
        const paused = line(result.stdout, 'PAUSED');

        expect(paused.interrupts).toEqual([
          { id: 'mcp_input_call_approved', reason: 'composio_approval' },
        ]);
        expect(paused.approval).toMatchObject({
          toolName: 'GMAIL_SEND_EMAIL',
          calls: [{ slug: 'GMAIL_SEND_EMAIL', arguments: { to: 'approved@acme.com' } }],
        });
        expect(paused.executed).toEqual([]);
      });

      it('runs the call once in the process that receives the approval', () => {
        const paused = line(result.stdout, 'PAUSED');
        const approved = line(result.stdout, 'APPROVED');

        expect(approved.pid).not.toBe(paused.pid);
        expect(approved.interrupts).toEqual([]);
        expect(approved.executed).toEqual([
          { pid: approved.pid, slug: 'GMAIL_SEND_EMAIL', args: { to: 'approved@acme.com' } },
        ]);
        expect(toolResult(approved).successful).toBe(true);
      });

      it('refuses the same approval sent again from another process', () => {
        const replayed = line(result.stdout, 'REPLAYED');

        expect(replayed.executed).toEqual([]);
        expect(toolResult(replayed).error).toContain('already answered');
      });
    });

    describe('answers that do not run the call', () => {
      it('returns a not-run result with the reason when the call is denied', () => {
        expect(line(result.stdout, 'DENY_PAUSED').interrupts).toHaveLength(1);
        const denied = line(result.stdout, 'DENIED');

        expect(denied.interrupts).toEqual([]);
        expect(denied.executed).toEqual([]);
        expect(toolResult(denied)).toMatchObject({ successful: false });
        expect(toolResult(denied).error).toContain('Wrong recipient');
        expect(toolResult(denied).error).toContain('did not run');
      });

      it('returns a not-run result when the interrupt is cancelled', () => {
        expect(line(result.stdout, 'CANCEL_PAUSED').interrupts).toHaveLength(1);
        const cancelled = line(result.stdout, 'CANCELLED');

        expect(cancelled.executed).toEqual([]);
        expect(toolResult(cancelled).error).toContain('did not run');
      });
    });

    it('runs a batch with no protected tool without pausing', () => {
      const batch = line(result.stdout, 'BATCH');

      expect(batch.interrupts).toEqual([]);
      expect(batch.executed.map(call => call.slug)).toEqual(['COMPOSIO_MULTI_EXECUTE_TOOL']);
      expect(toolResult(batch).successful).toBe(true);
    });

    it('sends Composio only the approved call and the batch', () => {
      const executed = labelled(z.array(Executed), result.stdout, 'EXECUTED');

      expect(executed.map(call => [call.slug, call.args])).toEqual([
        ['GMAIL_SEND_EMAIL', { to: 'approved@acme.com' }],
        [
          'COMPOSIO_MULTI_EXECUTE_TOOL',
          { tools: [{ tool_slug: 'HACKERNEWS_GET_USER', arguments: { username: 'pg' } }] },
        ],
      ]);
    });
  },
});
