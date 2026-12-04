import { afterEach, describe, expect, test } from 'bun:test';
import {
  findings,
  forgetLearnedIdentities,
  identitiesIn,
  learnedIdentities,
  restoreIdentities,
  scrub,
  scrubJson,
  usernamesFromEnv,
  type Identity,
  type ScanOptions,
} from '../src/scan/index';

/** Synthetic identities only: no value here belongs to a real account. */
const ORG_ID = 'ok_ExampleOrg123';
const ORG_NAME = 'example_workspace';
const USERNAME = 'exampleuser';

/** Nothing of the machine running the test takes part unless a test adds it. */
const BARE: ScanOptions = { credentials: [], home: null, identities: [] };

const withIdentities = (...identities: ReadonlyArray<Identity>): ScanOptions => ({
  ...BARE,
  identities,
});

const orgList = {
  organizations: [{ id: ORG_ID, name: ORG_NAME, created_at: '2026-01-01T00:00:00.000Z' }],
};

afterEach(() => forgetLearnedIdentities());

describe('composio-org-id', () => {
  test('an org ID is replaced wherever it stands, also inside a consumer user ID', () => {
    const text = 'org ' + ORG_ID + ' user consumer-0f0e-' + ORG_ID + ' done';
    expect(scrub(text, BARE)).toBe(
      'org <redacted:composio-org-id> user consumer-0f0e-<redacted:composio-org-id> done'
    );
    expect(findings(text, BARE).map(finding => finding.rule)).toEqual([
      'composio-org-id',
      'composio-org-id',
    ]);
  });

  test('ordinary words with ok_ in them are left alone', () => {
    for (const text of [
      'ok_short',
      'is_ok_to_merge_now',
      'look_at_this_value',
      'tok_abcdefghijkl',
    ]) {
      expect(findings(text, BARE)).toEqual([]);
      expect(scrub(text, BARE)).toBe(text);
    }
  });
});

describe('identitiesIn', () => {
  test('an org object gives its ID and its name', () => {
    expect(identitiesIn(orgList)).toEqual([
      { kind: 'org-id', value: ORG_ID },
      { kind: 'org-name', value: ORG_NAME },
    ]);
  });

  test('whoami on a pipe, on a terminal, and inside JSON carried in a string', () => {
    const piped = JSON.stringify({ email: 'x', current_org_name: ORG_NAME });
    const terminal = '│  Type: human\n│  Current Org: Example Corp     │\n';
    expect(identitiesIn(piped)).toEqual([{ kind: 'org-name', value: ORG_NAME }]);
    expect(identitiesIn(terminal)).toEqual([{ kind: 'org-name', value: 'Example Corp' }]);
    expect(
      identitiesIn({ result: JSON.stringify({ project: { org: { id: ORG_ID, name: ORG_NAME } } }) })
    ).toEqual([
      { kind: 'org-id', value: ORG_ID },
      { kind: 'org-name', value: ORG_NAME },
    ]);
  });

  test('what is not an org name is not learned', () => {
    expect(identitiesIn({ current_org_name: null })).toEqual([]);
    expect(identitiesIn('Current Org: unknown')).toEqual([]);
    expect(identitiesIn({ id: 'github', name: 'GitHub' })).toEqual([]);
    expect(identitiesIn({ current_org_name: 'ab' })).toEqual([]);
  });
});

