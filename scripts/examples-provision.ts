// Idempotent provisioning check for the live example runs.
//
// Verifies that the dedicated (disposable) Composio project holds the auth
// configs and connected accounts the tier-2/3 examples need, creates whatever
// can be created without a human (API-key auth config), and
// prints the remaining one-time OAuth authorizations.
//
//   bun scripts/examples-provision.ts            # report (stderr) + exports (stdout)
//   out=$(bun scripts/examples-provision.ts) && eval "$out"
//        load COMPOSIO_EXAMPLES_* into the shell. Do NOT collapse this into
//        eval "$(...)": eval reports the status of the text it evaluates, so a
//        failed provisioning run would look like success.
//   bun scripts/examples-provision.ts --initiate-missing
//        also starts an OAuth connection request for each missing account and
//        prints the redirect URL to authorize it (one browser visit per toolkit)
//   bun scripts/examples-provision.ts --gc [--dry-run]
//        DESTRUCTIVE. Deletes resources example runs leak into the project:
//        connected accounts that never became ACTIVE and surplus serpapi demo
//        accounts.
//        Connected accounts are only ever deleted when they are bound to an
//        `examples-<slug>` auth config, which only this script creates. An
//        account the examples did not create is never touched, whatever user
//        owns it. Only resources older than 24h are removed, so a concurrent run
//        is safe. Preview with --dry-run.
//
// Auth config ids and connected account ids are not secrets; no credential
// values are ever printed. The API-key demo value stored for serpapi is a
// deliberately fake placeholder, not a real key.
//
// Selection flags match harness/run.mjs: [--lang ts|py] [--ids a,b]
// [--tiers 1,2,3] [--exclude-toolkits a,b]. Only resources required by the
// selected entries are provisioned; garbage collection remains project-wide
// within the examples-* ownership boundary above.

import { Config, Console, Duration, Effect, Option, Redacted, Schema } from 'effect';
import { Command, Flag } from 'effect/cli';
import { HttpBody, HttpClient, HttpClientRequest, type HttpClientResponse } from 'effect/http';
import { resolveBackendBaseUrl, STAGING_BASE_URL } from '../harness/backend-url.mjs';
import {
  BROWSER_GRANT_TOOLKITS,
  DEMO_TOOLKIT,
  describeExclusions,
  emptySelectionMessage,
  loadManifest,
  requiredBrowserGrantToolkits,
  requiresDemoToolkit,
  selectManifestEntries,
} from '../harness/manifest.mjs';
import { attempt, exitWithFailure, fail } from './lib/errors';
import { runCommand } from './lib/runtime';

const report = (line: string) => Console.error(line);

const OptionalString = Schema.optionalKey(Schema.NullOr(Schema.String));
const Toolkit = Schema.optionalKey(Schema.NullOr(Schema.Struct({ slug: OptionalString })));

const AuthConfig = Schema.Struct({
  id: Schema.String,
  name: OptionalString,
  status: OptionalString,
  toolkit: Toolkit,
  created_at: OptionalString,
});

const ConnectedAccount = Schema.Struct({
  id: Schema.String,
  status: OptionalString,
  toolkit: Toolkit,
  auth_config: Schema.optionalKey(Schema.NullOr(Schema.Struct({ id: OptionalString }))),
  created_at: OptionalString,
});

const Page = Schema.Struct({
  items: Schema.optionalKey(Schema.NullOr(Schema.Array(Schema.Unknown))),
  next_cursor: OptionalString,
  total_pages: Schema.optionalKey(Schema.Unknown),
  current_page: Schema.optionalKey(Schema.Unknown),
});

const Created = Schema.Struct({
  id: OptionalString,
  auth_config: Schema.optionalKey(Schema.NullOr(Schema.Struct({ id: OptionalString }))),
  redirect_url: OptionalString,
});

