/**
 * The official reference behind the migration decision is read twice in preflight: through
 * the Composio docs tools, and straight from the official pages. Only the second is
 * independent of what is under test. When a page stops stating the requirement, the rows
 * that rest on it are blocked instead of graded, and every such row says when the reference
 * was read and what it said.
 */
import * as BunServices from '@effect/platform-bun/BunServices';
import { describe, expect, test } from 'bun:test';
import { Effect, Layer } from 'effect';
import { HttpClient, HttpClientError, HttpClientResponse } from 'effect/http';
import { CLOUDFLARE_MIGRATION_GUIDE_URL } from '../src/cases/expectations';
import { firstTaskConfig } from '../src/config';
import { carriesCredential } from '../src/endpoints';
import {
  referenceArtifacts,
  referenceChange,
  referenceStateOf,
  restsOnReference,
  stampReference,
} from '../src/fixtures/reference';
import { describeCases, planMatrix } from '../src/plan';
import { gateFor, runPreflight, type GateCase, type PreflightReport } from '../src/preflight';
import { RUN_CASES, runCaseById } from '../src/run/variants';
import { blockedRow } from '../src/rows';
import { backendOnlyEndpoints } from '../src/sdk/fixture-journey';

const CUSTOM_DOMAINS = `${new URL(CLOUDFLARE_MIGRATION_GUIDE_URL).origin}/workers/configuration/routing/custom-domains/`;
const STAGING = new URL(firstTaskConfig.environment.composioBaseUrl).origin;

const ZONE_PAGE =
  '## Add a Custom Domain\n\nTo add a Custom Domain, you must have:\n\n1. An [active Cloudflare zone](https://developers.cloudflare.com/dns/zone-setups/).\n2. A Worker to invoke.\n';
const GUIDE_PAGE =
  "### Custom domains\n\nIf your domain's nameservers are managed by Cloudflare, you can configure a custom domain for your Worker.\n\nUnlike Pages, Workers does not support any domain whose nameservers are not managed by Cloudflare.\n";
const GUIDE_WITHOUT_REQUIREMENT =
  '### Custom domains\n\nYou can configure a custom domain for your Worker on any hostname.\n';

type Page = { readonly status: number; readonly body: string } | 'no-answer';

/** Preflight's reference check against canned official pages. The docs tools answer nothing. */
const referenceCheck = (pages: Readonly<Record<string, Page>>) => {
  const requests: Array<{ url: string; keyed: boolean }> = [];
  const client = HttpClient.make((request, url) =>
    Effect.suspend(() => {
      const target = url.toString();

      requests.push({ url: target, keyed: carriesCredential(request) });
      const page: Page = pages[target] ?? {
        status: target.startsWith(STAGING) ? 503 : 404,
        body: '',
      };

      return page === 'no-answer'
        ? Effect.fail(
            new HttpClientError.HttpClientError({
              reason: new HttpClientError.TransportError({
                request,
                description: 'connection refused',
              }),
            })
          )
        : Effect.succeed(
            HttpClientResponse.fromWeb(request, new Response(page.body, { status: page.status }))
          );
    })
  );

  return Effect.runPromise(
    runPreflight({ checks: ['reference'] }).pipe(
      Effect.map(report => ({ report, requests })),
      Effect.provide(
        Layer.mergeAll(
          BunServices.layer,
          Layer.succeed(HttpClient.HttpClient, client),
          backendOnlyEndpoints({
            mode: 'live',
            composioBaseUrl: STAGING,
            projectKey: 'placeholder',
          })
        )
      )
    )
  );
};

const gateCase = (id: string): GateCase | undefined => {
  const kase = runCaseById(id);

  return kase === undefined
    ? undefined
    : {
        usesJudge: kase.rubrics.length > 0,
        fixedTool: kase.fixedLookup?.slug ?? null,
        toolkits: kase.session.toolkits,
        reference: restsOnReference(kase),
      };
};
const variants = planMatrix(describeCases(RUN_CASES).descriptors).variants.filter(
  variant => variant.blocked === null && variant.surface.kind === 'sdk'
);
const migrationVariant = variants.find(variant => variant.case.id === 'migration-decision');
const otherVariant = variants.find(variant => variant.case.id === 'seed-hn-8863');
const gate = (report: PreflightReport) => gateFor(report, gateCase);