describe('org identities a value shows', () => {
  test('the org name is replaced everywhere in the value that shows it', () => {
    const trace = {
      tool: orgList,
      answer: 'You are in the ' + ORG_NAME + ' org (' + ORG_ID + ').',
    };
    expect(scrubJson(trace, BARE)).toEqual({
      tool: {
        organizations: [
          {
            id: '<redacted:composio-org-id>',
            name: '<redacted:org-name>',
            created_at: '2026-01-01T00:00:00.000Z',
          },
        ],
      },
      answer: 'You are in the <redacted:org-name> org (<redacted:composio-org-id>).',
    });
  });

  test('a project named after the org gives it away too; a longer word does not', () => {
    const options = withIdentities({ kind: 'org-name', value: ORG_NAME });
    expect(scrub(ORG_NAME + '_first_project and ' + ORG_NAME + 's', options)).toBe(
      '<redacted:org-name>_first_project and ' + ORG_NAME + 's'
    );
  });

  test('the check finds an org name the text itself shows', () => {
    const text = '{"current_org_name": "' + ORG_NAME + '"}';
    expect(findings(text, BARE).map(finding => finding.rule)).toEqual(['org-name']);
  });

  test('with no identities option, an org seen once is replaced in later texts too', () => {
    const options: ScanOptions = { credentials: [], home: null };
    scrubJson(orgList, options);
    expect(learnedIdentities().map(identity => identity.kind)).toEqual(['org-id', 'org-name']);
    expect(scrub('Signed in to ' + ORG_NAME + '.', options)).toBe(
      'Signed in to <redacted:org-name>.'
    );
  });

  test('an explicit identities option learns nothing for the process', () => {
    scrubJson(orgList, BARE);
    expect(learnedIdentities()).toEqual([]);
  });
});

describe('restoreIdentities', () => {
  test('puts the one learned value back in place of its placeholder', () => {
    scrubJson(orgList, { credentials: [], home: null });
    expect(restoreIdentities('consumer-0f0e-<redacted:composio-org-id>')).toBe(
      'consumer-0f0e-' + ORG_ID
    );
    expect(restoreIdentities('<redacted:org-name>')).toBe(ORG_NAME);
  });

  test('leaves a placeholder that stands for several learned values', () => {
    scrubJson(
      {
        organizations: [...orgList.organizations, { id: 'ok_SecondOrg4567', name: 'second_space' }],
      },
      { credentials: [], home: null }
    );
    expect(restoreIdentities('<redacted:org-name>')).toBe('<redacted:org-name>');
    expect(restoreIdentities('<redacted:composio-org-id>')).toBe('<redacted:composio-org-id>');
  });
});

describe('username', () => {
  const user = withIdentities({ kind: 'username', value: USERNAME });

  test('a listing owner column is replaced, a longer word that contains it is not', () => {
    const listing = 'drwxr-xr-x   5 ' + USERNAME + '  staff   160 Dec  4 15:28 .composio';
    expect(scrub(listing, user)).toBe(
      'drwxr-xr-x   5 <redacted:username>  staff   160 Dec  4 15:28 .composio'
    );
    expect(scrub(USERNAME + 's and ' + USERNAME + '_dev', user)).toBe(
      USERNAME + 's and ' + USERNAME + '_dev'
    );
  });

  test('an escaped line break in serialized JSON is a word boundary', () => {
    expect(scrub('"a\\n' + USERNAME + '\\n"', user)).toBe('"a\\n<redacted:username>\\n"');
  });

  test('inside a home path the path rule replaces the whole path first', () => {
    const options = { ...user, home: '/Users/' + USERNAME };
    expect(scrub('/Users/' + USERNAME + '/work', options)).toBe('<home>/work');
  });

  test('generic and short account names are never replaced', () => {
    for (const value of ['root', 'runner', 'user', 'bob']) {
      expect(scrub('owner ' + value, withIdentities({ kind: 'username', value }))).toBe(
        'owner ' + value
      );
    }
  });

  test('usernamesFromEnv reads the home owner and USER, and skips generic accounts', () => {
    expect(usernamesFromEnv({ HOME: '/Users/' + USERNAME, USER: USERNAME })).toEqual([
      { kind: 'username', value: USERNAME },
    ]);
    expect(usernamesFromEnv({ HOME: '/home/runner', USER: 'runner' })).toEqual([]);
    expect(usernamesFromEnv({ HOME: '/root', USER: 'root' })).toEqual([]);
    expect(usernamesFromEnv({ HOME: '/github/home' })).toEqual([]);
  });
});

test('an identity that is also a word of a placeholder does not eat the placeholder', () => {
  const options = withIdentities({ kind: 'org-name', value: 'redacted' });
  expect(scrub('<redacted:email> and redacted', options)).toBe(
    '<redacted:email> and <redacted:org-name>'
  );
});
