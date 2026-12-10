/**
 * A preflight failure blocks the variants it affects and no others: a missing toolkit stops the
 * cases that need it, an unusable model stops that model's variants, a judge that cannot answer
 * stops the cases a judge grades, and a missing user key stops host variants that log in.
 */
import { describe, expect, test } from 'bun:test';
import { firstTaskConfig } from '../src/config';
import { describeCases, planMatrix } from '../src/plan';
import {
  gateFor,
  REQUIRED_TOOLKITS,
  REQUIRED_TOOLS,
  type Checked,
  type GateCase,
  type ModelCheck,
  type PreflightReport,
} from '../src/preflight';
import { RUN_CASES, runCaseById } from '../src/run/variants';

const skipped = <D>(): Checked<D> => ({ status: 'skipped', detail: 'not checked', data: null });

const healthy: PreflightReport = {
  generatedAt: '2026-12-03T00:00:00.000Z',
  scope: 'run',
  environmentName: 'staging',
  repo: skipped(),
  environment: skipped(),
  catalog: skipped(),
  reference: skipped(),
  credentials: skipped(),
  models: skipped(),
  sdkVersions: skipped(),
  cliRelease: skipped(),
  hosts: skipped(),
};

const caseOf = (id: string): GateCase | undefined => {
  const kase = runCaseById(id);

  return kase === undefined
    ? undefined
    : {
        usesJudge: kase.rubrics.length > 0,
        fixedTool: kase.fixedLookup?.slug ?? null,
        toolkits: kase.session.toolkits,
      };
};

const variants = planMatrix(describeCases(RUN_CASES).descriptors).variants.filter(
  variant => variant.blocked === null
);

const modelCheck = (label: string, block: ModelCheck['block']): ModelCheck => ({
  label,
  provider: 'anthropic',
  requestedId: label,
  catalogId: label,
  advertised: true,
  nearest: [],
  probe: null,
  error: null,
  block,
});

describe('gateFor', () => {
  test('a preflight that found nothing wrong blocks nothing', () => {
    const gate = gateFor(healthy, caseOf);

    expect(variants.filter(variant => gate(variant) !== null)).toEqual([]);
  });

  test('a missing toolkit blocks the cases that need it and leaves the others', () => {
    const gate = gateFor(
      {
        ...healthy,
        catalog: {
          status: 'failed',
          detail: 'toolkit gleif is missing',
          data: {
            toolkits: REQUIRED_TOOLKITS.map(slug => ({
              slug,
              found: slug !== 'gleif',
              noAuth: slug !== 'gleif',
              authModes: [],
            })),
            tools: REQUIRED_TOOLS.map(tool => ({
              ...tool,
              found: tool.toolkit !== 'gleif',
              noAuth: tool.toolkit !== 'gleif',
              inputSchemaDigest: null,
            })),
            inputSchemasDigest: 'sha256:test',
          },
        },
      },
      caseOf
    );
    const blocked = variants.filter(variant => gate(variant) !== null);

    expect(blocked.length).toBeGreaterThan(0);
    expect(blocked.every(variant => gate(variant)?.reason === 'tool-catalog-missing')).toBe(true);
    const blockedCases = new Set(blocked.map(variant => variant.case.id));

    expect(blockedCases.has('seed-gleif-apple')).toBe(true);
    expect(blockedCases.has('seed-hn-8863')).toBe(false);
    expect(blockedCases.has('seed-cloudflare-guide')).toBe(false);
    expect(blockedCases.has('named-app-restricted-session')).toBe(false);
    // A host with no Composio login never reaches the catalog.
    expect(blockedCases.has('first-run-without-login')).toBe(false);
  });

  test('an unusable model blocks its own variants; an unusable judge blocks only judged cases', () => {
    const fallback = { reason: 'model-silent-fallback', detail: 'd', evidence: 'e' } as const;
    const byModel = gateFor(
      {
        ...healthy,
        models: { status: 'failed', detail: '', data: [modelCheck('haiku-5.5', fallback)] },
      },
      caseOf
    );
    const blocked = variants.filter(variant => byModel(variant) !== null);

    expect(blocked.length).toBeGreaterThan(0);
    expect(blocked.every(variant => variant.model?.label === 'haiku-5.5')).toBe(true);
    expect(blocked.every(variant => byModel(variant)?.reason === 'model-silent-fallback')).toBe(
      true
    );

    const timeout = { reason: 'provider-timeout', detail: 'd', evidence: 'e' } as const;
    const byJudge = gateFor(
      {
        ...healthy,
        models: {
          status: 'failed',
          detail: '',
          data: [modelCheck(firstTaskConfig.judge.model, timeout)],
        },
      },
      caseOf
    );
    const judged = variants.filter(variant => byJudge(variant) !== null);

    expect(judged.some(variant => variant.case.id === 'migration-decision')).toBe(true);
    expect(judged.some(variant => variant.case.id.startsWith('seed-'))).toBe(false);
    expect(
      judged.every(
        variant =>
          caseOf(variant.case.id)?.usesJudge === true ||
          variant.model?.label === firstTaskConfig.judge.model
      )
    ).toBe(true);
  });

  test('an environment whose key does not authenticate blocks everything that needs the backend', () => {
    const gate = gateFor(
      {
        ...healthy,
        environment: {
          status: 'failed',
          detail: 'COMPOSIO_API_KEY does not authenticate: HTTP 401',
          data: {
            origin: 'https://staging-backend.composio.dev',
            originAnswersWithoutKey: true,
            keylessStatus: 401,
            projectKeyAuthenticates: false,
            projectId: null,
            projectConnectedAccounts: null,
            freshUserId: 'first-task-preflight-0',
            freshUserConnectedAccounts: null,
          },
        },
      },
      caseOf
    );

    for (const variant of variants) {
      const needsBackend = variant.case.id !== 'first-run-without-login';

      expect(gate(variant)?.reason ?? null).toBe(needsBackend ? 'missing-credential' : null);
    }
  });
});
