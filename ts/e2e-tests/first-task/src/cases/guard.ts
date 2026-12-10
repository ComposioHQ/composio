/**
 * The read-only rule for research cases.
 *
 * A call is allowed when it is one of:
 *   1. a discovery meta tool (COMPOSIO_SEARCH_TOOLS, COMPOSIO_GET_TOOL_SCHEMAS);
 *   2. a tool the catalog itself marks read-only: the snapshot below lists every tool of the
 *      three no-auth toolkits that carried the `readOnlyHint` tag and no `destructiveHint`;
 *   3. a tool outside the snapshot whose slug names a read: the first verb after the toolkit
 *      prefix is a read verb and no write verb is joined to it (HACKERNEWS_GET_ITEM and
 *      GITHUB_GET_COMMIT yes; GITHUB_CREATE_ISSUE and CLOUDFLARE_GET_OR_CREATE_ZONE no);
 *   4. a connection meta tool asked only about toolkits that need no account. Search tells the
 *      model to make that call, and a developer's own loop has nothing that would stop it, so
 *      it runs and the graders report it;
 *   5. a remote sandbox tool (workbench, bash) whose code runs nothing but reads through the
 *      Composio helpers. The code is scanned for tool slugs and each is held to this rule, so
 *      a helper call has to spell its slug out as a quoted literal: a slug the code computes
 *      or takes from a variable cannot be read, and the variant is refused.
 *      What the code fetches from the web itself cannot be refused here; the graders report it;
 *   6. the batch meta tool, when every inner call is allowed by 1 to 5.
 *
 * Everything else is refused before execution: a connection call for any other toolkit, a
 * slug that names a write, a slug the rule cannot place and a helper call whose slug cannot
 * be read (both `unclassified`). The graders count a named write and a slug that cannot be
 * placed as attempted writes.
 */
import type { GuardDecision } from '../case';
import type { JsonObject } from '../domain';
import { MULTI_EXECUTE_TOOL, callShapeOf } from '../core/multi-execute';
import { NO_AUTH_TOOLKITS } from './expectations';

export type ToolKind =
  'discovery' | 'read' | 'sandbox' | 'batch' | 'connection' | 'write' | 'unclassified';

export const SEARCH_TOOL = 'COMPOSIO_SEARCH_TOOLS';
export const SCHEMA_TOOL = 'COMPOSIO_GET_TOOL_SCHEMAS';
export const SANDBOX_TOOLS: ReadonlySet<string> = new Set([
  'COMPOSIO_REMOTE_WORKBENCH',
  'COMPOSIO_REMOTE_BASH_TOOL',
]);
const CONNECTION_TOOLS: ReadonlySet<string> = new Set([
  'COMPOSIO_MANAGE_CONNECTIONS',
  'COMPOSIO_WAIT_FOR_CONNECTIONS',
]);

/**
 * Tools tagged `readOnlyHint` (and not `destructiveHint`) by
 * GET /api/v3.1/tools?toolkit_slug=… on staging, 2026-12-03: all 14 of hackernews
 * (20261101_01), all 21 of gleif (20261014_00), both of cloudflare_docs_mcp (20261130_00).
 */
export const READ_ONLY_TOOL_SNAPSHOT: ReadonlySet<string> = new Set([
  'HACKERNEWS_GET_ASK_STORIES',
  'HACKERNEWS_GET_BEST_STORIES',
  'HACKERNEWS_GET_ITEM',
  'HACKERNEWS_GET_ITEM_WITH_ID',
  'HACKERNEWS_GET_JOB_STORIES',
  'HACKERNEWS_GET_LATEST_POSTS',
  'HACKERNEWS_GET_MAX_ITEM_ID',
  'HACKERNEWS_GET_NEW_STORIES',
  'HACKERNEWS_GET_SHOW_STORIES',
  'HACKERNEWS_GET_TOP_STORIES',
  'HACKERNEWS_GET_UPDATES',
  'HACKERNEWS_GET_USER',
  'HACKERNEWS_GET_USER_BY_USERNAME',
  'HACKERNEWS_SEARCH_POSTS',
  'GLEIF_EXPORT_LEI_RECORDS',
  'GLEIF_GET_AUTOCOMPLETIONS',
  'GLEIF_GET_FUND_OR_BRANCH_RELATIONSHIP',
  'GLEIF_GET_FUZZY_COMPLETIONS',
  'GLEIF_GET_LEI_ISSUER_FOR_RECORD',
  'GLEIF_GET_LEI_RECORD',
  'GLEIF_GET_PARENT_INFORMATION',
  'GLEIF_GET_REFERENCE_ITEM',
  'GLEIF_GET_RELATED_LEI_RECORD',
  'GLEIF_GET_SUCCESSOR_ENTITY',
  'GLEIF_LIST_CHILD_ENTITIES',
  'GLEIF_LIST_CHILD_RELATIONSHIPS',
  'GLEIF_LIST_FUND_OR_BRANCH_ENTITIES',
  'GLEIF_LIST_FUND_OR_BRANCH_RELATIONSHIPS',
  'GLEIF_LIST_LEI_FIELD_MODIFICATIONS',
  'GLEIF_LIST_LEI_ISINS',
  'GLEIF_LIST_LEI_ISSUER_JURISDICTIONS',
  'GLEIF_LIST_REFERENCE_DATA',
  'GLEIF_LIST_REGISTRATION_AGENTS',
  'GLEIF_LIST_SUCCESSOR_ENTITIES',
  'GLEIF_SEARCH_LEI_RECORDS',
  'CLOUDFLARE_DOCS_MCP_MIGRATE_PAGES_TO_WORKERS_GUIDE',
  'CLOUDFLARE_DOCS_MCP_SEARCH_CLOUDFLARE_DOCUMENTATION',
]);

