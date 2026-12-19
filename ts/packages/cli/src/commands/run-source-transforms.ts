/**
 * Source rewrites that `composio run` applies to a user script before handing it
 * to Bun: slug extraction for definition warming, and the two wrappers that turn
 * a trailing expression into a return value.
 *
 * These live outside `run/run.handler.ts` because they are the CLI's only
 * consumer of the TypeScript compiler, which costs roughly 95ms to evaluate. The
 * handler imports this module dynamically, so a `composio execute` or `composio
 * whoami` invocation never pays for it.
 */
import ts from 'typescript';

export const extractInlineExecuteToolSlugs = (source: string): ReadonlyArray<string> => {
  if (!source.trim()) {
    return [];
  }

  const parsed = ts.createSourceFile(
    'composio-run-inline.ts',
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX
  );
  const slugs = new Set<string>();

  const visit = (node: ts.Node) => {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === 'execute'
    ) {
      const [slugArg] = node.arguments;

      if (slugArg && ts.isStringLiteralLike(slugArg)) {
        slugs.add(slugArg.text);
      }
    }

    ts.forEachChild(node, visit);
  };

  visit(parsed);
  return [...slugs];
};

export const wrapInlineCodeForRun = (source: string): string => {
  const parsed = ts.createSourceFile(
    'composio-run-inline.ts',
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX
  );
  const statements = [...parsed.statements];

  if (statements.length === 0) {
    return source;
  }

  const lastStatement = statements.at(-1);

  if (!lastStatement || !ts.isExpressionStatement(lastStatement)) {
    return source;
  }

  const prefix = source.slice(0, lastStatement.getFullStart());
  const suffix = source.slice(lastStatement.getEnd());
  const expressionText = lastStatement.expression.getText(parsed);

  return `${prefix}return (${expressionText});${suffix}`;
};

const isImportMetaMain = (node: ts.Node) =>
  ts.isPropertyAccessExpression(node) &&
  node.name.text === 'main' &&
  ts.isMetaProperty(node.expression) &&
  node.expression.keywordToken === ts.SyntaxKind.ImportKeyword;

// The CLI imports the script rather than starting it as the runtime's entry point, so
// `import.meta.main` would be false in the one file the user asked to run.
const markAsMain = (source: string): string => {
  const parsed = ts.createSourceFile(
    'composio-run-file.ts',
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX
  );
  const ranges: Array<readonly [start: number, end: number]> = [];

  const visit = (node: ts.Node) => {
    if (isImportMetaMain(node)) {
      ranges.push([node.getStart(parsed), node.getEnd()]);
    }

    ts.forEachChild(node, visit);
  };

  visit(parsed);
  return ranges.reduceRight(
    (result, [start, end]) => `${result.slice(0, start)}true${result.slice(end)}`,
    source
  );
};

export const wrapFileSourceForRun = (fileSource: string): string => {
  const source = markAsMain(fileSource);
  const parsed = ts.createSourceFile(
    'composio-run-file.ts',
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX
  );
  const statements = [...parsed.statements];
  const firstNonImportIndex = statements.findIndex(statement => !ts.isImportDeclaration(statement));

  if (firstNonImportIndex === -1) {
    return source;
  }

  const bodyStart = statements[firstNonImportIndex]!.getFullStart();
  const importPrefix = source.slice(0, bodyStart);
  const body = source.slice(bodyStart);

  return [
    importPrefix,
    'const __composioResult = await (async () => {',
    wrapInlineCodeForRun(body),
    '})();',
    'if (__composioResult !== undefined) {',
    '  console.log(__composioResult);',
    '}',
    '',
  ].join('\n');
};
