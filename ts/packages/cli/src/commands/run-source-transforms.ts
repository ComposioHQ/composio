/**
 * Source rewrites that `composio run` applies to a user script before running it
 * in the confined runtime: slug extraction for definition warming, and the
 * preparation that strips TypeScript, hoists imports, and turns a trailing
 * expression into a return value.
 *
 * JavaScript is parsed with acorn (the parser the runtime itself uses), and
 * TypeScript becomes JavaScript with sucrase, which drops types and keeps every
 * line where it was. Neither needs the TypeScript compiler.
 */
import {
  parse,
  type AnyNode,
  type Declaration,
  type ModuleDeclaration,
  type Node,
  type Pattern,
  type Program,
  type Statement,
} from 'acorn';
import { Result } from 'effect';
import { transform } from 'sucrase';
import {
  IMPORT_META_NAME,
  LINKED_MODULES_NAME,
  LOAD_MODULE_NAME,
} from 'src/services/run-script/program-names';

const PARSE_OPTIONS = {
  ecmaVersion: 'latest',
  sourceType: 'module',
  locations: true,
  allowAwaitOutsideFunction: true,
  allowReturnOutsideFunction: true,
  allowHashBang: true,
} as const;

const parseJavaScript = (source: string) => Result.try(() => parse(source, PARSE_OPTIONS));

/** The script as JavaScript, or a failure when sucrase cannot read it as TypeScript either. */
const compileTypeScript = (source: string, fileName: string) =>
  Result.try(() =>
    transform(source, {
      transforms: /\.[cm]?tsx$|\.jsx$/.test(fileName) ? ['typescript', 'jsx'] : ['typescript'],
      jsxRuntime: 'preserve',
      disableESTransforms: true,
      // An import the script never uses still runs, as under `verbatimModuleSyntax`, so an
      // import the runtime cannot provide fails the run instead of vanishing. `import type`
      // is still removed.
      keepUnusedImports: true,
      filePath: fileName,
      sourceMapOptions: { compiledFilename: 'composio-run.js' },
    })
  );

/** Every node below `node`, depth first. */
const descendants = (node: unknown): Array<AnyNode> => {
  if (node === null || typeof node !== 'object') return [];

  if (Array.isArray(node)) return node.flatMap(descendants);

  const children = Object.values(node).flatMap(descendants);

  // SAFETY: only acorn's output is walked, where every object with a string `type` is a node.
  return 'type' in node && typeof node.type === 'string'
    ? [node as AnyNode, ...children]
    : children;
};

export const extractInlineExecuteToolSlugs = (source: string): ReadonlyArray<string> => {
  if (!source.trim()) {
    return [];
  }

  const program = Result.getOrUndefined(
    parseJavaScript(source).pipe(
      Result.orElse(() =>
        compileTypeScript(source, 'composio-run-inline.tsx').pipe(
          Result.flatMap(({ code }) => parseJavaScript(code))
        )
      )
    )
  );
  const slugs = new Set<string>();

  descendants(program).forEach(node => {
    if (node.type !== 'CallExpression') return;

    if (node.callee.type !== 'Identifier' || node.callee.name !== 'execute') return;

    const [slug] = node.arguments;

    if (slug?.type === 'Literal' && typeof slug.value === 'string') {
      slugs.add(slug.value);
    } else if (slug?.type === 'TemplateLiteral' && slug.expressions.length === 0) {
      const [quasi] = slug.quasis;

      if (quasi?.value.cooked) slugs.add(quasi.value.cooked);
    }
  });
  return [...slugs];
};

/** A script prepared for the confined runtime (`runScript` in `src/services/run-script/engine.ts`). */
export type PreparedRunProgram = {
  /** The script's import declarations, joined on one line. */
  readonly imports: string;
  /** Virtual imports initialized from the prelude before the script body runs. */
  readonly virtualImports?: {
    readonly parameter: string;
    readonly bindings: ReadonlyArray<VirtualImportBinding>;
  };
  /** The script with imports blanked and a trailing expression returned. */
  readonly body: string;
  /** The local files the script imports, which `virtualImports` reads as `__composioLinked[i]`. */
  readonly localImports: ReadonlyArray<string>;
  /** The local files it names in `import("./file")`, loaded only when that call runs. */
  readonly dynamicImports: ReadonlyArray<string>;
  /** What an imported file exports, as an expression that follows its body. */
  readonly exports?: string;
  /** Maps `body` back to the script when it was compiled from TypeScript; lines are kept otherwise. */
  readonly sourceMap?: string;
  /** Where the preparation added or removed text on a line, to map columns back. */
  readonly columnShifts: ReadonlyArray<ColumnShift>;
};