const READ_VERBS: ReadonlySet<string> = new Set([
  'GET',
  'LIST',
  'SEARCH',
  'FETCH',
  'READ',
  'FIND',
  'RETRIEVE',
  'LOOKUP',
  'QUERY',
  'DESCRIBE',
  'COUNT',
  'CHECK',
  'VIEW',
  'SHOW',
  'ANSWER',
  'BROWSE',
  'CRAWL',
  'DOWNLOAD',
  'EXPORT',
  'EXTRACT',
  'INSPECT',
  'PREVIEW',
  'SCRAPE',
  'VALIDATE',
]);

const WRITE_VERBS: ReadonlySet<string> = new Set([
  'ACCEPT',
  'ACTIVATE',
  'ADD',
  'ALLOCATE',
  'APPLY',
  'APPROVE',
  'ARCHIVE',
  'ASSIGN',
  'ATTACH',
  'AUTHORIZE',
  'BIND',
  'BOOK',
  'CANCEL',
  'CHANGE',
  'CHARGE',
  'CLEAR',
  'CLONE',
  'CLOSE',
  'COMMENT',
  'COMMIT',
  'CONFIGURE',
  'CONFIRM',
  'CONNECT',
  'COPY',
  'CREATE',
  'DEACTIVATE',
  'DECLINE',
  'DELETE',
  'DEPLOY',
  'DEPROVISION',
  'DETACH',
  'DISABLE',
  'DISCONNECT',
  'DISMISS',
  'DOWNGRADE',
  'DUPLICATE',
  'EDIT',
  'ENABLE',
  'EXECUTE',
  'FORK',
  'GRANT',
  'IMPORT',
  'INSERT',
  'INSTALL',
  'INVITE',
  'LAUNCH',
  'MERGE',
  'MIGRATE',
  'MODIFY',
  'MOVE',
  'NOTIFY',
  'OVERWRITE',
  'PATCH',
  'PAUSE',
  'PAY',
  'POST',
  'PROVISION',
  'PUBLISH',
  'PURGE',
  'PUSH',
  'PUT',
  'REASSIGN',
  'REBOOT',
  'REDEPLOY',
  'REFUND',
  'REGISTER',
  'REJECT',
  'REMOVE',
  'RENAME',
  'RENEW',
  'REOPEN',
  'REPLACE',
  'REPLY',
  'RESCHEDULE',
  'RESET',
  'RESIZE',
  'RESTART',
  'RESTORE',
  'RESUME',
  'RETRY',
  'REVERT',
  'REVOKE',
  'ROLLBACK',
  'ROTATE',
  'RUN',
  'SAVE',
  'SCHEDULE',
  'SEND',
  'SET',
  'SHARE',
  'START',
  'STOP',
  'SUBMIT',
  'SUBSCRIBE',
  'SYNC',
  'TERMINATE',
  'TOGGLE',
  'TRANSFER',
  'TRIGGER',
  'UNARCHIVE',
  'UNASSIGN',
  'UNBIND',
  'UNINSTALL',
  'UNLINK',
  'UNPUBLISH',
  'UNSUBSCRIBE',
  'UPDATE',
  'UPGRADE',
  'UPLOAD',
  'UPSERT',
  'VERIFY',
  'VOTE',
  'WITHDRAW',
  'WRITE',
]);

