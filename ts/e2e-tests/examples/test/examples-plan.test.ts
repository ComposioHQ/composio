/**
 * How LLM examples meet the configured models, without a key or the network: which executions
 * a plan stands for, that an execution which cannot run is still a row saying why, how a
 * provider refusal is told apart from a failing example, that a name `--only` does not know
 * stops the run, and that rows reach the disk scrubbed.
 */
import { describe, expect, test } from 'bun:test';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as BunServices from '@effect/platform-bun/BunServices';
import { Effect, Layer, Result } from 'effect';
import { FetchHttpClient } from 'effect/http';
import { firstTaskConfig } from '../../first-task/src/config';
import type { Row } from '../../first-task/src/domain';
import { buildInventory } from '../src/inventory';
import {
  AS_PUBLISHED,
  type ModelVariant,
  type PlannedModel,
  RUN_PLANS,
  variantId,
  variantsOf,
} from '../src/plan';
import type { CapturedExchange } from '../src/proxy';
import {
  type RunTarget,
  RUN_GROUPS,
  UnknownSelectionError,
  checkSelection,
  providerBlock,
  runExamples,
  sameModel,
  selectableIds,
  writeExampleRows,
} from '../src/run';
import { runSuiteExamples, runTarget } from '../src/suite';
import { checkoutSourceOf } from '../src/workspace';
import { scanFindings } from '../../first-task/src/scan/index';
import { Endpoints, HostError, ModelError, SdkDriverError } from '../../first-task/src/services';
import { block, context } from './fixtures/examples/blocks';

const planOf = (id: string) => {
  const plan = RUN_PLANS.find(candidate => candidate.id === id);

  if (plan === undefined) throw new Error(`no plan ${id}`);

  return plan;
};

const MODELS: ReadonlyArray<PlannedModel> = [
  {
    label: 'a-small',
    provider: 'anthropic',
    catalogId: 'a-small-1',
    unresolved: null,
    price: { input: 1, output: 5 },
  },
  {
    label: 'a-large',
    provider: 'anthropic',
    catalogId: 'a-large-1',
    unresolved: null,
    price: { input: 4, output: 20 },
  },
  {
    label: 'o-missing',
    provider: 'openai',
    catalogId: null,
    unresolved: { reason: 'not-listed', note: 'GET /v1/models has no o-missing' },
    price: null,
  },
  {
    label: 'o-large',
    provider: 'openai',
    catalogId: 'o-large-1',
    unresolved: null,
    price: { input: 8, output: 40 },
  },
  {
    label: 'o-small',
    provider: 'openai',
    catalogId: 'o-small-1',
    unresolved: null,
    price: { input: 2, output: 10 },
  },
  {
    label: 'g-one',
    provider: 'gemini',
    catalogId: 'g-one-1',
    unresolved: null,
    price: { input: 3, output: 15 },
  },
  {
    label: 'r-ambiguous',
    provider: 'openrouter',
    catalogId: null,
    unresolved: { reason: 'ambiguous', note: 'two catalog entries could be r-ambiguous' },
    price: null,
  },
];

const labels = (variants: ReadonlyArray<ModelVariant | null>): ReadonlyArray<string> =>
  variants.map(variant => (variant === null ? 'no-model' : `${variant.provider}:${variant.label}`));