/** Text the preparation added (`delta` > 0) or removed on one line, from `column` on. */
export type ColumnShift = {
  readonly line: number;
  readonly column: number;
  readonly delta: number;
};

/**
 * Modules a script may import whose values the runtime defines itself: each maps to the global
 * that stands for the module, so `import { z } from "zod"` keeps working.
 */
const VIRTUAL_MODULES = new Map([
  ['zod', 'z'],
  ['zod/v4', 'z'],
  ['process', 'process'],
  ['node:process', 'process'],
  ['url', '__composioUrl'],
  ['node:url', '__composioUrl'],
  ['bun', 'Bun'],
]);

/** Virtual modules that hold only part of the real one, so an import of anything else must fail. */
const PARTIAL_MODULES = new Set(['url', 'node:url', 'bun']);

const isLocalSpecifier = (specifier: string): boolean =>
  /^(\.{0,2}\/|\.{1,2}$|file:)/.test(specifier);

type Edit = { readonly start: number; readonly end: number; readonly text: string };

/** A syntax error in the script, reported by the runtime when it compiles the body. */
const unparsed = (javaScript: string): PreparedRunProgram => ({
  imports: '',
  body: javaScript,
  localImports: [],
  dynamicImports: [],
  columnShifts: [],
});

const JAVASCRIPT_FILE = /\.[cm]?js$/i;

/**
 * The script as JavaScript. A `.js`, `.mjs` or `.cjs` file is left as written. Anything else (a
 * `.ts` file, inline code) is TypeScript, as Bun read it, so `f<number>(1)` is a call and not two
 * comparisons: compiling drops types and type-only imports and keeps every line where it was.
 * When that changes nothing, the source map is left out and positions are the user's own.
 */
const toJavaScript = (
  source: string,
  fileName: string
): { readonly code: string; readonly sourceMap?: string } =>
  JAVASCRIPT_FILE.test(fileName)
    ? { code: source }
    : Result.match(compileTypeScript(source, fileName), {
        onSuccess: ({ code, sourceMap }) =>
          code === source || !sourceMap ? { code } : { code, sourceMap: JSON.stringify(sourceMap) },
        // Not TypeScript: the runtime reports the syntax error.
        onFailure: () => ({ code: source }),
      });

type ImportDeclaration = Extract<ModuleDeclaration, { type: 'ImportDeclaration' }>;
type ExportAllDeclaration = Extract<ModuleDeclaration, { type: 'ExportAllDeclaration' }>;
type ExportNamedDeclaration = Extract<ModuleDeclaration, { type: 'ExportNamedDeclaration' }>;
type ExportDefaultDeclaration = Extract<ModuleDeclaration, { type: 'ExportDefaultDeclaration' }>;

const importedName = (name: { type: string; name?: string; value?: unknown }) =>
  name.type === 'Identifier' ? String(name.name) : String(name.value);

type VirtualImportBinding = {
  readonly local: string;
  readonly initializer: string;
};

const virtualImportBindings = (
  declaration: ImportDeclaration,
  specifier: string,
  runtimeName: string
): ReadonlyArray<VirtualImportBinding> =>
  declaration.specifiers.map(binding => {
    const imported =
      binding.type === 'ImportSpecifier' ? importedName(binding.imported) : runtimeName;
    const member = PARTIAL_MODULES.has(specifier)
      ? importCheck(runtimeName, imported, specifier)
      : `${runtimeName}[${JSON.stringify(imported)}]`;

    return {
      local: binding.local.name,
      initializer: imported === 'default' || imported === runtimeName ? runtimeName : member,
    };
  });

/** Reads an export, or throws the error an import of a missing one gets. */
const importCheck = (module: string, name: string, specifier: string): string =>
  `__composioImport(${module}, ${JSON.stringify(name)}, ${JSON.stringify(specifier)})`;

