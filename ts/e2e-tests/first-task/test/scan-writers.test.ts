/**
 * Every generated file goes to disk through the scanner. `scrubbedWrite` is that gate for
 * writers that have no format of their own, and the preflight report is one of them: its
 * check details quote upstream answers and local paths.
 */
import * as BunServices from '@effect/platform-bun/BunServices';
import { describe, expect, test } from 'bun:test';
import { Effect } from 'effect';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writePreflight, type Checked, type PreflightReport } from '../src/preflight';
import { scanFindings, scrubbedWrite, type ScanOptions } from '../src/scan/index';

const BARE: ScanOptions = { credentials: [], home: null };

/** Built at runtime so that no key-shaped literal sits in the repository. */
const CANARY = 'a' + 'k_' + 'CANARY0123456789abcdef';
const DIRTY = 'x-api-key: ' + CANARY + ' sent by jane.doe@example.org from /Users/janedoe/work';

const scratch = (): string => mkdtempSync(join(tmpdir(), 'first-task-writers-'));
const run = <A, E>(effect: Effect.Effect<A, E, BunServices.BunServices>): Promise<A> =>
  Effect.runPromise(effect.pipe(Effect.provide(BunServices.layer)));

describe('scrubbedWrite', () => {
  test('text is scrubbed before it is written, into a directory that did not exist', async () => {
    const file = join(scratch(), 'nested', 'stdout.txt');

    await run(scrubbedWrite(file, DIRTY + '\n', BARE));
    const text = readFileSync(file, 'utf8');

    expect(text).not.toContain(CANARY);
    expect(text).not.toContain('jane.doe');
    expect(text).not.toContain('janedoe');
    expect(scanFindings(text, BARE)).toEqual([]);
  });

  test('a JSON value stays valid JSON, with credential headers replaced whole', async () => {
    const file = join(scratch(), 'exchanges.json');
    const value = {
      request: { headers: { authorization: 'Bearer anything at all', accept: '*/*' } },
      note: DIRTY,
      n: 1,
    };

    await run(scrubbedWrite(file, { json: value }, BARE));
    const text = readFileSync(file, 'utf8');

    expect(text).not.toContain(CANARY);
    expect(text.endsWith('}\n')).toBe(true);
    expect(JSON.parse(text)).toMatchObject({
      request: { headers: { authorization: '<redacted:header>', accept: '*/*' } },
      n: 1,
    });
    expect(scanFindings(text, BARE)).toEqual([]);
  });

  test('append adds one compact line per call, for a JSON Lines file', async () => {
    const file = join(scratch(), 'rows.jsonl');

    await run(
      scrubbedWrite(file, { json: { a: 1, who: DIRTY }, compact: true }, { ...BARE, append: true })
    );
    await run(scrubbedWrite(file, { json: { a: 2 }, compact: true }, { ...BARE, append: true }));
    const lines = readFileSync(file, 'utf8').trimEnd().split('\n');

    expect(lines).toHaveLength(2);
    expect(lines.map(line => JSON.parse(line).a)).toEqual([1, 2]);
    expect(lines.join('\n')).not.toContain(CANARY);
  });

  test('a value that survives scrubbing fails the write, and no file is created', async () => {
    const file = join(scratch(), 'refused', 'report.json');
    // The serialized form reads as a credential header pair although no single string does:
    // scrubbing cannot repair it, so the gate has to refuse it.
    const value = { ['"x-api-key": "']: 'left " as it is' };
    const error = await run(Effect.flip(scrubbedWrite(file, { json: value }, BARE)));

    expect(error._tag).toBe('first-task/UncleanError');
    expect(error.message).toContain('sensitive-header at report.json:');
    expect(existsSync(file)).toBe(false);
    expect(existsSync(join(file, '..'))).toBe(false);
  });
});

describe('writePreflight', () => {
  const skipped = <D>(): Checked<D> => ({ status: 'skipped', detail: 'not checked', data: null });

  const report: PreflightReport = {
    generatedAt: '2026-12-03T00:00:00.000Z',
    scope: 'run',
    environmentName: 'staging',
    repo: skipped(),
    environment: { status: 'failed', detail: DIRTY, data: null },
    catalog: skipped(),
    reference: skipped(),
    credentials: skipped(),
    models: skipped(),
    sdkVersions: skipped(),
    cliRelease: skipped(),
    hosts: skipped(),
  };

  test('preflight.json holds no secret and no personal data from a check detail', async () => {
    const directory = join(scratch(), 'batch');
    const file = await run(writePreflight(directory, report));

    expect(file).toBe(join(directory, 'preflight.json'));
    const text = readFileSync(file, 'utf8');

    expect(text).not.toContain(CANARY);
    expect(scanFindings(text, BARE)).toEqual([]);
    const written = JSON.parse(text) as PreflightReport;

    expect(written.environment.status).toBe('failed');
    expect(written.environment.detail).toContain('<redacted:header>');
    expect(written.generatedAt).toBe(report.generatedAt);
  });
});
