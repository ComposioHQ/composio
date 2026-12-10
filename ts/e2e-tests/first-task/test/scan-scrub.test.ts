import * as BunFileSystem from '@effect/platform-bun/BunFileSystem';
import * as BunPath from '@effect/platform-bun/BunPath';
import { describe, expect, test } from 'bun:test';
import { Effect, Layer } from 'effect';
import * as FileSystem from 'effect/FileSystem';
import * as Path from 'effect/Path';
import {
  assertClean,
  credentialsFromEnv,
  scanFindings,
  scrub,
  scrubJson,
  type ScanOptions,
} from '../src/scan/index';

const platform = Layer.mergeAll(BunFileSystem.layer, BunPath.layer);

/** No credential of the machine running the test takes part unless a test adds one. */
const BARE: ScanOptions = { credentials: [], home: null, identities: [] };

/** Built at runtime so that no key-shaped literal sits in the repository. */
const body = (length: number): string => 'aB3dE6gH9jK2mN5pQ8sT1vW4yZ7'.repeat(4).slice(0, length);
const SECRETS: ReadonlyArray<{ readonly rule: string; readonly value: string }> = [
  { rule: 'anthropic-key', value: 'sk-' + 'ant-api03-' + body(40) },
  { rule: 'openai-key', value: 'sk-' + 'proj-' + body(48) },
  { rule: 'openrouter-key', value: 'sk-' + 'or-v1-' + body(48) },
  { rule: 'google-key', value: 'AI' + 'za' + body(35) },
  { rule: 'composio-user-key', value: 'ua' + 'k_' + body(20) },
  { rule: 'composio-project-key', value: 'a' + 'k_' + body(20) },
  { rule: 'composio-org-key', value: 'oa' + 'k_' + body(20) },
  { rule: 'secret-key', value: 'sk-' + body(32) },
  { rule: 'github-token', value: 'gh' + 'p_' + body(36) },
  { rule: 'jwt', value: 'ey' + 'J' + body(12) + '.' + body(20) + '.' + body(20) },
];

const rulesOf = (text: string, options: ScanOptions = BARE): ReadonlyArray<string> =>
  scanFindings(text, options).map(finding => finding.rule);

const failure = (text: string, options: ScanOptions = BARE) =>
  Effect.runPromise(Effect.flip(assertClean(text, options)));

describe('key shapes', () => {
  for (const { rule, value } of SECRETS) {
    test(rule + ' is found, replaced, and never echoed', async () => {
      const text = 'export KEY=' + value + '\nnext line';

      expect(rulesOf(text)).toEqual([rule]);
      const scrubbed = scrub(text, BARE);

      expect(scrubbed).toBe('export KEY=<redacted:' + rule + '>\nnext line');
      expect(rulesOf(scrubbed)).toEqual([]);
      const error = await failure(text);

      expect(error.findings).toEqual([
        { rule, source: null, where: 'content', line: 1, column: 12 },
      ]);
      expect(error.message).toContain(rule + ' at 1:12');
      expect(error.message).not.toContain(value);
      expect(JSON.stringify(error)).not.toContain(value);
    });
  }

  test('a bearer token is replaced and the scheme kept', () => {
    const text = 'curl -H "Authorization: Bearer ' + body(40) + '" https://example.test';

    expect(scrub(text, BARE)).toBe(
      'curl -H "Authorization: Bearer <redacted:bearer-token>" https://example.test'
    );
    expect(rulesOf(text)).toEqual(['bearer-token']);
  });

  test('a credential in a query string is replaced', () => {
    const text = 'GET https://api.example.test/v1/items?page=2&api_key=' + body(24) + '&limit=5';

    expect(scrub(text, BARE)).toBe(
      'GET https://api.example.test/v1/items?page=2&api_key=<redacted:query-credential>&limit=5'
    );
  });

  test('the AIMock placeholder key and declared stand-ins are left alone', () => {
    const placeholder = 'x-api-key: sk-aimock-composio-e2e';

    expect(scrub(placeholder, BARE)).toBe(placeholder);
    expect(rulesOf(placeholder)).toEqual([]);
    const standIn = '"x-api-key": "replay-project-key"';

    expect(rulesOf(standIn)).toEqual(['sensitive-header']);
    expect(rulesOf(standIn, { ...BARE, allow: ['replay-project-key'] })).toEqual([]);
  });
});