describe('the independent reference', () => {
  test('the cases that rest on it are the migration decision and its held-out cases', () => {
    const resting = RUN_CASES.filter(restsOnReference).map(kase => kase.id);

    expect(resting.length).toBeGreaterThan(0);
    expect(resting.every(id => id.startsWith('migration-decision'))).toBe(true);
    expect(
      RUN_CASES.filter(kase => kase.id.startsWith('migration-decision')).map(k => k.id)
    ).toEqual(resting);
    expect(migrationVariant).toBeDefined();
    expect(otherVariant).toBeDefined();
  });

  test('both official pages are fetched directly, without a key, and their passages kept', async () => {
    const { report, requests } = await referenceCheck({
      [`${CUSTOM_DOMAINS}index.md`]: { status: 200, body: ZONE_PAGE },
      [`${CLOUDFLARE_MIGRATION_GUIDE_URL}index.md`]: { status: 200, body: GUIDE_PAGE },
    });
    const reference = report.reference.data ?? undefined;

    expect(reference?.independent?.fetchedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(reference?.independent?.passages).toEqual([
      {
        id: 'custom-domains-requirement',
        url: CUSTOM_DOMAINS,
        status: 200,
        found: true,
        passage: expect.stringContaining('active Cloudflare zone'),
      },
      {
        id: 'migration-guide-nameserver-requirement',
        url: CLOUDFLARE_MIGRATION_GUIDE_URL,
        status: 200,
        found: true,
        passage: expect.stringContaining('nameservers are managed by Cloudflare'),
      },
    ]);
    expect(referenceStateOf(reference)).toBe('stated');
    expect(referenceChange(reference)).toBeNull();
    const official = requests.filter(request => !request.url.startsWith(STAGING));

    expect(official.length).toBeGreaterThanOrEqual(2);
    expect(official.every(request => !request.keyed)).toBe(true);
    // The docs tools returned nothing here, which is the tools' failure and no reason to block.
    expect(report.reference.status).toBe('failed');
    expect(report.reference.detail).toContain('not found in what the tools returned');

    if (migrationVariant !== undefined) expect(gate(report)(migrationVariant)).toBeNull();
  });

  test('a page that no longer states the requirement blocks the migration rows, and only them', async () => {
    const { report } = await referenceCheck({
      [`${CUSTOM_DOMAINS}index.md`]: { status: 200, body: ZONE_PAGE },
      [`${CLOUDFLARE_MIGRATION_GUIDE_URL}index.md`]: {
        status: 200,
        body: GUIDE_WITHOUT_REQUIREMENT,
      },
    });
    const reference = report.reference.data ?? undefined;

    expect(referenceStateOf(reference)).toBe('not-stated');
    expect(report.reference.status).toBe('failed');
    expect(report.reference.detail).toContain('NO LONGER STATED');

    if (migrationVariant === undefined || otherVariant === undefined) return;

    const block = gate(report)(migrationVariant);

    expect(block?.reason).toBe('reference-changed');
    expect(block?.detail).toContain('migration-guide-nameserver-requirement');
    expect(block?.evidence).toContain(CLOUDFLARE_MIGRATION_GUIDE_URL);
    expect(block?.evidence).toContain(reference?.independent?.fetchedAt ?? 'unreachable');
    expect(gate(report)(otherVariant)).toBeNull();

    // The blocked row carries the timestamp and what each source said; other rows do not.
    const context = {
      batchId: 'b',
      startedAt: 's',
      mode: 'live',
      repoSha: 'r',
      caseSourceHash: 'h',
    } as const;

    if (block === null) return;

    const row = stampReference(
      blockedRow(migrationVariant, context, block),
      runCaseById(migrationVariant.case.id),
      reference
    );

    expect(row.artifacts).toMatchObject({
      referenceFetchedAt: reference?.independent?.fetchedAt,
      referenceIndependent: 'not-stated',
      referenceIndependentPassages:
        'custom-domains-requirement=found,migration-guide-nameserver-requirement=not-found',
    });
    const untouched = blockedRow(otherVariant, context, block);

    expect(stampReference(untouched, runCaseById(otherVariant.case.id), reference)).toBe(untouched);
  });

  test('a page that does not answer is unknown, not a changed reference', async () => {
    const { report } = await referenceCheck({
      [`${CUSTOM_DOMAINS}index.md`]: { status: 200, body: ZONE_PAGE },
      [`${CLOUDFLARE_MIGRATION_GUIDE_URL}index.md`]: 'no-answer',
      [CLOUDFLARE_MIGRATION_GUIDE_URL]: 'no-answer',
    });
    const reference = report.reference.data ?? undefined;

    expect(reference?.independent?.passages[1]).toMatchObject({ status: null, found: false });
    expect(referenceStateOf(reference)).toBe('unknown');
    expect(referenceArtifacts(reference).referenceIndependent).toBe('unknown');
    expect(report.reference.detail).toContain('the page did not answer');

    if (migrationVariant !== undefined) expect(gate(report)(migrationVariant)).toBeNull();
  });

  test('without a Markdown rendering the HTML page is read, tags removed', async () => {
    const { report } = await referenceCheck({
      [CUSTOM_DOMAINS]: {
        status: 200,
        body: '<html><body><p>To add a Custom Domain, you must have an <a href="/dns/">active Cloudflare zone</a>.</p></body></html>',
      },
      [`${CLOUDFLARE_MIGRATION_GUIDE_URL}index.md`]: { status: 200, body: GUIDE_PAGE },
    });
    const zone = report.reference.data?.independent?.passages[0];

    expect(zone).toMatchObject({ status: 200, found: true });
    expect(zone?.passage).not.toContain('<a');
    expect(referenceStateOf(report.reference.data ?? undefined)).toBe('stated');
  });

  test('a reference recorded before the direct reading existed says so on the row', () => {
    const recorded = {
      fetchedAt: '2026-12-03T10:00:00.000Z',
      passages: [{ id: 'p', url: 'u', tool: 't', found: true, passage: 'x' }],
    };

    expect(referenceArtifacts(recorded)).toEqual({
      referenceFetchedAt: '2026-12-03T10:00:00.000Z',
      referenceIndependent: 'unknown',
      referenceViaTools: 'found',
    });
    expect(referenceArtifacts(undefined)).toEqual({});
  });
});
