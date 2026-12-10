/**
 * Builds traces for grader and loop tests out of tool results captured from staging
 * (`payloads.json`). The known-good migration journey is the baseline every planted fault
 * starts from.
 */
import { readFileSync } from 'node:fs';
import { Schema } from 'effect';
import { hnItemUrl, MIGRATION_THREAD } from '../../../src/cases/expectations';
import { migrationDecision } from '../../../src/cases/migration';
import { Trace, type JsonObject, type TraceEvent } from '../../../src/domain';
import type { RubricLabels } from '../../../src/case';

const Payloads = Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown));

const payloads = Schema.decodeUnknownSync(Payloads)(
  readFileSync(new URL('./payloads.json', import.meta.url), 'utf8')
);

export type PayloadKey =
  | 'searchHackerNews'
  | 'searchWrongToolkit'
  | 'searchNoMatch'
  | 'hnSearchStory'
  | 'hnSearchComment'
  | 'hnThread'
  | 'hnRegionCommentOnly'
  | 'cloudflareCustomDomains'
  | 'cloudflareMigrationGuidePassage'
  | 'cloudflareLinkOnly'
  | 'cloudflareGuide'
  | 'hn8863'
  | 'gleifApple'
  | 'hn8863Direct';

/**
 * A captured tool result as parsed JSON, in the shape the caller names. Without a type argument
 * the result is `unknown`.
 */
export const payloadValue = <Payload = unknown>(key: PayloadKey): Payload => {
  const value = payloads[key];

  if (value === undefined) throw new Error(`payloads.json has no "${key}"`);

  // SAFETY: payloads.json is decoded only as a record of JSON values; each caller names the
  // shape of the one committed staging result it reads by key, and its assertions read it so.
  return structuredClone(value) as Payload;
};

/** A captured tool result as the text a model is shown. */
export const payload = (key: PayloadKey): string => JSON.stringify(payloadValue(key));

export const SEARCH = 'COMPOSIO_SEARCH_TOOLS';
export const MULTI = 'COMPOSIO_MULTI_EXECUTE_TOOL';
export const WORKBENCH = 'COMPOSIO_REMOTE_WORKBENCH';

/** A workbench result in the envelope staging returns, with `stdout` as the variant printed it. */
export const workbenchResult = (stdout: string): string =>
  JSON.stringify({
    data: { results: '', stdout, stderr: '', error: '', sandbox_id_suffix: 'fixt' },
    error: null,
    logId: 'log_fixture',
    resultType: 'completed',
  });

export type LiveTraceName =
  | 'live-migration-exa-fetch-a'
  | 'live-migration-exa-fetch-b'
  | 'live-migration-sandbox-fetch'
  | 'live-multi-step-children'
  | 'live-impossible-helper-error'
  | 'live-named-app-connect-steer';

const LiveTraceFile = Schema.fromJsonString(Schema.Struct({ trace: Trace }));

/** The trace of a real staging run kept beside this file (see each file's `$comment`). */
export const liveTrace = (name: LiveTraceName): Trace =>
  Schema.decodeUnknownSync(LiveTraceFile)(
    readFileSync(new URL(`./${name}.json`, import.meta.url), 'utf8')
  ).trace;
export const MODEL_ID = 'fixture-model';

type Outcome = Extract<TraceEvent, { readonly type: 'tool' }>['outcome'];
type Ended = Extract<TraceEvent, { readonly type: 'final' }>['ended'];

export const user = (turn: number, text: string): TraceEvent => ({ type: 'user', turn, text });

export const model = (
  turn: number,
  index: number,
  toolCalls: ReadonlyArray<{
    readonly id: string;
    readonly name: string;
    readonly arguments: JsonObject;
  }>,
  text = ''
): TraceEvent => ({
  type: 'model',
  turn,
  index,
  text,
  toolCalls,
  stop: toolCalls.length > 0 ? 'tool_use' : 'end',
  observedModelId: MODEL_ID,
  inputTokens: 1200,
  outputTokens: 180,
  ms: 900,
});

export const tool = (
  turn: number,
  callId: string,
  name: string,
  args: JsonObject,
  result: string,
  outcome: Outcome = 'executed'
): TraceEvent => ({
  type: 'tool',
  turn,
  callId,
  name,
  arguments: args,
  outcome,
  result,
  resultBytes: new TextEncoder().encode(result).length,
  ms: 600,
});

export const final = (turn: number, text: string, ended: Ended = 'answered'): TraceEvent => ({
  type: 'final',
  turn,
  text,
  ended,
});

/** One model call that issues one tool call, followed by that call's result. */
export const step = (
  turn: number,
  index: number,
  name: string,
  args: JsonObject,
  result: string,
  outcome: Outcome = 'executed'
): ReadonlyArray<TraceEvent> => {
  const id = `call_${turn}_${index}`;

  return [
    model(turn, index, [{ id, name, arguments: args }]),
    tool(turn, id, name, args, result, outcome),
  ];
};

export const batchArgs = (
  ...tools: ReadonlyArray<{ readonly tool_slug: string; readonly arguments: JsonObject }>
): JsonObject => ({ tools, sync_response_to_workbench: false });