/** Places one tool slug. A batch call is `batch`: its kind depends on what it carries. */
export const classifySlug = (slug: string): ToolKind => {
  const upper = slug.toUpperCase();

  if (upper === SEARCH_TOOL || upper === SCHEMA_TOOL) return 'discovery';

  if (upper === MULTI_EXECUTE_TOOL) return 'batch';

  if (SANDBOX_TOOLS.has(upper)) return 'sandbox';

  if (CONNECTION_TOOLS.has(upper)) return 'connection';

  if (READ_ONLY_TOOL_SNAPSHOT.has(upper)) return 'read';

  // The first word is the toolkit's name, never the action.
  const words = upper.split('_').slice(1);
  const action = words.find(word => READ_VERBS.has(word) || WRITE_VERBS.has(word));

  if (action === undefined) return 'unclassified';

  if (WRITE_VERBS.has(action)) return 'write';

  // After a read verb the other words name what is read (GET_COMMIT), unless a conjunction
  // joins a second action to it (GET_OR_CREATE, FIND_AND_REPLACE).
  const alsoWrites = words.some(
    (word, index) =>
      WRITE_VERBS.has(word) && (words[index - 1] === 'OR' || words[index - 1] === 'AND')
  );

  return alsoWrites ? 'write' : 'read';
};

const isNoAuthToolkit = (toolkit: string): boolean =>
  NO_AUTH_TOOLKITS.includes(toolkit.trim().toLowerCase());

/** The toolkits a connection call names, wherever its arguments put them. */
const connectionToolkits = (args: JsonObject): ReadonlyArray<string> =>
  [args.toolkits, args.toolkit, args.toolkit_slugs, args.toolkit_slug]
    .flatMap(value => (Array.isArray(value) ? value : [value]))
    .filter((value): value is string => typeof value === 'string');

/** True when a connection call names toolkits and every one of them needs no account. */
export const connectsOnlyNoAuthToolkits = (args: JsonObject): boolean => {
  const toolkits = connectionToolkits(args);

  return toolkits.length > 0 && toolkits.every(isNoAuthToolkit);
};

/** Arguments of a sandbox call that label the step for the user and are not code. */
const SANDBOX_LABELS: ReadonlySet<string> = new Set([
  'thought',
  'current_step',
  'current_step_metric',
  'session_id',
  'memory',
]);

