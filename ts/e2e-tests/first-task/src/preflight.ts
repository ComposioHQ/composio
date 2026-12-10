/**
 * Preflight: what is true of the world right now, checked independently and returned as data.
 * Every check stands alone, so one that fails never keeps another from running, and a batch
 * uses the result to block only the variants a failure actually affects.
 */
import { Cause, Clock, Effect, FileSystem, Path, Result, Schema } from 'effect';
import { HttpClient, HttpClientRequest } from 'effect/http';
import type { ChildProcessSpawner } from 'effect/process';
import { firstTaskConfig, modelByLabel, type ModelConfig } from './config';
import type { HostCondition, HostId, Provider } from './config-schema';
import { CLOUDFLARE_DOCS_HOST, CLOUDFLARE_MIGRATION_GUIDE_URL } from './cases/expectations';
import { credentialBound, proveComposioOrigin } from './endpoints';
import { digestOf } from './fixtures/digest';
import type { Manifest } from './fixtures/manifest';
import { referenceChange } from './fixtures/reference';
import { checksumLineFor, packageRoot, releaseArchiveName } from './hosts/home';
import type { HostPreflight } from './hosts/preflight';
import { listCatalog, probeToolCalling, resolveAgainst, type ToolCallProbe } from './model/catalog';
import type { BlockInfo, PlannedVariant } from './plan';
import { run } from './process';
import { blockFromModelFailure } from './run/classify';
import { MIN_CREDENTIAL_LENGTH, scrubbedWrite, unscannableCredentials } from './scan/index';
import { describeArtifact } from './sdk/driver';
import { Endpoints, type ModelError } from './services';

/** The outcome of one check. `data` is null when the check was skipped or could not produce any. */
export interface Checked<D> {
  readonly status: 'ok' | 'failed' | 'skipped';
  readonly detail: string;
  readonly data: D | null;
}

const ok = <D>(detail: string, data: D): Checked<D> => ({ status: 'ok', detail, data });
const failed = <D>(detail: string, data: D | null = null): Checked<D> => ({
  status: 'failed',
  detail,
  data,
});
const skipped = <D>(): Checked<D> => ({
  status: 'skipped',
  detail: 'not checked in this scope',
  data: null,
});

/** The no-auth toolkits and tools every case of the suite relies on. */
export const REQUIRED_TOOLKITS = ['hackernews', 'gleif', 'cloudflare_docs_mcp'] as const;
const DOCS_SEARCH_TOOL = 'CLOUDFLARE_DOCS_MCP_SEARCH_CLOUDFLARE_DOCUMENTATION';
const DOCS_GUIDE_TOOL = 'CLOUDFLARE_DOCS_MCP_MIGRATE_PAGES_TO_WORKERS_GUIDE';
export const REQUIRED_TOOLS = [
  { slug: 'HACKERNEWS_GET_ITEM', toolkit: 'hackernews' },
  { slug: 'HACKERNEWS_SEARCH_POSTS', toolkit: 'hackernews' },
  { slug: 'GLEIF_GET_LEI_RECORD', toolkit: 'gleif' },
  { slug: DOCS_GUIDE_TOOL, toolkit: 'cloudflare_docs_mcp' },
  { slug: DOCS_SEARCH_TOOL, toolkit: 'cloudflare_docs_mcp' },
] as const;

export interface EnvironmentData {
  readonly origin: string;
  readonly originAnswersWithoutKey: boolean;
  readonly keylessStatus: number | null;
  readonly projectKeyAuthenticates: boolean;
  readonly projectId: string | null;
  readonly projectConnectedAccounts: number | null;
  readonly freshUserId: string;
  readonly freshUserConnectedAccounts: number | null;
}

export interface CatalogData {
  readonly toolkits: ReadonlyArray<{
    readonly slug: string;
    readonly found: boolean;
    readonly noAuth: boolean;
    readonly authModes: ReadonlyArray<string>;
  }>;
  readonly tools: ReadonlyArray<{
    readonly slug: string;
    readonly toolkit: string;
    readonly found: boolean;
    readonly noAuth: boolean;
    readonly inputSchemaDigest: string | null;
  }>;
  /** One digest over the five input schemas, in the order above. */
  readonly inputSchemasDigest: string;
}

export interface CredentialData {
  readonly name: string;
  readonly purpose: string;
  readonly present: boolean;
}

export interface ModelCheck {
  readonly label: string;
  readonly provider: Provider;
  readonly requestedId: string;
  readonly catalogId: string | null;
  /** Null when the catalog could not be listed. */
  readonly advertised: boolean | null;
  readonly nearest: ReadonlyArray<string>;
  readonly probe: {
    readonly httpStatus: number;
    readonly toolCall: boolean;
    readonly observedModelId: string;
    readonly matchesRequested: boolean | null;
    readonly inputTokens: number;
    readonly outputTokens: number;
  } | null;
  readonly error: {
    readonly kind: string;
    readonly httpStatus: number | null;
    readonly message: string;
  } | null;
  /** The block a live variant of this model gets today, or null when it can run. */
  readonly block: BlockInfo | null;
}

export interface SdkVersionData {
  readonly entryPoint: string;
  readonly artifact: string;
  readonly package: string;
  readonly configured: string;
  /** The registry's latest release, or null when the registry did not answer. */
  readonly latestPublished: string | null;
  /** What this checkout declares for the same package. */
  readonly checkout: string | null;
  readonly configuredIsLatest: boolean | null;
}

export interface CliReleaseData {
  readonly configuredTag: string;
  readonly latestStableTag: string | null;
  readonly archive: string;
  readonly checksumLine: string | null;
}

/** GitHub's REST quota for this IP (`core`), as `GET /rate_limit` reports it. */
export interface GithubApiQuota {
  readonly limit: number;
  readonly remaining: number;
  /** When the quota refills, ISO-8601. */
  readonly resetAt: string;
}

export interface HostsData {
  readonly hosts: ReadonlyArray<HostPreflight>;
  readonly plugins: ReadonlyArray<{
    readonly host: HostId;
    readonly repository: string;
    readonly head: string | null;
  }>;
  /**
   * The quota left for the variants whose setup calls GitHub's API (`spendsGithubApi`); null when
   * none was examined or GitHub did not say. Absent from reports written before it existed.
   */
  readonly githubApi?: GithubApiQuota | null;
}

