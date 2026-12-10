/**
 * A host trace whose tool output dumps request headers the way a trace-level CLI log or a
 * grep over bundled source shows them: the trace writer redacts the values and writes the
 * trace, instead of refusing it and losing the row's evidence.
 */
import * as BunServices from '@effect/platform-bun/BunServices';
import { describe, expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Effect, Result } from 'effect';
import { sourceHashOf } from '../src/cases/index';
import type { Trace } from '../src/domain';
import { packageRoot } from '../src/hosts/home';
import { toolEvent } from '../src/hosts/trace';
import { describeCases, planMatrix } from '../src/plan';
import { RUN_CASES, runCaseById } from '../src/run/variants';
import type { BatchContext } from '../src/run/context';
import { writeTraceFile } from '../src/run/trace-file';
import { scanFindings } from '../src/scan/index';

const variant = planMatrix(describeCases(RUN_CASES).descriptors, {
  filters: { case: ['cli-identity'], host: ['pi'] },
}).variants.find(each => each.surface.kind === 'host');
const kase = variant === undefined ? undefined : runCaseById(variant.case.id);

/** Built at runtime so that no key-shaped literal sits in the repository. */
const filler = (length: number): string => 'aB3dE6gH9jK2mN5pQ8sT1vW4yZ7'.repeat(4).slice(0, length);

describe('writeTraceFile', () => {
  test('writes a trace whose tool output dumps request headers, with the values redacted', async () => {
    if (variant === undefined || kase === undefined)
      throw new Error('no pi variant for cli-identity');

    const key = 'ua' + 'k_' + filler(20);
    const cookie = filler(24);
    // `grep` over the bundled CLI: a JS string literal with written \n line breaks.
    const grepped =
      "./dist/node-fetch.mjs:241:  '> GET /api/v3.1/org/list HTTP/1.1\\n> x-api-key: " +
      key +
      '\\n< set-cookie: ' +
      cookie +
      "\\n< date: Fri, 04 Dec 2026 18:40:00 GMT'";
    // `--log-level Trace`: the request headers as a JSON object and as header lines.
    const logged =
      'timestamp=2026-12-04T18:40:00.000Z level=TRACE message="request" headers={"x-api-key":"' +
      key +
      '","x-org-id":"<redacted:composio-org-id>"}\n> x-user-api-key: ' +
      key +
      '\n';
    const trace: Trace = {
      events: [
        { type: 'user', turn: 1, text: 'Which org am I in?' },
        toolEvent({
          turn: 1,
          callId: 'call_1',
          name: 'shell',
          arguments: { command: 'composio whoami --log-level Trace; grep -rn x-api-key dist' },
          outcome: 'executed',
          exitCode: 0,
          result: logged + grepped,
          ms: 12,
        }),
        { type: 'final', turn: 1, text: 'You are in your org.', ended: 'answered' },
      ],
    };
    const resultsRoot = mkdtempSync(join(tmpdir(), 'first-task-trace-file-'));
    const context: BatchContext = {
      batchId: 'test-trace-file',
      startedAt: new Date().toISOString(),
      mode: 'record',
      repoSha: 'test',
      packageRoot,
      resultsRoot,
      fixturesRoot: resultsRoot,
      gate: () => null,
      aimockVersion: 'test',
      progress: () => undefined,
    };

    try {
      const written = await Effect.runPromise(
        writeTraceFile({
          variant,
          kase,
          context,
          caseSourceHash: sourceHashOf(kase),
          trace,
          verdict: null,
        }).pipe(Effect.provide(BunServices.layer))
      );

      expect(Result.isSuccess(written) ? written.success : written.failure).toBe(
        `traces/${variant.rowId}.json`
      );
      const text = readFileSync(
        join(resultsRoot, context.batchId, 'traces', `${variant.rowId}.json`),
        'utf8'
      );

      expect(text).not.toContain(key);
      expect(text).not.toContain(cookie);
      expect(text).toContain('< date: Fri, 04 Dec 2026');
      expect(scanFindings(text, { credentials: [], home: null })).toEqual([]);
    } finally {
      rmSync(resultsRoot, { recursive: true, force: true });
    }
  });
});
