/**
 * Where the scanner learns the private values it cannot know in advance: the org of the
 * account that recorded, as the backend and `composio whoami` show it, and the local
 * account. Nothing here holds a value in source; every one is read from what passes by.
 */
import { isPrivateIdentity, ORG_ID, type Identity, type IdentityKind } from './rules';

/** Keys whose string value is the account's org ID: its `ok_` ID, or the UUID it also goes by. */
const ORG_ID_KEY = /^(?:org_?id|orgId|organization_?id|organizationId|current_org_id)$/;

/** Keys whose string value is the account's org name (`whoami` prints `current_org_name`). */
const ORG_NAME_KEY = /^(?:current_org_name|org_?name|orgName|organization_?name|organizationName)$/;

/**
 * Keys whose string value identifies the project the recording org owns. The session info
 * returns all of them beside the org ID, and a project ID is as good a handle on the account
 * as the org ID is.
 */
const PROJECT_ID_KEY = /^(?:project_?id|projectId)$/;
const PROJECT_NAME_KEY = /^(?:project_?name|projectName)$/;
const PROJECT_NANO_ID_KEY = /^(?:project_?nano_?id|projectNanoId)$/;

/** Keys whose string value is the user that owns the recording org. */
const USER_ID_KEY = /^(?:user_?id|userId)$/;

/** The consumer user ID contains the owner's UUID even when the response omits `user_id`. */
const CONSUMER_USER_ID = /^consumer-([0-9a-f-]{36})-/i;

const sessionIdentity = (
  object: string | undefined,
  key: string,
  value: string
): ReadonlyArray<Identity> => {
  if (object === 'org_member' && key === 'id') return identity('user-id', value);

  if (object !== 'project') return [];

  if (key === 'id') return identity('project-id', value);

  if (key === 'name') return identity('project-name', value);

  if (key === 'nano_id') return identity('project-nano-id', value);

  return [];
};

/** The same keys in JSON text: `"current_org_name": "…"`. */
const ORG_NAME_FIELD =
  /"(?:current_org_name|org_?name|orgName|organization_?name|organizationName)"\s*:\s*"((?:\\.|[^"\\])*)"/g;

/** `composio whoami` on a terminal. */
const CURRENT_ORG_LINE = /\bCurrent Org:[ \t]*([^\r\n│|\\"]*[^\s│|\\"])/g;

/** Text this long is not parsed again in search of an org object inside it. */
const MAX_PARSED_LENGTH = 4_000_000;

/** How many levels of JSON carried inside a JSON string are looked into. */
const MAX_NESTING = 3;

const identity = (kind: IdentityKind, value: string): ReadonlyArray<Identity> => {
  const found = { kind, value };

  return isPrivateIdentity(found) ? [found] : [];
};

const unescapeJson = (escaped: string): string | null => {
  try {
    const value: unknown = JSON.parse('"' + escaped + '"');

    return typeof value === 'string' ? value : null;
  } catch {
    return null;
  }
};

const parseJson = (text: string): { readonly value: unknown } | null => {
  const trimmed = text.trim();

  if (trimmed.length > MAX_PARSED_LENGTH || !/^[[{]/.test(trimmed)) return null;

  try {
    return { value: JSON.parse(trimmed) };
  } catch {
    return null;
  }
};

const inText = (text: string, depth: number): ReadonlyArray<Identity> => [
  ...[...text.matchAll(ORG_NAME_FIELD)].flatMap(match => {
    const value = unescapeJson(match[1] ?? '');

    return value === null ? [] : identity('org-name', value);
  }),
  ...[...text.matchAll(CURRENT_ORG_LINE)].flatMap(match =>
    identity('org-name', (match[1] ?? '').trim())
  ),
  ...(depth < MAX_NESTING ? inJsonText(text, depth + 1) : []),
];

/** The JSON a text holds whole, or line by line as JSON Lines. */
const inJsonText = (text: string, depth: number): ReadonlyArray<Identity> => {
  const whole = parseJson(text);

  if (whole !== null) return inValue(whole.value, depth);

  if (!text.includes('\n')) return [];

  return text.split('\n').flatMap(line => {
    const parsed = parseJson(line);

    return parsed === null ? [] : inValue(parsed.value, depth);
  });
};

const inValue = (
  value: unknown,
  depth: number,
  sessionObject?: string
): ReadonlyArray<Identity> => {
  if (typeof value === 'string') return inText(value, depth);

  if (Array.isArray(value)) return value.flatMap(item => inValue(item, depth));

  if (typeof value !== 'object' || value === null) return [];

  const entries = Object.entries(value);
  // Session info has sibling `org_member` and `project` objects. Their short keys identify
  // the recording account, while an arbitrary `id` in tool output is not an account identity.
  const isSession =
    entries.some(([key]) => key === 'org_member') && entries.some(([key]) => key === 'project');
  const ownId = entries.find(([key]) => key === 'id')?.[1];
  // An org object, as the org list and the session info return it: `{ id: "ok_…", name }`.
  const org =
    typeof ownId === 'string' && ORG_ID.test(ownId)
      ? [
          ...identity('org-id', ownId),
          ...entries.flatMap(([key, item]) =>
            key === 'name' && typeof item === 'string' ? identity('org-name', item) : []
          ),
        ]
      : [];

  return [
    ...org,
    ...entries.flatMap(([key, item]) => {
      if (typeof item !== 'string') return inValue(item, depth, isSession ? key : undefined);

      if (ORG_ID_KEY.test(key)) return identity('org-id', item);

      if (ORG_NAME_KEY.test(key)) return identity('org-name', item);

      if (PROJECT_ID_KEY.test(key)) return identity('project-id', item);

      if (PROJECT_NAME_KEY.test(key)) return identity('project-name', item);

      if (PROJECT_NANO_ID_KEY.test(key)) return identity('project-nano-id', item);

      if (USER_ID_KEY.test(key)) return identity('user-id', item);

      if (key === 'consumer_user_id') {
        return identity('user-id', CONSUMER_USER_ID.exec(item)?.[1] ?? '');
      }

      return [...sessionIdentity(sessionObject, key, item), ...inText(item, depth)];
    }),
  ];
};

const unique = (found: ReadonlyArray<Identity>): ReadonlyArray<Identity> => {
  const seen = new Map<string, Identity>();

  for (const each of found) seen.set(each.kind + '\u0000' + each.value, each);

  return [...seen.values()];
};

/**
 * The org identities a value shows: org objects (an `ok_` ID with a `name`), org ID and org
 * name fields, and `whoami`'s output on a pipe or a terminal, also inside JSON carried in a
 * string. A text is looked into the same way.
 */
export const identitiesIn = (value: unknown): ReadonlyArray<Identity> => unique(inValue(value, 0));

/** `/Users/<name>` and `/home/<name>`: a home directory named after its account. */
const HOME_OWNER = /^(?:[A-Za-z]:)?[\\/](?:Users|home)[\\/]([^\\/]+)[\\/]?$/;

/**
 * The local account: the owner of HOME when HOME is a personal home directory, and USER,
 * LOGNAME and USERNAME. Generic accounts (`root`, `runner`) and short names are left out.
 */
export const usernamesFromEnv = (
  env: Readonly<Record<string, string | undefined>>
): ReadonlyArray<Identity> =>
  unique(
    [HOME_OWNER.exec(env['HOME'] ?? '')?.[1], env['USER'], env['LOGNAME'], env['USERNAME']]
      .filter(value => value !== undefined && value !== '')
      .flatMap(value => identity('username', value ?? ''))
  );
