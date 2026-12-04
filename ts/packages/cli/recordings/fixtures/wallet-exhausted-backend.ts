/**
 * The backend a `wallet-exhausted` recording replays against: the CLI suite's fake Composio
 * (`ts/e2e-tests/cli/fake-backend`), answering the two calls that bill an Instant wallet with
 * Apollo's own refusal (HTTP 402, code 5508, slug `Metering_WalletBalanceExhausted`).
 *
 * It writes the environment the CLI needs into the directory given as the first argument, then
 * serves until killed. `wallet-exhausted.sh` drives it. Nothing here reaches a real Composio.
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
// The Dashboard answers a consumer `execute` with the refusal as a result body...
fake.faults.inject({
  route: 'dashboard.execute',
  fault: {
    kind: 'status',
    status: 200,
    body: { result: { data: { json: { ok: false, status: 402, error: wallet } } } },
  },
});
// ...while the backend refuses a proxied call with the same envelope as an error.
fake.faults.inject({
  route: /proxy_execute$/,
  fault: { kind: 'status', status: 402, body: { error: wallet } },
});

writeFileSync(`${directory}/ca.pem`, fake.caCert);
writeFileSync(
  `${directory}/env.sh`,
  [
    `export COMPOSIO_BASE_URL='${fake.host.http}'`,
    `export COMPOSIO_WEB_URL='${fake.host.https}'`,
    `export COMPOSIO_AGENTS_BASE_URL='${fake.host.http}'`,
    `export COMPOSIO_GITHUB_API_BASE_URL='${fake.host.http}'`,
    `export COMPOSIO_GITHUB_URL='${fake.host.http}'`,
    `export COMPOSIO_POSTHOG_INGEST_URL='${fake.host.posthog}'`,
    `export COMPOSIO_API_KEY='${USER_API_KEY}'`,
    `export NODE_EXTRA_CA_CERTS='${directory}/ca.pem'`,
    `export COMPOSIO_CLI_TELEMETRY_DISABLED='1'`,
  ].join('\n') + '\n'
);
