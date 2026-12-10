/**
 * Home isolation: a host process gets an environment built from nothing. No variable of the
 * process running the suite reaches it unless the allowlist names it.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as BunServices from '@effect/platform-bun/BunServices';
import { Effect } from 'effect';
import {
  allowedVariables,
  type ComposioTarget,
  hostConfigDirectory,
  hostEnvironment,
  type HostLayout,
  scrubber,
} from '../src/hosts/environment';
import { run } from '../src/process';

const HOSTS = ['claude', 'codex', 'pi', 'agy'] as const;

const PARENT_ONLY = {
  FIRST_TASK_PARENT_MARKER: 'must-not-leak',
  COMPOSIO_API_KEY: 'parent-project-key-must-not-leak',
  OPENAI_API_KEY: 'parent-openai-key-must-not-leak',
  ANTHROPIC_BASE_URL: 'https://parent.invalid',
};

let scratch = '';
let layout: HostLayout;
const saved = new Map<string, string | undefined>();

const composio: ComposioTarget = {
  baseUrl: 'https://staging-backend.composio.dev',
  webUrl: 'https://staging-dashboard.composio.dev',
  userKey: null,
};

beforeAll(async () => {
  scratch = await mkdtemp(`${tmpdir()}/first-task-hosts-env-`);
  layout = {
    variant: 'env-test',
    root: scratch,
    home: `${scratch}/home`,
    bin: `${scratch}/bin`,
    logs: `${scratch}/logs`,
    work: scratch,
    tmp: `${scratch}/tmp`,
  };

  for (const [name, value] of Object.entries(PARENT_ONLY)) {
    saved.set(name, process.env[name]);
    process.env[name] = value;
  }
});

afterAll(async () => {
  for (const [name, value] of saved) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }

  await rm(scratch, { recursive: true, force: true });
});

describe.each(HOSTS)('%s environment', host => {
  const credential = {
    name: `${host.toUpperCase()}_TEST_CREDENTIAL`,
    value: 'variant-credential-value',
  };

  const environment = () => hostEnvironment({ layout, host, credential, composio });

  test('contains only allowlisted variables', () => {
    const allowed = allowedVariables({ host, credentialNames: [credential.name] });

    expect(Object.keys(environment()).filter(name => !allowed.has(name))).toEqual([]);
  });

  test('carries nothing from the parent process', () => {
    const built = environment();

    for (const [name, value] of Object.entries(PARENT_ONLY)) {
      expect(built[name]).toBeUndefined();
      expect(Object.values(built)).not.toContain(value);
    }

    expect(built.HOME).toBe(layout.home);
    const parentPath = (process.env.PATH ?? '')
      .split(':')
      .filter(entry => !entry.startsWith('/usr/') && entry !== '/bin' && entry !== '/sbin');

    expect(built.PATH?.split(':').filter(entry => parentPath.includes(entry))).toEqual([]);
  });

  test('holds one provider credential and, without a user key, no Composio credential', () => {
    const built = environment();
    const secrets = Object.keys(built).filter(name => /KEY|TOKEN|SECRET|CREDENTIAL/.test(name));

    expect(secrets).toEqual([credential.name]);
    expect(built.COMPOSIO_BASE_URL).toBe(composio.baseUrl);
    expect(built.COMPOSIO_CLI_TELEMETRY_DISABLED).toBe('1');
  });

  test('logged in, holds exactly two secret values: the provider credential and the user key', () => {
    const userKey = { name: 'COMPOSIO_USER_API_KEY', value: 'uak_variant-user-key-value' };
    const built = hostEnvironment({ layout, host, credential, composio: { ...composio, userKey } });
    const named = Object.keys(built).filter(name => /KEY|TOKEN|SECRET|CREDENTIAL/.test(name));

    expect(named.sort()).toEqual([userKey.name, credential.name].sort());
    // No other variable carries either value, under any name.
    const scrub = scrubber([credential, userKey]);
    const carrying = Object.entries(built).flatMap(([name, value]) =>
      scrub(value) === value ? [] : [name]
    );

    expect(carrying.sort()).toEqual([userKey.name, credential.name].sort());
  });

  test('a spawned process sees exactly that environment', async () => {
    const built = environment();
    const completed = await Effect.runPromise(
      run({
        command: '/usr/bin/env',
        args: [],
        env: built,
        cwd: scratch,
        timeout: '20 seconds',
      }).pipe(Effect.provide(BunServices.layer))
    );

    expect(completed.exitCode).toBe(0);
    const seen = completed.stdout
      .split('\n')
      .filter(line => line.includes('='))
      .map(line => line.slice(0, line.indexOf('=')));
    // The operating system may add these to any process; nothing else is tolerated.
    const fromTheSystem = new Set(['_', 'PWD', 'OLDPWD', 'SHLVL', '__CF_USER_TEXT_ENCODING']);

    expect(seen.filter(name => !(name in built) && !fromTheSystem.has(name))).toEqual([]);
    expect(completed.stdout).not.toContain('must-not-leak');
    expect(completed.stdout).toContain(`HOME=${layout.home}`);
  });
});

test('each host is pointed at its own config directory inside the clean home', () => {
  const variableOf = (host: (typeof HOSTS)[number]) =>
    Object.entries(hostEnvironment({ layout, host, credential: null, composio })).filter(
      ([, value]) => value === hostConfigDirectory(layout, host)
    );

  expect(variableOf('claude')).toEqual([['CLAUDE_CONFIG_DIR', `${scratch}/home/.claude`]]);
  expect(variableOf('codex')).toEqual([['CODEX_HOME', `${scratch}/home/.codex`]]);
  expect(variableOf('pi')).toEqual([['PI_CODING_AGENT_DIR', `${scratch}/home/.pi/agent`]]);
  // Antigravity has no such variable: it finds its directory through HOME.
  expect(variableOf('agy')).toEqual([]);
  expect(hostConfigDirectory(layout, 'agy')).toBe(`${scratch}/home/.gemini/antigravity-cli`);
});

test('the user key is added under its own name only when there is one', () => {
  const withKey = hostEnvironment({
    layout,
    host: 'claude',
    credential: null,
    composio: { ...composio, userKey: { name: 'COMPOSIO_USER_API_KEY', value: 'uak_test-value' } },
  });

  expect(withKey.COMPOSIO_USER_API_KEY).toBe('uak_test-value');
  expect(
    hostEnvironment({ layout, host: 'claude', credential: null, composio }).COMPOSIO_USER_API_KEY
  ).toBeUndefined();
});

test('the scrubber names the variable and leaves short values alone', () => {
  const scrub = scrubber([
    { name: 'PROVIDER_KEY', value: 'sk-test-0123456789' },
    { name: 'SHORT', value: 'abc' },
  ]);

  expect(scrub('Authorization: Bearer sk-test-0123456789 abc')).toBe(
    'Authorization: Bearer <PROVIDER_KEY> abc'
  );
});
