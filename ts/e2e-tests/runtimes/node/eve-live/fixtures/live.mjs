import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'eve/client';
import { BASE_URL, brief, eve, startServer, stopServer } from './lib.mjs';

const TRACE = join(process.cwd(), 'trace.log');
rmSync(TRACE, { force: true });
rmSync(join(process.cwd(), '.eve'), { recursive: true, force: true });
const env = { EVE_E2E_TRACE: TRACE };

await eve(['build'], env);
const server = await startServer(env);
try {
  const client = new Client({ baseUrl: BASE_URL, auth: { bearer: 'alice' } });
  const { delivery } = await client.sessions.create({
    message: 'What is the first story on the Hacker News front page right now?',
  });
  console.log(`TURN ${JSON.stringify(brief(await delivery.result()))}`);
} finally {
  await stopServer(server);
}
const calls = existsSync(TRACE)
  ? readFileSync(TRACE, 'utf8')
      .trim()
      .split('\n')
      .filter(Boolean)
      .map(entry => JSON.parse(entry))
  : [];
console.log(`CALLS ${JSON.stringify(calls)}`);
