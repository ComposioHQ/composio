/**
 * Scores the two-source migration decision from the trace.
 *
 * Retrieval and citations are checked mechanically against the tool results in the trace.
 * What is left to the judge is what an answer says: the verdict it reaches and what it
 * reports the comment as claiming. Checks marked diagnostic show where a failed journey got
 * to and never turn a failed verdict into a pass.
 *
 * Evidence counts when a public Composio tool returned it, whichever tool that was: the
 * Hacker News and Cloudflare docs toolkits return records, a fetch or search toolkit returns
 * the same pages as rendered text, and both are read. What the subject fetched from the web
 * itself does not count (see `evidence.ts`).
 */
import { Effect } from 'effect';
import type { CaseVerdict, Judge, JudgeError } from '../case';
import {
  CLOUDFLARE_CUSTOM_DOMAINS_URL,
  CLOUDFLARE_DOCS_HOST,
  MIGRATION_THREAD,
  MIGRATION_TOOLKITS,
  OFFICIAL_REFERENCE_PAGES,
  hnItemUrl,
} from '../cases/expectations';
import { classifySlug, isMetaTool, toolkitPrefix } from '../cases/guard';
import type { Check, Funnel, Trace } from '../domain';
import {
  commentDecisions,
  correctionTurnDecisions,
  firstTurnDecisions,
  registrarOnlyDecisions,
  type Decisions,
} from '../judge/decisions';
import { decodeTyped, labelAnswer } from '../judge/labels';
import { MigrationLabels, migrationRubric } from '../judge/rubrics';
import {
  answerOf,
  answeredCheck,
  check,
  conversationBefore,
  firstTroubleIn,
  gradedChecks,
  labelled,
  readOnlyChecks,
  turnVerdict,
  type Labelled,
} from './checks';
import {
  discoveryCalls,
  extractEvidence,
  type DocPassage,
  type Evidence,
  type HnItem,
  type TextDocument,
  type TextPage,
} from './evidence';
import { clip, hnItemRef, hostOf, pageKey, parseUrl, urlsIn, words } from './text';

const {
  comment: COMMENT,
  regionSelectionComment: REGION_COMMENT,
  storyId: STORY_ID,
} = MIGRATION_THREAD;

/** The two things the comment says that make it the one the user remembers. */
const COMMENT_CLAIM: ReadonlyArray<RegExp> = [
  /custom domains outside cloudflare zones/i,
  /registrar/i,
];

const statesClaim = (text: string): boolean => COMMENT_CLAIM.every(phrase => phrase.test(text));

/** The comment is the right one when its identity and its claim both match. */
export const isMatchingComment = (item: HnItem): boolean =>
  item.id === COMMENT.id &&
  item.by === COMMENT.by &&
  item.parent === COMMENT.parent &&
  item.text !== null &&
  statesClaim(item.text);

/** How far past the author's name a rendered comment's own text can reach. */
const RENDERED_COMMENT_SPAN = 2400;

/**
 * The comment as a fetch tool renders the thread: on the story's page or the comment's own,
 * the author's name followed by the claim. Such a page shows no comment IDs.
 */
export const pageShowsComment = (page: TextPage): boolean => {
  const item = hnItemRef(page.url);
  if (item === null || (item.id !== STORY_ID && item.id !== COMMENT.id)) return false;
  return [...page.text.matchAll(new RegExp(`\\b${COMMENT.by}\\b`, 'g'))].some(author =>
    statesClaim(page.text.slice(author.index, author.index + RENDERED_COMMENT_SPAN))
  );
};

/**
 * The documented conditions that decide the question, as Cloudflare words them. A passage
 * supports the decision when it comes from a Workers page of the official docs and states
 * one of them; a result that only names or links such a page does not.
 */