/** The bindings of an import whose module object is the expression `module`. */
const moduleBindings = (
  declaration: ImportDeclaration,
  specifier: string,
  module: string
): ReadonlyArray<VirtualImportBinding> =>
  declaration.specifiers.map(binding => {
    if (binding.type === 'ImportNamespaceSpecifier') {
      return { local: binding.local.name, initializer: module };
    }

    const imported =
      binding.type === 'ImportSpecifier' ? importedName(binding.imported) : 'default';

    return { local: binding.local.name, initializer: importCheck(module, imported, specifier) };
  });

/** The names the code itself uses. TypeScript drops an import of a type, which none of them names. */
const namesUsed = (parsed: Program): ReadonlySet<string> =>
  new Set(
    parsed.body
      .filter(statement => statement.type !== 'ImportDeclaration')
      .flatMap(descendants)
      .flatMap(node => (node.type === 'Identifier' ? [node.name] : []))
  );

/** The names a declaration introduces, through any destructuring. */
const patternNames = (pattern: Pattern): ReadonlyArray<string> => {
  switch (pattern.type) {
    case 'Identifier':
      return [pattern.name];
    case 'ObjectPattern':
      return pattern.properties.flatMap(property =>
        patternNames(property.type === 'RestElement' ? property.argument : property.value)
      );
    case 'ArrayPattern':
      return pattern.elements.flatMap(element => (element ? patternNames(element) : []));
    case 'AssignmentPattern':
      return patternNames(pattern.left);
    case 'RestElement':
      return patternNames(pattern.argument);
    case 'MemberExpression':
      return [];
  }
};

const declaredNames = (declaration: Declaration): ReadonlyArray<string> =>
  declaration.type === 'VariableDeclaration'
    ? declaration.declarations.flatMap(({ id }) => patternNames(id))
    : [declaration.id.name];

const DEFAULT_EXPORT = '__composioDefault';

/** Use parsed names so an identifier written with Unicode escapes also counts as taken. */
const virtualImportParameter = (parsed: Program): string => {
  const names = new Set(
    descendants(parsed).flatMap(node => (node.type === 'Identifier' ? [node.name] : []))
  );

  let parameter = '__composioVirtualImports';

  while (names.has(parameter)) parameter += '_';

  return parameter;
};

const literalSpecifier = (node: AnyNode): string | undefined =>
  node.type === 'Literal' && typeof node.value === 'string' ? node.value : undefined;

const moduleSpecifier = (statement: Statement | ModuleDeclaration): string | undefined =>
  'source' in statement && statement.source && typeof statement.source.value === 'string'
    ? statement.source.value
    : undefined;

/**
 * Prepares a `composio run` script for the confined runtime, keeping its line numbers:
 *
 * - TypeScript becomes JavaScript (JavaScript is left alone).
 * - Imports are hoisted out of the body, which runs inside an async function: an import of
 *   `zod`, `process`, `url` or `bun` becomes a binding to the runtime's own value, and one of a
 *   local file a binding to that file's module, which the caller links
 *   (`src/commands/run/local-modules.ts`); any other is kept, for the runtime to resolve or reject.
 * - `export` modifiers are dropped, since the script is not a module anyone imports.
 * - A trailing expression becomes the function's return value, which the runtime prints.
 */
export const prepareRunProgram = (
  source: string,
  fileName = 'composio-run.ts'
): PreparedRunProgram => {
  const { code: javaScript, sourceMap } = toJavaScript(withoutHashbang(source), fileName);

  return Result.match(parseJavaScript(javaScript), {
    onSuccess: parsed =>
      rewrite({ parsed, javaScript, sourceMap, isTypeScript: !JAVASCRIPT_FILE.test(fileName) }),
    onFailure: () => unparsed(javaScript),
  });
};

const withoutHashbang = (source: string): string =>
  source.startsWith('#!') ? `//${source.slice(2)}` : source;

/**
 * Prepares a local file a script imports, the same way, except that its exports are kept
 * (`exports`) and a trailing expression is not a result. `index` is its place among the linked
 * files, which keeps the names of its hoisted imports apart from the others'. Fails with the syntax
 * error of a file that cannot be read as a module.
 */
export const prepareLocalModule = (source: string, fileName: string, index: number) => {
  if (/\.json$/i.test(fileName)) {
    return Result.try((): PreparedRunProgram => {
      JSON.parse(source);
      return {
        ...unparsed(`const ${DEFAULT_EXPORT} = JSON.parse(${JSON.stringify(source)});`),
        exports: exportsSource([['default', DEFAULT_EXPORT]], [`(${DEFAULT_EXPORT} ?? {})`]),
      };
    });
  }

  const { code: javaScript, sourceMap } = toJavaScript(withoutHashbang(source), fileName);

  return parseJavaScript(javaScript).pipe(
    Result.map(parsed =>
      rewrite({
        parsed,
        javaScript,
        sourceMap,
        isTypeScript: !JAVASCRIPT_FILE.test(fileName),
        moduleIndex: index,
      })
    )
  );
};