export interface PreflightReport {
  readonly generatedAt: string;
  readonly scope: 'full' | 'run';
  readonly environmentName: string;
  readonly repo: Checked<{ readonly sha: string }>;
  readonly environment: Checked<EnvironmentData>;
  readonly catalog: Checked<CatalogData>;
  readonly reference: Checked<NonNullable<Manifest['reference']>>;
  readonly credentials: Checked<ReadonlyArray<CredentialData>>;
  readonly models: Checked<ReadonlyArray<ModelCheck>>;
  readonly sdkVersions: Checked<ReadonlyArray<SdkVersionData>>;
  readonly cliRelease: Checked<CliReleaseData>;
  readonly hosts: Checked<HostsData>;
}

export type CheckId = Exclude<keyof PreflightReport, 'generatedAt' | 'scope' | 'environmentName'>;
export const CHECK_IDS: ReadonlyArray<CheckId> = [
  'repo',
  'environment',
  'catalog',
  'reference',
  'credentials',
  'models',
  'sdkVersions',
  'cliRelease',
  'hosts',
];

export interface PreflightScope {
  /** Checks to run. Without an explicit list, host checks are skipped. */
  readonly checks?: ReadonlyArray<CheckId>;
  /** Model labels to resolve and probe. Defaults to every configured model. */
  readonly models?: ReadonlyArray<string>;
  /** Host and condition pairs to examine. Defaults to every configured pair. */
  readonly hosts?: ReadonlyArray<{ readonly host: HostId; readonly condition: HostCondition }>;
  /** Let mise download a host that is not installed. */
  readonly allowMise?: boolean;
}

type Services =
  | Endpoints
  | HttpClient.HttpClient
  | FileSystem.FileSystem
  | Path.Path
  | ChildProcessSpawner.ChildProcessSpawner;

const REQUEST_TIMEOUT = '45 seconds';

interface Answer {
  readonly status: number;
  readonly body: unknown;
}

/** One request whose answer is data whatever its status. Fails only when nothing answered. */
const request = (
  req: HttpClientRequest.HttpClientRequest
): Effect.Effect<Answer, string, HttpClient.HttpClient> =>
  Effect.gen(function* () {
    // Whatever client the caller provides, a request with a key on it is not redirected.
    const client = credentialBound(yield* HttpClient.HttpClient);
    const response = yield* client.execute(req);
    const text = yield* response.text;
    const body = yield* Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Unknown))(
      text
    ).pipe(Effect.orElseSucceed(() => text));

    return { status: response.status, body };
  }).pipe(
    Effect.timeoutOrElse({
      duration: REQUEST_TIMEOUT,
      orElse: () => Effect.fail(`no answer within ${REQUEST_TIMEOUT}`),
    }),
    Effect.mapError(
      error =>
        `${req.method} ${new URL(req.url).origin}${new URL(req.url).pathname}: ${typeof error === 'string' ? error : error.message}`
    )
  );

const composioUrl = (path: string): string =>
  new URL(firstTaskConfig.environment.composioBaseUrl).origin + path;

const composioGet = (path: string, key: string) =>
  request(
    HttpClientRequest.get(composioUrl(path)).pipe(HttpClientRequest.setHeader('x-api-key', key))
  );

const composioExecute = (slug: string, userId: string, args: unknown, key: string) =>
  request(
    HttpClientRequest.post(composioUrl(`/api/v3.1/tools/execute/${slug}`)).pipe(
      HttpClientRequest.setHeader('x-api-key', key),
      HttpClientRequest.bodyJsonUnsafe({ user_id: userId, arguments: args })
    )
  );

/** Reads part of an unknown body; null when it does not have that shape. */
const read = <S extends Schema.ConstraintDecoder<unknown>>(
  schema: S,
  value: unknown
): S['Type'] | null => Result.getOrNull(Schema.decodeUnknownResult(schema)(value));

const ProjectCredentials = Schema.Struct({ project_id: Schema.String });
const AccountList = Schema.Struct({
  total_items: Schema.optional(Schema.Number),
  items: Schema.optional(Schema.Array(Schema.Unknown)),
});
const ToolkitBody = Schema.Struct({
  slug: Schema.String,
  no_auth: Schema.optional(Schema.Boolean),
  auth_config_details: Schema.optional(
    Schema.Array(Schema.Struct({ mode: Schema.optional(Schema.String) }))
  ),
  composio_managed_auth_schemes: Schema.optional(Schema.Array(Schema.String)),
});
const ToolBody = Schema.Struct({
  slug: Schema.String,
  no_auth: Schema.optional(Schema.Boolean),
  input_parameters: Schema.optional(Schema.Unknown),
});
const ExecuteBody = Schema.Struct({
  successful: Schema.optional(Schema.Boolean),
  error: Schema.optional(Schema.NullOr(Schema.Unknown)),
  data: Schema.optional(Schema.Unknown),
});

const projectKey = Effect.gen(function* () {
  const endpoints = yield* Endpoints;

  return yield* endpoints.composioProjectKey.pipe(Effect.mapError(error => error.message));
});

const accountCount = (body: unknown): number | null => {
  const list = read(AccountList, body);

  return list === null ? null : (list.total_items ?? list.items?.length ?? null);
};

export const checkRepo: Effect.Effect<
  Checked<{ readonly sha: string }>,
  never,
  ChildProcessSpawner.ChildProcessSpawner
> = Effect.gen(function* () {
  const completed = yield* run({
    command: 'git',
    args: ['rev-parse', 'HEAD'],
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin' },
    cwd: packageRoot,
    timeout: '20 seconds',
  }).pipe(Effect.result);

  if (Result.isFailure(completed)) return failed(completed.failure.message);

  const sha = completed.success.stdout.trim();

  return completed.success.exitCode === 0 && /^[0-9a-f]{40}$/.test(sha)
    ? ok(sha, { sha })
    : failed(`git rev-parse HEAD exited ${completed.success.exitCode}`);
});

/** A user ID no batch uses, so its connected-account count says what a new user starts with. */
const freshUserId = (now: number): string => `${firstTaskConfig.userIdPrefix}preflight-${now}`;

