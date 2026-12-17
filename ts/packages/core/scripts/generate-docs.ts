/**
 * TypeScript SDK Documentation Generator
 *
 * Generates MDX documentation from TypeScript source code using TypeDoc.
 * Output is written to the docs content directory. The TypeDoc parsing and MDX
 * rendering live in `sdk-reference.ts`.
 *
 * Run: pnpm --filter @composio/core generate:docs
 */

import { Console, Effect, FileSystem, Path, Schema } from 'effect';
import { Command } from 'effect/cli';
import { attempt, fail, fromPromise } from '../../../../scripts/lib/errors';
import { parseJson } from '../../../../scripts/lib/files';
import { runCommand } from '../../../../scripts/lib/runtime';
import {
  discoverModelFiles,
  displayNameFor,
  escapeTableTextForMdx,
  extractClass,
  formatYamlFrontmatterString,
  generateClassMdx,
  OUTPUT_DIR,
  PACKAGE_DIR,
  parseTypeDocGraph,
  runTypeDocCommand,
  slugFor,
  TEMP_JSON,
  TypeDocClassCatalog,
  type TypeDocProject,
} from './sdk-reference';

const runTypeDoc = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;

  yield* Console.log('Running TypeDoc...');

  // Auto-discover entry points from models directory
  const modelFiles = yield* fromPromise(() => discoverModelFiles());
  const entryPoints = ['src/composio.ts', ...modelFiles];

  yield* Console.log(`  Found ${entryPoints.length} entry points`);

  yield* fromPromise(() => runTypeDocCommand(entryPoints)).pipe(
    Effect.tapError(error => Console.error('TypeDoc failed:', error.cause))
  );

  const json = yield* parseJson(Schema.Unknown, yield* fs.readFileString(TEMP_JSON));

  return {
    graph: yield* attempt(() => parseTypeDocGraph(json)),
    // SAFETY: TypeDoc wrote this JSON, and parseTypeDocGraph above checked the fields the
    // Usage walk reads. Class extraction reads many more, relying on the TypeDoc schema
    // the interfaces in sdk-reference.ts describe.
    project: json as TypeDocProject,
  };
});

const main = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  yield* Console.log('Starting TypeScript SDK documentation generation...\n');
  yield* Console.log(`Package dir: ${PACKAGE_DIR}`);
  yield* Console.log(`Output dir: ${OUTPUT_DIR}\n`);

  // Clean output directory
  yield* fs.remove(OUTPUT_DIR, { recursive: true, force: true });
  yield* fs.makeDirectory(OUTPUT_DIR, { recursive: true });

  // Run TypeDoc
  const { graph, project } = yield* runTypeDoc;
  const accessPaths = new TypeDocClassCatalog(graph).accessPaths();

  if (!project.children) {
    return yield* fail('No classes found in TypeDoc output');
  }

  const catalog = new TypeDocClassCatalog(project);
  const classesToDocument = catalog.documentedNames();

  yield* Console.log(
    `  Found ${classesToDocument.length} classes to document: ${classesToDocument.join(', ')}`
  );

  // Find and document each class
  const documented: { name: string; description: string }[] = [];

  for (const className of classesToDocument) {
    const reflection = catalog.byName(className);

    if (!reflection) {
      yield* Console.warn(`  Warning: ${className} not found in TypeDoc output`);
      continue;
    }

    yield* Console.log(`  Processing ${className}...`);

    const classDoc = extractClass(reflection);
    const mdx = generateClassMdx(classDoc, accessPaths.get(className));
    const fileName = slugFor(className) + '.mdx';

    yield* fs.writeFileString(path.join(OUTPUT_DIR, fileName), mdx);
    documented.push({
      name: className,
      description: classDoc.description.split('\n')[0] || `${className} API`,
    });
  }

  // Generate index page
  const classesTable = documented
    .map(
      ({ name, description }) =>
        `| [\`${displayNameFor(name)}\`](/reference/sdk-reference/typescript/${slugFor(name)}) | ${escapeTableTextForMdx(description)} |`
    )
    .join('\n');
  const indexContent = `---
title: ${formatYamlFrontmatterString('TypeScript SDK Reference')}
description: ${formatYamlFrontmatterString('Complete API reference for the Composio TypeScript SDK (@composio/core).')}
---

## Installation

<PackageInstall packages="@composio/core" />

## Classes

| Class | Description |
|-------|-------------|
${classesTable}

## Quick Start

\`\`\`typescript
import { Composio } from '@composio/core';

const composio = new Composio({
  apiKey: process.env.COMPOSIO_API_KEY
});

// Get tools for a user
const tools = await composio.tools.get('user-123', {
  toolkits: ['github']
});

// Execute a tool
const result = await composio.tools.execute('GITHUB_LIST_STARGAZERS', {
  userId: 'user-123',
  arguments: { owner: 'ComposioHQ', repo: 'composio' },
  version: '20250909_00'
});
\`\`\`
`;

  yield* fs.writeFileString(path.join(OUTPUT_DIR, 'index.mdx'), indexContent);

  // Generate meta.json for sidebar
  const meta = {
    title: 'TypeScript SDK',
    pages: documented.map(({ name }) => slugFor(name)),
  };

  yield* fs.writeFileString(path.join(OUTPUT_DIR, 'meta.json'), JSON.stringify(meta, null, 2));

  // Clean up temp file; a leftover one is harmless.
  yield* fs.remove(TEMP_JSON).pipe(Effect.ignore);

  yield* Console.log('\nGeneration complete!');
  yield* Console.log(`  Output: ${OUTPUT_DIR}`);
  yield* Console.log(`  Classes: ${documented.map(d => d.name).join(', ')}`);
  yield* Console.log(`  Files generated: ${documented.length + 2}`); // +2 for index.mdx and meta.json
});

const command = Command.make('generate-docs', {}, () => main).pipe(
  Command.withDescription(
    'Generate the TypeScript SDK reference pages in docs/content/reference/sdk-reference/typescript from TypeDoc.'
  )
);

if (import.meta.main) runCommand(command);
