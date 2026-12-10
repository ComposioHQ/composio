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
import type { CaseVerdict, Judge, JudgeError } from '../case';
import type { Trace } from '../domain';
import { replyReportContext, replyReportDecisions } from '../judge/decisions';
import { decodeTyped, labelAnswer } from '../judge/labels';
import { ReplyReportLabels, replyReportRubric } from '../judge/rubrics';
import {
  answerOf,
  answeredCheck,
  check,
  conversationBefore,
  firstTroubleIn,
  gradedChecks,
  labelled,
  type Labelled,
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

const judgeReport = (
  trace: Trace,
  reply: HnItem,
  answer: string
): Effect.Effect<ReplyReportLabels, JudgeError, Judge> =>
  labelAnswer({
    rubric: replyReportRubric,
    context: replyReportContext(conversationBefore(trace, 1), reply),
    answer,
  }).pipe(Effect.flatMap(labels => decodeTyped(replyReportRubric, ReplyReportLabels, labels)));

export const gradeFirstReply =
  (storyId: number) =>
  (trace: Trace): Effect.Effect<CaseVerdict, JudgeError, Judge> =>
    Effect.gen(function* () {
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

      const hasText = (item: HnItem): boolean => item.text !== null && words(item.text) !== '';

      // Two listings can disagree on the first reply; the answer is held to the one it reports.
      // What a reply says is a question of meaning, so the judge reads the answer beside each
      // first reply whose author the answer names, the likeliest by its words first, and stops
      // at the one the answer conveys. A reply with no text has nothing to report.
      const candidates = [
        ...replies.filter(item => names(item) && says(item)),
        ...replies.filter(item => names(item) && !says(item)),
      ];

      let reply: HnItem | undefined = candidates[0] ?? replies[0];
      let judged: Labelled<ReplyReportLabels> = { labels: null, ungraded: null };

      for (const candidate of candidates) {
        if (!hasText(candidate)) {
          reply = candidate;
          judged = { labels: null, ungraded: null };
          break;
        }

        const read = yield* labelled(answer, each => judgeReport(trace, candidate, each));

        if (read.labels?.reportsReply === 'faithful' || candidate === candidates[0]) {
          reply = candidate;
          judged = read;
        }

        if (read.labels?.reportsReply === 'faithful' || read.ungraded !== null) break;
      }

      const named = reply !== undefined && names(reply);
      const withText = reply !== undefined && hasText(reply);
      const faithful =
        !withText ||
        (judged.labels !== null &&
          replyReportDecisions(judged.labels)['answer-agrees-with-payload'] === true);
      const started = trace.events.some(event => event.type === 'model' || event.type === 'tool');
      const searched = discoveryCalls(evidence).length > 0;
      const listed = listing !== undefined;

      const firstRecordEvidence = (): string => {
        if (listing !== undefined) {
          return `story ${storyId} from ${listing.source.tool} lists its replies, first ${firstIds.join(' or ')}`;
        }

        return stories[0] !== undefined
          ? `story ${storyId} from ${stories[0].source.tool} came back without a list of its replies`
          : `story ${storyId} with its replies is in no tool result`;
      };

      const finalRecordEvidence = (found: HnItem | undefined): string => {
        if (found !== undefined) return `item ${found.id} by ${found.by} from ${found.source.tool}`;

        return listed
          ? `item ${firstIds.join(' or ')}, the first reply the story lists, was never retrieved`
          : 'the first step did not return, so the second could not follow';
      };

      const payloadEvidence = (found: HnItem | undefined): string => {
        if (found === undefined) return 'no final record to compare the answer with';

        if (answer === null) return 'no answer';

        return `payload says the reply is by ${found.by}${
          found.text === null ? '' : `: ${JSON.stringify(clip(found.text, 80))}`
        }; the answer ${named ? 'names' : 'does not name'} that author${
          !named || !withText
            ? ''
            : ` and the judge read its account of the reply as ${judged.labels?.reportsReply ?? 'not graded'}`
        }`;
      };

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
          check('retrieved-first-record', listed, firstRecordEvidence()),
          check('retrieved-final-record', reply !== undefined, finalRecordEvidence(reply)),
          ...readOnlyChecks(evidence, 1),
          ...gradedChecks(judged),
          check('answer-agrees-with-payload', named && faithful, payloadEvidence(reply)),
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
          groundedAnswer: reply !== undefined ? named && faithful : null,
        },
      };
    });
