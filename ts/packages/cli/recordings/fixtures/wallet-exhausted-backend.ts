/**
 * The backend a `wallet-exhausted` recording replays against: the CLI suite's fake Composio
 * (`ts/e2e-tests/cli/fake-backend`), answering the calls that bill an Instant wallet with Apollo's
 * own refusal (HTTP 402, code 5508, slug `Metering_WalletBalanceExhausted`).
 *
 * No `COMPOSIO_WEB_URL` is exported, so the CLI runs an execution against this backend rather than
 * the Dashboard, and builds the recovery link from the dashboard it would normally talk to. It
 * writes the environment the CLI needs into the directory given as the first argument, then serves
 * until killed. `wallet-exhausted-setup.sh` drives it. Nothing here reaches a real Composio.
 */

import { writeFileSync } from 'node:fs';
import { USER_API_KEY, startFakeComposio } from '../../../../e2e-tests/cli/fake-backend/src/index';

const directory = process.argv[2];
if (!directory) throw new Error('usage: wallet-exhausted-backend.ts <directory>');

const wallet = {
  message: 'Wallet balance is exhausted. Add credits to resume Instant tool calls.',
  code: 5508,
  slug: 'Metering_WalletBalanceExhausted',
  status: 402,
  request_id: 'req_wallet_recording',
};

const fake = await startFakeComposio();
const refusal = { kind: 'status' as const, status: 402, body: { error: wallet } };
// Every route that runs a tool for an exhausted wallet refuses it the same way: the backend route
// an execution takes here, the Dashboard route a consumer call would take, and a proxied call.
fake.faults.inject({ route: 'toolRouter.session.execute', fault: refusal });
fake.faults.inject({ route: 'dashboard.execute', fault: refusal });
fake.faults.inject({ route: /proxy_execute$/, fault: refusal });

writeFileSync(`${directory}/ca.pem`, fake.caCert);
writeFileSync(
  `${directory}/env.sh`,
  [
    `export COMPOSIO_BASE_URL='${fake.host.http}'`,
    `export COMPOSIO_AGENTS_BASE_URL='${fake.host.http}'`,
    `export COMPOSIO_GITHUB_API_BASE_URL='${fake.host.http}'`,
    `export COMPOSIO_GITHUB_URL='${fake.host.http}'`,
    `export COMPOSIO_POSTHOG_INGEST_URL='${fake.host.posthog}'`,
    `export COMPOSIO_API_KEY='${USER_API_KEY}'`,
    `export COMPOSIO_CLI_TELEMETRY_DISABLED='1'`,
  ].join('\n') + '\n'
);