describe('header values', () => {
  const value = 'opaque-' + body(12);

  test('JSON headers lose their value whatever it looks like', () => {
    const text = JSON.stringify({
      headers: {
        Authorization: value,
        'X-API-Key': value,
        cookie: 'sid=' + value,
        accept: 'application/json',
      },
    });

    expect(JSON.parse(scrub(text, BARE))).toEqual({
      headers: {
        Authorization: '<redacted:header>',
        'X-API-Key': '<redacted:header>',
        cookie: '<redacted:header>',
        accept: 'application/json',
      },
    });
    expect(rulesOf(text)).toEqual(['sensitive-header', 'sensitive-header', 'sensitive-header']);
  });

  test('every element of a set-cookie array is replaced', () => {
    const text = JSON.stringify(
      { 'set-cookie': ['a=' + value + '; Path=/', 'b=' + value] },
      null,
      2
    );

    expect(JSON.parse(scrub(text, BARE))).toEqual({
      'set-cookie': ['<redacted:header>', '<redacted:header>'],
    });
  });

  test('header lines in command output are replaced, also inside a JSON string', () => {
    const output =
      '> GET /api HTTP/1.1\n> x-api-key: ' +
      value +
      '\n< set-cookie: sid=' +
      value +
      '; HttpOnly\n< content-type: text/plain';

    expect(scrub(output, BARE)).toBe(
      '> GET /api HTTP/1.1\n> x-api-key: <redacted:header>\n< set-cookie: <redacted:header>\n< content-type: text/plain'
    );
    const embedded = JSON.stringify({ stdout: output, exit_code: 0 });
    const scrubbed = scrub(embedded, BARE);

    expect(scrubbed).not.toContain(value);
    expect(JSON.parse(scrubbed)).toEqual({
      stdout:
        '> GET /api HTTP/1.1\n> x-api-key: <redacted:header>\n< set-cookie: <redacted:header>\n< content-type: text/plain',
      exit_code: 0,
    });
  });

  test('a header pair inside JSON that is itself inside a JSON string is replaced', () => {
    const inner = JSON.stringify({ authorization: value, n: 1 });
    const scrubbed = scrub(JSON.stringify({ body: inner }), BARE);

    expect(JSON.parse(JSON.parse(scrubbed).body)).toEqual({
      authorization: '<redacted:header>',
      n: 1,
    });
  });

  test('scrubJson replaces the value under a credential header name', () => {
    const scrubbed = scrubJson(
      {
        request: { headers: { 'x-user-api-key': value, 'set-cookie': [value, value] }, url: '/x' },
      },
      BARE
    );

    expect(scrubbed).toEqual({
      request: {
        headers: {
          'x-user-api-key': '<redacted:header>',
          'set-cookie': ['<redacted:header>', '<redacted:header>'],
        },
        url: '/x',
      },
    });
  });
});

