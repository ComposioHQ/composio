import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const evePkg = require.resolve('eve/package.json');
const { bin } = require('eve/package.json');
const eveBin = join(dirname(evePkg), typeof bin === 'string' ? bin : bin.eve);

export const PORT = 4311;
export const BASE_URL = `http://127.0.0.1:${PORT}`;

export function eve(args, env = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [eveBin, ...args], {
      env: { ...process.env, ...env },
      stdio: ['ignore', 'inherit', 'inherit'],
    });
    child.on('error', reject);
    child.on('exit', code =>
      code === 0 ? resolve() : reject(new Error(`eve ${args[0]} exited with ${code}`))
    );
  });
}

// `eve start` serves from a child process, so the server runs in its own process
// group and stopServer kills the whole group.
export async function startServer(env = {}) {
  const child = spawn(process.execPath, [eveBin, 'start', '--port', String(PORT)], {
    env: { ...process.env, ...env },
    stdio: ['ignore', 'inherit', 'inherit'],
    detached: true,
  });
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`eve start exited with ${child.exitCode}`);
    try {
      if ((await fetch(`${BASE_URL}/eve/v1/health`)).ok) return child;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  process.kill(-child.pid, 'SIGKILL');
  throw new Error('eve start did not become healthy within 60s');
}

export async function stopServer(child) {
  try {
    process.kill(-child.pid, 'SIGKILL');
  } catch {}
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    try {
      await fetch(`${BASE_URL}/eve/v1/health`);
    } catch {
      return;
    }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error(`port ${PORT} still answers after stopping the eve server`);
}

export const brief = result => ({
  status: result.status,
  reply: result.reply,
  error: result.error?.message,
  interactions: result.interactions.map(i => ({
    id: i.interactionId,
    tool: i.toolName ?? i.call?.name,
  })),
});
