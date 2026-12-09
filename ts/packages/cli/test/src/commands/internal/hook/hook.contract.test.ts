import { expect, test } from 'bun:test';
import { temporaryDirectoryTask } from 'tempy';
import { runHook } from 'test/__utils__/agent-hooks';

// Written into users' host configurations and generated extensions by released CLIs. Listed
// here rather than imported, so removing or renaming one fails this test.
const RELEASED_HOSTS = ['claude', 'codex', 'pi', 'antigravity', 'grok', 'opencode'];
const RELEASED_EVENTS = ['session-start', 'user-prompt-submit'];

test.each(RELEASED_EVENTS.flatMap(event => RELEASED_HOSTS.map(host => [event, host])))(
  'internal hook %s --host %s stays accepted and exits 0',
  (event, host) =>
    temporaryDirectoryTask(home => {
      const run = runHook(home, ['internal', 'hook', event, '--host', host], '{}');
      expect(run.status).toBe(0);
      expect(run.stderr).toBe('');
    })
);
