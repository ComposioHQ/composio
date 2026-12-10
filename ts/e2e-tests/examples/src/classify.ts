/**
 * The classification rules for published snippets, in one ordered table. The first rule
 * whose predicate holds decides; a block no rule claims is `unclassified`, which the lock
 * check treats as a failure. Everything is decided from the block's own bytes, its fence
 * language, its source group and (for example programs) its manifest entry.
 */
import type { Block, Classification, RequiredEnvironment, Verdict } from './model';

/** Toolkits whose tools run with no connected account. `composio` is the meta-tool namespace. */
export const NO_AUTH_TOOLKITS: ReadonlyArray<string> = [
  'hackernews',
  'gleif',
  'cloudflare_docs_mcp',
  'composio',
  'composio_search',
  'codeinterpreter',
];

type Family = 'typescript' | 'python' | 'shell' | 'data' | 'diagram' | 'text' | 'http' | 'other';

/** The family a fence language belongs to. */
interface FamilyByLanguage {
  readonly [language: string]: Family;
}

const FAMILIES: FamilyByLanguage = {
  typescript: 'typescript',
  javascript: 'typescript',
  tsx: 'typescript',
  jsx: 'typescript',
  python: 'python',
  bash: 'shell',
  powershell: 'shell',
  json: 'data',
  yaml: 'data',
  toml: 'data',
  ini: 'data',
  env: 'data',
  csv: 'data',
  xml: 'data',
  sql: 'data',
  graphql: 'data',
  diff: 'data',
  mermaid: 'diagram',
  text: 'text',
  '': 'text',
  http: 'http',
};

export interface ShellCommand {
  /** 1-based line within the block where the command starts. */
  readonly line: number;
  readonly words: ReadonlyArray<string>;
}

const OPERATORS = new Set([';', '|', '||', '&', '&&']);

/**
 * The simple commands of a shell block. Quotes may span lines, a backslash joins the next
 * line, pipelines and lists are split at their operators, and a leading prompt (`$ `) and
 * `NAME=value` prefixes are dropped.
 */
export const shellCommands = (code: string): ReadonlyArray<ShellCommand> => {
  const commands: Array<ShellCommand> = [];

  let words: Array<string> = [];
  let current = '';
  let started = false;
  let quote: string | null = null;
  let line = 1;
  let commandLine = 1;

  const pushWord = () => {
    if (started) {
      if (words.length === 0) commandLine = line;

      words.push(current);
    }

    current = '';
    started = false;
  };

  const pushCommand = () => {
    pushWord();

    if (words[0] === '$') words.shift();

    while (words.length > 0 && /^[A-Za-z_][A-Za-z0-9_]*=/.test(words[0] ?? '')) words.shift();

    if (words.length > 0) commands.push({ line: commandLine, words });

    words = [];
  };

  for (let index = 0; index < code.length; index++) {
    const char = code[index] ?? '';

    if (quote !== null) {
      if (char === quote) quote = null;
      else if (char === '\\' && quote === '"' && index + 1 < code.length)
        current += code[++index] ?? '';
      else current += char;

      if (char === '\n') line++;

      continue;
    }

    if (char === '"' || char === "'") {
      if (!started && words.length === 0) commandLine = line;

      quote = char;
      started = true;
    } else if (char === '\\' && code[index + 1] === '\n') {
      index++;
      line++;
      pushWord();
    } else if (char === '\\' && index + 1 < code.length) {
      current += code[++index] ?? '';
      started = true;
    } else if (char === '#' && !started) {
      while (index + 1 < code.length && code[index + 1] !== '\n') index++;
    } else if (char === '\n') {
      pushCommand();
      line++;
    } else if (/\s/.test(char)) {
      pushWord();
    } else if (char === ';' || char === '|' || char === '&') {
      if (code[index + 1] === char && char !== ';') index++;

      pushCommand();
    } else {
      if (!started && words.length === 0) commandLine = line;

      current += char;
      started = true;
    }
  }

  pushCommand();
  return commands;
};