describe('personal data', () => {
  test('an email address is replaced; a package version and an SSH remote are not', () => {
    expect(scrub('Contact jane.doe+hn@example.org for access', BARE)).toBe(
      'Contact <redacted:email> for access'
    );
    const harmless =
      'npm i @composio/core@0.33.0 && git clone git@github.com:ComposioHQ/composio.git';

    expect(scrub(harmless, BARE)).toBe(harmless);
    expect(rulesOf(harmless)).toEqual([]);
  });

  test('home directories become a placeholder, on every platform spelling', () => {
    expect(scrub('/Users/someone/work/repo/file.ts and /home/runner/work', BARE)).toBe(
      '<home>/work/repo/file.ts and <home>/work'
    );
    expect(scrub('C:\\Users\\someone\\x', BARE)).toBe('<home>\\x');
    expect(scrub(JSON.stringify({ cwd: 'C:\\Users\\someone\\repo' }), BARE)).toBe(
      '{"cwd":"<home>\\\\repo"}'
    );
    expect(scrub('/private/var/folders/ab/cd123_xyz/T/run-1/out.json', BARE)).toBe(
      '<tmp>/run-1/out.json'
    );
    expect(rulesOf('/Users/someone/x')).toEqual(['home-path']);
  });

  test('the home directory of the current user is replaced by value', () => {
    const options: ScanOptions = { credentials: [], home: '/srv/accounts/someone' };

    expect(scrub('cd /srv/accounts/someone/project', options)).toBe('cd <home>/project');
    expect(scrub('cd /srv/accounts/someone/project', BARE)).toBe(
      'cd /srv/accounts/someone/project'
    );
  });
});

describe('credentials of the environment', () => {
  const secret = 'not-shaped-like-any-key-' + body(10);
  const options: ScanOptions = {
    credentials: [{ name: 'COMPOSIO_API_KEY', value: secret }],
    home: null,
  };

  test('a value is found wherever it appears, and the finding names the variable only', async () => {
    const text = 'request failed for key ' + secret + ' (retrying)';

    expect(scrub(text, options)).toBe(
      'request failed for key <redacted:env:COMPOSIO_API_KEY> (retrying)'
    );
    expect(rulesOf(text, BARE)).toEqual([]);
    const error = await failure(text, options);

    expect(error.findings.map(finding => finding.rule)).toEqual(['environment-credential']);
    expect(error.message).not.toContain(secret);
  });

  test('JSON-escaped and URL-encoded forms of a value are found too', () => {
    const awkward = 'p@ss "word"/+' + body(8);
    const withAwkward: ScanOptions = {
      credentials: [{ name: 'DB_PASSWORD', value: awkward }],
      home: null,
    };
    const text = JSON.stringify({ a: awkward }) + ' ?p=' + encodeURIComponent(awkward);
    const scrubbed = scrub(text, withAwkward);

    expect(scrubbed).toBe('{"a":"<redacted:env:DB_PASSWORD>"} ?p=<redacted:env:DB_PASSWORD>');
  });

  test('credentialsFromEnv picks configured names and names that end like a credential', () => {
    const picked = credentialsFromEnv({
      COMPOSIO_API_KEY: 'a-value',
      OPENROUTER_API_KEY: 'another',
      GITHUB_TOKEN: 'third',
      MY_SECRET: 'fourth',
      PATH: '/usr/bin',
      EMPTY_API_KEY: '',
      UNSET_TOKEN: undefined,
    });

    expect(picked.map(credential => credential.name)).toEqual([
      'COMPOSIO_API_KEY',
      'GITHUB_TOKEN',
      'MY_SECRET',
      'OPENROUTER_API_KEY',
    ]);
  });

  test('short values are not replaced: they would match by chance', () => {
    const short: ScanOptions = { credentials: [{ name: 'X_TOKEN', value: 'true' }], home: null };

    expect(scrub('enabled: true', short)).toBe('enabled: true');
  });
});