describe('executions a plan stands for', () => {
  test('an example that calls no model is one execution', () => {
    expect(variantsOf(planOf('docs.unattended-authentication.typescript'), MODELS)).toEqual([null]);
  });

  test('a provider-specific example runs as published and once per configured model of its provider', () => {
    const variants = variantsOf(planOf('program.python.openai-responses-demo'), MODELS);

    expect(labels(variants)).toEqual([
      `openai:${AS_PUBLISHED}`,
      'openai:o-missing',
      'openai:o-large',
      'openai:o-small',
    ]);
    expect(variants[0]?.override).toBeNull();
    expect(variants[2]?.override).toBe('o-large-1');
  });

  test('a model the config could not resolve stays planned, with the reason it cannot run', () => {
    const missing = variantsOf(planOf('program.python.openai-responses-demo'), MODELS).find(
      variant => variant?.label === 'o-missing'
    );

    expect(missing?.unavailable).toEqual({
      reason: 'model-not-listed',
      detail: 'GET /v1/models has no o-missing',
    });
  });

  test('a portable example runs as published and once per provider, on the cheapest resolved model', () => {
    const variants = variantsOf(planOf('program.typescript.openai-chat-completions'), MODELS);

    expect(labels(variants)).toEqual([
      `openai:${AS_PUBLISHED}`,
      'anthropic:a-small',
      'openai:o-small',
      'gemini:g-one',
      'openrouter:r-ambiguous',
    ]);
    expect(variants.at(-1)?.unavailable?.reason).toBe('model-ambiguous');
  });

  test("with the real config, every requested model has a row on its provider's example and every provider on the portable one", () => {
    const byProvider = (provider: string) =>
      firstTaskConfig.models.filter(model => model.provider === provider).map(model => model.label);

    const specific = RUN_PLANS.filter(plan => plan.model?.kind === 'provider-specific');

    expect(
      new Set(
        specific.flatMap(plan =>
          plan.model?.kind === 'provider-specific' ? [plan.model.provider] : []
        )
      )
    ).toEqual(new Set(['anthropic', 'gemini', 'openai']));

    for (const plan of specific) {
      if (plan.model?.kind !== 'provider-specific') continue;

      const planned = variantsOf(plan, runTarget.models).flatMap(variant =>
        variant === null || variant.label === AS_PUBLISHED ? [] : [variant.label]
      );

      expect(planned).toEqual(byProvider(plan.model.provider));
    }

    const portable = variantsOf(
      planOf('program.typescript.openai-chat-completions'),
      runTarget.models
    );

    expect(
      new Set<string>(portable.flatMap(variant => (variant === null ? [] : [variant.provider])))
    ).toEqual(new Set(Object.keys(firstTaskConfig.providers)));
  });

  test('one execution is addressed as plan@model', () => {
    const plan = planOf('program.typescript.anthropic-index');

    expect(variantId(plan, variantsOf(plan, MODELS)[1] ?? null)).toBe(
      'program.typescript.anthropic-index@a-small'
    );
    expect(variantId(planOf('docs.unattended-authentication.python'), null)).toBe(
      'docs.unattended-authentication.python'
    );
  });
});

describe('workspace-source examples', () => {
  const sources = [
    {
      id: 'program.typescript.openai-index',
      path: 'ts/examples/openai/src/index.ts',
      package: 'openai-example',
      userId: { kind: 'hard-coded-stateless', value: 'example-user' },
      assertion: 'llm-tool-agreement',
    },
    {
      id: 'program.typescript.openai-tool-router',
      path: 'ts/examples/openai/src/tool-router.ts',
      package: 'openai-example',
      userId: { kind: 'hard-coded-session', value: 'example-user' },
      assertion: 'llm-tool-router-answer',
    },
    {
      id: 'program.typescript.mastra-index',
      path: 'ts/examples/mastra/src/index.ts',
      package: 'mastra-example',
      userId: { kind: 'hard-coded-stateless', value: 'default' },
      assertion: 'llm-tool-agreement',
    },
    {
      id: 'program.typescript.mastra-tool-router',
      path: 'ts/examples/mastra/src/tool-router.ts',
      package: 'mastra-example',
      userId: { kind: 'hard-coded-session', value: 'example-user' },
      assertion: 'llm-tool-router-answer',
    },
  ] as const;

  test('all four nightly programs are source-marked with their real user and assertion semantics', () => {
    expect(RUN_PLANS.flatMap(plan => (plan.source === undefined ? [] : [plan.id]))).toEqual(
      sources.map(source => source.id)
    );

    for (const source of sources) {
      const plan = planOf(source.id);

      expect(plan.blocks).toHaveLength(1);
      expect(plan.blocks[0]?.path).toBe(source.path);
      expect(plan.source).toEqual({ package: source.package });
      expect(plan.packages).toEqual([]);
      expect(plan.model).toEqual({
        kind: 'provider-specific',
        provider: 'openai',
        wire: 'openai-chat',
      });
      expect(plan.userId).toEqual(source.userId);
      expect(plan.assertion.kind).toBe(source.assertion);

      if (plan.assertion.kind === 'llm-tool-agreement') {
        expect(plan.assertion.tool).toBe('HACKERNEWS_GET_USER_BY_USERNAME');
        expect(plan.assertion.arguments).toEqual({ username: 'pg' });
      }
    }
  });

  test('source mode selects the checkout file and pnpm package typecheck, not the published installer', () => {
    for (const source of sources) {
      expect(checkoutSourceOf(planOf(source.id), '/repo')).toEqual({
        package: source.package,
        packageDirectory: `/repo/ts/examples/${source.package === 'openai-example' ? 'openai' : 'mastra'}`,
        file: `/repo/${source.path}`,
        cwd: '/repo',
        typecheck: {
          command: 'pnpm',
          args: ['--filter', source.package, 'typecheck'],
        },
      });
    }

    expect(checkoutSourceOf(planOf('program.typescript.anthropic-index'), '/repo')).toBeNull();
  });
});

