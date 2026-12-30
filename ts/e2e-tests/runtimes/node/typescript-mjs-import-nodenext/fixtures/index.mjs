/**
 * E2E test: the compiled CLI generates TypeScript and Python type stubs.
 *
 * Runs `composio generate` against the fake backend, then checks that the
 * TypeScript output, with its `.js` import specifiers, compiles under
 * moduleResolution: "nodenext".
 */

import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const workDir = join('/tmp', 'generate');

const run = (command, args, cwd = __dirname) => {
  try {
    return execFileSync(command, args, { cwd, stdio: 'pipe', encoding: 'utf-8' });
  } catch (error) {
    // Without the arguments: `composio login` takes an API key as one.
    console.error(`${command} failed\n${error.stdout}\n${error.stderr}`);
    process.exit(1);
  }
};

rmSync(workDir, { recursive: true, force: true });
mkdirSync(workDir, { recursive: true });
copyFileSync(join(__dirname, 'tsconfig.json'), join(workDir, 'tsconfig.json'));
// The generated files are ES modules that import types from `@composio/core`.
writeFileSync(join(workDir, 'package.json'), '{ "type": "module" }');
symlinkSync(join(__dirname, '..', 'node_modules'), join(workDir, 'node_modules'));

run('composio', ['login', '--user-api-key', process.env.FAKE_USER_API_KEY, '--no-skill-install']);

const generate = (language, outputDir, ...flags) => {
  run('composio', ['generate', language, '--output-dir', outputDir, ...flags], workDir);

  return readdirSync(outputDir).sort();
};

const read = (...path) => readFileSync(join(...path), 'utf-8');

// Every toolkit: the path that reads the tool and trigger enums.
const all = join(workDir, 'generated');
assert.deepStrictEqual(generate('ts', all), [
  'github.ts',
  'gmail.ts',
  'hackernews.ts',
  'index.ts',
  'slack.ts',
]);
assert.match(read(all, 'hackernews.ts'), /HACKERNEWS_GET_USER/);
assert.match(read(all, 'hackernews.ts'), /HACKERNEWS_NEW_STORY/);
console.log('generate ts passed');

// One toolkit with tool schemas: the path that reads tools and trigger types.
const typed = join(workDir, 'generated', 'typed');
assert.ok(
  generate('ts', typed, '--toolkits', 'hackernews', '--type-tools').includes('hackernews.ts')
);
assert.match(read(typed, 'hackernews.ts'), /username/);
console.log('generate ts --type-tools passed');

const python = join(workDir, 'python');
assert.ok(generate('py', python).includes('hackernews.py'));
assert.match(read(python, 'hackernews.py'), /HACKERNEWS_GET_USER/);
console.log('generate py passed');

run('npx', ['--no-install', 'tsc', '--noEmit', '--project', join(workDir, 'tsconfig.json')]);
console.log('TypeScript compilation passed');
