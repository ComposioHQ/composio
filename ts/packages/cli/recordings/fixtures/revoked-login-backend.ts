/**
 * The revoked-login recordings use the CLI suite's fake Composio (`ts/e2e-tests/cli/fake-backend`).
 * On SIGUSR1 it starts refusing the stored login's key as Apollo does once a session is revoked
 * (HTTP 401, code 2113, slug `UserApiKey_Unauthorized`). When the CLI then opens a new login
 * session, it stands in for the person approving it in the browser and accepts the key again.
 *
 * It writes the environment the CLI needs into the directory given as the first argument, then
 * serves until killed. `revoked-login-setup.sh` drives it. Nothing here reaches a real Composio.
 */

import { writeFileSync } from 'node:fs';
import { USER_API_KEY, startFakeComposio } from '../../../../e2e-tests/cli/fake-backend/src/index';

const directory = process.argv[2];

if (!directory) throw new Error('usage: revoked-login-backend.ts <directory>');

const fake = await startFakeComposio();
const revoked = {
  kind: 'status' as const,
  status: 401,
  body: {
    error: {
      message: 'Invalid or revoked user API key',
      code: 2113,
      slug: 'UserApiKey_Unauthorized',
      status: 401,
    },
  },
};

let restore: (() => void) | undefined;
const approving = new Set<string>();

process.on('SIGUSR1', () => {
  restore = fake.faults.inject({ route: 'auth.session.retrieveInfo', fault: revoked });
});

// Approves a pending login session a moment after the CLI opens it, so the recording shows the wait.
setInterval(() => {
  const pending = fake.world.loginSessions.find(
    session => session.status === 'pending' && !approving.has(session.id)
  );

  if (!pending) return;

  approving.add(pending.id);
  setTimeout(() => {
    restore?.();
    fake.world.linkLoginSession(pending.id);
  }, 2000);
}, 200);

writeFileSync(
  `${directory}/env.sh`,
  [
    `export COMPOSIO_BASE_URL='${fake.host.http}'`,
    `export COMPOSIO_WEB_URL='${fake.host.http}'`,
    `export COMPOSIO_AGENTS_BASE_URL='${fake.host.http}'`,
    `export COMPOSIO_GITHUB_API_BASE_URL='${fake.host.http}'`,
    `export COMPOSIO_GITHUB_URL='${fake.host.http}'`,
    `export COMPOSIO_POSTHOG_INGEST_URL='${fake.host.posthog}'`,
    `export COMPOSIO_FAKE_USER_API_KEY='${USER_API_KEY}'`,
    `export COMPOSIO_CLI_TELEMETRY_DISABLED='1'`,
  ].join('\n') + '\n'
);