/** The module object of a file: a getter per export, so an importer reads the current value. */
const exportsSource = (
  named: ReadonlyArray<readonly [name: string, value: string]>,
  stars: ReadonlyArray<string>
): string => {
  const getters = named.map(
    ([name, value]) => `get ${JSON.stringify(name)}() { return ${value}; }`
  );

  return `__composioExports({ ${getters.join(', ')} }, [${stars.join(', ')}])`;
};

type RewriteParams = {
  readonly parsed: Program;
  readonly javaScript: string;
  readonly sourceMap: string | undefined;
  readonly isTypeScript: boolean;
  /** Set for a file the script imports; the script itself has none. */
  readonly moduleIndex?: number;
};

const rewrite = ({
  parsed,
  javaScript,
  sourceMap,
  isTypeScript,
  moduleIndex,
}: RewriteParams): PreparedRunProgram => {
  const edits: Array<Edit> = [];
  const imports: Array<string> = [];
  const bindings: Array<VirtualImportBinding> = [];
  const localImports: Array<string> = [];
  const dynamicImports: Array<string> = [];
  const exported: Array<readonly [name: string, value: string]> = [];
  const stars: Array<string> = [];
  const columnShifts: Array<ColumnShift> = [];
  const isModule = moduleIndex !== undefined;
  const used = isTypeScript ? namesUsed(parsed) : undefined;

  const shiftAt = (node: Node, delta: number) => {
    // The parser records locations (`locations: true`).
    if (!node.loc) return;

    const { line, column } = node.loc.start;

    columnShifts.push({ line, column, delta });
  };

  const remove = (node: Node, preserveColumns = false) => {
    const original = javaScript.slice(node.start, node.end);

    edits.push({
      start: node.start,
      end: node.end,
      text: original.replace(/[^\r\n\u2028\u2029]/g, preserveColumns ? ' ' : ''),
    });
  };

  /** Replaces `keyword ` at the start of `node`, so the rest of its line moves by a known amount. */
  const replaceKeyword = (node: Node, keyword: RegExp, text = '') => {
    const match = keyword.exec(javaScript.slice(node.start));

    if (!match) return;

    edits.push({ start: node.start, end: node.start + match[0].length, text });
    shiftAt(node, text.length - match[0].length);
  };

  /** The module object of a local file, where the script's imports are initialized. */
  const linkLocal = (specifier: string): string => {
    if (!localImports.includes(specifier)) localImports.push(specifier);

    return `${LINKED_MODULES_NAME}[${localImports.indexOf(specifier)}]`;
  };

  /** Hoists a runtime module under a name of its own: linked files share one top level. */
  const hoistNamespace = (specifier: string): string => {
    const name = `__composioImported${moduleIndex}_${imports.length}`;

    imports.push(`import * as ${name} from ${JSON.stringify(specifier)};`);
    return name;
  };

  const isUsed = ({ local }: VirtualImportBinding) => used === undefined || used.has(local);

  const rewriteImport = (statement: ImportDeclaration) => {
    const specifier = String(statement.source.value);
    const virtual = VIRTUAL_MODULES.get(specifier);

    if (isLocalSpecifier(specifier)) {
      bindings.push(...moduleBindings(statement, specifier, linkLocal(specifier)).filter(isUsed));
    } else if (virtual !== undefined) {
      const virtualBindings = virtualImportBindings(statement, specifier, virtual);

      bindings.push(
        ...(PARTIAL_MODULES.has(specifier) ? virtualBindings.filter(isUsed) : virtualBindings)
      );
    } else if (isModule) {
      bindings.push(
        ...moduleBindings(statement, specifier, hoistNamespace(specifier)).filter(isUsed)
      );
    } else {
      imports.push(javaScript.slice(statement.start, statement.end).replace(/\s*\n\s*/g, ' '));
      remove(statement);
      return;
    }

    remove(statement, true);
  };

  /** Loads the module of `export … from "m"`, so it runs or is rejected like any other import. */
  const reexportedModule = (specifier: string): string | undefined => {
    const virtual = VIRTUAL_MODULES.get(specifier);
    const module = isLocalSpecifier(specifier) ? linkLocal(specifier) : virtual;

    if (!isModule) {
      if (module === undefined) imports.push(`import ${JSON.stringify(specifier)};`);

      return undefined;
    }

    const local = `__composioReexported${bindings.length}`;

    bindings.push({ local, initializer: module ?? hoistNamespace(specifier) });
    return local;
  };

  const rewriteExportList = (statement: ExportAllDeclaration | ExportNamedDeclaration) => {
    const specifier = moduleSpecifier(statement);
    const from = specifier === undefined ? undefined : reexportedModule(specifier);

    remove(statement);

    if (statement.type === 'ExportNamedDeclaration') {
      statement.specifiers.forEach(entry => {
        const local = importedName(entry.local);

        exported.push([
          importedName(entry.exported),
          from === undefined ? local : `${from}[${JSON.stringify(local)}]`,
        ]);
      });
    } else if (from !== undefined) {
      if (statement.exported) exported.push([importedName(statement.exported), from]);
      else stars.push(from);
    }
  };

  const rewriteDefaultExport = (statement: ExportDefaultDeclaration) => {
    const { declaration } = statement;
    const isDeclaration =
      declaration.type === 'FunctionDeclaration' || declaration.type === 'ClassDeclaration';

    if (isDeclaration && declaration.id) {
      replaceKeyword(statement, DEFAULT_KEYWORD);
      exported.push(['default', declaration.id.name]);
    } else {
      replaceKeyword(statement, DEFAULT_KEYWORD, `const ${DEFAULT_EXPORT} = `);

      // A declaration takes no semicolon, but the constant it became does.
      if (isDeclaration) edits.push({ start: statement.end, end: statement.end, text: ';' });

      exported.push(['default', DEFAULT_EXPORT]);
    }
  };

  descendants(parsed).forEach(node => {
    if (node.type === 'MetaProperty' && node.meta.name === 'import') {
      edits.push({
        start: node.start,
        end: node.end,
        text: IMPORT_META_NAME.padEnd(node.end - node.start),
      });
    }

    if (node.type === 'ImportExpression') {
      const specifier = literalSpecifier(node.source);

      if (
        specifier !== undefined &&
        !isLocalSpecifier(specifier) &&
        !VIRTUAL_MODULES.has(specifier)
      ) {
        return;
      }

      if (specifier !== undefined && isLocalSpecifier(specifier)) dynamicImports.push(specifier);

      edits.push({
        start: node.start,
        end: node.start + 'import'.length,
        text: LOAD_MODULE_NAME,
      });
    }
  });

  parsed.body.forEach(statement => {
    switch (statement.type) {
      case 'ImportDeclaration':
        return rewriteImport(statement);
      case 'ExportAllDeclaration':
        return rewriteExportList(statement);
      case 'ExportDefaultDeclaration':
        return rewriteDefaultExport(statement);
      case 'ExportNamedDeclaration': {
        if (!statement.declaration) return rewriteExportList(statement);

        replaceKeyword(statement, /^export\s+/);
        declaredNames(statement.declaration).forEach(name => exported.push([name, name]));
      }
    }
  });

  const lastStatement = parsed.body.at(-1);

  if (!isModule && lastStatement?.type === 'ExpressionStatement') {
    const { expression } = lastStatement;

    // Around the expression, not over it: it may hold edits of its own.
    edits.push(
      { start: lastStatement.start, end: expression.start, text: 'return (' },
      { start: expression.end, end: lastStatement.end, text: ');' }
    );
    shiftAt(lastStatement, 'return ('.length);
  }

  const body = [...edits]
    .sort((left, right) => right.start - left.start)
    .reduce(
      (text, edit) => `${text.slice(0, edit.start)}${edit.text}${text.slice(edit.end)}`,
      javaScript
    );

  return {
    imports: imports.join(' '),
    virtualImports:
      bindings.length > 0 ? { parameter: virtualImportParameter(parsed), bindings } : undefined,
    body,
    localImports,
    dynamicImports,
    exports: isModule ? exportsSource(exported, stars) : undefined,
    columnShifts,
    sourceMap: sourceMap || undefined,
  };
};

const DEFAULT_KEYWORD = /^export\s+default\s+/;