describe('scrub and assertClean together', () => {
  const dirty = [
    ...SECRETS.map(secret => secret.value),
    'Authorization: Bearer ' + body(30),
    '{"cookie":"sid=' + body(16) + '"}',
    'mail someone@example.com',
    '/Users/someone/.composio/user-config.json',
  ].join('\n');

  test('clean text passes and is returned unchanged', async () => {
    const clean = [
      'COMPOSIO_SEARCH_TOOLS returned 3 tools for "hacker news top stories".',
      '{"id":8863,"title":"My YC app: Dropbox","url":"http://www.getdropbox.com/u/2/screencast.html"}',
      'LEI 5493001KJTIIGC8Y1R12, sha256:0f3a9c, session trs_01HZX2K9, /usr/local/bin/composio',
    ].join('\n');

    expect(scrub(clean, BARE)).toBe(clean);
    await Effect.runPromise(assertClean(clean, BARE));
  });

  test('scrubbed text is clean, and scrubbing twice changes nothing', async () => {
    const once = scrub(dirty, BARE);

    expect(scrub(once, BARE)).toBe(once);
    await Effect.runPromise(assertClean(once, BARE));

    for (const secret of SECRETS) expect(once).not.toContain(secret.value);
  });

  test('every finding is located by line and column', () => {
    const located = scanFindings('ok\n  mail someone@example.com\n/home/someone', {
      ...BARE,
      source: 'out.txt',
    });

    expect(located).toEqual([
      { rule: 'email', source: 'out.txt', where: 'content', line: 2, column: 8 },
      { rule: 'home-path', source: 'out.txt', where: 'content', line: 3, column: 1 },
    ]);
  });

  test('a file tree is scanned: contents and file names', async () => {
    const program = Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const here = yield* path.fromFileUrl(new URL('.', import.meta.url));

      yield* fs.makeDirectory(path.join(here, '..', '.cache', 'test-tmp'), { recursive: true });
      const dir = yield* fs.makeTempDirectoryScoped({
        directory: path.join(here, '..', '.cache', 'test-tmp'),
        prefix: 'scan-',
      });

      yield* fs.makeDirectory(path.join(dir, 'llm'), { recursive: true });
      yield* fs.writeFileString(path.join(dir, 'trace.json'), '{"ok":true}\n');
      yield* assertClean({ tree: dir }, BARE);
      yield* fs.writeFileString(
        path.join(dir, 'llm', 'turns.json'),
        '{\n  "k": "' + SECRETS[0]?.value + '"\n}\n'
      );
      yield* fs.writeFileString(path.join(dir, 'someone@example.com.txt'), 'x');
      return yield* assertClean({ tree: dir }, BARE).pipe(
        Effect.catchTag('PlatformError', Effect.die),
        Effect.flip
      );
    });
    const error = await Effect.runPromise(
      program.pipe(Effect.scoped, Effect.orDie, Effect.provide(platform))
    );

    expect(error._tag).toBe('first-task/UncleanError');
    expect(error.findings).toEqual([
      { rule: 'anthropic-key', source: 'llm/turns.json', where: 'content', line: 2, column: 9 },
      // The address rule reads `.txt` as the end of the domain, so the placeholder covers it.
      { rule: 'email', source: '<redacted:email>', where: 'path', line: 1, column: 1 },
    ]);
    expect(error.message).not.toContain(SECRETS[0]?.value ?? 'unreachable');
    expect(error.message).not.toContain('someone@example.com');
  });

  test('a file named with a secret is reported under a scrubbed path, for its name and its content', async () => {
    const key = SECRETS[0]?.value ?? 'unreachable';
    const program = Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const here = yield* path.fromFileUrl(new URL('.', import.meta.url));

      yield* fs.makeDirectory(path.join(here, '..', '.cache', 'test-tmp'), { recursive: true });
      const dir = yield* fs.makeTempDirectoryScoped({
        directory: path.join(here, '..', '.cache', 'test-tmp'),
        prefix: 'scan-',
      });

      yield* fs.makeDirectory(path.join(dir, 'someone@example.com'), { recursive: true });
      yield* fs.writeFileString(
        path.join(dir, 'someone@example.com', key + '.json'),
        'mail other@example.org\n'
      );
      return yield* assertClean({ tree: dir }, BARE).pipe(
        Effect.catchTag('PlatformError', Effect.die),
        Effect.flip
      );
    });
    const error = await Effect.runPromise(
      program.pipe(Effect.scoped, Effect.orDie, Effect.provide(platform))
    );
    const shown = '<redacted:email>/<redacted:anthropic-key>.json';

    expect(error.findings).toEqual([
      { rule: 'email', source: '<redacted:email>', where: 'path', line: 1, column: 1 },
      { rule: 'email', source: shown, where: 'path', line: 1, column: 1 },
      { rule: 'anthropic-key', source: shown, where: 'path', line: 1, column: 21 },
      { rule: 'email', source: shown, where: 'content', line: 1, column: 6 },
    ]);

    for (const text of [error.message, JSON.stringify(error.findings)]) {
      expect(text).not.toContain(key);
      expect(text).not.toContain('example.com');
      expect(text).not.toContain('example.org');
    }
  });

  test('the label a caller gives a text is scrubbed before a finding carries it', async () => {
    const key = SECRETS[0]?.value ?? 'unreachable';
    const options = { ...BARE, source: 'someone@example.com/' + key + '.log' };
    const shown = '<redacted:email>/<redacted:anthropic-key>.log';

    expect(scanFindings('mail other@example.org', options).map(finding => finding.source)).toEqual([
      shown,
    ]);
    const error = await Effect.runPromise(
      Effect.flip(assertClean('mail other@example.org', options))
    );

    expect(error.message).toBe('1 unscrubbed value: email at ' + shown + ':1:6');
  });
});