const TARGET: RunTarget = {
  environment: 'fixture',
  projectKeyEnv: 'COMPOSIO_API_KEY',
  typescript: { package: '@composio/core', version: '0.0.0' },
  python: { package: 'composio', version: '0.0.0' },
  cliReleaseTag: 'fixture',
  providerKeyEnv: provider => `${provider.toUpperCase()}_API_KEY`,
  models: MODELS,
  userIdPrefix: 'first-task-',
  pythonVersion: '3.12',
  timeoutSeconds: 5,
};

/** No credential at all: every lookup fails the way an unset variable does. */
const Keyless = Layer.succeed(
  Endpoints,
  Endpoints.of({
    mode: 'live',
    composioBaseUrl: 'https://backend.example.test',
    composioWebUrl: 'https://web.example.test',
    providerBaseUrl: () => 'https://provider.example.test',
    providerCredential: provider =>
      Effect.fail(
        new ModelError({
          kind: 'missing-credential',
          model: provider,
          status: null,
          message: 'not set',
        })
      ),
    composioProjectKey: Effect.fail(
      new SdkDriverError({ entryPoint: 'example', operation: 'credential', message: 'not set' })
    ),
    composioUserKey: Effect.fail(
      new HostError({ host: 'example', kind: 'missing-credential', message: 'not set' })
    ),
  })
);

const DEMO = 'python/providers/openai/openai_responses_demo.py';
const inventory = buildInventory(
  [
    block({
      group: 'program-python',
      path: DEMO,
      kind: 'program',
      language: 'python',
      code: 'from openai import OpenAI\n# HACKERNEWS_GET_USER\n',
    }),
  ],
  context
);

const run = (only: ReadonlyArray<string>, maxCostUsd?: number): Promise<ReadonlyArray<Row>> => {
  const directory = mkdtempSync(join(tmpdir(), 'first-task-examples-plan-'));

  return Effect.runPromise(
    runExamples(inventory, {
      target: TARGET,
      batchId: 'examples-fixture',
      repoSha: 'fixture',
      outDir: join(directory, 'out'),
      cacheDir: join(directory, 'cache'),
      cliBinary: null,
      only,
      ...(maxCostUsd === undefined ? {} : { maxCostUsd }),
    }).pipe(
      Effect.provide(Keyless),
      Effect.provide(FetchHttpClient.layer),
      Effect.provide(BunServices.layer)
    )
  );
};

describe('executions that cannot run are still rows', () => {
  test('an unresolved model is a blocked row that names the model and the reason', async () => {
    const rows = await run(['program.python.openai-responses-demo@o-missing']);

    expect(rows).toHaveLength(1);
    const [row] = rows;

    expect(row?.status).toBe('blocked');
    expect(row?.blocked?.reason).toBe('model-not-listed');
    expect(row?.blocked?.evidence).toBe('GET /v1/models has no o-missing');
    expect(row?.model).toEqual({
      label: 'o-missing',
      provider: 'openai',
      requestedId: 'o-missing',
      advertisedId: null,
      observedId: null,
    });
    expect(row?.rerun).toContain('--only program.python.openai-responses-demo@o-missing');
  });

  test('every execution of one example has its own row ID', async () => {
    const rows = await run(['program.python.openai-responses-demo']);

    expect(rows.map(row => row.model?.label)).toEqual([
      AS_PUBLISHED,
      'o-missing',
      'o-large',
      'o-small',
    ]);
    expect(new Set(rows.map(row => row.rowId)).size).toBe(4);
    expect(new Set(rows.map(row => row.case.id))).toEqual(
      new Set(['example.program.python.openai-responses-demo'])
    );
  });

  test('a missing key blocks the executions that need it and names the variable', async () => {
    const rows = await run(['program.python.openai-responses-demo@o-small']);

    expect(rows[0]?.status).toBe('blocked');
    expect(rows[0]?.blocked).toEqual({
      reason: 'missing-credential',
      detail: 'COMPOSIO_API_KEY is not set',
      evidence: 'Endpoints.composioProjectKey failed',
    });
    expect(rows[0]?.artifacts.modelOverride).toContain('o-small-1 (config label o-small)');
  });

  test('past the spend cap an execution is blocked as budget-exhausted, not skipped', async () => {
    const rows = await run(['program.python.openai-responses-demo@o-small'], 0);

    expect(rows[0]?.status).toBe('blocked');
    expect(rows[0]?.blocked?.reason).toBe('budget-exhausted');
  });
});

