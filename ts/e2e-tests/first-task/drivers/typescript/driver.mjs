#!/usr/bin/env node
/**
 * SDK entry-point driver for the TypeScript SDK (`@composio/core`).
 *
 * Speaks JSON lines: one request object per stdin line, one response per stdout line,
 * `{ id, ok: true, result }` or `{ id, ok: false, error: { name, message, status, body } }`.
 * stderr is free-form logs. Requests are handled one at a time, in arrival order.
 *
 * Operations (identical in drivers/python/driver_sync.py and driver_async.py):
 *   hello                 the SDK's identity and the base URL its client holds; no network
 *   open { userId, toolkits|null, search }
 *                         creates a session; search=false then sends session.update
 *   tools                 the session's raw tool definitions
 *   execute { name, arguments }
 *                         a session tool; meta tools go through executeMeta
 *   execute_direct { slug, arguments, userId? }
 *                         tools.execute by slug, no session involved
 *   connected_accounts { userId }
 *                         how many connected accounts the user has
 *   close { deleteSession? }
 *                         deletes the session (default) and exits 0
 *
 * The API key and base URL come from COMPOSIO_API_KEY and COMPOSIO_BASE_URL only. The package is
 * resolved from FIRST_TASK_SDK_RESOLVE_FROM when set (an isolated install of a published
 * release), otherwise from this file's own location (the workspace checkout).
 */
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, sep } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SDK_PACKAGE = '@composio/core';

/** The slugs `session.executeMeta` accepts; other session tools go through `session.execute`. */
const META_TOOL_SLUGS = new Set([
  'COMPOSIO_SEARCH_TOOLS',
  'COMPOSIO_MULTI_EXECUTE_TOOL',
  'COMPOSIO_MANAGE_CONNECTIONS',
  'COMPOSIO_WAIT_FOR_CONNECTIONS',
  'COMPOSIO_REMOTE_WORKBENCH',
  'COMPOSIO_REMOTE_BASH_TOOL',
  'COMPOSIO_GET_TOOL_SCHEMAS',
  'COMPOSIO_SUBMIT_FEEDBACK',
  'COMPOSIO_PROXY_EXECUTE',
]);

/** sysexits.h EX_CONFIG: the driver was started without a usable configuration. */
const EXIT_CONFIG = 78;
/** sysexits.h EX_SOFTWARE: the SDK could not be loaded or constructed. */
const EXIT_SDK = 70;

const apiKey = process.env.COMPOSIO_API_KEY ?? '';
const baseUrl = process.env.COMPOSIO_BASE_URL ?? '';

// stdout carries the protocol and nothing else: anything the SDK prints goes to stderr.
const writeProtocol = process.stdout.write.bind(process.stdout);
for (const method of ['log', 'info', 'debug', 'warn', 'trace']) {
  console[method] = (...args) => console.error(...args);
}

const redact = text => (apiKey === '' ? text : text.split(apiKey).join('[REDACTED]'));

const fatal = (code, message) => {
  process.stderr.write(redact(`driver.mjs: ${message}\n`));
  process.exit(code);
};

if (baseUrl === '') fatal(EXIT_CONFIG, 'COMPOSIO_BASE_URL is not set; refusing to start');
if (apiKey === '') fatal(EXIT_CONFIG, 'COMPOSIO_API_KEY is not set; refusing to start');

const respond = message => {
  writeProtocol(redact(JSON.stringify(message)) + '\n');
};

/** Walks the cause chain for the HTTP status and body the API client attached to an error. */
const describeError = error => {
  let status = null;
  let body = null;
  for (let current = error, depth = 0; current != null && depth < 6; depth += 1) {
    const candidate = current.status ?? current.statusCode;
    if (status === null && Number.isInteger(candidate)) status = candidate;
    if (body === null && current.error !== undefined && typeof current.error !== 'function') {
      body = current.error;
    }
    current = current.cause;
  }
  return {
    name: error?.name ?? error?.constructor?.name ?? 'Error',
    message: String(error?.message ?? error),
    status,
    body,
  };
};

