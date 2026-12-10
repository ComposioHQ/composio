/** Reads a captured or extended host event stream and parses it with that host's own parser. */
import type { Trace } from '../../../src/domain';
import { parseAgyStream } from '../../../src/hosts/agy-stream';
import { parseClaudeStream } from '../../../src/hosts/claude-stream';
import { parseCodexStream } from '../../../src/hosts/codex-stream';
import { parsePiStream } from '../../../src/hosts/pi-stream';
import type { ParsedTurn } from '../../../src/hosts/trace';

export type FixtureHost = 'claude' | 'codex' | 'pi' | 'agy';

const PARSERS: Record<FixtureHost, (lines: ReadonlyArray<string>, turn: number) => ParsedTurn> = {
  claude: parseClaudeStream,
  codex: parseCodexStream,
  pi: parsePiStream,
  agy: parseAgyStream,
};

/**
 * The streams beside this file whose names carry no `-turn-` are the captured ones with the
 * shell commands replaced: the envelope (session start, usage, result) is what the host printed,
 * and each `composio` command carries the exit status and message the CLI answers with.
 */
export const parsedStream = async (host: FixtureHost, name: string): Promise<ParsedTurn> => {
  const text = await Bun.file(`${import.meta.dir}/${host}-${name}.jsonl`).text();

  return PARSERS[host](text.split('\n'), 1);
};

export const traceOfStream = async (host: FixtureHost, name: string): Promise<Trace> => ({
  events: (await parsedStream(host, name)).events,
});
