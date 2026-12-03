/**
 * The published-dependency type-check, without installing anything: which snippets it covers
 * (auth examples included), which packages each needs, and how compiler output is attributed.
 */
import { describe, expect, test } from 'bun:test';
import { pythonModules, pythonPackages, typescriptPackages } from '../src/examples/imports';
import { buildInventory } from '../src/examples/inventory';
import { errorsByFile, typecheckTargets } from '../src/examples/typecheck';
import { FIXTURES, context, published } from './fixtures/examples/blocks';

const STDLIB = new Set(['json', 'os', 'asyncio', 'typing']);
const SDKS = {
  typescript: { package: '@composio/core', version: '0.0.0' },
  python: { package: 'composio', version: '0.0.0' },
};

describe('packages a snippet needs', () => {
  test('TypeScript: package names from import, dynamic import and require, minus built-ins and relative paths', () => {
    const code = [
      "import { Composio } from '@composio/core';",
      "import OpenAI from 'openai';",
      "import { z } from 'zod/v4';",
      "import 'dotenv/config';",
      "import fs from 'node:fs';",
      "import path from 'path';",
      "import { helper } from './helper';",
      "const sdk = await import('@anthropic-ai/sdk');",
      "const legacy = require('express');",
    ].join('\n');
    expect(typescriptPackages(code)).toEqual([
      '@anthropic-ai/sdk',
      '@composio/core',
      'dotenv',
      'express',
      'openai',
      'zod',
    ]);
  });

  test('Python: distributions from modules, with the names that differ and google.* split', () => {
    const code = [
      'import json, os',
      'from composio import Composio',
      'from composio_openai import OpenAIProvider',
      'from agents import Agent, Runner',
      'from google import genai',
      'from google.genai import types',
      'from dotenv import load_dotenv',
      'from .local import thing',
      'import vertexai',
    ].join('\n');
    expect(pythonModules(code)).toEqual([
      'agents',
      'composio',
      'composio_openai',
      'dotenv',
      'google.genai',
      'json',
      'os',
      'vertexai',
    ]);
    expect(pythonPackages(code, STDLIB, 'composio')).toEqual([
      'composio-openai',
      'google-cloud-aiplatform',
      'google-genai',
      'openai-agents',
      'python-dotenv',
    ]);
  });
});

describe('what the type-check covers', () => {
  const inventory = buildInventory(published(FIXTURES), context);
  const targets = typecheckTargets(inventory, SDKS, STDLIB);
  const rules = targets.map(item => item.entry.rule).sort();

  test('every complete runnable and static-only snippet, auth examples included', () => {
    expect(rules).toEqual([
      'account-task',
      'auth-flow',
      'connected-account',
      'no-auth',
      'offline',
      'placeholder-credential',
      'third-party-key',
    ]);
  });

  test('no fragment, shell block, data block or output block', () => {
    const covered = new Set(targets.map(item => item.entry.classification));
    expect([...covered].sort()).toEqual([
      'runnable-no-auth',
      'runnable-offline-fixture',
      'static-only',
    ]);
  });

  test('each snippet gets its own file and the packages it imports besides the SDK', () => {
    const account = targets.find(item => item.entry.rule === 'account-task');
    expect(account?.runtime).toBe('python');
    expect(account?.packages).toEqual(['openai-agents']);
    expect(account?.file).toMatch(/^snippets\/ex_[0-9a-f]+\.py$/);
    const runnable = targets.find(item => item.entry.rule === 'no-auth');
    expect(runnable?.packages).toEqual([]);
    expect(runnable?.file).toMatch(/^snippets\/ex-[0-9a-f]+\.ts$/);
    expect(new Set(targets.map(item => item.file)).size).toBe(targets.length);
  });
});

describe('compiler output', () => {
  test('tsc errors are attributed to the snippet they name', () => {
    const output = [
      "snippets/ex-aaa.ts(3,24): error TS2339: Property 'nope' does not exist on type 'Composio'.",
      "snippets/ex-aaa.ts(9,1): error TS2304: Cannot find name 'session'.",
      "snippets/ex-bbb.ts(1,22): error TS2307: Cannot find module 'eve' or its corresponding type declarations.",
      'Found 3 errors.',
    ].join('\n');
    const errors = errorsByFile(output, [
      'snippets/ex-aaa.ts',
      'snippets/ex-bbb.ts',
      'snippets/ex-ccc.ts',
    ]);
    expect(errors.get('snippets/ex-aaa.ts')).toHaveLength(2);
    expect(errors.get('snippets/ex-bbb.ts')?.[0]).toContain("Cannot find module 'eve'");
    expect(errors.has('snippets/ex-ccc.ts')).toBe(false);
  });

  test('mypy errors are attributed the same way and notes are skipped', () => {
    const output = [
      'snippets/ex_aaa.py:3: error: Module "composio" has no attribute "AsyncComposio"  [attr-defined]',
      'snippets/ex_aaa.py:3: note: maybe "Composio"?',
    ].join('\n');
    const errors = errorsByFile(output, ['snippets/ex_aaa.py']);
    expect(errors.get('snippets/ex_aaa.py')).toEqual([
      'line 3: error: Module "composio" has no attribute "AsyncComposio"  [attr-defined]',
    ]);
  });
});
