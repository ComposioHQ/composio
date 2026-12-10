/**
 * @composio/eve inside a built eve server, with no API keys: a mock model and
 * fake Composio tools. Unit tests call the provider's callbacks directly; this
 * suite checks what only eve's runtime decides: that a call waiting for
 * approval resumes in a new server process, and that eve's steered() gate asks
 * the turn's caller when another user's message joins the turn.
 */
import { e2e, type E2ETestResult } from '@e2e-tests/utils';
import { describe, it, expect, beforeAll } from 'bun:test';

type Brief = {
  status: string;
  reply?: string;
  error?: string;
  interactions: { id: string; tool?: string }[];
};

const line = (stdout: string, label: string): Brief => {
  const found = stdout.split('\n').find(entry => entry.startsWith(`${label} `));

  if (!found) throw new Error(`${label} missing from fixture output`);

  return JSON.parse(found.slice(label.length + 1)) as Brief;
};

e2e(import.meta.url, {
  // eve requires Node.js 24 or later.
  versions: { node: ['24.22.3', '26.13.1'] },
  usesFixtures: true,
  defineTests: ({ runFixture }) => {
    let result: E2ETestResult;

    beforeAll(async () => {
      result = await runFixture({ filename: 'keyless.mjs' });
    }, 300_000);

    it('exits successfully', () => {
      expect(result.exitCode).toBe(0);
    });

    describe('approval across a server restart', () => {
      it('waits for approval before the protected tool runs', () => {
        expect(line(result.stdout, 'RESTART_PARKED')).toMatchObject({
          status: 'awaiting-input',
          interactions: [{ tool: 'LOCAL_IMESSAGE_SEND' }],
        });
      });

      it('runs the approved call in the restarted process', () => {
        const resumed = line(result.stdout, 'RESTART_RESUMED');

        expect(resumed.status).toBe('completed');
        const trace = line(result.stdout, 'TRACE') as unknown as string[];
        const [firstResolve] = trace.filter(entry => entry.startsWith('resolve'));
        const execute = trace.find(entry => entry.startsWith('execute LOCAL_IMESSAGE_SEND'));

        expect(execute).toBeDefined();
        expect(execute?.split('pid=')[1]).not.toBe(firstResolve?.split('pid=')[1]);
      });
    });

    describe('steered turns', () => {
      it('runs an unprotected tool without approval when nobody else joins', () => {
        const control = line(result.stdout, 'CONTROL');

        expect(control.status).toBe('completed');
        expect(control.reply).toContain('GMAIL_SEND_EMAIL');
      });

      it("asks the caller before the tool runs once another user's message joins", () => {
        expect(line(result.stdout, 'STEER_PARKED')).toMatchObject({
          status: 'awaiting-input',
          interactions: [{ tool: 'GMAIL_SEND_EMAIL' }],
        });
      });

      it('refuses the approval from the user who steered the turn', () => {
        expect(line(result.stdout, 'STEER_BOB_APPROVAL').status).toBe('failed');
      });

      it("runs the tool after the caller's approval", () => {
        const approved = line(result.stdout, 'STEER_ALICE_APPROVAL');

        expect(approved.status).toBe('completed');
        expect(approved.reply).toContain('GMAIL_SEND_EMAIL');
      });
    });
  },
});