const locateSdk = () => {
  const resolveFrom =
    process.env.FIRST_TASK_SDK_RESOLVE_FROM ?? dirname(fileURLToPath(import.meta.url));
  const entry = realpathSync(createRequire(join(resolveFrom, 'driver.cjs')).resolve(SDK_PACKAGE));
  for (let directory = dirname(entry); directory !== dirname(directory);) {
    const manifestPath = join(directory, 'package.json');
    if (existsSync(manifestPath)) {
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
      if (manifest.name === SDK_PACKAGE) {
        return {
          entry,
          version: String(manifest.version),
          // A registry install always sits under node_modules; the workspace package does not.
          artifact: entry.includes(`${sep}node_modules${sep}`) ? 'published' : 'checkout',
        };
      }
    }
    directory = dirname(directory);
  }
  throw new Error(`no package.json for ${SDK_PACKAGE} above ${entry}`);
};

let sdk;
let composio;
try {
  sdk = locateSdk();
  const { Composio } = await import(pathToFileURL(sdk.entry).href);
  // Tracking and the npm update check are off so the only host this process talks to is
  // COMPOSIO_BASE_URL. Everything else is the SDK's default.
  composio = new Composio({
    apiKey,
    baseURL: baseUrl,
    allowTracking: false,
    disableVersionCheck: true,
  });
} catch (error) {
  fatal(EXIT_SDK, `cannot load ${SDK_PACKAGE}: ${error?.stack ?? error}`);
}

const identity = () => ({
  sdkName: SDK_PACKAGE,
  sdkVersion: sdk.version,
  artifact: sdk.artifact,
  effectiveBaseUrl: String(composio.getClient().baseURL),
});

/** @type {{ session: any, userId: string } | null} */
let open = null;

const requireSession = () => {
  if (open === null) throw new Error('no session is open; send "open" first');
  return open.session;
};

const operations = {
  hello: async () => ({
    ...identity(),
    modulePath: sdk.entry,
    runtime: `node ${process.versions.node}`,
  }),

  open: async ({ userId, toolkits, search }) => {
    if (open !== null) throw new Error('a session is already open in this driver');
    const session = Array.isArray(toolkits)
      ? await composio.create(userId, { toolkits })
      : await composio.create(userId);
    open = { session, userId };
    if (search === false) await session.update({ search: { enable: false } });
    return { sessionId: session.sessionId, userId, ...identity() };
  },

  tools: async () => {
    const tools = await composio.tools.getRawToolRouterSessionTools(requireSession().sessionId);
    return tools.map(tool => ({
      name: tool.slug,
      description: tool.description ?? '',
      inputSchema: tool.inputParameters ?? { type: 'object', properties: {} },
    }));
  },

  execute: async ({ name, arguments: args }) => {
    const session = requireSession();
    const result = META_TOOL_SLUGS.has(name)
      ? await session.executeMeta(name, args ?? {})
      : await session.execute(name, args ?? {});
    return {
      content: JSON.stringify(result),
      // The SDK's own rule: resultType decides, whatever `error` holds.
      successful:
        result?.resultType === undefined ? !result?.error : result.resultType === 'completed',
    };
  },

  execute_direct: async ({ slug, arguments: args, userId }) => {
    const user = userId ?? open?.userId;
    if (typeof user !== 'string') throw new Error('execute_direct needs a userId');
    const result = await composio.tools.execute(slug, {
      userId: user,
      arguments: args ?? {},
      dangerouslySkipVersionCheck: true,
    });
    return { content: JSON.stringify(result), successful: result?.successful === true };
  },

  connected_accounts: async ({ userId }) => {
    const page = await composio.connectedAccounts.list({ userIds: [userId] });
    return { count: page.items.length };
  },

  close: async ({ deleteSession }) => {
    let deleted = false;
    if (open !== null && deleteSession !== false) {
      await open.session.delete();
      deleted = true;
    }
    open = null;
    return { deleted };
  },
};

const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });

for await (const line of lines) {
  if (line.trim() === '') continue;
  let request;
  try {
    request = JSON.parse(line);
  } catch (error) {
    respond({ id: null, ok: false, error: describeError(error) });
    continue;
  }
  const operation = operations[request.op];
  if (operation === undefined) {
    const message = `unknown op ${request.op}`;
    respond({
      id: request.id ?? null,
      ok: false,
      error: { name: 'UnknownOperation', message, status: null, body: null },
    });
    continue;
  }
  try {
    respond({ id: request.id, ok: true, result: await operation(request) });
  } catch (error) {
    respond({ id: request.id, ok: false, error: describeError(error) });
  }
  if (request.op === 'close') break;
}

process.exit(0);