// The backend's edge rate-limits bursts of requests with a 429. Listing and
// deleting are safe to repeat, so wait and retry those; never retry a create.
const RETRYABLE_METHODS = new Set(['GET', 'DELETE']);
const MAX_RATE_LIMIT_RETRIES = 5;

const rateLimitDelayMs = (res: HttpClientResponse.HttpClientResponse, attempt: number) => {
  const retryAfter = Number(res.headers['retry-after'] ?? null);

  if (Number.isFinite(retryAfter) && retryAfter > 0) return Math.min(retryAfter, 60) * 1000;

  return Math.min(2 ** (attempt + 1), 32) * 1000;
};

// Follow cursor or page-number pagination according to the collection response.
const MAX_PAGES = 50;

interface ProvisionOptions {
  readonly initiateMissing: boolean;
  readonly gc: boolean;
  readonly dryRun: boolean;
  readonly lang: Option.Option<string>;
  readonly ids: Option.Option<string>;
  readonly tiers: string;
  readonly excludeToolkits: Option.Option<string>;
}

const main = Effect.fnUntraced(function* ({
  initiateMissing,
  gc,
  dryRun,
  lang,
  ids,
  tiers,
  excludeToolkits,
}: ProvisionOptions) {
  const baseUrlValue = yield* Config.String('COMPOSIO_BASE_URL').pipe(
    Config.withDefault(STAGING_BASE_URL)
  );
  const baseUrl = yield* attempt(() => resolveBackendBaseUrl(baseUrlValue));
  const apiKey = yield* Config.Redacted('COMPOSIO_API_KEY').pipe(Config.option);
  const userId = yield* Config.String('COMPOSIO_EXAMPLES_USER_ID').pipe(
    Config.withDefault('examples')
  );
  const selection = yield* attempt(() =>
    selectManifestEntries(loadManifest(), {
      lang: Option.getOrUndefined(lang),
      ids: Option.getOrUndefined(ids),
      tiers,
      excludeToolkits: Option.getOrUndefined(excludeToolkits),
    })
  );

  for (const line of describeExclusions(selection)) yield* report(line);

  if (selection.entries.length === 0) {
    yield* report(emptySelectionMessage(selection, 'example entries'));
    return yield* exitWithFailure;
  }

  const selectedBrowserGrantToolkits = requiredBrowserGrantToolkits(selection.entries);
  const needsDemoToolkit = requiresDemoToolkit(selection.entries);
  // COMPOSIO_BASE_URL selects the backend and defaults to staging;
  // resolveBackendBaseUrl refuses a structurally unusable one before the key is
  // read or sent. Point this at a project whose resources you are willing to have
  // this script create — and, under --gc, delete.
  const key = apiKey._tag === 'Some' ? Redacted.value(apiKey.value) : '';

  if (!key) {
    yield* report('COMPOSIO_API_KEY is required (dedicated examples-project key)');
    return yield* exitWithFailure;
  }

  const client = yield* HttpClient.HttpClient;

  const api = (method: 'GET' | 'POST' | 'DELETE', path: string, body?: unknown) =>
    Effect.gen(function* () {
      for (let attempt = 0; ; attempt++) {
        const res = yield* (
          client
            .execute(
              HttpClientRequest.make(method)(`${baseUrl}${path}`, {
                headers: { 'x-api-key': key, 'content-type': 'application/json' },
                body:
                  body === undefined
                    ? undefined
                    : HttpBody.text(JSON.stringify(body), 'application/json'),
              })
            )
            // Without this a hung backend hangs the whole run instead of failing it.
            .pipe(Effect.timeout(Duration.seconds(30)))
        );

        if (
          res.status === 429 &&
          RETRYABLE_METHODS.has(method) &&
          attempt < MAX_RATE_LIMIT_RETRIES
        ) {
          const delayMs = rateLimitDelayMs(res, attempt);

          yield* report(`rate limited on ${method} ${path}; retrying in ${delayMs / 1000}s`);
          yield* Effect.sleep(Duration.millis(delayMs));
          continue;
        }

        const text = yield* res.text;

        if (res.status < 200 || res.status > 299) {
          return yield* fail(`${method} ${path} -> ${res.status}: ${text.slice(0, 300)}`);
        }

        return text
          ? yield* Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Unknown))(text)
          : undefined;
      }
    });

  const listAll = <S extends Schema.Top>(schema: S, path: string) =>
    Effect.gen(function* () {
      const out: S['Type'][] = [];

      let cursor: string | undefined;
      let pageNo = 1;

      for (let page = 0; page < MAX_PAGES; page++) {
        const sep = path.includes('?') ? '&' : '?';

        let query = 'limit=100';

        if (cursor) query += `&cursor=${encodeURIComponent(cursor)}`;
        else if (pageNo > 1) query += `&page_no=${pageNo}`;

        const data = yield* Schema.decodeUnknownEffect(Schema.NullOr(Page))(
          (yield* api('GET', `${path}${sep}${query}`)) ?? null
        );
        const items = yield* Schema.decodeUnknownEffect(Schema.Array(schema))(data?.items ?? []);

        out.push(...items);

        if (data?.next_cursor) {
          if (data.next_cursor === cursor) {
            yield* report(`warning: ${path} repeated cursor ${cursor}; stopping to avoid a loop`);
            return out;
          }

          cursor = data.next_cursor;
          continue;
        }

        const totalPages = Number(data?.total_pages);
        const currentPage = Number(data?.current_page ?? pageNo);

        if (
          Number.isFinite(totalPages) &&
          Number.isFinite(currentPage) &&
          currentPage < totalPages
        ) {
          // Clear the cursor before falling back to page numbers. Leaving it set
          // would resend the same cursor every iteration and repeat one page until
          // the page cap.
          cursor = undefined;
          pageNo = currentPage + 1;
          continue;
        }

        return out;
      }

      yield* report(
        `warning: stopped paginating ${path} after ${MAX_PAGES} pages; results may be incomplete`
      );

      return out;
    });

  const create = (path: string, body: unknown) =>
    api('POST', path, body).pipe(Effect.flatMap(Schema.decodeUnknownEffect(Created)));

  const [authConfigs, accounts] = yield* Effect.all(
    [
      listAll(AuthConfig, '/api/v3.1/auth_configs'),
      listAll(
        ConnectedAccount,
        `/api/v3.1/connected_accounts?user_ids=${encodeURIComponent(userId)}`
      ),
    ],
    { concurrency: 2 }
  );

  if (gc) {
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;

    // Fail closed: a missing or unparseable created_at must not read as "old
    // enough to delete", which `new Date(0)` would.
    const stale = (resource: { readonly created_at?: string | null }) => {
      const created = new Date(resource.created_at ?? '').getTime();

      return Number.isFinite(created) && created < cutoff;
    };

    const gcDelete = (kind: string, path: string, item: typeof ConnectedAccount.Type) =>
      Effect.gen(function* () {
        const label = `${kind} ${item.id} (${item.toolkit?.slug ?? 'undefined'}, created ${item.created_at})`;

        if (dryRun) {
          yield* report(`gc: would delete ${label}`);
          return;
        }

        yield* api('DELETE', path);
        yield* report(`gc: deleted ${label}`);
      });

    // Ownership marker: this script is the only thing that creates auth configs
    // named `examples-<slug>`, so an account bound to one of them was created by
    // an example run. Match the name exactly. findAuthConfig's fallback to any
    // config for the toolkit is fine for reading, but must never authorise a
    // delete, or a project's own gmail config would look example-owned.
    // Keying on the auth config rather than the user id matters: some examples
    // connect as 'default' rather than COMPOSIO_EXAMPLES_USER_ID.
    const ownedNames = new Set(
      [...BROWSER_GRANT_TOOLKITS, DEMO_TOOLKIT].map(({ slug }) => `examples-${slug}`)
    );
    const ownedAuthConfigIds = new Set(
      authConfigs.filter(c => ownedNames.has(c.name ?? '')).map(c => c.id)
    );

    const isExampleOwned = (a: typeof ConnectedAccount.Type) =>
      ownedAuthConfigIds.has(a.auth_config?.id ?? '');

    if (ownedAuthConfigIds.size === 0) {
      yield* report('gc: no examples-* auth configs in this project; skipping account cleanup');
    }

    // Among example-created accounts only: ones that never became ACTIVE are dead
    // weight from OAuth-initiating runs, and surplus serpapi demo accounts pile up
    // from api-key runs. The newest standing account per toolkit is never touched.
    const allAccounts = (yield* listAll(ConnectedAccount, '/api/v3.1/connected_accounts')).filter(
      isExampleOwned
    );

    const createdAt = (a: typeof ConnectedAccount.Type) => new Date(a.created_at ?? '').getTime();

    const serpapiActive = allAccounts
      .filter(a => a.toolkit?.slug === 'serpapi' && a.status === 'ACTIVE')
      .sort((a, b) => createdAt(b) - createdAt(a));
    const doomedAccounts = [
      ...allAccounts.filter(a => a.status !== 'ACTIVE' && stale(a)),
      ...serpapiActive.slice(1).filter(stale),
    ];

    for (const account of doomedAccounts) {
      yield* gcDelete('connected account', `/api/v3.1/connected_accounts/${account.id}`, account);
    }
  }

  const exports = new Map<string, string | null | undefined>([
    ['COMPOSIO_EXAMPLES_USER_ID', userId],
  ]);
  const pendingGrants: string[] = [];

  let ok = true;

  const findAuthConfig = (slug: string) =>
    // Only the exactly-named config counts. Adopting a project's own config for
    // the same toolkit would bind example-created accounts to a config --gc does
    // not recognise, so they could never be cleaned up, and it would point the
    // examples at credentials the examples do not own.
    authConfigs.find(
      c => c.toolkit?.slug === slug && c.status !== 'DISABLED' && c.name === `examples-${slug}`
    );

  const findActiveAccount = (slug: string, authConfigId: string | null | undefined) =>
    // Must agree with findAuthConfig. Accepting any ACTIVE account for the toolkit
    // would pair a freshly created examples-<slug> config with an account bound to
    // a different one, report the run complete, and leave the examples-owned
    // config with no connection --initiate-missing would ever create.
    accounts.find(
      a => a.toolkit?.slug === slug && a.status === 'ACTIVE' && a.auth_config?.id === authConfigId
    );

  for (const { exportPrefix, slug } of selectedBrowserGrantToolkits) {
    let configId = findAuthConfig(slug)?.id;

    if (configId === undefined) {
      const created = yield* create('/api/v3.1/auth_configs', {
        toolkit: { slug },
        auth_config: { type: 'use_composio_managed_auth', name: `examples-${slug}` },
      });

      configId = created.auth_config?.id ?? created.id ?? undefined;
      yield* report(`created auth config for ${slug}: ${configId}`);
    }

    if (exportPrefix) {
      exports.set(`COMPOSIO_EXAMPLES_${exportPrefix}_AUTH_CONFIG_ID`, configId);
    }

    const account = findActiveAccount(slug, configId);

    if (account) {
      if (exportPrefix) {
        exports.set(`COMPOSIO_EXAMPLES_${exportPrefix}_CONNECTED_ACCOUNT_ID`, account.id);
      }

      yield* report(`${slug}: ACTIVE connection ${account.id} (user ${userId})`);
    } else {
      ok = false;

      if (initiateMissing) {
        // POST /connected_accounts is retired for Composio-managed OAuth auth
        // configs (it 400s with a migration message); every toolkit in this loop
        // is exactly that, so the auth-link endpoint is the only way in. It
        // returns the redirect URL directly rather than nesting it under
        // connectionData.
        const created = yield* create('/api/v3.1/connected_accounts/link', {
          auth_config_id: configId,
          user_id: userId,
        });

        pendingGrants.push(
          `${slug}: authorize in a browser -> ${created.redirect_url ?? '(no redirect url returned)'}`
        );
      } else {
        pendingGrants.push(
          `${slug}: no ACTIVE connection for user ${userId} — rerun with --initiate-missing to get an authorization URL`
        );
      }
    }
  }

  // API-key toolkit: create the auth config automatically. The examples create
  // their own connected accounts to demonstrate that API. The stored value is a
  // placeholder; serpapi only validates it at tool-execution time and no example
  // executes a serpapi tool.
  if (needsDemoToolkit) {
    const { exportPrefix, slug, demoValue } = DEMO_TOOLKIT;

    let configId = findAuthConfig(slug)?.id;

    if (configId === undefined) {
      const created = yield* create('/api/v3.1/auth_configs', {
        toolkit: { slug },
        auth_config: { type: 'use_custom_auth', authScheme: 'API_KEY', name: `examples-${slug}` },
      });

      configId = created.auth_config?.id ?? created.id ?? undefined;
      yield* report(`created API-key auth config for ${slug}: ${configId}`);
    }

    exports.set(`COMPOSIO_EXAMPLES_${exportPrefix}_AUTH_CONFIG_ID`, configId);
    exports.set(`COMPOSIO_EXAMPLES_${exportPrefix}_PLACEHOLDER`, demoValue);
  }

  if (pendingGrants.length) {
    yield* report('');
    yield* report('OAuth connections still needing a one-time human authorization:');

    for (const line of pendingGrants) yield* report(`  - ${line}`);
  }

  yield* report('');
  yield* report(ok ? 'provisioned state: complete' : 'provisioned state: INCOMPLETE (see above)');

  // stdout is meant to be eval'd, so every value is single-quoted: an id the
  // backend returned with a space or a shell metacharacter must not become code.
  const shellQuote = (value: string) => `'${value.replace(/'/g, `'\\''`)}'`;

  for (const [name, value] of exports) {
    if (value === undefined || value === null) {
      ok = false;
      yield* report(`error: ${name} could not be resolved; not exporting it`);
      continue;
    }

    yield* Console.log(`export ${name}=${shellQuote(value)}`);
  }

  if (!ok) return yield* exitWithFailure;
});

// The selection flags match harness/run.mjs.
const command = Command.make(
  'examples-provision',
  {
    initiateMissing: Flag.Boolean('initiate-missing').pipe(
      Flag.withDescription('Start an OAuth connection request for each missing account.'),
      Flag.withDefault(false)
    ),
    gc: Flag.Boolean('gc').pipe(
      Flag.withDescription('Delete stale resources the examples created. Destructive.'),
      Flag.withDefault(false)
    ),
    dryRun: Flag.Boolean('dry-run').pipe(
      Flag.withDescription('With --gc, list what would be deleted without deleting it.'),
      Flag.withDefault(false)
    ),
    lang: Flag.String('lang').pipe(
      Flag.withDescription('Select the entries of one language: ts or py.'),
      Flag.optional
    ),
    ids: Flag.String('ids').pipe(
      Flag.withDescription('Select entries by comma-separated id.'),
      Flag.optional
    ),
    tiers: Flag.String('tiers').pipe(
      Flag.withDescription('Select entries by comma-separated tier.'),
      Flag.withDefault('1,2,3')
    ),
    excludeToolkits: Flag.String('exclude-toolkits').pipe(
      Flag.withDescription('Skip entries that need any of these comma-separated toolkits.'),
      Flag.optional
    ),
  },
  main
).pipe(
  Command.withDescription(
    'Check and provision the Composio project state the live example runs need.'
  )
);

if (import.meta.main) runCommand(command, { annotate: false, print: 'message' });
