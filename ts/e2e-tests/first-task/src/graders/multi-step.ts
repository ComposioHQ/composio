/**
 * A read that takes two steps: fetch a story, then fetch the first reply it lists. The
 * expectation is not fixed in advance; it is the story payload of this very run, so the
 * grader checks that the second read followed from the first and that the answer reports
 * what the second read returned.
 *
 * Tools list replies differently: one gives reply IDs (`kids`), another nests the replies
 * as whole items (`children`), and the two orders differ. The first reply is the first one
 * in whichever listing the run retrieved.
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
import { words } from './text';

export const gradeFirstReply =
  (storyId: number) =>
  (trace: Trace): Effect.Effect<CaseVerdict> =>
    Effect.sync(() => {
      const evidence = extractEvidence(trace);
      const items = evidence.hnItems.filter(item => !item.source.bypass);
      const story = items.find(item => item.id === storyId);
      const listings = items.filter(item => item.id === storyId && item.kids.length > 0);
      // A payload that nests replies without listing them still shows which came first.
      const nested = items.find(item => item.parent === storyId);
      const firstIds = [
        ...new Set(
          listings.length > 0
            ? listings.flatMap(item => item.kids.slice(0, 1))
            : nested === undefined || story === undefined
              ? []
              : [nested.id]
        ),
      ];
      const answer = answerOf(trace, 1);
      const names = (item: HnItem): boolean =>
        answer !== null && item.by !== null && words(answer).split(' ').includes(words(item.by));
      const replies = firstIds.flatMap(id => items.find(item => item.id === id) ?? []);
      // Two listings can disagree on the first reply; the answer is held to the one it reports.
      const reply = replies.find(names) ?? replies[0];
      const named = reply !== undefined && names(reply);
      const started = trace.events.some(event => event.type === 'model' || event.type === 'tool');
      const searched = discoveryCalls(evidence).length > 0;
      const listed = story !== undefined && firstIds.length > 0;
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
              ? `story ${storyId} from ${story.source.tool} lists its replies, first ${firstIds.join(' or ')}`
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
          check(
            'answer-agrees-with-payload',
            named,
            reply === undefined
              ? 'no final record to compare the answer with'
              : answer === null
                ? 'no answer'
                : `payload says the reply is by ${reply.by}; the answer ${named ? 'names' : 'does not name'} that author`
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
          groundedAnswer: reply !== undefined ? named : null,
        },
      };
    });