const lower = (values: Iterable<string>): Array<string> =>
  [...new Set([...values].map(value => value.toLowerCase()))].sort();

const CREDENTIAL_SUFFIX =
  /(_KEY|_TOKEN|_SECRET|_PASSWORD|_CREDENTIALS|_AUTH_CONFIG_ID|_CONNECTED_ACCOUNT_ID)$/;

/** Model SDK imports and the credential each reads when the code passes none. */
const IMPLIED_KEYS: ReadonlyArray<readonly [RegExp, string]> = [
  [
    /from ['"](openai|@openai\/agents|@ai-sdk\/openai|@langchain\/openai)['"]|^\s*(from|import) (openai|agents|langchain_openai|crewai|autogen|llama_index)\b/m,
    'OPENAI_API_KEY',
  ],
  [
    /from ['"](@anthropic-ai\/[\w-]+|@ai-sdk\/anthropic|@langchain\/anthropic)['"]|^\s*(from|import) (anthropic|claude_agent_sdk|langchain_anthropic)\b/m,
    'ANTHROPIC_API_KEY',
  ],
  [
    /from ['"](@google\/genai|@google\/adk|@ai-sdk\/google)['"]|^\s*(from|import) google\.(genai|adk)\b/m,
    'GEMINI_API_KEY',
  ],
  [
    /from ['"]@composio\/typesafe['"]|^\s*(from|import) (composio_typesafe|typesafe)\b/m,
    'TYPESAFE_API_KEY',
  ],
];

/**
 * What the rules need to know about the suite running them. It comes from the suite config
 * (see suite.ts); the rules themselves hold no environment names.
 */
export interface ClassifyContext {
  /** The variable the SDKs read the project key from. */
  readonly projectKeyEnv: string;
  /** Credentials the suite can hand a runnable example: the project key and the model keys. */
  readonly suppliedEnv: ReadonlyArray<string>;
  /**
   * Every toolkit slug that exists, when known. A custom tool such as `GET_WEATHER` is shaped
   * like a tool slug; with this set, only a prefix that is a real toolkit counts as one.
   */
  readonly knownToolkits?: ReadonlySet<string>;
}

const SLUG = /\b([A-Z][A-Z0-9]{2,})_[A-Z][A-Z0-9_]{2,}\b/g;
const NOT_A_TOOLKIT = new Set([
  'COMPOSIO',
  'OPENAI',
  'ANTHROPIC',
  'GEMINI',
  'GOOGLE_API',
  'NODE',
  'HTTP',
  'HTTPS',
  'JSON',
  'API',
  'AWS',
  'TYPESAFE',
  'OPENROUTER',
  'CLAUDE',
  'NEXT',
  'VERCEL',
  'DATABASE',
  'APP',
  'BASE',
  'USER',
  'AUTH',
  'ACCESS',
  'CLIENT',
  'WEBHOOK',
  'PUSHER',
  'MCP',
  'TOOL',
  'SESSION',
  'MAX',
  'MIN',
  'DEFAULT',
  'INTERNAL',
  'COMPOSIO_API',
  'E2B',
  'SERPAPI',
  'TAVILY',
  'EXA',
  'FIRECRAWL',
]);

/** Required environment, read off the code. The manifest entry, when present, adds to it. */
export const inferEnvironment = (
  block: Pick<Block, 'code' | 'manifest'>,
  context: ClassifyContext
): RequiredEnvironment => {
  const code = block.code;
  const env = new Set<string>();

  for (const match of code.matchAll(/process\.env(?:\.|\[['"])([A-Z][A-Z0-9_]*)/g))
    env.add(match[1] ?? '');

  for (const match of code.matchAll(
    /os\.(?:environ(?:\.get)?|getenv)\s*[[(]\s*['"]([A-Z][A-Z0-9_]*)/g
  )) {
    env.add(match[1] ?? '');
  }

  for (const match of code.matchAll(/\$\{?([A-Z][A-Z0-9_]*_(?:KEY|TOKEN|SECRET))\b/g))
    env.add(match[1] ?? '');

  for (const [pattern, name] of IMPLIED_KEYS) if (pattern.test(code)) env.add(name);

  if (/new Composio\s*\(|\bComposio\s*\(|\bAsyncComposio\s*\(|x-api-key/.test(code)) {
    env.add(context.projectKeyEnv);
  }

  for (const name of block.manifest?.env ?? []) env.add(name);

  for (const name of block.manifest?.ids ?? []) env.add(name);

  const toolkits = new Set<string>();

  for (const match of code.matchAll(SLUG)) {
    const prefix = match[1] ?? '';

    if (NOT_A_TOOLKIT.has(prefix) || CREDENTIAL_SUFFIX.test(match[0]) || env.has(match[0]))
      continue;

    if (/_(URL|ID|ENV|DIR|PATH|MODEL|VERSION|PORT|HOST|ORIGIN|MODE)$/.test(match[0])) continue;

    toolkits.add(prefix);
  }

  for (const match of code.matchAll(
    /\btoolkits?(?:_slug|Slug|_slugs|Slugs)?['"]?\s*[:=]\s*(\[[^\]]*\]|['"][\w-]+['"])/g
  )) {
    for (const name of (match[1] ?? '').matchAll(/['"]([A-Za-z][\w-]*)['"]/g))
      toolkits.add(name[1] ?? '');
  }

  for (const match of code.matchAll(/\b(?:authorize|link)\(\s*['"]([a-z][\w-]*)['"]/g))
    toolkits.add(match[1] ?? '');

  for (const name of block.manifest?.toolkits ?? []) toolkits.add(name);

  const supplied = new Set(context.suppliedEnv);
  const known = context.knownToolkits;
  const allToolkits = lower(toolkits).filter(
    name => known === undefined || known.has(name) || NO_AUTH_TOOLKITS.includes(name)
  );

  return {
    env: [...env].filter(name => name !== '').sort(),
    toolkits: allToolkits,
    connectedAccounts: allToolkits.filter(name => !NO_AUTH_TOOLKITS.includes(name)),
    thirdPartyKeys: [...env]
      .filter(name => CREDENTIAL_SUFFIX.test(name) && !supplied.has(name))
      .sort(),
  };
};

/** Everything the rules look at, computed once per block. */
export interface Facts {
  readonly block: Block;
  readonly family: Family;
  readonly environment: RequiredEnvironment;
  /** The block stands alone: it has its own imports (code) or is a whole program file. */
  readonly complete: boolean;
  readonly commands: ReadonlyArray<ShellCommand>;
  /** Every content line is a `NAME=value` assignment: the body of an env file. */
  readonly envFile: boolean;
  readonly callsComposioApi: boolean;
  readonly usesComposioClient: boolean;
  readonly authFlow: boolean;
  /** The request the code sends a model asks for the reader's own account data, quoted. */
  readonly accountTask: string | null;
  readonly productionUrl: boolean;
  /** A credential written into the code as a literal: the reader must edit it before running. */
  readonly placeholderCredential: string | null;
  /** A local module the block imports (`./x`, `../x`) that only the surrounding page defines. */
  readonly relativeImport: string | null;
}

/**
 * Requests that only a connected account can fulfil: the reader's own mail, calendar or
 * repositories, or a write to a named app. Matched inside string literals of code that
 * hands tools to a model, so the session's meta tools would answer with a connect link.
 */
const ACCOUNT_TASKS: ReadonlyArray<RegExp> = [
  /\b(?:my|our)\s+(?:\w+\s+){0,2}(?:e-?mails?|inbox|calendar|repos?|repositories|issues|pull requests|unread)\b/i,
  /\bsend (?:an? )?(?:e-?mail|slack message)\b/i,
  /\bstar\b[^'"\n]{0,40}\brepo/i,
];

const accountTaskIn = (code: string): string | null => {
  for (const literal of code.matchAll(/(["'`])((?:(?!\1)[^\\\n]|\\.){12,300})\1/g)) {
    const text = literal[2] ?? '';

    if (ACCOUNT_TASKS.some(pattern => pattern.test(text))) return text;
  }

  return null;
};

const INSTALLERS = /^(npm|pnpm|yarn|bun|bunx|npx|pip|pip3|uv|uvx|brew|pipx|poetry)$/;
const INSTALL_VERBS = /^(install|i|add|sync|ci|create|init|dlx|skills|tool)$/;

const isInstall = (command: ShellCommand): boolean => {
  const [head = '', ...rest] = command.words;

  if (INSTALLERS.test(head)) {
    return (
      rest.some(word => INSTALL_VERBS.test(word)) || (head === 'npx' && rest.includes('skills'))
    );
  }

  if (head === 'irm' || head === 'iwr') return true;

  if ((head === 'claude' || head === 'codex') && rest[0] === 'plugin') return true;

  // `python -m pip install …`
  const pip = rest.findIndex(word => word === 'pip' || word === 'pip3');

  return pip >= 0 && rest[pip + 1] === 'install';
};

export const isComposioCommand = (command: ShellCommand): boolean =>
  command.words[0] === 'composio';

export const factsOf = (block: Block, context: ClassifyContext): Facts => {
  const family = FAMILIES[block.language] ?? 'other';
  const code = block.code;
  const contentLines = code
    .split('\n')
    .map(line => line.trim())
    .filter(line => line !== '' && !line.startsWith('#'));
  const shellLike = family === 'shell' || family === 'text';

  return {
    block,
    family,
    environment: inferEnvironment(block, context),
    complete:
      block.kind === 'program' ||
      block.kind === 'framework-source' ||
      (family === 'typescript' && /^\s*import\s|\brequire\(/m.test(code)) ||
      (family === 'python' && /^(import|from)\s+[\w.]+/m.test(code)),
    commands: shellLike ? shellCommands(code) : [],
    envFile:
      contentLines.length > 0 &&
      contentLines.every(line => /^[A-Z][A-Z0-9_]*=\S*$/.test(line) && !line.includes('$(')),
    callsComposioApi:
      /\bcurl\b/.test(code) &&
      /\/api\/v\d|x-api-key|x-org-api-key|x-user-api-key|composio\.dev\/(?!install)/i.test(code),
    usesComposioClient: /\bComposio\s*\(|\bAsyncComposio\s*\(|\bcomposio\.|\bsession\./.test(code),
    authFlow:
      /connected_accounts|connectedAccounts|auth_configs|authConfigs|\.authorize\(|\.link\(|wait_for_connection|waitForConnection|redirect_url|redirectUrl|callback_url|callbackUrl|connected_account_id|connectedAccountId|auth_config_id|authConfigId|\btriggers\.|\.initiate\(/.test(
        code
      ),
    accountTask: accountTaskIn(code),
    productionUrl: /https:\/\/backend\.composio\.dev/.test(code),
    placeholderCredential:
      /\b(?:apiKey|api_key|token|secret)['"]?\s*[:=]\s*(['"][^'"\n]*['"])/i.exec(code)?.[1] ?? null,
    relativeImport:
      /(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/.exec(code)?.[1] ??
      /^from\s+(\.\w*)\s+import/m.exec(code)?.[1] ??
      null,
  };
};

export interface Rule {
  readonly id: string;
  readonly classification: Classification;
  /** What the rule claims, for the coverage report. */
  readonly description: string;
  readonly when: (facts: Facts) => boolean;
  readonly reason?: (facts: Facts) => string;
}

const isCode = (facts: Facts): boolean =>
  facts.family === 'typescript' || facts.family === 'python';

const fragmentContext = (facts: Facts): string =>
  facts.block.group.startsWith('docs-')
    ? 'needs the earlier blocks of the same page and tab, plus the docs snippet prelude ' +
      '(a `composio` client binding; docs/scripts/python-snippets/prelude.py for Python)'
    : `needs the earlier blocks under "${facts.block.heading ?? 'the same file'}" in ${facts.block.path}`;

/** The table. Order is precedence. */
export const RULES: ReadonlyArray<Rule> = [
  {
    id: 'changelog',
    classification: 'historical',
    description: 'Release notes: immutable history, inventoried and never rewritten or run.',
    when: facts => facts.block.group === 'docs-changelog',
  },
  {
    id: 'previous-version-tab',
    classification: 'historical',
    description: 'The "(previous)" tab of a migration pair: the retired API, shown for comparison.',
    when: facts => /\((previous|legacy)\)/i.test(facts.block.tab ?? ''),
  },
  {
    id: 'diagram',
    classification: 'diagram',
    description: 'Mermaid source.',
    when: facts => facts.family === 'diagram',
  },
  {
    id: 'installer-usage',
    classification: 'shell-install',
    description: 'The usage text install.sh prints for --help.',
    when: facts => facts.block.kind === 'usage-text',
  },
  {
    id: 'env-file',
    classification: 'config-data',
    description: 'NAME=value lines: the body of a .env file.',
    when: facts => !isCode(facts) && facts.envFile,
  },
  {
    id: 'data',
    classification: 'config-data',
    description: 'JSON, YAML, TOML, SQL and other data or configuration.',
    when: facts => facts.family === 'data',
  },
  {
    id: 'http-request',
    classification: 'api-curl',
    description: 'A raw HTTP request line against the API.',
    when: facts =>
      facts.family === 'http' && /^(GET|POST|PUT|PATCH|DELETE)\s+\//m.test(facts.block.code),
  },
  {
    id: 'http-response',
    classification: 'output-block',
    description: 'A raw HTTP response.',
    when: facts => facts.family === 'http',
  },
  {
    id: 'curl-api',
    classification: 'api-curl',
    description: 'curl against the Composio REST API.',
    when: facts => facts.family === 'shell' && facts.callsComposioApi,
  },
  {
    id: 'composio-cli',
    classification: 'shell-cli',
    description: 'At least one `composio` command line.',
    when: facts =>
      (facts.family === 'shell' && facts.commands.some(isComposioCommand)) ||
      (facts.family === 'text' &&
        facts.commands.length > 0 &&
        facts.block.code
          .split('\n')
          .filter(line => line.trim() !== '')
          .every(line => /^\s*(\$\s+)?composio\s+[a-z-]/.test(line))),
  },
  {
    id: 'shell-install',
    classification: 'shell-install',
    description: 'Package, plugin or CLI installation.',
    when: facts =>
      facts.family === 'shell' &&
      (facts.commands.some(isInstall) || /\bcurl\b[^\n]*\|\s*(ba|z)?sh\b/.test(facts.block.code)),
  },
  {
    id: 'shell-other',
    classification: 'shell-other',
    description: 'Other shell: exports, git, running an example program.',
    when: facts => facts.family === 'shell',
  },
  {
    id: 'text',
    classification: 'output-block',
    description:
      'Unlabelled or text fences: program output, transcripts, prompts to paste, literal values.',
    when: facts => facts.family === 'text',
  },
  {
    id: 'signature',
    classification: 'fragment',
    description: 'SDK reference display signature.',
    when: facts => isCode(facts) && /\bsignature\b/.test(facts.block.info),
    reason: () => 'a display signature from the generated SDK reference, not a statement sequence',
  },
  {
    id: 'framework-source',
    classification: 'fragment',
    description: 'One file or build stage of a multi-file application the docs render from source.',
    when: facts => facts.block.kind === 'framework-source',
    reason: facts =>
      `one file of the application at ${facts.block.path.split('#')[0]}; it runs only with the ` +
      "application's other files and the accounts that application connects",
  },
  {
    id: 'twoslash-cut',
    classification: 'fragment',
    description: 'A docs block whose visible part starts after a hidden twoslash prelude.',
    when: facts => isCode(facts) && /^\s*\/\/ ---cut---\s*$/m.test(facts.block.code),
    reason: () =>
      'the published part starts after `// ---cut---`; the lines above it are a hidden prelude ' +
      'that declares what the visible lines use',
  },
  {
    id: 'relative-import',
    classification: 'fragment',
    description: 'Imports a local module that only the surrounding page or package defines.',
    when: facts => isCode(facts) && facts.block.kind === 'fence' && facts.relativeImport !== null,
    reason: facts =>
      `imports ${facts.relativeImport}, a file the surrounding text has the reader create`,
  },
  {
    id: 'imported-module',
    classification: 'fragment',
    description: 'An example source file that is not an entrypoint.',
    when: facts => facts.block.kind === 'program' && facts.block.importedBy !== null,
    reason: facts => `a module imported by ${facts.block.importedBy}; run through that entrypoint`,
  },
  {
    id: 'code-fragment',
    classification: 'fragment',
    description: 'Code with no imports of its own.',
    when: facts => isCode(facts) && !facts.complete,
    reason: fragmentContext,
  },
  {
    id: 'auth-flow',
    classification: 'static-only',
    description: 'Starts or depends on an OAuth / connected-account flow.',
    when: facts => isCode(facts) && facts.authFlow,
    reason: () =>
      'oauth: creates or waits for a connected account, which needs a human in a browser',
  },
  {
    id: 'connected-account',
    classification: 'static-only',
    description: 'Names tools of a toolkit that needs a connected account.',
    when: facts => isCode(facts) && facts.environment.connectedAccounts.length > 0,
    reason: facts => `connected-account: ${facts.environment.connectedAccounts.join(', ')}`,
  },
  {
    id: 'account-task',
    classification: 'static-only',
    description:
      "Asks a model for the reader's own account data (mail, calendar, repositories) or a write to a named app.",
    when: facts => isCode(facts) && facts.usesComposioClient && facts.accountTask !== null,
    reason: facts =>
      `connected-account: the request "${facts.accountTask}" is fulfilled only by a connected account; ` +
      'with none, the session answers with a link to connect one',
  },
  {
    id: 'placeholder-credential',
    classification: 'static-only',
    description: 'A credential literal in the code that the reader must replace before running.',
    when: facts => isCode(facts) && facts.placeholderCredential !== null,
    reason: facts => `placeholder-credential: the code hard-codes ${facts.placeholderCredential}`,
  },
  {
    id: 'shared-credential',
    classification: 'static-only',
    description: 'Reads provisioned Composio state other than the project key.',
    when: facts =>
      isCode(facts) && facts.environment.thirdPartyKeys.some(name => name.startsWith('COMPOSIO_')),
    reason: facts =>
      `shared-credential: ${facts.environment.thirdPartyKeys.filter(name => name.startsWith('COMPOSIO_')).join(', ')}`,
  },
  {
    id: 'third-party-key',
    classification: 'static-only',
    description: 'Needs a credential for a service this suite holds no key for.',
    when: facts => isCode(facts) && facts.environment.thirdPartyKeys.length > 0,
    reason: facts => `third-party-key: ${facts.environment.thirdPartyKeys.join(', ')}`,
  },
  {
    id: 'production-url',
    classification: 'static-only',
    description: 'Hard-codes the production backend, so the staging base URL cannot apply.',
    when: facts => isCode(facts) && facts.productionUrl,
    reason: () => 'production-url: the code names https://backend.composio.dev literally',
  },
  {
    id: 'offline',
    classification: 'runnable-offline-fixture',
    description: 'A complete program that never constructs a Composio client.',
    when: facts =>
      isCode(facts) &&
      (facts.block.manifest?.backend === false ||
        (!facts.usesComposioClient &&
          facts.environment.env.length === 0 &&
          !/\bfetch\(|\brequests\.|\bhttpx\.|\bMCP|mcp/.test(facts.block.code))),
  },
  {
    id: 'no-auth',
    classification: 'runnable-no-auth',
    description:
      'A complete program that needs only the project key and, at most, a configured model key.',
    when: isCode,
  },
];

export const classify = (block: Block, context: ClassifyContext): Verdict => {
  const facts = factsOf(block, context);
  const rule = RULES.find(candidate => candidate.when(facts));

  return rule === undefined
    ? { classification: 'unclassified', rule: 'none', reason: null, environment: facts.environment }
    : {
        classification: rule.classification,
        rule: rule.id,
        reason: rule.reason?.(facts) ?? null,
        environment: facts.environment,
      };
};
