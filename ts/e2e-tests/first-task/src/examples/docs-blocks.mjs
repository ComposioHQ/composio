/**
 * Standalone driver (plain Bun script, not an Effect program): prints every code example the
 * docs site publishes, with its bytes, as one JSON document on stdout.
 *
 * It parses nothing itself. Fences, tabs and skip markers come from the docs' own extractor
 * (docs/lib/code-examples.ts), loaded from the docs checkout so its dependencies resolve
 * from docs/node_modules. Usage: bun docs-blocks.mjs <docsRoot>
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const docsRoot = process.argv[2];
if (!docsRoot) {
  console.error('Usage: bun docs-blocks.mjs <docsRoot>');
  process.exit(2);
}

const load = name => import(pathToFileURL(join(docsRoot, 'lib', name)).href);
const extractor = await load('code-examples.ts');
const { FILE_BUILDS } = await load('file-builds.ts');
const { EXAMPLE_SOURCES } = await load('example-sources.ts');

const validationAt = new Map();
let generatedOperations = 0;
for (const entry of extractor.inventoryCodeExamples(docsRoot)) {
  if (entry.kind === 'generated API operation') generatedOperations += 1;
  else validationAt.set(`${entry.path}:${entry.line}`, entry.validation);
}

const blocks = [];
const components = [];

const collect = (path, source) => {
  const parsed = extractor.parseCodeExamples(source, path);
  extractor.walkCodeExamples(parsed.units, (unit, ancestors) => {
    if (unit.type === 'external' || unit.type === 'package-install') {
      components.push({
        path,
        line: unit.line,
        kind: unit.type === 'external' ? unit.name : unit.type,
        source: unit.source ?? null,
        content: unit.content ?? null,
      });
      return;
    }
    if (unit.type !== 'fence') return;
    const tabs = [];
    for (const ancestor of ancestors) {
      if (ancestor.type === 'tabs') tabs.push({ groupId: ancestor.groupId ?? null, value: null });
      else if (tabs.length > 0) tabs[tabs.length - 1].value = ancestor.value ?? null;
    }
    blocks.push({
      path,
      line: unit.line,
      lang: unit.lang,
      info: unit.info,
      code: unit.code,
      tabs,
      markers: unit.markers.map(marker => marker.kind ?? 'invalid'),
      validation: validationAt.get(`${path}:${unit.line}`) ?? null,
    });
  });
};

const visit = directory => {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = join(directory, entry.name);
    if (entry.isDirectory()) visit(full);
    else if (/\.mdx?$/.test(entry.name)) {
      collect(relative(docsRoot, full).split(sep).join('/'), readFileSync(full, 'utf8'));
    }
  }
};
for (const directory of ['content', 'api-overviews']) visit(join(docsRoot, directory));

// The guardrail text appended to every Markdown page served to LLM readers.
for (const file of extractor.listCodeExampleFiles(docsRoot)) {
  if (file.path.includes('#rendered.md')) collect(file.path, file.source);
}

const frameworkSources = [];
for (const [name, build] of Object.entries(FILE_BUILDS)) {
  for (const [index, stage] of build.stages.entries()) {
    frameworkSources.push({
      path: `lib/file-builds.ts#${name}/${index + 1}/${build.file}`,
      file: build.file,
      kind: 'FileBuildup',
      code:
        typeof stage === 'string' ? stage : (stage.code ?? stage.contents ?? stage.source ?? ''),
    });
  }
}
for (const [name, files] of Object.entries(EXAMPLE_SOURCES)) {
  for (const file of files) {
    frameworkSources.push({
      path: `lib/${name}-source.json#${file.path}`,
      file: file.path,
      kind: 'RepoBrowser',
      code: file.contents,
    });
  }
}

blocks.sort((a, b) => a.path.localeCompare(b.path) || a.line - b.line);
process.stdout.write(JSON.stringify({ blocks, components, frameworkSources, generatedOperations }));
