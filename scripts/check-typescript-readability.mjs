import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, matchesGlob, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { compare, inventory } from './check-antislop.mjs';

const require = createRequire(import.meta.url);
const configFile = '.oxlintrc.readability.json';
const maxBuffer = 32 * 1024 * 1024;

function run(packageName, args, cwd) {
  const manifestPath = require.resolve(`${packageName}/package.json`);
  const { bin } = require(manifestPath);
  const executable = resolve(
    dirname(manifestPath),
    typeof bin === 'string' ? bin : bin[packageName]
  );
  const result = spawnSync(process.execPath, [executable, ...args], {
    cwd,
    encoding: 'utf8',
    maxBuffer,
  });

  if (result.error) throw result.error;
  if (result.status !== 0 && result.status !== 1) {
    throw new Error(`${packageName} failed: ${result.stderr || result.signal || result.status}`);
  }

  return result;
}

export function copyConfig(source, destination) {
  const config = JSON.parse(readFileSync(source, 'utf8'));
  for (const plugin of config.jsPlugins) {
    if (isAbsolute(plugin.specifier)) continue;
    const url = plugin.specifier.startsWith('.')
      ? new URL(plugin.specifier, source)
      : import.meta.resolve(plugin.specifier);
    plugin.specifier = fileURLToPath(url);
  }
  writeFileSync(destination, JSON.stringify(config));
}

function scan(cwd, files) {
  const result = run(
    'oxlint',
    ['--disable-nested-config', '--no-ignore', '-c', configFile, '-f', 'json', '--', ...files],
    cwd
  );
  let diagnostics;

  try {
    ({ diagnostics } = JSON.parse(result.stdout));
  } catch {
    throw new Error(result.stderr || result.stdout || 'Oxlint returned no diagnostics.');
  }

  if (!Array.isArray(diagnostics) || (result.status === 1 && diagnostics.length === 0)) {
    throw new Error('Oxlint did not return valid diagnostics.');
  }

  const sources = new Map();
  return diagnostics.map(diagnostic => {
    const file = diagnostic.filename;
    if (!file) throw new Error(diagnostic.message);
    if (!sources.has(file)) {
      const bytes = readFileSync(join(cwd, file));
      sources.set(file, { bytes, lines: bytes.toString().replaceAll('\r\n', '\n').split('\n') });
    }

    const { bytes, lines } = sources.get(file);
    const span = diagnostic.labels[0]?.span;
    const start = span?.line ?? 1;
    const excerpt = span ? bytes.subarray(span.offset, span.offset + span.length).toString() : '';
    const end = start + excerpt.split('\n').length - 1;

    return {
      file: file.replaceAll('\\', '/'),
      ruleId: diagnostic.code ?? 'Oxlint',
      lines: lines.slice(start - 1, end).join('\n'),
      line: start,
      column: span?.column ?? 1,
      message: diagnostic.message,
    };
  });
}

function scanBase(base, paths, cwd) {
  if (paths.size === 0) return [];

  const snapshot = mkdtempSync(join(tmpdir(), 'typescript-readability-'));
  const files = [...paths.keys()];
  try {
    copyConfig(pathToFileURL(join(cwd, configFile)), join(snapshot, configFile));

    for (const file of files) {
      const path = join(snapshot, file);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(
        path,
        execFileSync('git', ['cat-file', 'blob', `${base}:${file}`], { maxBuffer })
      );
    }

    return scan(snapshot, files).map(finding => ({ ...finding, file: paths.get(finding.file) }));
  } finally {
    rmSync(snapshot, { recursive: true, force: true });
  }
}

function main(baseRef = 'HEAD') {
  const cwd = process.cwd();
  const base = execFileSync(
    'git',
    ['rev-parse', '--verify', '--end-of-options', `${baseRef}^{commit}`],
    { encoding: 'utf8' }
  ).trim();
  const { ignorePatterns } = JSON.parse(readFileSync(configFile, 'utf8'));
  const changed = execFileSync(
    'git',
    [
      'diff',
      '--name-status',
      '-z',
      '--find-renames',
      '--diff-filter=AMRT',
      base,
      '--',
      '*.ts',
      '*.tsx',
      '*.mts',
      '*.cts',
    ],
    { encoding: 'utf8', maxBuffer }
  ).split('\0');
  const files = [];
  const originalPaths = new Map();
  const ignored = file => ignorePatterns.some(pattern => matchesGlob(file, pattern));

  for (let index = 0; index < changed.length - 1;) {
    const status = changed[index++];
    const oldPath = changed[index++];
    const renamed = status.startsWith('R');
    const file = renamed ? changed[index++] : oldPath;

    if (ignored(file)) continue;
    files.push(file);
    if ((renamed || status === 'M') && !ignored(oldPath)) originalPaths.set(oldPath, file);
  }

  if (files.length === 0) {
    console.log('No changed TypeScript files.');
    return;
  }

  const findings = scan(cwd, files);
  const baseline = findings.length ? inventory(scanBase(base, originalPaths, cwd)) : [];
  const { added } = compare(inventory(findings), baseline);

  for (const { file, ruleId, source } of added) {
    const matches = findings.filter(
      item => item.file === file && item.ruleId === ruleId && item.lines === source
    );
    if (matches.length > 1) {
      console.error(`A new ${ruleId} finding has ${matches.length} matching locations in ${file}.`);
    }
    for (const { line, column, message } of matches) {
      console.error(`${file}:${line}:${column}: ${ruleId}: ${message}`);
    }
  }

  const format = run('prettier', ['--check', '--', ...files], cwd);
  if (format.status !== 0) console.error(format.stderr + format.stdout);

  if (added.length > 0 || format.status !== 0) process.exitCode = 1;
  else console.log(`TypeScript readability passed for ${files.length} changed files.`);
}

if (import.meta.main) main(process.argv[2]);