describe('scrub reaches a fixed point', () => {
  const HOME = '/Users/realperson';
  const credentials = [
    { name: 'COMPOSIO_API_KEY', value: 'a' + 'k_' + body(22) },
    { name: 'ODD_TOKEN', value: 'p@ss word&with?odd=chars' },
  ];
  const options: ScanOptions = { credentials, home: HOME, allow: [] };

  test('a key glued to a home path is replaced, not left for a second scrub', () => {
    const key = 'sk-' + body(26);
    const glued = '%2FUsers%2Frealperson' + key + 'set-cookie\n';
    const once = scrub(glued, options);

    expect(once).not.toContain(key);
    expect(scrub(once, options)).toBe(once);
    expect(rulesOf(once, options)).toEqual([]);
    expect(scrub(HOME + '/' + 'AI' + 'za' + body(35), options)).toBe(
      '<home>/<redacted:google-key>'
    );
  });

  test('for any mix of secrets, paths and punctuation: nothing is left and nothing changes twice', () => {
    const tokens = [
      ...SECRETS.map(secret => secret.value),
      ...credentials.map(credential => credential.value),
      encodeURIComponent(credentials[1]?.value ?? ''),
      HOME,
      HOME + '/work',
      encodeURIComponent(HOME),
      '/home/runner/x',
      'C:\\Users\\bob\\x',
      '/var/folders/ab/cd_ef/T/x',
      'jane.doe@example.org',
      'git@github.com:o/r',
      'Bearer ',
      'Basic ',
      'Authorization: ',
      'x-api-key',
      'set-cookie',
      '?api_key=',
      '&access_token=',
      '<redacted:email>',
      '<home>',
      '<redacted:header>',
      'sk-aimock-first-task',
      ...[
        '\n',
        ' ',
        ':',
        ',',
        '{',
        '}',
        '[',
        ']',
        '/',
        '@',
        '.',
        '-',
        '_',
        'a',
        '1',
        '=',
        '<',
        '>',
      ],
    ];

    // A fixed seed: the same cases on every run, so a failure can be found again.
    let seed = 12345;

    const random = (): number => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };

    const pick = (): string => tokens[Math.floor(random() * tokens.length)] ?? '';

    const literals = [...credentials.map(credential => credential.value), HOME];
    const residual: Array<string> = [];
    const unstable: Array<string> = [];
    const leaked: Array<string> = [];

    for (let index = 0; index < 20_000; index += 1) {
      const input = Array.from({ length: 1 + Math.floor(random() * 6) }, pick).join('');
      const output = scrub(input, options);

      // Inputs are synthetic, so a failing one can be shown; only its position is kept short.
      if (scanFindings(output, options).length > 0) residual.push(JSON.stringify(input));

      if (scrub(output, options) !== output) unstable.push(JSON.stringify(input));

      if (literals.some(literal => output.includes(literal))) leaked.push(JSON.stringify(input));
    }

    expect(residual.slice(0, 3)).toEqual([]);
    expect(unstable.slice(0, 3)).toEqual([]);
    expect(leaked.slice(0, 3)).toEqual([]);
  });
});

