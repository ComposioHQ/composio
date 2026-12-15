/**
 * The `COMPOSIO_ORG_ID` recordings use the CLI suite's fake Composio (`ts/e2e-tests/cli/fake-backend`),
 * whose user belongs to two orgs. It writes the environment the CLI needs into the directory given
 * as the first argument, then serves until killed. `org-env-setup.sh` drives it. Nothing here
 * reaches a real Composio.
 */

import { writeFileSync } from 'node:fs';
import { USER_API_KEY, startFakeComposio } from '../../../../e2e-tests/cli/fake-backend/src/index';

const directory = process.argv[2];

if (!directory) throw new Error('usage: org-env-backend.ts <directory>');

const fake = await startFakeComposio();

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