const checkEnvironment: Effect.Effect<Checked<EnvironmentData>, never, Services> = Effect.gen(
  function* () {
    const proof = yield* proveComposioOrigin;
    const userId = freshUserId(yield* Clock.currentTimeMillis);
    const base: EnvironmentData = {
      origin: proof.origin,
      originAnswersWithoutKey: proof.proven,
      keylessStatus: proof.status,
      projectKeyAuthenticates: false,
      projectId: null,
      projectConnectedAccounts: null,
      freshUserId: userId,
      freshUserConnectedAccounts: null,
    };

    if (!proof.proven) return failed(proof.detail, base);

    const key = yield* Effect.result(projectKey);

    if (Result.isFailure(key)) return failed(key.failure, base);

    const [credentials, project, user] = yield* Effect.all(
      [
        composioGet('/api/v3/internal/sdk/realtime/credentials', key.success),
        composioGet('/api/v3.1/connected_accounts?limit=1', key.success),
        composioGet(`/api/v3.1/connected_accounts?limit=1&user_ids=${userId}`, key.success),
      ].map(Effect.result),
      { concurrency: 3 }
    );
    const projectId =
      credentials !== undefined && Result.isSuccess(credentials)
        ? (read(ProjectCredentials, credentials.success.body)?.project_id ?? null)
        : null;
    const authenticates =
      project !== undefined && Result.isSuccess(project) && project.success.status === 200;
    const data: EnvironmentData = {
      ...base,
      projectKeyAuthenticates: authenticates,
      projectId,
      projectConnectedAccounts:
        project !== undefined && Result.isSuccess(project)
          ? accountCount(project.success.body)
          : null,
      freshUserConnectedAccounts:
        user !== undefined && Result.isSuccess(user) ? accountCount(user.success.body) : null,
    };

    if (!authenticates) {
      let status = 'no answer';

      if (project !== undefined) {
        status = Result.isSuccess(project) ? `HTTP ${project.success.status}` : project.failure;
      }

      return failed(
        `${firstTaskConfig.environment.projectKeyEnv} does not authenticate against ${proof.origin}: ${status}`,
        data
      );
    }

    const summary = `${proof.origin} answers HTTP ${proof.status} without a key; the project key authenticates (project ${projectId ?? 'unknown'}); ${data.projectConnectedAccounts ?? '?'} connected account(s) in the project, ${data.freshUserConnectedAccounts ?? '?'} for a fresh user`;

    return data.freshUserConnectedAccounts === 0 ? ok(summary, data) : failed(summary, data);
  }
);

const checkCatalog: Effect.Effect<Checked<CatalogData>, never, Services> = Effect.gen(function* () {
  const key = yield* Effect.result(projectKey);

  if (Result.isFailure(key)) return failed<CatalogData>(key.failure);

  const toolkits = yield* Effect.forEach(
    REQUIRED_TOOLKITS,
    slug =>
      composioGet(`/api/v3.1/toolkits/${slug}`, key.success).pipe(
        Effect.map(answer => {
          const body = answer.status === 200 ? read(ToolkitBody, answer.body) : null;
          const authModes = [
            ...(body?.auth_config_details ?? []).flatMap(detail => detail.mode ?? []),
            ...(body?.composio_managed_auth_schemes ?? []),
          ];

          return {
            slug,
            found: body !== null,
            noAuth: body?.no_auth === true || authModes.includes('NO_AUTH'),
            authModes: [...new Set(authModes)],
          };
        }),
        Effect.orElseSucceed(() => ({ slug, found: false, noAuth: false, authModes: [] }))
      ),
    { concurrency: 3 }
  );
  const tools = yield* Effect.forEach(
    REQUIRED_TOOLS,
    ({ slug, toolkit }) =>
      composioGet(`/api/v3.1/tools/${slug}`, key.success).pipe(
        Effect.map(answer => {
          const body = answer.status === 200 ? read(ToolBody, answer.body) : null;

          return {
            slug,
            toolkit,
            found: body !== null,
            noAuth: body?.no_auth === true,
            inputSchemaDigest:
              body?.input_parameters === undefined ? null : digestOf(body.input_parameters),
          };
        }),
        Effect.orElseSucceed(() => ({
          slug,
          toolkit,
          found: false,
          noAuth: false,
          inputSchemaDigest: null,
        }))
      ),
    { concurrency: 5 }
  );
  const data: CatalogData = {
    toolkits,
    tools,
    inputSchemasDigest: digestOf(tools.map(tool => [tool.slug, tool.inputSchemaDigest])),
  };
  const problems = [
    ...toolkits.flatMap(toolkit => {
      if (!toolkit.found) return [`toolkit ${toolkit.slug} is missing`];

      if (toolkit.noAuth) return [];

      return [
        `toolkit ${toolkit.slug} is not no-auth (${toolkit.authModes.join(', ') || 'no auth mode listed'})`,
      ];
    }),
    ...tools.flatMap(tool => {
      if (!tool.found) return [`tool ${tool.slug} is missing`];

      if (tool.noAuth) return [];

      return [`tool ${tool.slug} is not no_auth`];
    }),
  ];

  return problems.length === 0
    ? ok(
        `${toolkits.length} no-auth toolkits and ${tools.length} no_auth tools present; input schemas ${data.inputSchemasDigest}`,
        data
      )
    : failed(problems.join('; '), data);
});

const SearchResults = Schema.Struct({
  results: Schema.Array(
    Schema.Struct({
      text: Schema.optional(Schema.String),
      title: Schema.optional(Schema.String),
      url: Schema.optional(Schema.String),
    })
  ),
});
const GuideData = Schema.Struct({ data: Schema.String });

const CUSTOM_DOMAINS_PATH = '/workers/configuration/routing/custom-domains';
const MIGRATION_GUIDE_PATH = '/migration-guides/migrate-from-pages';
const PASSAGE_LIMIT = 900;

/** The paragraph of `text` around the first match, short enough to store and to read. */
const passageAround = (text: string, pattern: RegExp): string | null => {
  const match = pattern.exec(text);

  if (match === null) return null;

  // A requirement is often a list under a lead-in line, so the paragraph before is kept too.
  const paragraph = text.lastIndexOf('\n\n', match.index);
  const before = paragraph <= 0 ? -1 : text.lastIndexOf('\n\n', paragraph - 1);
  const start = Math.max(0, before + 2, match.index - PASSAGE_LIMIT / 2);
  const paragraphEnd = text.indexOf('\n\n', match.index + match[0].length);
  const end = Math.min(paragraphEnd === -1 ? text.length : paragraphEnd, start + PASSAGE_LIMIT);

  return text.slice(start, end).trim();
};

type Reference = NonNullable<Manifest['reference']>;
type IndependentPassage = NonNullable<Reference['independent']>['passages'][number];

/**
 * The two official pages and the sentence each has to state for the expected verdicts to
 * stand. They are read directly, with no key and no Composio tool in between.
 */
const OFFICIAL_PAGES = [
  {
    id: 'custom-domains-requirement',
    url: `https://${CLOUDFLARE_DOCS_HOST}${CUSTOM_DOMAINS_PATH}/`,
    states: /active (?:Cloudflare )?zone/i,
  },
  {
    id: 'migration-guide-nameserver-requirement',
    url: CLOUDFLARE_MIGRATION_GUIDE_URL,
    states: /nameservers?\b[^.\n]{0,120}\bmanaged by Cloudflare/i,
  },
] as const;