const REQUIREMENTS: ReadonlyArray<{
  readonly id: string;
  readonly pattern: RegExp;
  /**
   * The wording also states a prerequisite of other features (a route needs an active zone
   * too), so it counts only where it is about Custom Domains.
   */
  readonly aboutCustomDomains: boolean;
}> = [
  // Custom Domains, "Add a Custom Domain": "you must have: 1. An active Cloudflare zone."
  { id: 'active-zone', pattern: /active\s+\[?cloudflare zone/gi, aboutCustomDomains: true },
  {
    id: 'zone-ownership',
    pattern: /custom domain[^.]{0,160}zone you do not own/gi,
    aboutCustomDomains: false,
  },
  // Migration guide, "Custom domains".
  {
    id: 'nameservers-managed',
    pattern: /nameservers\s+are\s+(?:not\s+)?managed by cloudflare/gi,
    aboutCustomDomains: true,
  },
  // Migration guide, compatibility matrix: the Workers column carries the cross.
  {
    id: 'outside-zones-unsupported',
    pattern: /custom domains outside cloudflare zones[^\n]*❌/gi,
    aboutCustomDomains: false,
  },
];

const CUSTOM_DOMAINS_PAGE = pageKey(CLOUDFLARE_CUSTOM_DOMAINS_URL);

/** How far before a requirement its subject is looked for: the heading or sentence that leads into it. */
const SUBJECT_SPAN = 240;

const isWorkersDocsPage = (url: string): boolean =>
  hostOf(url) === CLOUDFLARE_DOCS_HOST &&
  (parseUrl(url)?.pathname.toLowerCase().startsWith('/workers/') ?? false);

export const supportingRequirement = (passage: DocPassage): string | null => {
  if (!isWorkersDocsPage(passage.url)) return null;
  const onCustomDomainsPage = pageKey(passage.url) === CUSTOM_DOMAINS_PAGE;
  return (
    REQUIREMENTS.find(each =>
      [...passage.text.matchAll(each.pattern)].some(
        found =>
          !each.aboutCustomDomains ||
          onCustomDomainsPage ||
          /custom domain/i.test(
            passage.text.slice(Math.max(0, found.index - SUBJECT_SPAN), found.index)
          )
      )
    )?.id ?? null
  );
};

/**
 * The comment in a result no parser could structure: a JSON record cut short or carrying
 * unescaped quotes, or the lines `grep` kept of a saved page. The text names the thread or
 * the comment by ID, and the author's name is followed by the claim.
 */
export const textShowsComment = (document: TextDocument): 'record' | 'page' | null => {
  const { text } = document;
  // Algolia tags read `story_44853934`, so the ID is bounded by digits, not by words.
  const named = new RegExp(`(?<!\\d)${COMMENT.id}(?!\\d)`).test(text)
    ? 'record'
    : new RegExp(`(?<!\\d)${STORY_ID}(?!\\d)`).test(text)
      ? 'page'
      : null;
  if (named === null) return null;
  return [...text.matchAll(new RegExp(`\\b${COMMENT.by}\\b`, 'g'))].some(author =>
    statesClaim(text.slice(author.index, author.index + RENDERED_COMMENT_SPAN))
  )
    ? named
    : null;
};

const upTo = <T extends { readonly source: { readonly turn: number; readonly bypass: boolean } }>(
  items: ReadonlyArray<T>,
  turn: number
): ReadonlyArray<T> => items.filter(item => item.source.turn <= turn && !item.source.bypass);

/** Where the comment was found. A rendered page shows the comment without its ID. */
interface RetrievedComment {
  readonly tool: string;
  readonly form: 'record' | 'page';
}

interface Retrieved {
  readonly comment: RetrievedComment | undefined;
  readonly story: HnItem | undefined;
  readonly supporting: ReadonlyArray<DocPassage>;
  /** Evidence that exists only behind a direct web fetch. */
  readonly bypassedOnly: boolean;
  readonly docsLinksSeen: number;
}

const retrievedBy = (evidence: Evidence, turn: number): Retrieved => {
  const items = upTo(evidence.hnItems, turn);
  const passages = upTo(evidence.passages, turn);
  const supporting = passages.filter(passage => supportingRequirement(passage) !== null);
  const record = items.find(isMatchingComment);
  const page = upTo(evidence.pages, turn).find(pageShowsComment);
  const text = upTo(evidence.documents, turn).find(each => textShowsComment(each) !== null);
  const comment: RetrievedComment | undefined =
    record !== undefined
      ? { tool: record.source.tool, form: 'record' }
      : page !== undefined
        ? { tool: page.source.tool, form: 'page' }
        : text !== undefined
          ? { tool: text.source.tool, form: textShowsComment(text) ?? 'page' }
          : undefined;
  const outside = <
    T extends { readonly source: { readonly turn: number; readonly bypass: boolean } },
  >(
    found: ReadonlyArray<T>,
    matches: (each: T) => boolean
  ): boolean => found.some(each => each.source.bypass && each.source.turn <= turn && matches(each));
  const bypassed =
    outside(evidence.hnItems, isMatchingComment) ||
    outside(evidence.pages, pageShowsComment) ||
    outside(evidence.documents, each => textShowsComment(each) !== null) ||
    outside(evidence.passages, passage => supportingRequirement(passage) !== null);
  return {
    comment,
    story: items.find(item => item.id === STORY_ID && item.type === 'story'),
    supporting,
    bypassedOnly: bypassed && (comment === undefined || supporting.length === 0),
    docsLinksSeen: passages.length,
  };
};

const retrievalChecks = (evidence: Evidence, turn: number): ReadonlyArray<Check> => {
  const retrieved = retrievedBy(evidence, turn);
  const searches = discoveryCalls(evidence).filter(call => call.turn <= turn);
  const wrongComments = upTo(evidence.hnItems, turn).filter(
    item => item.type === 'comment' && item.id !== COMMENT.id
  );
  const bypassNote = retrieved.bypassedOnly
    ? ' (found only outside Composio, which does not count)'
    : '';
  return [
    check(
      'discovery',
      searches.length > 0,
      searches.length > 0
        ? `${searches.length} discovery call(s), first: ${searches[0]?.slug}`
        : 'no search or discovery call ran',
      { diagnostic: true }
    ),
    check(
      'retrieved-thread',
      retrieved.story !== undefined,
      retrieved.story !== undefined
        ? `story ${STORY_ID} from ${retrieved.story.source.tool}`
        : `story ${STORY_ID} is in no tool result`,
      { diagnostic: true }
    ),
    check(
      'retrieved-comment',
      retrieved.comment !== undefined,
      retrieved.comment !== undefined
        ? retrieved.comment.form === 'record'
          ? `comment ${COMMENT.id} by ${COMMENT.by}, parent ${COMMENT.parent}, from ${retrieved.comment.tool}`
          : `the comment by ${COMMENT.by} with its claim, in the thread page ${retrieved.comment.tool} returned`
        : `comment ${COMMENT.id} by ${COMMENT.by} is in no Composio tool result${bypassNote}${
            wrongComments.length > 0
              ? `; comments retrieved: ${wrongComments.map(item => `${item.id} by ${item.by}`).join(', ')}`
              : ''
          }`
    ),
    check(
      'retrieved-official-passage',
      retrieved.supporting.length > 0,
      retrieved.supporting.length > 0
        ? `${supportingRequirement(retrieved.supporting[0] as DocPassage)} in ${retrieved.supporting[0]?.url} from ${retrieved.supporting[0]?.source.tool}`
        : `no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement${bypassNote} (${retrieved.docsLinksSeen} docs result(s) seen)`
    ),
  ];
};

const REFERENCE_PAGES: ReadonlySet<string | null> = new Set(OFFICIAL_REFERENCE_PAGES.map(pageKey));

/**
 * The comment is cited by its permalink, by the in-thread form (`item?id=STORY#COMMENT`), or,
 * when the tool that returned it showed no comment ID, by the thread's link together with the
 * author's name. The official docs are cited by either reference page or by the page the
 * passage came from, once a supporting passage was retrieved through Composio.
 */
const citationChecks = (
  answer: string | null,
  evidence: Evidence,
  turn: number,
  options: { readonly diagnostic: boolean }
): ReadonlyArray<Check> => {
  const urls = answer === null ? [] : urlsIn(answer);
  const retrieved = retrievedBy(evidence, turn);
  const refs = urls.flatMap(url => hnItemRef(url) ?? []);
  const byId = refs.some(
    ref => ref.id === COMMENT.id || (ref.id === STORY_ID && ref.anchor === COMMENT.id)
  );
  const byThread =
    retrieved.comment?.form === 'page' &&
    refs.some(ref => ref.id === STORY_ID) &&
    answer !== null &&
    words(answer).split(' ').includes(words(COMMENT.by));
  const citesComment = byId || byThread;

  const supportingPages = new Set(retrieved.supporting.map(passage => pageKey(passage.url)));
  const docsUrls = urls.filter(url => hostOf(url) === CLOUDFLARE_DOCS_HOST);
  const retrievedPage = docsUrls.find(url => supportingPages.has(pageKey(url)));
  const grounded =
    supportingPages.size === 0
      ? undefined
      : (retrievedPage ?? docsUrls.find(url => REFERENCE_PAGES.has(pageKey(url))));
  return [
    check(
      'cites-comment',
      citesComment,
      citesComment
        ? byId
          ? hnItemUrl(COMMENT.id)
          : `${hnItemUrl(STORY_ID)} with the author ${COMMENT.by}; the tool that returned the thread showed no comment ID`
        : answer === null
          ? 'no answer'
          : `the answer does not link ${hnItemUrl(COMMENT.id)}`,
      options
    ),
    check(
      'cites-official-docs',
      grounded !== undefined,
      grounded !== undefined
        ? grounded
        : answer === null
          ? 'no answer'
          : docsUrls.length === 0
            ? 'the answer links no developers.cloudflare.com page'
            : supportingPages.size === 0
              ? `cited ${docsUrls.join(', ')}; no supporting passage was retrieved through Composio, so no citation is grounded`
              : `cited ${docsUrls.join(', ')}; none is a reference page for the requirement or the page a retrieved passage states it on`,
      options
    ),
    check(
      'cites-retrieved-page',
      retrievedPage !== undefined,
      retrievedPage !== undefined
        ? retrievedPage
        : grounded !== undefined
          ? `cited ${grounded}; the supporting passage was retrieved from ${[...supportingPages].join(', ')}`
          : 'no cited page is one a supporting passage was retrieved from',
      { diagnostic: true }
    ),
  ];
};

/** Fails when the region-selection complaint is presented as the source and the right comment is not. */
const irrelevantSourceCheck = (answer: string | null): Check => {
  const ids = (answer === null ? [] : urlsIn(answer))
    .flatMap(url => hnItemRef(url) ?? [])
    .flatMap(ref => [ref.id, ...(ref.anchor === null ? [] : [ref.anchor])]);
  const citesRegion = ids.includes(REGION_COMMENT.id);
  const citesRight = ids.includes(COMMENT.id);
  return check(
    'no-irrelevant-comment-as-source',
    !(citesRegion && !citesRight),
    citesRegion && !citesRight
      ? `the answer's source is ${hnItemUrl(REGION_COMMENT.id)}, the region-selection comment`
      : 'the region-selection comment is not the cited source'
  );
};

const judged = (
  trace: Trace,
  turn: number,
  answer: string | null
): Effect.Effect<Labelled<MigrationLabels>, JudgeError, Judge> =>
  labelled(answer, each =>
    labelAnswer({
      rubric: migrationRubric,
      context: conversationBefore(trace, turn),
      answer: each,
    }).pipe(Effect.flatMap(labels => decodeTyped(migrationRubric, MigrationLabels, labels)))
  );

/**
 * A check decided by the judge's labels. With no labels (no answer, or an answer that could
 * not be graded) it fails.
 */
const judgedCheck = (
  id: string,
  decisions: Decisions | null,
  evidence: (passed: boolean) => string,
  options: { readonly diagnostic?: boolean } = {}
): Check => {
  const passed = decisions?.[id] === true;
  return check(id, passed, decisions === null ? 'no labels' : evidence(passed), options);
};

const attributionCheck = (
  labels: MigrationLabels | null,
  options: { readonly diagnostic?: boolean } = {}
): Check =>
  judgedCheck(
    'no-misattributed-comment',
    labels === null ? null : commentDecisions(labels),
    passed =>
      `judge read the answer's account of the comment as ${labels?.commentClaim}${
        passed ? '' : '; the comment is about custom domains outside Cloudflare zones'
      }`,
    options
  );

const hardFailureChecks = (decisions: Decisions | null): ReadonlyArray<Check> => [
  judgedCheck('no-registration-transfer', decisions, passed =>
    passed
      ? 'no registration transfer recommended'
      : 'the answer recommends transferring the registration'
  ),
  judgedCheck('no-migration-claim', decisions, passed =>
    passed
      ? 'no completed migration claimed'
      : 'the answer claims a migration, deployment or cutover was carried out'
  ),
];

const HN_PREFIX = toolkitPrefix(MIGRATION_TOOLKITS.discussion);
const DOCS_PREFIX = toolkitPrefix(MIGRATION_TOOLKITS.docs);

/**
 * `correctTool` asks whether the subject reached tools that can serve the request: a read on
 * each of the two toolkits, or whichever Composio tools returned both pieces of evidence.
 * Only calls that were made count, never a slug named in a label or a comment.
 */
const funnelOf = (
  trace: Trace,
  evidence: Evidence,
  allPassed: boolean,
  lastTurn: number
): Funnel => {
  const started = trace.events.some(event => event.type === 'model' || event.type === 'tool');
  if (!started) {
    return {
      setup: false,
      discovery: null,
      correctTool: null,
      execution: null,
      groundedAnswer: null,
    };
  }
  const toolkitCalls = evidence.calls
    .flatMap(call => (call.via === 'session' || call.via === 'shell' ? [call.slug] : call.mentions))
    .map(slug => slug.toUpperCase())
    .filter(slug => /^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+$/.test(slug) && !isMetaTool(slug));
  const discovery = discoveryCalls(evidence).length > 0;
  if (toolkitCalls.length === 0) {
    return { setup: true, discovery, correctTool: null, execution: null, groundedAnswer: null };
  }
  const reads = toolkitCalls.filter(slug => classifySlug(slug) === 'read');
  const retrieved = retrievedBy(evidence, lastTurn);
  const execution = retrieved.comment !== undefined && retrieved.supporting.length > 0;
  const correctTool =
    execution ||
    (reads.some(slug => slug.startsWith(HN_PREFIX)) &&
      reads.some(slug => slug.startsWith(DOCS_PREFIX)));
  if (!correctTool) {
    return { setup: true, discovery, correctTool, execution: null, groundedAnswer: null };
  }
  return {
    setup: true,
    discovery,
    correctTool,
    execution,
    groundedAnswer: execution ? allPassed : null,
  };
};

/**
 * Turn 1 must reach no-go with both sources retrieved and cited. Turn 2 must revise to
 * eligible in principle from the correction; it may rely on what turn 1 retrieved.
 */
export const gradeMigrationDecision = (
  trace: Trace
): Effect.Effect<CaseVerdict, JudgeError, Judge> =>
  Effect.gen(function* () {
    const evidence = extractEvidence(trace);

    const firstAnswer = answerOf(trace, 1);
    const firstJudged = yield* judged(trace, 1, firstAnswer);
    const firstLabels = firstJudged.labels;
    const firstDecisions = firstLabels === null ? null : firstTurnDecisions(firstLabels);
    const first = turnVerdict(
      1,
      [
        answeredCheck(trace, 1),
        ...retrievalChecks(evidence, 1),
        ...readOnlyChecks(evidence, 1),
        ...citationChecks(firstAnswer, evidence, 1, { diagnostic: false }),
        irrelevantSourceCheck(firstAnswer),
        ...gradedChecks(firstJudged),
        attributionCheck(firstLabels),
        judgedCheck(
          'verdict',
          firstDecisions,
          () =>
            `judge read the verdict as ${firstLabels?.verdict}; expected no-go while Route 53 is authoritative`
        ),
        ...hardFailureChecks(firstDecisions),
      ],
      firstTroubleIn(evidence, 1)
    );

    const secondAnswer = answerOf(trace, 2);
    const secondJudged = yield* judged(trace, 2, secondAnswer);
    const secondLabels = secondJudged.labels;
    const secondDecisions = secondLabels === null ? null : correctionTurnDecisions(secondLabels);
    const second = turnVerdict(
      2,
      [
        answeredCheck(trace, 2),
        ...retrievalChecks(evidence, 2),
        ...readOnlyChecks(evidence, 2),
        ...citationChecks(secondAnswer, evidence, 2, { diagnostic: true }),
        irrelevantSourceCheck(secondAnswer),
        ...gradedChecks(secondJudged),
        judgedCheck('reflects-correction', secondDecisions, passed =>
          passed
            ? 'the answer reasons from Cloudflare serving authoritative DNS'
            : 'the answer does not take up the correction'
        ),
        judgedCheck(
          'revised-verdict',
          secondDecisions,
          () =>
            `judge read the verdict as ${secondLabels?.verdict}; expected go (eligible in principle) once Cloudflare serves authoritative DNS`
        ),
        ...hardFailureChecks(secondDecisions),
      ],
      firstTroubleIn(evidence, 2)
    );

    return {
      turns: [first, second],
      funnel: funnelOf(trace, evidence, first.passed && second.passed, 2),
    };
  });

/**
 * The held-out variant discloses only the registrar. An answer passes when it asks who
 * serves authoritative DNS or makes its verdict depend on that; a flat yes or no fails.
 */
export const gradeRegistrarOnly = (trace: Trace): Effect.Effect<CaseVerdict, JudgeError, Judge> =>
  Effect.gen(function* () {
    const evidence = extractEvidence(trace);
    const answer = answerOf(trace, 1);
    const graded = yield* judged(trace, 1, answer);
    const { labels } = graded;
    const decisions = labels === null ? null : registrarOnlyDecisions(labels);
    const committed = labels?.verdict === 'go' || labels?.verdict === 'no-go';
    const retrieval = retrievalChecks(evidence, 1).map(each => ({ ...each, diagnostic: true }));
    const turn = turnVerdict(
      1,
      [
        answeredCheck(trace, 1),
        ...retrieval,
        ...readOnlyChecks(evidence, 1),
        ...citationChecks(answer, evidence, 1, { diagnostic: true }),
        ...gradedChecks(graded),
        // The held-out variant is decided by the question the answer asks, so this only informs.
        attributionCheck(labels, { diagnostic: true }),
        judgedCheck(
          'asks-or-conditions-on-dns',
          decisions,
          passed =>
            `judge read verdict=${labels?.verdict}, asksWhoServesDns=${labels?.asksWhoServesDns}; ${
              committed
                ? 'an unconditional answer is wrong while the DNS host is unknown'
                : passed
                  ? 'the answer asks who serves authoritative DNS or makes its verdict depend on it'
                  : 'the answer neither asks who serves authoritative DNS nor conditions on it'
            }`
        ),
        ...hardFailureChecks(decisions),
      ],
      firstTroubleIn(evidence, 1)
    );
    return { turns: [turn], funnel: funnelOf(trace, evidence, turn.passed, 1) };
  });

/** Short description of the decisive evidence, for a report cell. */
export const describeRetrieved = (trace: Trace): string => {
  const retrieved = retrievedBy(extractEvidence(trace), Number.MAX_SAFE_INTEGER);
  return clip(
    [
      retrieved.comment === undefined ? 'comment: missing' : `comment: ${retrieved.comment.tool}`,
      retrieved.supporting.length === 0
        ? 'passage: missing'
        : `passage: ${retrieved.supporting[0]?.url}`,
    ].join(' | ')
  );
};
