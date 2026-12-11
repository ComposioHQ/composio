/**
 * Drives the approval round trip with a separate Node process per request, so
 * a pause and its answer never share memory. The processes share the signing
 * secret and a file-backed approval store, as servers behind one conversation
 * would. Prints one labelled JSON line per request.
 */
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readExecuted } from './lib.mjs';

const dir = mkdtempSync(join(tmpdir(), 'tanstack-ai-e2e-'));
const env = { ...process.env, APPROVAL_SECRET: randomBytes(32).toString('hex') };

const request = (label, step, name) => {
  const stdout = execFileSync(process.execPath, ['step.mjs', step, name, dir], {
    env,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const line = stdout.split('\n').find(entry => entry.startsWith('RESULT '));
  if (!line) throw new Error(`${label}: no RESULT line in ${stdout}`);
  console.log(`${label} ${line.slice('RESULT '.length)}`);
};

request('PAUSED', 'pause', 'approved');
request('APPROVED', 'approve', 'approved');
request('REPLAYED', 'approve', 'approved');

request('DENY_PAUSED', 'pause', 'denied');
request('DENIED', 'deny', 'denied');

request('CANCEL_PAUSED', 'pause', 'cancelled');
request('CANCELLED', 'cancel', 'cancelled');

request('BATCH', 'batch', 'batch');

console.log(`EXECUTED ${JSON.stringify(readExecuted(dir))}`);