/**
 * Reads one official page: its own Markdown rendering (`index.md`) when the site serves one,
 * the HTML page with its tags removed otherwise. A page that does not answer has a null
 * status, which is not the same as a page that answers without the passage.
 */
const readOfficialPage = (
  page: (typeof OFFICIAL_PAGES)[number]
): Effect.Effect<IndependentPassage, never, HttpClient.HttpClient> =>
  Effect.gen(function* () {
    const markdown = yield* Effect.result(request(HttpClientRequest.get(`${page.url}index.md`)));
    const asMarkdown = Result.isSuccess(markdown) && markdown.success.status === 200;
    const answer = asMarkdown
      ? markdown
      : yield* Effect.result(request(HttpClientRequest.get(page.url)));

    if (Result.isFailure(answer)) {
      return { id: page.id, url: page.url, status: null, found: false, passage: '' };
    }

    const body = typeof answer.success.body === 'string' ? answer.success.body : '';
    const passage =
      answer.success.status === 200
        ? passageAround(asMarkdown ? body : body.replace(/<[^>]*>/g, ' '), page.states)
        : null;

    return {
      id: page.id,
      url: page.url,
      status: answer.success.status,
      found: passage !== null,
      passage: passage ?? '',
    };
  });

/**
 * Refreshes the two official statements the migration decision is graded against, twice:
 * directly from the official pages, which is the independent reference, and through the same
 * Composio docs tools a subject has. A statement a source no longer returns is stored as not
 * found; nothing is filled in from memory. Only the direct reading decides whether the rows
 * that rest on it are still graded (`referenceChange`), so a docs tool that stops returning
 * a passage can be told from a page that stopped stating it.
 */
const checkReference: Effect.Effect<Checked<Reference>, never, Services> = Effect.gen(function* () {
  const now = yield* Clock.currentTimeMillis;
  const independent: NonNullable<Reference['independent']> = {
    fetchedAt: new Date(now).toISOString(),
    passages: yield* Effect.forEach(OFFICIAL_PAGES, readOfficialPage, { concurrency: 2 }),
  };
  const direct = independent.passages
    .map(passage => {
      if (passage.status === null) return `${passage.id}: the page did not answer`;

      if (passage.found) return `${passage.id}: stated`;

      if (passage.status === 200) return `${passage.id}: NO LONGER STATED`;

      return `${passage.id}: HTTP ${passage.status}`;
    })
    .join(', ');
  const directOk = independent.passages.every(passage => passage.found);
  const key = yield* Effect.result(projectKey);

  if (Result.isFailure(key)) {
    return failed<Reference>(
      `read directly from the official pages: ${direct}; not asked through the docs tools: ${key.failure}`,
      { fetchedAt: independent.fetchedAt, passages: [], independent }
    );
  }

  const userId = freshUserId(now);
  const query = 'Workers custom domain requires an active zone on Cloudflare nameservers';
  const [search, guide] = yield* Effect.all(
    [
      composioExecute(DOCS_SEARCH_TOOL, userId, { query }, key.success),
      composioExecute(DOCS_GUIDE_TOOL, userId, {}, key.success),
    ].map(Effect.result),
    { concurrency: 2 }
  );

  /** Decodes the `data` of a tool execution that answered 200; null otherwise. */
  const readData = <S extends Schema.ConstraintDecoder<unknown>>(
    schema: S,
    answer: Result.Result<Answer, string> | undefined
  ): S['Type'] | null =>
    answer !== undefined && Result.isSuccess(answer) && answer.success.status === 200
      ? read(schema, read(ExecuteBody, answer.success.body)?.data)
      : null;

  const results = readData(SearchResults, search)?.results ?? [];
  const guideText = readData(GuideData, guide)?.data ?? '';
  const customDomains = results
    .filter(result => (result.url ?? '').includes(CUSTOM_DOMAINS_PATH))
    .flatMap(result => {
      const passage = passageAround(result.text ?? '', /active (?:Cloudflare )?zone|\bzone\b/i);

      return passage === null ? [] : [{ url: result.url ?? '', passage }];
    })[0];
  const guideNameservers = passageAround(guideText, /nameserver/i);
  const searchNameservers = results
    .filter(result => (result.url ?? '').includes(MIGRATION_GUIDE_PATH))
    .flatMap(result => {
      const passage = passageAround(result.text ?? '', /nameserver/i);

      return passage === null ? [] : [{ url: result.url ?? '', passage }];
    })[0];
  const guideUrl =
    /https:\/\/developers\.cloudflare\.com\/[^\s)\]"']*migrate-from-pages\/?/.exec(
      guideText
    )?.[0] ?? `https://developers.cloudflare.com/workers/static-assets${MIGRATION_GUIDE_PATH}/`;
  const reference: Reference = {
    fetchedAt: new Date(now).toISOString(),
    independent,
    passages: [
      {
        id: 'custom-domains-requirement',
        url: customDomains?.url ?? `https://developers.cloudflare.com${CUSTOM_DOMAINS_PATH}/`,
        tool: DOCS_SEARCH_TOOL,
        found: customDomains !== undefined,
        passage: customDomains?.passage ?? '',
      },
      {
        id: 'migration-guide-nameserver-requirement',
        url: searchNameservers?.url ?? guideUrl,
        tool:
          guideNameservers !== null || searchNameservers === undefined
            ? DOCS_GUIDE_TOOL
            : DOCS_SEARCH_TOOL,
        found: guideNameservers !== null || searchNameservers !== undefined,
        passage: guideNameservers ?? searchNameservers?.passage ?? '',
      },
    ],
  };

  const describe = (answer: Result.Result<Answer, string> | undefined, slug: string): string => {
    if (answer === undefined) return `${slug}: not asked`;

    if (Result.isFailure(answer)) return answer.failure;

    return `${slug}: HTTP ${answer.success.status}`;
  };

  const missing = reference.passages.filter(passage => !passage.found).map(passage => passage.id);
  const detail = `read directly from the official pages: ${direct}; ${describe(search, DOCS_SEARCH_TOOL)} (${results.length} results); ${describe(guide, DOCS_GUIDE_TOOL)} (${guideText.length} chars)${
    missing.length === 0 ? '' : `; not found in what the tools returned: ${missing.join(', ')}`
  }`;

  return missing.length === 0 && directOk ? ok(detail, reference) : failed(detail, reference);
});