describe('secret fields', () => {
  /** Built at runtime: a value of the UUID shape the backend gives a webhook secret. */
  const SECRET = ['fedcba98', '7654', '4321', '8fed', 'cba987654321'].join('-');

  test('the value of webhook_secret and similar fields is a finding and is replaced', () => {
    for (const key of [
      'webhook_secret',
      'client_secret',
      'signing-secret',
      'secret',
      'signingSecret',
    ]) {
      const text = '{"' + key + '": "' + SECRET + '"}';

      expect({ key, rules: rulesOf(text) }).toEqual({ key, rules: ['secret-field'] });
      expect(scrub(text, BARE)).toBe('{"' + key + '": "<redacted:secret>"}');
      expect(scrubJson({ [key]: SECRET }, BARE)).toEqual({ [key]: '<redacted:secret>' });
    }
  });

  test('inside JSON carried in a string too', () => {
    const value = { result: JSON.stringify({ project: { webhook_secret: SECRET } }) };

    expect(rulesOf(JSON.stringify(value))).toEqual(['secret-field']);
    const scrubbed = JSON.stringify(scrubJson(value, BARE));

    expect(scrubbed).not.toContain(SECRET);
    expect(rulesOf(scrubbed)).toEqual([]);
  });

  test('a flag, an empty value and a schema object are not secrets', () => {
    for (const text of [
      '{"secret": true}',
      '{"webhook_secret": ""}',
      '{"webhook_secret": null}',
      '{"client_secret": {"type": "string"}}',
      '{"secretary": "Ada"}',
    ]) {
      expect({ text, rules: rulesOf(text) }).toEqual({ text, rules: [] });
    }

    expect(scrubJson({ client_secret: { type: 'string' } }, BARE)).toEqual({
      client_secret: { type: 'string' },
    });
  });
});

describe('a header dump that holds written line breaks', () => {
  test('is clean once its JSON value is scrubbed and serialized', () => {
    // What `grep` over a bundled CLI prints: a JS string literal whose line breaks are the
    // two characters \ and n, holding a request as a trace-level log shows it.
    const key = 'ua' + 'k_' + body(20);
    const dump =
      "  '> GET /api/v3.1/org/list HTTP/1.1\\n> x-api-key: " +
      key +
      '\\n< set-cookie: session=' +
      body(24) +
      "\\n< date: Fri, 04 Dec 2026 18:40:00 GMT'";
    const text = JSON.stringify(scrubJson({ result: dump }, BARE), null, 2);

    expect(text).not.toContain(key);
    expect(text).toContain('> x-api-key: <redacted:header>\\\\n< set-cookie: <redacted:header>');
    expect(text).toContain('< date: Fri, 04 Dec 2026');
    expect(scanFindings(text, BARE)).toEqual([]);
  });

  test('a value glued to a written line break is still a finding up to the break', () => {
    const key = body(24);
    const text = JSON.stringify({ result: 'GET /\n> x-api-key: ' + key + '\\n> accept: */*' });

    expect(rulesOf(text)).toEqual(['sensitive-header']);
    expect(scrub(text, BARE)).toBe(
      JSON.stringify({ result: 'GET /\n> x-api-key: <redacted:header>\\n> accept: */*' })
    );
  });
});
