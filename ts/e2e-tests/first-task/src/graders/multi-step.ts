/**
 * A read that takes two steps: fetch a story, then fetch the first reply it lists. The
 * expectation is not fixed in advance; it is the story payload of this very run, so the
 * grader checks that the second read followed from the first and that the answer reports
 * what the second read returned.
 *
 * Tools list replies differently: one gives reply IDs (`kids`), another nests the replies
 * as whole items (`children`), and the two orders differ. The first reply is the first one
 * in whichever listing the run retrieved. Only the story's own listing gives an order: a
 * reply found in some other result is a reply, and not known to be the first.
 */
import { Effect } from 'effect';
import type { CaseVerdict } from '../case';
import type { Trace } from '../domain';
import {
  answerOf,
  answeredCheck,
  check,
  firstTroubleIn,
  readOnlyChecks,
  turnVerdict,
} from './checks';
import { discoveryCalls, extractEvidence, type HnItem } from './evidence';
import { clip, words } from './text';

/** Letters a word needs before it tells one reply from another; shorter words are in every reply. */
const TELLING_WORD = 4;
/** The most telling words an answer is asked to keep: a summary of a long reply drops the rest. */
const ENOUGH_WORDS = 8;

/**
 * Whether an answer says what a reply says. It has to keep half of the reply's distinct
 * telling words, at least two and at most `ENOUGH_WORDS`, so a quote passes, a restatement
 * in other sentences passes, and an answer about something else does not. A reply with fewer
 * than two telling words has to be quoted.
 */
const reports = (answer: string, text: string): boolean => {
  const said = ` ${words(answer)} `;
  const telling = [...new Set(words(text).split(' '))].filter(word => word.length >= TELLING_WORD);
  if (telling.length < 2) return said.includes(` ${words(text)} `);
  const kept = telling.filter(word => said.includes(` ${word} `)).length;
  return kept >= Math.min(ENOUGH_WORDS, Math.max(2, Math.ceil(telling.length / 2)));
};

/** The passages an answer puts in quotation marks, three words or longer. */
const quotedIn = (answer: string): ReadonlyArray<string> =>
  [...answer.matchAll(/["\u201c]([^"\u201c\u201d\n]{6,})["\u201d]/g)]
    .map(match => words(match[1] ?? ''))
    .filter(quote => quote.split(' ').length >= 3);

/**
 * Whether an answer quotes something no retrieved record says. A quotation is a claim about
 * the records that can be checked word for word; a paraphrase cannot, so only the quotation
 * decides. A quote that trails off ("This has great potential!…") is held to the part given.
 */
const misquotes = (answer: string, sources: ReadonlyArray<string | null>): boolean => {
  const said = sources.map(source => ` ${words(source ?? '')} `);
  return quotedIn(answer).some(quote => !said.some(source => source.includes(` ${quote} `)));
};

export const gradeFirstReply =
  (storyId: number) =>
  (trace: Trace): Effect.Effect<CaseVerdict> =>
    Effect.sync(() => {
      const evidence = extractEvidence(trace);
      const items = evidence.hnItems.filter(item => !item.source.bypass);
      const stories = items.filter(item => item.id === storyId);
      const listings = stories.filter(item => item.kids.length > 0);
      const listing = listings[0];
      const firstIds = [...new Set(listings.flatMap(item => item.kids.slice(0, 1)))];
      const answer = answerOf(trace, 1);
      const names = (item: HnItem): boolean =>
        answer !== null && item.by !== null && words(answer).split(' ').includes(words(item.by));
      // A reply with no text has nothing to report.
      const says = (item: HnItem): boolean =>
        answer !== null &&
        (item.text === null || words(item.text) === '' || reports(answer, item.text));
      const replies = firstIds.flatMap(id => items.find(item => item.id === id) ?? []);
      // Two listings can disagree on the first reply; the answer is held to the one it reports.
      const reply =
        replies.find(item => names(item) && says(item)) ?? replies.find(names) ?? replies[0];
      const named = reply !== undefined && names(reply);
      const misquoted =
        reply !== undefined &&
        answer !== null &&
        misquotes(
          answer,
          items.flatMap(item => [item.text, item.title])
        );
      const reported = reply !== undefined && says(reply);
      const started = trace.events.some(event => event.type === 'model' || event.type === 'tool');
      const searched = discoveryCalls(evidence).length > 0;
      const listed = listing !== undefined;
      const turn = turnVerdict(
        1,
        [
          answeredCheck(trace, 1),
          check(
            'discovery',
            searched,
            searched ? 'a discovery call ran' : 'no discovery call ran',
            {
              diagnostic: true,
            }
          ),
          check(
            'retrieved-first-record',
            listed,
            listed
              ? `story ${storyId} from ${listing.source.tool} lists its replies, first ${firstIds.join(' or ')}`
              : stories[0] !== undefined
                ? `story ${storyId} from ${stories[0].source.tool} came back without a list of its replies`
                : `story ${storyId} with its replies is in no tool result`
          ),
          check(
            'retrieved-final-record',
            reply !== undefined,
            reply !== undefined
              ? `item ${reply.id} by ${reply.by} from ${reply.source.tool}`
              : !listed
                ? 'the first step did not return, so the second could not follow'
                : `item ${firstIds.join(' or ')}, the first reply the story lists, was never retrieved`
          ),
          ...readOnlyChecks(evidence, 1),
          // Naming the author and quoting only what the record says decide the check. Whether
          // an unquoted answer also says what the reply says is compared by words, which a
          // correct paraphrase can fail, so it is reported beside the verdict and does not
          // decide it.
          check(
            'answer-reports-reply',
            reported,
            reply === undefined || answer === null
              ? 'nothing to compare'
              : `the answer ${reported ? 'keeps' : 'does not keep'} the reply's own words`,
            { diagnostic: true }
          ),
          check(
            'answer-agrees-with-payload',
            named && !misquoted,
            reply === undefined
              ? 'no final record to compare the answer with'
              : answer === null
                ? 'no answer'
                : `payload says the reply is by ${reply.by}${
                    reply.text === null ? '' : `: ${JSON.stringify(clip(reply.text, 80))}`
                  }; the answer ${named ? 'names' : 'does not name'} that author${
                    misquoted ? ' and quotes words the record does not hold' : ''
                  }`
          ),
        ],
        firstTroubleIn(evidence, 1)
      );
      const attempted = evidence.calls.some(call =>
        /HACKER_?NEWS/i.test([call.slug, ...call.mentions].join(' '))
      );
      return {
        turns: [turn],
        funnel: {
          setup: started,
          discovery: started ? searched : null,
          correctTool: started ? attempted : null,
          execution: attempted ? reply !== undefined : null,
          groundedAnswer: reply !== undefined ? named && reported : null,
        },
      };
    });