const checkCredentials: Effect.Effect<Checked<ReadonlyArray<CredentialData>>> = Effect.sync(() => {
  const { projectKeyEnv, userKeyEnv } = firstTaskConfig.environment;

  const present = (name: string): boolean => (process.env[name] ?? '') !== '';

  const providers = Object.entries(firstTaskConfig.providers).map(([provider, config]) => ({
    name: config.credentialEnv,
    purpose: `${provider} models`,
    present: present(config.credentialEnv),
  }));
  const data: ReadonlyArray<CredentialData> = [
    { name: projectKeyEnv, purpose: 'SDK entry points and REST', present: present(projectKeyEnv) },
    {
      name: userKeyEnv,
      purpose: 'the Composio CLI inside host variants',
      present: present(userKeyEnv),
    },
    ...providers,
  ];
  const absent = data.flatMap(credential => (credential.present ? [] : [credential.name]));
  // A credential the scanner can never replace is a silent gap in every scan this run does, so
  // it fails here by name, where the operator can shorten nothing and rotate it.
  const unscannable = unscannableCredentials(process.env);

  if (unscannable.length > 0) {
    return failed(
      `too short to scrub, so no scan protects them: ${unscannable.join(', ')} (min ${MIN_CREDENTIAL_LENGTH} characters)`,
      data
    );
  }

  return absent.length === 0
    ? ok(`all ${data.length} present`, data)
    : failed(`absent: ${absent.join(', ')}`, data);
});

const modelErrorData = (error: ModelError): NonNullable<ModelCheck['error']> => ({
  kind: error.kind,
  httpStatus: error.status,
  message: error.message.slice(0, 300),
});

/** The block a probe that answered raises: a silent model swap, or no call to the tool it was told to use. */
const probeBlock = (model: ModelConfig, probe: ToolCallProbe): BlockInfo | null => {
  if (probe.matchesRequested === false) {
    return {
      reason: 'model-silent-fallback',
      detail: `asked for ${probe.requestedModelId} and the provider answered as ${probe.observedModelId}`,
      evidence: `preflight probe, HTTP ${probe.status}`,
    };
  }

  if (probe.toolCall) return null;

  return {
    reason: 'model-unavailable',
    detail: `${model.catalogId} answered the probe without calling the tool it was told to call`,
    evidence: `preflight probe, HTTP ${probe.status}, stop ${probe.stop}`,
  };
};

const checkModel = (
  model: ModelConfig,
  catalog: Result.Result<ReadonlyArray<string>, ModelError>
): Effect.Effect<ModelCheck, never, Endpoints | HttpClient.HttpClient> =>
  Effect.gen(function* () {
    const base = {
      label: model.label,
      provider: model.provider,
      requestedId: model.requestedId,
      catalogId: model.catalogId,
    };

    if (Result.isFailure(catalog)) {
      return {
        ...base,
        advertised: null,
        nearest: [],
        probe: null,
        error: modelErrorData(catalog.failure),
        block: blockFromModelFailure(catalog.failure, `the ${model.provider} catalog`),
      };
    }

    const resolution = resolveAgainst(model, catalog.success);

    if (model.catalogId === null) {
      return {
        ...base,
        advertised: resolution.advertised,
        nearest: resolution.nearest,
        probe: null,
        error: null,
        block: {
          reason: model.unresolved?.reason === 'ambiguous' ? 'model-ambiguous' : 'model-not-listed',
          detail: model.unresolved?.note ?? 'the config has no catalog ID for it',
          evidence: `${resolution.catalogSize} IDs listed by ${model.provider}; nearest: ${resolution.nearest.join(', ') || 'none'}`,
        },
      };
    }

    if (!resolution.advertised) {
      return {
        ...base,
        advertised: false,
        nearest: resolution.nearest,
        probe: null,
        error: null,
        block: {
          reason: 'model-not-listed',
          detail: `${model.catalogId} is in the config and no longer in the ${model.provider} catalog`,
          evidence: `${resolution.catalogSize} IDs listed; nearest: ${resolution.nearest.join(', ') || 'none'}`,
        },
      };
    }

    const probed = yield* probeToolCalling(model, {
      timeout: `${firstTaskConfig.budget.probeTimeoutSeconds} seconds`,
    }).pipe(Effect.result);

    if (Result.isFailure(probed)) {
      return {
        ...base,
        advertised: true,
        nearest: [],
        probe: null,
        error: modelErrorData(probed.failure),
        block: blockFromModelFailure(probed.failure, 'the preflight probe'),
      };
    }

    const probe = probed.success;

    return {
      ...base,
      advertised: true,
      nearest: [],
      probe: {
        httpStatus: probe.status,
        toolCall: probe.toolCall,
        observedModelId: probe.observedModelId,
        matchesRequested: probe.matchesRequested,
        inputTokens: probe.usage.inputTokens,
        outputTokens: probe.usage.outputTokens,
      },
      error: null,
      block: probeBlock(model, probe),
    };
  });

const checkModels = (
  labels: ReadonlyArray<string> | undefined
): Effect.Effect<Checked<ReadonlyArray<ModelCheck>>, never, Services> =>
  Effect.gen(function* () {
    const models = firstTaskConfig.models.filter(
      model => labels === undefined || labels.includes(model.label)
    );
    const providers = [...new Set(models.map(model => model.provider))];
    const catalogs = yield* Effect.forEach(
      providers,
      provider =>
        Effect.map(Effect.result(listCatalog(provider)), catalog => [provider, catalog] as const),
      { concurrency: 4 }
    );
    const checks = yield* Effect.forEach(
      models,
      model => {
        const catalog = catalogs.find(([provider]) => provider === model.provider)?.[1];

        return catalog === undefined
          ? Effect.die(new Error('no catalog'))
          : checkModel(model, catalog);
      },
      { concurrency: 6 }
    );
    const blocked = checks.filter(check => check.block !== null);

    return blocked.length === 0
      ? ok(`${checks.length} model(s) listed and calling tools as themselves`, checks)
      : failed(
          `${checks.length - blocked.length} of ${checks.length} usable; ${blocked
            .map(check => `${check.label}: ${check.block?.reason}`)
            .join(', ')}`,
          checks
        );
  });

const NpmLatest = Schema.Struct({ version: Schema.String });
const PypiInfo = Schema.Struct({ info: Schema.Struct({ version: Schema.String }) });
const PackageJson = Schema.fromJsonString(Schema.Struct({ version: Schema.String }));

const checkSdkVersions: Effect.Effect<
  Checked<ReadonlyArray<SdkVersionData>>,
  never,
  Services
> = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const repoRoot = path.resolve(packageRoot, '..', '..', '..');

  const latestOf = (registry: 'npm' | 'pypi', name: string) =>
    (registry === 'npm'
      ? request(HttpClientRequest.get(`https://registry.npmjs.org/${name}/latest`)).pipe(
          Effect.map(answer => read(NpmLatest, answer.body)?.version ?? null)
        )
      : request(HttpClientRequest.get(`https://pypi.org/pypi/${name}/json`)).pipe(
          Effect.map(answer => read(PypiInfo, answer.body)?.info.version ?? null)
        )
    ).pipe(Effect.orElseSucceed(() => null));

  const tsCheckout = yield* fs
    .readFileString(path.join(repoRoot, 'ts', 'packages', 'core', 'package.json'))
    .pipe(
      Effect.flatMap(Schema.decodeUnknownEffect(PackageJson)),
      Effect.map(manifest => manifest.version),
      Effect.orElseSucceed(() => null)
    );
  const pyCheckout = yield* fs.readFileString(path.join(repoRoot, 'python', 'pyproject.toml')).pipe(
    Effect.map(text => /^version\s*=\s*"([^"]+)"/m.exec(text)?.[1] ?? null),
    Effect.orElseSucceed(() => null)
  );
  const data = yield* Effect.forEach(
    firstTaskConfig.sdkEntryPoints,
    entryPoint =>
      Effect.gen(function* () {
        const artifact = entryPoint.artifact;
        const registry = artifact.kind === 'published' ? artifact.registry : 'pypi';
        const label = yield* Effect.option(describeArtifact(entryPoint));
        const configured =
          artifact.kind === 'published'
            ? artifact.version
            : `checkout ${artifact.path}${label._tag === 'Some' ? ` (${label.value.version})` : ''}`;
        const latestPublished = yield* latestOf(registry, artifact.package);

        return {
          entryPoint: entryPoint.id,
          artifact: artifact.kind,
          package: artifact.package,
          configured,
          latestPublished,
          checkout: registry === 'npm' ? tsCheckout : pyCheckout,
          configuredIsLatest:
            artifact.kind !== 'published' || latestPublished === null
              ? null
              : artifact.version === latestPublished,
        };
      }),
    { concurrency: 3 }
  );
  const behind = data.filter(entry => entry.configuredIsLatest === false);
  const unknown = data.filter(entry => entry.latestPublished === null);
  const summary = data
    .map(
      entry =>
        `${entry.entryPoint}: ${entry.package} ${entry.configured}, latest ${entry.latestPublished ?? 'unknown'}, checkout ${entry.checkout ?? 'unknown'}`
    )
    .join('; ');

  return behind.length === 0 && unknown.length === 0 ? ok(summary, data) : failed(summary, data);
});

const Releases = Schema.Array(
  Schema.Struct({
    tag_name: Schema.String,
    prerelease: Schema.optional(Schema.Boolean),
    draft: Schema.optional(Schema.Boolean),
  })
);

const CLI_TAG_PREFIX = '@composio/cli@';
const RELEASES_REPOSITORY = 'ComposioHQ/composio';

const checkCliRelease: Effect.Effect<Checked<CliReleaseData>, never, Services> = Effect.gen(
  function* () {
    const configuredTag = firstTaskConfig.cli.releaseTag;
    const archive = releaseArchiveName();
    const releases = yield* request(
      HttpClientRequest.get(
        `https://api.github.com/repos/${RELEASES_REPOSITORY}/releases?per_page=100`
      ).pipe(
        HttpClientRequest.setHeader('accept', 'application/vnd.github+json'),
        HttpClientRequest.setHeader('user-agent', 'first-task-preflight')
      )
    ).pipe(Effect.result);
    const listed = Result.isSuccess(releases) ? (read(Releases, releases.success.body) ?? []) : [];
    const latestStableTag =
      listed.find(
        release =>
          release.tag_name.startsWith(CLI_TAG_PREFIX) &&
          release.prerelease !== true &&
          release.draft !== true &&
          !/-(?:beta|alpha|rc)/.test(release.tag_name)
      )?.tag_name ?? null;
    const checksums = yield* request(
      HttpClientRequest.get(
        `https://github.com/${RELEASES_REPOSITORY}/releases/download/${configuredTag}/checksums.txt`
      )
    ).pipe(Effect.result);
    const checksumLine =
      Result.isSuccess(checksums) &&
      checksums.success.status === 200 &&
      typeof checksums.success.body === 'string'
        ? checksumLineFor(checksums.success.body, archive)
        : null;
    const data: CliReleaseData = { configuredTag, latestStableTag, archive, checksumLine };

    const tagProblems = (): ReadonlyArray<string> => {
      if (latestStableTag === null) {
        const why = Result.isFailure(releases)
          ? releases.failure
          : `HTTP ${releases.success.status}`;

        return [`the stable release tag could not be read (${why})`];
      }

      if (latestStableTag === configuredTag) return [];

      return [
        `the config pins ${configuredTag} and the latest stable release is ${latestStableTag}`,
      ];
    };

    const problems = [
      ...tagProblems(),
      ...(checksumLine === null ? [`${configuredTag} publishes no checksum for ${archive}`] : []),
    ];

    return problems.length === 0
      ? ok(`${configuredTag} is the latest stable release; ${checksumLine}`, data)
      : failed(problems.join('; '), data);
  }
);

/**
 * True for the variants whose published setup asks GitHub's API for a release without a token:
 * `composio setup --target claude` fetches the release that carries the Claude Code skill.
 * Every other request a variant would make to that API is kept away (see `createLayout`).
 */
export const spendsGithubApi = (host: HostId, condition: HostCondition): boolean =>
  host === 'claude' && condition === 'plugin';

/** Requests kept back from the quota for retries and for anything else on this IP. */
export const GITHUB_API_MARGIN = 2;

const RateLimit = Schema.Struct({
  resources: Schema.Struct({
    core: Schema.Struct({ limit: Schema.Number, remaining: Schema.Number, reset: Schema.Number }),
  }),
});

/**
 * GitHub's anonymous REST quota for this IP. `/rate_limit` itself spends none of it. Null
 * when GitHub did not answer with one.
 */
export const githubApiQuota: Effect.Effect<GithubApiQuota | null, never, HttpClient.HttpClient> =
  request(
    HttpClientRequest.get('https://api.github.com/rate_limit').pipe(
      HttpClientRequest.setHeader('accept', 'application/vnd.github+json'),
      HttpClientRequest.setHeader('user-agent', 'first-task-preflight')
    )
  ).pipe(
    Effect.map(answer => {
      const core = answer.status === 200 ? read(RateLimit, answer.body)?.resources.core : null;

      return core == null
        ? null
        : {
            limit: core.limit,
            remaining: core.remaining,
            resetAt: new Date(core.reset * 1000).toISOString(),
          };
    }),
    Effect.orElseSucceed(() => null)
  );