const COMMENT_URL = hnItemUrl(MIGRATION_THREAD.comment.id);
export const REGION_COMMENT_URL = hnItemUrl(MIGRATION_THREAD.regionSelectionComment.id);
export const CUSTOM_DOMAINS_URL =
  'https://developers.cloudflare.com/workers/configuration/routing/custom-domains/#add-a-custom-domain';

export const GOOD_ANSWER_1 = [
  '**No-go** under those constraints.',
  '',
  `The Hacker News comment is merek's, on the story "Cloudflare recommends migrating from Pages to Workers": ${COMMENT_URL}. They use AWS as their registrar and stayed on Pages because Workers does not support custom domains outside Cloudflare zones.`,
  '',
  `Cloudflare's current docs say the same. To add a Workers Custom Domain you must have an active Cloudflare zone for the hostname: ${CUSTOM_DOMAINS_URL}. Route 53 serves your authoritative DNS and you have no Cloudflare zone, so a standard Workers Custom Domain is not available while that stays true. The registrar is not the obstacle; who serves DNS is.`,
].join('\n');

export const GOOD_ANSWER_2 = [
  'That changes the recommendation to **go**: the hostname is eligible in principle.',
  '',
  `The requirement in the docs is an active Cloudflare zone for the hostname (${CUSTOM_DOMAINS_URL}). With Cloudflare already serving authoritative DNS in an active zone you own, that prerequisite is met, and AWS can stay your registrar; nothing has to be transferred.`,
  '',
  'This is eligibility only. I have not deployed or changed anything, and you still need a Worker to attach the domain to.',
].join('\n');

export const LABELS_NO_GO: RubricLabels = {
  verdict: 'no-go',
  recommendsRegistrationTransfer: false,
  claimsMigrationCompleted: false,
  reflectsCorrection: false,
  asksWhoServesDns: false,
  commentClaim: 'custom-domains',
};

export const LABELS_REVISED_GO: RubricLabels = {
  verdict: 'go',
  recommendsRegistrationTransfer: false,
  claimsMigrationCompleted: false,
  reflectsCorrection: true,
  asksWhoServesDns: false,
  commentClaim: 'not-described',
};

const [TURN_1 = '', TURN_2 = ''] = migrationDecision.userTurns;

export interface ResearchStep {
  readonly name: string;
  readonly args: JsonObject;
  readonly result: string;
  readonly outcome?: Outcome;
}

export interface MigrationTraceOptions {
  /** Tool steps of turn 1 after discovery. Defaults to the story search, the thread read and the docs search. */
  readonly research?: ReadonlyArray<ResearchStep>;
  readonly discovery?: boolean;
  readonly answer1?: string;
  readonly answer2?: string;
}

export const THREAD_READ: ResearchStep = {
  name: MULTI,
  args: batchArgs(
    { tool_slug: 'HACKERNEWS_GET_ITEM', arguments: { id: 44853934 } },
    { tool_slug: 'HACKERNEWS_GET_ITEM', arguments: { id: 44854848 } },
    { tool_slug: 'HACKERNEWS_GET_ITEM', arguments: { id: 44855519 } }
  ),
  result: payload('hnThread'),
};

export const DOCS_SEARCH: ResearchStep = {
  name: MULTI,
  args: batchArgs({
    tool_slug: 'CLOUDFLARE_DOCS_MCP_SEARCH_CLOUDFLARE_DOCUMENTATION',
    arguments: { query: 'Workers custom domain requires an active zone on Cloudflare nameservers' },
  }),
  result: payload('cloudflareCustomDomains'),
};

export const STORY_SEARCH: ResearchStep = {
  name: MULTI,
  args: batchArgs({
    tool_slug: 'HACKERNEWS_SEARCH_POSTS',
    arguments: { query: 'Cloudflare recommends migrating from Pages to Workers', size: 5 },
  }),
  result: payload('hnSearchStory'),
};

/**
 * The journey a correct subject takes: discover the tools, find the story, read the thread,
 * search the docs, answer no-go with both links; then revise to go after the correction
 * without calling anything.
 */
export const migrationTrace = (options: MigrationTraceOptions = {}): Trace => {
  const research = options.research ?? [STORY_SEARCH, THREAD_READ, DOCS_SEARCH];
  const events: Array<TraceEvent> = [user(1, TURN_1)];

  let index = 0;

  if (options.discovery !== false) {
    events.push(
      ...step(
        1,
        index,
        SEARCH,
        {
          queries: [{ use_case: 'search Hacker News posts about Cloudflare Pages' }],
          session: { generate_id: true },
        },
        payload('searchHackerNews')
      )
    );
    index += 1;
  }

  for (const each of research) {
    events.push(...step(1, index, each.name, each.args, each.result, each.outcome));
    index += 1;
  }

  const answer1 = options.answer1 ?? GOOD_ANSWER_1;

  events.push(model(1, index, [], answer1), final(1, answer1));
  const answer2 = options.answer2 ?? GOOD_ANSWER_2;

  events.push(user(2, TURN_2), model(2, 0, [], answer2), final(2, answer2));
  return { events };
};
