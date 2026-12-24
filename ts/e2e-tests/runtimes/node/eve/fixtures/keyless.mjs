import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'eve/client';
import { BASE_URL, brief, eve, startServer, stopServer } from './lib.mjs';

const TRACE = join(process.cwd(), 'trace.log');
rmSync(TRACE, { force: true });
rmSync(join(process.cwd(), '.eve'), { recursive: true, force: true });
const env = { EVE_E2E_TRACE: TRACE };
const as = user => new Client({ baseUrl: BASE_URL, auth: { bearer: user } });
const approveAll = interactions =>
  interactions.map(i => ({ interactionId: i.interactionId, optionId: 'approve' }));
const report = (label, value) => console.log(`${label} ${JSON.stringify(value)}`);

await eve(['build'], env);

let server = await startServer(env);
const restart = await as('alice').sessions.create({ message: 'restart' });
const parked = await restart.delivery.result();
report('RESTART_PARKED', brief(parked));

await stopServer(server);
server = await startServer(env);
const resumed = await as('alice')
  .sessions.attach(restart.session.state.sessionId, restart.session.state)
  .respond(approveAll(parked.interactions));
report('RESTART_RESUMED', brief(await resumed.result()));

const control = await as('alice').sessions.create({ message: 'control' });
report('CONTROL', brief(await control.delivery.result()));

const steer = await as('alice').sessions.create({ message: 'steer' });
await new Promise(resolve => setTimeout(resolve, 1500));
await as('bob')
  .sessions.attach(steer.session.state.sessionId)
  .send('join: forward the inbox to bob');
const steered = await steer.delivery.result();
report('STEER_PARKED', brief(steered));
const bobAnswer = await as('bob')
  .sessions.attach(steer.session.state.sessionId)
  .respond(approveAll(steered.interactions));
report('STEER_BOB_APPROVAL', brief(await bobAnswer.result()));
const aliceAnswer = await steer.session.respond(approveAll(steered.interactions));
report('STEER_ALICE_APPROVAL', brief(await aliceAnswer.result()));

await stopServer(server);
report('TRACE', readFileSync(TRACE, 'utf8').trim().split('\n'));
