/**
 * Which published packages a snippet needs, read off its import lines. A reader following the
 * example installs exactly these, so the type-check and the offline run install them too.
 * Pure: the caller supplies the standard-library module names of the interpreter it uses.
 */

const NODE_BUILTINS = new Set([
  'assert',
  'buffer',
  'child_process',
  'crypto',
  'events',
  'fs',
  'http',
  'https',
  'net',
  'os',
  'path',
  'process',
  'readline',
  'stream',
  'timers',
  'url',
  'util',
  'worker_threads',
  'zlib',
]);

/** npm package names a TypeScript or JavaScript snippet imports, sorted. */
export const typescriptPackages = (code: string): ReadonlyArray<string> => {
  const names = new Set<string>();
  const specifiers = [
    ...code.matchAll(/\bfrom\s*['"]([^'"\n]+)['"]/g),
    ...code.matchAll(/\bimport\s*\(?\s*['"]([^'"\n]+)['"]/g),
    ...code.matchAll(/\brequire\(\s*['"]([^'"\n]+)['"]\s*\)/g),
  ];

  for (const match of specifiers) {
    const specifier = match[1] ?? '';

    // Relative paths, and scheme-qualified modules such as node:fs or cloudflare:workers.
    if (specifier.startsWith('.') || specifier.startsWith('/') || specifier.includes(':')) continue;

    const parts = specifier.split('/');
    const name = specifier.startsWith('@') ? parts.slice(0, 2).join('/') : (parts[0] ?? '');

    if (name !== '' && !NODE_BUILTINS.has(name) && /^(@[\w.-]+\/)?[\w.-]+$/.test(name)) {
      names.add(name);
    }
  }

  return [...names].sort();
};

/** The PyPI distribution that provides a Python import name. */
interface DistributionByModule {
  readonly [module: string]: string;
}

/**
 * PyPI distributions whose import name differs from the distribution name. Anything else
 * installs under its top-level module name with underscores as hyphens.
 */
const PYTHON_DISTRIBUTIONS: DistributionByModule = {
  agents: 'openai-agents',
  dotenv: 'python-dotenv',
  yaml: 'pyyaml',
  vertexai: 'google-cloud-aiplatform',
  llama_index: 'llama-index',
  autogen: 'pyautogen',
  'google.genai': 'google-genai',
  'google.adk': 'google-adk',
  'google.generativeai': 'google-generativeai',
  'google.cloud': 'google-cloud-aiplatform',
  'google.oauth2': 'google-auth',
  'google.auth': 'google-auth',
};

/** Top-level modules a Python snippet imports; `google` keeps its second component. */
export const pythonModules = (code: string): ReadonlyArray<string> => {
  const modules = new Set<string>();

  const add = (dotted: string, imported: ReadonlyArray<string> = []) => {
    const [top = '', second] = dotted.split('.');

    if (top === '') return;

    if (top !== 'google') modules.add(top);
    else if (second !== undefined) modules.add(`google.${second}`);
    else for (const name of imported) modules.add(`google.${name}`);
  };

  for (const match of code.matchAll(
    /^[ \t]*from[ \t]+([A-Za-z_][\w.]*)[ \t]+import[ \t]+([^\n#]*)/gm
  )) {
    const names = (match[2] ?? '')
      .replace(/[()]/g, '')
      .split(',')
      .map(name => name.trim().split(/\s+/)[0] ?? '')
      .filter(name => name !== '');

    add(match[1] ?? '', names);
  }

  for (const match of code.matchAll(/^[ \t]*import[ \t]+([^\n#]+)/gm)) {
    for (const item of (match[1] ?? '').split(',')) add(item.trim().split(/\s+/)[0] ?? '');
  }

  return [...modules].sort();
};

/**
 * PyPI distributions a Python snippet needs besides the SDK. `stdlib` holds the interpreter's
 * own module names; `sdkModule` is the SDK's import name, which the workspace pins itself.
 */
export const pythonPackages = (
  code: string,
  stdlib: ReadonlySet<string>,
  sdkModule: string
): ReadonlyArray<string> =>
  [
    ...new Set(
      pythonModules(code)
        .filter(module => module !== sdkModule && !stdlib.has(module) && module !== '__future__')
        .map(module => PYTHON_DISTRIBUTIONS[module] ?? module.replaceAll('_', '-'))
    ),
  ].sort();

/** Enough of the standard library to classify imports when no interpreter can be asked. */
export const PYTHON_STDLIB_FALLBACK: ReadonlySet<string> = new Set(
  (
    'abc argparse asyncio base64 collections contextlib copy csv dataclasses datetime decimal ' +
    'enum functools hashlib hmac http io itertools json logging math os pathlib random re ' +
    'secrets shutil signal socket sqlite3 string subprocess sys tempfile textwrap threading ' +
    'time traceback types typing unittest urllib uuid warnings webbrowser zoneinfo'
  ).split(' ')
);

/** Dependencies a snippet needs alongside the separately pinned SDK. */
export const additionalPackages = (
  code: string,
  runtime: 'typescript' | 'python',
  stdlib: ReadonlySet<string>,
  sdkPackage: string | undefined
): ReadonlyArray<string> =>
  runtime === 'python'
    ? pythonPackages(code, stdlib, sdkPackage ?? '')
    : typescriptPackages(code).filter(name => name !== sdkPackage);