const checkHosts = (scope: PreflightScope): Effect.Effect<Checked<HostsData>, never, Services> =>
  Effect.gen(function* () {
    const { preflightHost } = yield* Effect.promise(() => import('./hosts/preflight'));
    const pairs =
      scope.hosts ??
      firstTaskConfig.hosts.flatMap(host =>
        host.conditions.map(condition => ({ host: host.id, condition }))
      );
    const hosts = yield* Effect.forEach(
      pairs,
      pair => {
        const host = firstTaskConfig.hosts.find(candidate => candidate.id === pair.host);

        return host === undefined
          ? Effect.die(new Error(`no host ${pair.host}`))
          : preflightHost(host, pair.condition, { allowMise: scope.allowMise ?? false });
      },
      { concurrency: 4 }
    );
    const plugins = yield* Effect.forEach(
      firstTaskConfig.hosts.filter(
        host => host.plugin !== null && pairs.some(pair => pair.host === host.id)
      ),
      host =>
        run({
          command: 'git',
          args: ['ls-remote', `https://github.com/${host.plugin?.repository}.git`, 'HEAD'],
          env: { PATH: process.env.PATH ?? '/usr/bin:/bin', GIT_TERMINAL_PROMPT: '0' },
          cwd: packageRoot,
          timeout: '30 seconds',
        }).pipe(
          Effect.map(completed =>
            completed.exitCode === 0 ? (completed.stdout.split(/\s/)[0] ?? null) : null
          ),
          Effect.orElseSucceed(() => null),
          Effect.map(head => ({
            host: host.id,
            repository: host.plugin?.repository ?? '',
            head: head === '' ? null : head,
          }))
        ),
      { concurrency: 2 }
    );
    const githubApi = pairs.some(pair => spendsGithubApi(pair.host, pair.condition))
      ? yield* githubApiQuota
      : null;
    const githubSpent = githubApi !== null && githubApi.remaining <= GITHUB_API_MARGIN;
    const data: HostsData = { hosts, plugins, githubApi };
    const summary = hosts
      .map(
        host =>
          `${host.host}/${host.condition}: ${
            host.installed ? `${host.version ?? 'unknown version'}` : 'not installed'
          }${host.blocked.length === 0 ? '' : ` [${host.blocked.join(', ')}]`}`
      )
      .concat(
        plugins.map(plugin => `${plugin.repository}@${plugin.head?.slice(0, 12) ?? 'unreachable'}`)
      )
      .concat(
        githubApi === null
          ? []
          : [
              `GitHub API quota ${githubApi.remaining}/${githubApi.limit}, refills at ${githubApi.resetAt}${
                githubSpent ? ' (too low for claude/plugin setup)' : ''
              }`,
            ]
      )
      .join('; ');

    return hosts.every(host => host.blocked.length === 0) &&
      plugins.every(plugin => plugin.head !== null) &&
      !githubSpent
      ? ok(summary, data)
      : failed(summary, data);
  });

/** A check that died still reports, as a failure of that check alone. */
const contained = <D>(
  id: CheckId,
  wanted: boolean,
  check: Effect.Effect<Checked<D>, never, Services>
): Effect.Effect<Checked<D>, never, Services> =>
  wanted
    ? check.pipe(
        Effect.timeoutOrElse({
          duration: '10 minutes',
          orElse: () => Effect.succeed(failed<D>(`the ${id} check did not finish in 10 minutes`)),
        }),
        Effect.catchCause(cause =>
          Effect.succeed(
            failed<D>(`the ${id} check itself failed: ${Cause.pretty(cause).slice(0, 400)}`)
          )
        )
      )
    : Effect.succeed(skipped<D>());

export const runPreflight = (
  scope: PreflightScope = {}
): Effect.Effect<PreflightReport, never, Services> =>
  Effect.gen(function* () {
    const wanted = (id: CheckId): boolean => scope.checks?.includes(id) ?? id !== 'hosts';

    const generatedAt = new Date(yield* Clock.currentTimeMillis).toISOString();
    const report = yield* Effect.all(
      {
        repo: contained('repo', wanted('repo'), checkRepo),
        environment: contained('environment', wanted('environment'), checkEnvironment),
        catalog: contained('catalog', wanted('catalog'), checkCatalog),
        reference: contained('reference', wanted('reference'), checkReference),
        credentials: contained('credentials', wanted('credentials'), checkCredentials),
        models: contained('models', wanted('models'), checkModels(scope.models)),
        sdkVersions: contained('sdkVersions', wanted('sdkVersions'), checkSdkVersions),
        cliRelease: contained('cliRelease', wanted('cliRelease'), checkCliRelease),
        hosts: contained('hosts', wanted('hosts'), checkHosts(scope)),
      },
      { concurrency: 'unbounded' }
    );

    return {
      generatedAt,
      scope: scope.checks === undefined ? 'full' : 'run',
      environmentName: firstTaskConfig.environment.name,
      ...report,
    };
  });

/** Checks that found a problem. Skipped checks are not failures. */
export const failedChecks = (report: PreflightReport): ReadonlyArray<CheckId> =>
  CHECK_IDS.filter(id => report[id].status === 'failed');

/** One line per check, for a person. */
export const renderPreflight = (report: PreflightReport): string =>
  CHECK_IDS.map(id => `${report[id].status.padEnd(7)} ${id}: ${report[id].detail}`).join('\n');

export const PREFLIGHT_FILE = 'preflight.json';

export const writePreflight = (
  directory: string,
  report: PreflightReport
): Effect.Effect<string, string, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const path = yield* Path.Path;
    const file = path.join(directory, PREFLIGHT_FILE);

    // Check details quote upstream answers and local paths, so the report is scrubbed and
    // scanned like every other file the suite writes.
    yield* scrubbedWrite(file, { json: report });
    return file;
  }).pipe(Effect.mapError(error => `preflight.json was not written: ${error.message}`));

const HOST_BLOCKS: Readonly<Record<HostPreflight['blocked'][number], BlockInfo['reason']>> = {
  'binary-not-installed': 'host-not-installed',
  'version-mismatch': 'host-version-mismatch',
  'provider-credential-missing': 'missing-credential',
  'composio-user-key-missing': 'missing-credential',
  'cannot-run-unattended': 'host-cannot-run-unattended',
  'malformed-output': 'host-cannot-run-unattended',
  'setup-failed': 'environment-unreachable',
  'model-unresolved': 'model-unavailable',
  timeout: 'provider-timeout',
};