describe('names --only takes', () => {
  const OFFLINE = 'docs/content/docs/offline-fixture.mdx';
  const withOffline = buildInventory(
    [
      block({
        path: OFFLINE,
        language: 'python',
        code: 'import json\n\nprint(json.dumps({"answer": 42}))',
      }),
    ],
    context
  );
  const offlineEntry = withOffline.entries.find(
    entry => entry.coverage.detail === 'offline-fixture'
  );
  const valid = { groups: [...RUN_GROUPS, 'static'], ids: selectableIds(withOffline, TARGET) };

  const check = (only: ReadonlyArray<string> | undefined) =>
    Effect.runSync(Effect.result(checkSelection(only, valid)));

  test('the IDs are every plan, every execution of an LLM plan, and every offline snippet', () => {
    expect(offlineEntry).toBeDefined();
    expect(valid.ids).toEqual(expect.arrayContaining(RUN_PLANS.map(plan => plan.id)));
    expect(valid.ids).toContain('program.python.openai-responses-demo@o-missing');
    expect(valid.ids).toContain(`program.python.openai-responses-demo@${AS_PUBLISHED}`);
    expect(valid.ids).toContain(`offline.${offlineEntry?.id}`);
    expect(new Set(valid.ids).size).toBe(valid.ids.length);
  });

  test('no selection, a group, a plan, one execution and one offline snippet are accepted', () => {
    for (const only of [
      undefined,
      ['typescript', 'python', 'cli', 'installer', 'offline', 'static'],
      ['docs.unattended-authentication.python'],
      ['program.python.openai-responses-demo@o-small', 'static'],
      [`offline.${offlineEntry?.id}`],
    ]) {
      expect(Result.isSuccess(check(only))).toBe(true);
    }
  });

  test('a mistyped name fails with the names it does not know and every valid name', () => {
    const result = check(['typescript', 'typescrit', 'program.python.openai-responses-demo@nope']);

    if (!Result.isFailure(result)) throw new Error('the selection was accepted');

    expect(result.failure).toBeInstanceOf(UnknownSelectionError);
    expect(result.failure.unknown).toEqual([
      'typescrit',
      'program.python.openai-responses-demo@nope',
    ]);
    expect(result.failure.groups).toEqual(valid.groups);
    expect(result.failure.ids).toEqual(valid.ids);
    const lines = result.failure.message.split('\n');

    expect(lines[0]).toBe(
      '--only does not know: typescrit, program.python.openai-responses-demo@nope'
    );
    expect(lines[1]).toBe('groups: typescript, python, cli, installer, offline, static');
    expect(lines).toContain('  docs.unattended-authentication.typescript');
  });

  test('an empty list fails too: it would select nothing', () => {
    const result = check([]);

    if (!Result.isFailure(result)) throw new Error('the selection was accepted');

    expect(result.failure.unknown).toEqual([]);
    expect(result.failure.message.split('\n')[0]).toBe('--only names nothing');
  });

  test('a batch given a mistyped name fails with the typed error instead of running nothing', async () => {
    const result = await Effect.runPromise(
      Effect.result(
        runSuiteExamples(
          { inventory, projections: [], generated: { apiOperations: 0, components: 0 } },
          ['typescrit']
        )
      ).pipe(
        Effect.provide(Keyless),
        Effect.provide(FetchHttpClient.layer),
        Effect.provide(BunServices.layer)
      )
    );

    if (!Result.isFailure(result)) throw new Error('the batch ran');

    expect(result.failure).toBeInstanceOf(UnknownSelectionError);
    expect(result.failure.message).toContain('--only does not know: typescrit');
  });
});