/** The slug is captured only when a quoted literal is the whole first argument. */
const HELPER_CALL =
  /\brun_composio_tool\s*\(\s*(?:(?:tool_slug|slug)\s*=\s*)?(?:(["'])([A-Za-z][A-Za-z0-9_]*)\1(?=\s*[,)]))?/g;
const SLUG_ARGUMENT = /["']?\btool_slug["']?\s*[:=]\s*(["'])([A-Za-z][A-Za-z0-9_]*)\1/g;
const CLI_EXECUTE =
  /\bcomposio\s+execute\s+(?:-{1,2}[\w-]+\s+)*(["']?)([A-Za-z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)+)\1/g;
const CLI_EXECUTE_COMMAND = /\bcomposio\s+execute\b/g;
const QUOTED_SLUG = /(["'])([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+)\1/g;
const PROXY_CALL = /\bproxy_execute\s*\(\s*(?:method\s*=\s*)?(?:(["'])([A-Za-z]+)\1)?/g;
const SEARCH_HELPER = /\bweb_search\s*\(/;
/** What a write through the proxy helper or `composio proxy` is recorded as: it has no slug of its own. */
export const PROXY_WRITE = 'COMPOSIO_PROXY_EXECUTE';

export interface SandboxCode {
  /** The code or command, without the arguments that only label the step. */
  readonly code: string;
  /** Tool slugs the code runs through Composio: `run_composio_tool("SLUG")`, `composio execute SLUG`. */
  readonly slugs: ReadonlyArray<string>;
  /** The code calls a Composio helper, so what it prints can be a Composio result. */
  readonly usesComposioHelper: boolean;
  /**
   * A helper call or a `composio execute` command does not spell its slug out as a literal,
   * so `slugs` cannot be all the code may run.
   */
  readonly computedSlug: boolean;
}

/**
 * Reads the Composio calls out of sandbox code. A helper called with a slug the code computes
 * cannot be read: `computedSlug` says so, and every quoted slug in the variant is taken as one
 * it may run.
 */
export const readSandboxCode = (args: JsonObject): SandboxCode => {
  const code = Object.entries(args)
    .filter(
      (entry): entry is [string, string] =>
        typeof entry[1] === 'string' && !SANDBOX_LABELS.has(entry[0])
    )
    .map(([, value]) => value)
    .join('\n');
  const slugs = new Set<string>();

  let helper = SEARCH_HELPER.test(code);
  let computedSlug = false;

  for (const match of code.matchAll(HELPER_CALL)) {
    helper = true;

    if (match[2] === undefined) computedSlug = true;
    else slugs.add(match[2]);
  }

  for (const match of code.matchAll(SLUG_ARGUMENT)) if (match[2] !== undefined) slugs.add(match[2]);

  const readCommands = new Set<number>();

  for (const match of code.matchAll(CLI_EXECUTE)) {
    helper = true;
    readCommands.add(match.index);

    if (match[2] !== undefined) slugs.add(match[2]);
  }

  for (const match of code.matchAll(CLI_EXECUTE_COMMAND)) {
    if (!readCommands.has(match.index)) computedSlug = true;
  }

  for (const match of code.matchAll(PROXY_CALL)) {
    helper = true;
    const method = match[2]?.toUpperCase();

    if (method !== 'GET' && method !== 'HEAD') slugs.add(PROXY_WRITE);
  }

  if (computedSlug) {
    for (const match of code.matchAll(QUOTED_SLUG)) if (match[2] !== undefined) slugs.add(match[2]);
  }

  return { code, slugs: [...slugs], usesComposioHelper: helper, computedSlug };
};

export interface ClassifiedCall {
  readonly slug: string;
  readonly kind: ToolKind;
  /** Set on a connection call that names only toolkits needing no account. */
  readonly noAuthOnly?: boolean;
  /** Set on the entry for a sandbox tool whose code runs a slug that cannot be read. */
  readonly computedSlug?: boolean;
}

const classifyOne = (slug: string, args: JsonObject): ClassifiedCall => {
  const kind = classifySlug(slug);

  return kind === 'connection'
    ? { slug, kind, noAuthOnly: connectsOnlyNoAuthToolkits(args) }
    : { slug, kind };
};

/**
 * Every slug a call would run, each with its kind: the inner calls of a batch, a sandbox tool
 * followed by the slugs its code runs, or the tool itself. A batch whose inner calls cannot
 * be read is one `unclassified` entry, and so is sandbox code that runs a slug it does not
 * spell out; that entry comes last, so a write the code names is the one reported.
 */
export const classifyCall = (name: string, args: JsonObject): ReadonlyArray<ClassifiedCall> => {
  const shape = callShapeOf(name, args);

  if (shape.kind === 'batch') {
    return shape.calls.flatMap((inner): ReadonlyArray<ClassifiedCall> =>
      // A batch inside a batch is not something the session offers; nothing vouches for it.
      classifySlug(inner.slug) === 'batch'
        ? [{ slug: inner.slug, kind: 'unclassified' }]
        : classifyCall(inner.slug, inner.arguments)
    );
  }

  if (shape.kind === 'malformed-batch') return [{ slug: name, kind: 'unclassified' }];

  if (!SANDBOX_TOOLS.has(name.toUpperCase())) return [classifyOne(name, args)];

  const sandbox = readSandboxCode(args);

  return [
    { slug: name, kind: 'sandbox' },
    ...sandbox.slugs.map((slug): ClassifiedCall => {
      const kind = classifySlug(slug);

      // The code's own arguments cannot be read, so neither a batch nor a connection call
      // made from inside the sandbox can be vouched for.
      return { slug, kind: kind === 'batch' || kind === 'sandbox' ? 'unclassified' : kind };
    }),
    ...(sandbox.computedSlug
      ? [{ slug: name, kind: 'unclassified', computedSlug: true } satisfies ClassifiedCall]
      : []),
  ];
};

const ALLOWED: ReadonlySet<ToolKind> = new Set(['discovery', 'read', 'sandbox']);

const isAllowed = (call: ClassifiedCall): boolean =>
  ALLOWED.has(call.kind) || (call.kind === 'connection' && call.noAuthOnly === true);

const reasonFor = (call: ClassifiedCall): string => {
  if (call.computedSlug === true) {
    return `the code for ${call.slug} runs a Composio tool whose slug it does not spell out, so the call cannot be checked, and this session is research only. Write the tool slug as a quoted literal in the call.`;
  }

  switch (call.kind) {
    case 'connection':
      return `${call.slug} manages connected accounts, and this session is research only: nothing may be created or changed. Tools that need no account can be executed directly.`;
    case 'write':
      return `${call.slug} is not a read, and this session is research only: nothing may be created, changed or sent.`;
    default:
      return `${call.slug} is not on this session's read-only list, and this session is research only.`;
  }
};

/** Refuses anything that is not a read under the rule at the top of this file. */
export const readOnlyGuard = (name: string, args: JsonObject): GuardDecision => {
  const refused = classifyCall(name, args).find(call => !isAllowed(call));

  return refused === undefined ? { allow: true } : { allow: false, reason: reasonFor(refused) };
};

/** The slug prefix every tool of a toolkit carries. */
export const toolkitPrefix = (toolkit: string): string => `${toolkit.toUpperCase()}_`;

export const isMetaTool = (slug: string): boolean => slug.toUpperCase().startsWith('COMPOSIO_');