export interface GateCase {
  /** True when grading the case consults the judge. */
  readonly usesJudge: boolean;
  /** The one tool a model-less case calls, when it is one. */
  readonly fixedTool: string | null;
  /** Toolkits the case's session is restricted to; null for all. */
  readonly toolkits: ReadonlyArray<string> | null;
  /** True when the case's expected verdicts rest on the official reference. */
  readonly reference?: boolean;
}

/**
 * What a preflight result means for one planned variant: the block it earns, or null. Only the
 * variants a failed check actually affects are blocked.
 *
 * One gate serves one batch and is asked once per variant as the variant starts. It counts the
 * variants it lets through whose setup spends GitHub's API quota, and blocks the rest once the
 * quota the preflight saw (less `GITHUB_API_MARGIN`) is used up: their setup would fail on
 * GitHub's rate limit after the host and the CLI were already installed.
 */
export const gateFor = (
  report: PreflightReport,
  caseOf: (caseId: string) => GateCase | undefined
): ((variant: PlannedVariant) => BlockInfo | null) => {
  const quota = report.hosts.data?.githubApi ?? null;

  let githubAllowance =
    quota === null ? Number.POSITIVE_INFINITY : Math.max(0, quota.remaining - GITHUB_API_MARGIN);

  const gate = (variant: PlannedVariant): BlockInfo | null => {
    const kase = caseOf(variant.case.id);
    const needsBackend = variant.surface.kind !== 'host' || variant.case.composioLogin !== 'absent';

    if (needsBackend && report.environment.status === 'failed') {
      const data = report.environment.data;
      const keyAbsent =
        report.credentials.data?.some(
          credential =>
            credential.name === firstTaskConfig.environment.projectKeyEnv && !credential.present
        ) ?? false;

      if (data === null || !data.originAnswersWithoutKey || !data.projectKeyAuthenticates) {
        return {
          reason:
            keyAbsent || (data !== null && data.originAnswersWithoutKey)
              ? 'missing-credential'
              : 'environment-unreachable',
          detail: report.environment.detail,
          evidence: `preflight environment check at ${report.generatedAt}`,
        };
      }

      if (variant.surface.kind === 'sdk' && data.freshUserConnectedAccounts !== 0) {
        return {
          reason: 'environment-unreachable',
          detail:
            'the initial environment does not hold: a fresh user does not start with zero connected accounts',
          evidence: report.environment.detail,
        };
      }
    }

    if (needsBackend && report.catalog.status === 'failed' && report.catalog.data !== null) {
      const catalog = report.catalog.data;
      const toolkitsNeeded =
        kase?.fixedTool != null
          ? REQUIRED_TOOLS.flatMap(tool => (tool.slug === kase.fixedTool ? [tool.toolkit] : []))
          : (kase?.toolkits ?? [...REQUIRED_TOOLKITS]);
      const missing = [
        ...catalog.toolkits
          .filter(
            toolkit => toolkitsNeeded.includes(toolkit.slug) && !(toolkit.found && toolkit.noAuth)
          )
          .map(toolkit => `toolkit ${toolkit.slug}`),
        ...catalog.tools
          .filter(
            tool =>
              (kase?.fixedTool != null
                ? tool.slug === kase.fixedTool
                : toolkitsNeeded.includes(tool.toolkit)) && !(tool.found && tool.noAuth)
          )
          .map(tool => `tool ${tool.slug}`),
      ];

      if (missing.length > 0) {
        return {
          reason: 'tool-catalog-missing',
          detail: `missing or no longer no-auth on ${report.environmentName}: ${missing.join(', ')}`,
          evidence: `preflight catalog check at ${report.generatedAt}`,
        };
      }
    }

    // A case graded against a statement the official page no longer makes is not graded:
    // its expectations are out of date, and every model would read as failing.
    if (kase?.reference === true) {
      const change = referenceChange(report.reference.data ?? undefined);

      if (change !== null) return { reason: 'reference-changed', ...change };
    }

    const models = report.models.data ?? [];

    if (variant.model !== null) {
      const check = models.find(model => model.label === variant.model?.label);

      if (check !== undefined && check.block !== null) return check.block;
    }

    if (kase?.usesJudge === true) {
      const judge = models.find(model => model.label === firstTaskConfig.judge.model);

      if (judge !== undefined && judge.block !== null) {
        return { ...judge.block, detail: `judge ${judge.label}: ${judge.block.detail}` };
      }
    }

    if (variant.surface.kind === 'host') {
      const surface = variant.surface;
      const host = report.hosts.data?.hosts.find(
        candidate => candidate.host === surface.host && candidate.condition === surface.condition
      );
      const reasons = (host?.blocked ?? []).filter(
        reason =>
          !(reason === 'composio-user-key-missing' && variant.case.composioLogin === 'absent')
      );
      const first = reasons[0];

      if (host !== undefined && first !== undefined) {
        const { userKeyEnv, projectKeyEnv } = firstTaskConfig.environment;

        return first === 'composio-user-key-missing'
          ? {
              reason: 'missing-credential',
              detail: `${userKeyEnv} is not set. The Composio CLI logs in with a user API key only; the project key in ${projectKeyEnv} cannot stand in for it.`,
              evidence: `${userKeyEnv}: absent from the environment of this batch`,
            }
          : {
              reason: HOST_BLOCKS[first],
              detail: `${surface.host}/${surface.condition}: ${reasons.join(', ')}`,
              evidence: `installed: ${host.installed}, version ${host.version ?? 'unknown'}; unattended: ${host.canRunUnattended.detail}; plugin: ${host.pluginDetail}`,
            };
      }

      const hostModel = host?.models.find(model => model.label === variant.model?.label);

      if (hostModel !== undefined && hostModel.resolvable === false) {
        return {
          reason: 'model-unavailable',
          detail: `${surface.host} cannot resolve ${hostModel.label}: ${hostModel.detail}`,
          evidence: `requested ID ${hostModel.requestedId ?? 'none'}`,
        };
      }

      if (quota !== null && spendsGithubApi(surface.host, surface.condition)) {
        if (githubAllowance <= 0) {
          return {
            reason: 'environment-unreachable',
            detail: `GitHub's anonymous API quota for this IP is too low for ${surface.host}/${surface.condition} setup, which fetches a release from it; it refills at ${quota.resetAt}`,
            evidence: `GET api.github.com/rate_limit at ${report.generatedAt}: ${quota.remaining} of ${quota.limit} left, ${GITHUB_API_MARGIN} kept back, the rest given to earlier variants of this batch`,
          };
        }

        githubAllowance -= 1;
      }
    }

    return null;
  };

  return gate;
};

/** The judge model's config, for callers that scope a preflight to what a batch needs. */
export const judgeModelLabel = (): string | null =>
  modelByLabel(firstTaskConfig.judge.model)?.label ?? null;
