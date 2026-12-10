/**
 * The suite's initial environment is a user with no connected account, and every case it
 * plans for an SDK entry point has to run in it. This is shown against the replay backend:
 * each recorded bundle recorded the account count the variant saw, and a variant that would start
 * with an account already connected is refused.
 */
import { describe, expect, test } from 'bun:test';
import { join } from 'node:path';
import { firstTaskConfig } from '../src/config';
import { describeCases, planMatrix } from '../src/plan';
import { REQUIRED_TOOLKITS } from '../src/preflight';
import { RUN_CASES, runCaseById } from '../src/run/variants';
import {
  committedFixtures,
  committedRowIds,
  copyBundle,
  readJson,
  replayRow,
  reseal,
  writeJson,
} from './run-support';

const TIMEOUT = 180_000;
// SDK variants start a fresh user with no connected account. A CLI variant drives the user key's own
// consumer project instead, so its bundles are not part of this check.
const rowIds = committedRowIds().filter(id => id.includes('__sdk-'));

interface Cassette {
  interactions: Array<{
    method: string;
    path: string;
    query: string;
    responseBody: { json?: { total_items?: number; items?: Array<unknown> } } | null;
  }>;
}

const accountListings = (cassette: Cassette) =>
  cassette.interactions.filter(
    interaction => interaction.method === 'GET' && interaction.path.endsWith('/connected_accounts')
  );

describe('zero connected accounts', () => {
  test('no planned SDK variant depends on an account: every case stays on no-auth toolkits', () => {
    const plan = planMatrix(describeCases(RUN_CASES).descriptors);
    const sdkCases = [
      ...new Set(
        plan.variants
          .filter(variant => variant.surface.kind === 'sdk')
          .map(variant => variant.case.id)
      ),
    ];

    expect(sdkCases.length).toBeGreaterThan(0);
    const requiredToolkits: ReadonlyArray<string> = REQUIRED_TOOLKITS;

    for (const id of sdkCases) {
      const toolkits = runCaseById(id)?.session.toolkits;

      // An unrestricted session is allowed: the read-only guard refuses every connection tool.
      for (const toolkit of toolkits ?? []) {
        expect(requiredToolkits).toContain(toolkit);
      }
    }

    // Nothing in the plan is blocked for want of a connection.
    expect(
      plan.variants.filter(variant => variant.blocked?.detail.includes('connect')).length
    ).toBe(0);
  });

  test('every recorded bundle recorded a user with zero connected accounts', () => {
    expect(rowIds.length).toBeGreaterThan(0);

    for (const rowId of rowIds) {
      const cassette = readJson<Cassette>(join(committedFixtures, rowId, 'backend.cassette.json'));
      const manifest = readJson<{ userId: string }>(
        join(committedFixtures, rowId, 'manifest.json')
      );

      expect(manifest.userId.startsWith(firstTaskConfig.userIdPrefix)).toBe(true);
      const listings = accountListings(cassette);

      expect(listings.length).toBeGreaterThan(0);

      for (const listing of listings) {
        expect(listing.query).toContain(manifest.userId);
        expect(
          listing.responseBody?.json?.total_items ?? listing.responseBody?.json?.items?.length
        ).toBe(0);
      }
    }
  });

  for (const rowId of rowIds.filter(
    id =>
      id.includes('__no-model__') &&
      (process.env.FIRST_TASK_REPLAY_CLI === '1' || !id.includes('__cli-direct__'))
  )) {
    test(
      `${rowId} runs to a pass with zero connected accounts`,
      async () => {
        const row = await replayRow(rowId);

        expect(row.status).toBe('passed');
        expect(row.artifacts.connectedAccountsBefore).toBe('0');
        expect(
          row.turns.flatMap(turn => turn.checks).find(check => check.id === 'no-connection-change')
            ?.passed
        ).toBe(true);
      },
      TIMEOUT
    );
  }

  test(
    'a variant whose user already has a connected account does not run',
    async () => {
      const rowId = rowIds.find(id => id.includes('__no-model__')) ?? '';
      const { root, dir } = copyBundle(rowId);
      const file = join(dir, 'backend.cassette.json');
      const cassette = readJson<Cassette>(file);

      for (const listing of accountListings(cassette)) {
        listing.responseBody = {
          json: {
            ...listing.responseBody?.json,
            total_items: 1,
            items: [{ id: 'ca_existing', status: 'ACTIVE' }],
          },
        };
      }

      writeJson(file, cassette);
      reseal(dir);

      const row = await replayRow(rowId, root);

      expect(row.status).toBe('failed');
      expect(row.statusDetail).toContain('the initial environment does not hold');
      expect(row.turns).toEqual([]);
    },
    TIMEOUT
  );
});