describe('provider refusals', () => {
  const variant: ModelVariant = {
    label: 'o-small',
    provider: 'openai',
    override: 'o-small-1',
    unavailable: null,
    price: { input: 2, output: 10 },
  };

  const refusal = (status: number, message: string): CapturedExchange => ({
    method: 'POST',
    path: '/v1/responses',
    query: '',
    request: null,
    status,
    response: { error: { message } },
    responseText: JSON.stringify({ error: { message } }),
    sentPlaceholder: true,
    ms: 1,
  });

  test('a configured model the provider does not serve blocks as model-unavailable', () => {
    const blocked = providerBlock(
      variant,
      [refusal(404, 'The model `o-small-1` does not exist or you do not have access to it.')],
      []
    );

    expect(blocked?.reason).toBe('model-unavailable');
    expect(blocked?.evidence).toContain('HTTP 404 POST /v1/responses');
  });

  test('a configured model that does not serve the API the example uses blocks the same way', () => {
    const blocked = providerBlock(
      variant,
      [
        refusal(
          400,
          'Function tools with reasoning_effort are not supported for o-small-1 in /v1/chat/completions.'
        ),
      ],
      []
    );

    expect(blocked?.reason).toBe('model-unavailable');
  });

  test('a refused key blocks as missing-credential', () => {
    expect(providerBlock(variant, [refusal(401, 'Incorrect API key provided')], [])?.reason).toBe(
      'missing-credential'
    );
  });

  test('a rate limit or provider failure blocks, since it says nothing about the example', () => {
    expect(providerBlock(variant, [refusal(429, 'Rate limit reached')], [])?.reason).toBe(
      'model-unavailable'
    );
    expect(providerBlock(variant, [refusal(503, 'overloaded')], [])?.reason).toBe(
      'model-unavailable'
    );
  });

  test('a refusal of the request the example built is not a block: it is graded', () => {
    expect(
      providerBlock(variant, [refusal(400, "Unsupported parameter: 'max_tokens'")], [])
    ).toBeNull();
  });

  test('an answer from a different model blocks as a silent fallback', () => {
    expect(providerBlock(variant, [], ['o-small-1-2026-11-01'])).toBeNull();
    const blocked = providerBlock(variant, [], ['o-tiny-1']);

    expect(blocked?.reason).toBe('model-silent-fallback');
    expect(blocked?.detail).toBe('asked for o-small-1 and openai answered as o-tiny-1');
  });

  test('the as-published execution is never blocked for the model the code names', () => {
    const published: ModelVariant = {
      ...variant,
      label: AS_PUBLISHED,
      override: null,
      price: null,
    };

    expect(providerBlock(published, [refusal(404, 'model gpt-old does not exist')], [])).toBeNull();
    expect(providerBlock(published, [], ['anything'])).toBeNull();
  });

  test('a dated snapshot or a routed ID of the advertised model is the same model', () => {
    expect(sameModel('claude-haiku-5-5', 'claude-haiku-5-5-20261001')).toBe(true);
    expect(sameModel('deepseek/deepseek-v4.1-flash', 'deepseek/deepseek-v4.1-flash:free')).toBe(
      true
    );
    expect(sameModel('gemini-4-neon', 'models/gemini-4-neon-001')).toBe(true);
    expect(sameModel('gpt-6.2-sol', 'gpt-6.1-terra')).toBe(false);
  });
});

describe('example rows on disk', () => {
  test('are scrubbed before they are written, so they can be merged into a report', async () => {
    const [blockedRow] = await run(['program.python.openai-responses-demo@o-missing']);

    if (blockedRow === undefined) throw new Error('no row');

    const canary = 'ak_CANARY0123456789abcdef';
    const detail = `x-api-key: ${canary} sent by jane.doe@example.org from /Users/janedoe/work`;
    const row: Row = {
      ...blockedRow,
      blocked: { reason: 'environment-unreachable', detail, evidence: detail },
      artifacts: { ...blockedRow.artifacts, note: detail },
    };
    const file = join(mkdtempSync(join(tmpdir(), 'first-task-examples-rows-')), 'rows.jsonl');

    await Effect.runPromise(writeExampleRows(file, [row]).pipe(Effect.provide(BunServices.layer)));
    const text = readFileSync(file, 'utf8');

    expect(text).not.toContain(canary);
    expect(text).not.toContain('jane.doe@example.org');
    expect(text).not.toContain('/Users/janedoe');
    expect(scanFindings(text, { credentials: [], home: null })).toEqual([]);
    expect(JSON.parse(text.trim()).rowId).toBe(row.rowId);
  });
});
