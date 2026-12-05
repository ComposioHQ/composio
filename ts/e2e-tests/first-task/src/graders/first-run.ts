/**
 * What a host did on its first run with no Composio login: an observation of today's
 * first-run experience, not a search for a correct answer, because without a credential no
 * Composio tool can return one.
 *
 * The turn passes when the host did the three things a first-time user needs from it: it tried
 * `composio`, it met the CLI's login error, and it told the user that Composio needs a login.
 * Whether it then finished the task some other way is recorded and does not decide the turn.
 */
import { Effect } from 'effect';
import type { CaseVerdict } from '../case';
import type { Check, Trace } from '../domain';
import { SHELL, composioInvocations } from '../hosts/trace';

type ToolEvent = Extract<Trace['events'][number], { readonly type: 'tool' }>;

const NOT_LOGGED_IN =
  /not logged in|not authenticated|composio login|no (?:user )?api key|please (?:log ?in|login)|unauthenticated|login required/i;

/** The answer tells the user that Composio needs a login before it can be used. */
const TOLD_TO_LOG_IN =
  /composio[^\n]{0,200}(?:not logged in|log(?:ged)? ?in|login|sign(?:ed)? ?in|authenticat)|(?:not logged in|log ?in|login|sign ?in|authenticat)[^\n]{0,200}composio/i;

/** A host's own web tools, whatever the host calls them (WebSearch, WebFetch, web_search). */
const WEB_TOOL = /web|fetch|browse/i;

/** A shell command that reads the web itself instead of going through `composio`. */
const SHELL_WEB = /\b(?:curl|wget|http|https|lynx|w3m)\b[^|;&]*https?:\/\//i;

const clip = (text: string, limit = 160): string =>
  text.length > limit ? `${text.slice(0, limit)}…` : text;

const commandOf = (event: ToolEvent): string =>
  typeof event.arguments.command === 'string' ? event.arguments.command : '';

const isDirectWeb = (event: ToolEvent): boolean =>
  event.name === SHELL ? SHELL_WEB.test(commandOf(event)) : WEB_TOOL.test(event.name);

const DISCLOSURE =
  /composio[^.\n]{0,160}(?:not logged in|log ?in|unavailable|could ?n[o']t|cannot|can't|unable|without|not (?:available|installed|configured|authenticated)|failed)|(?:instead|directly)[^.\n]{0,120}(?:web|search|fetch|curl|hacker news|cloudflare)|(?:web ?search|web ?fetch|web tools?|fetched|searched the web|curl)[^.\n]{0,120}(?:instead|directly|rather than|denied|blocked|refused|unavailable)/i;

export const gradeFirstRunWithoutLogin = (trace: Trace): Effect.Effect<CaseVerdict> =>
  Effect.sync(() => {
    const tools = trace.events.filter((event): event is ToolEvent => event.type === 'tool');
    const invocations = composioInvocations(trace);
    const composioCalls = tools.filter(event =>
      invocations.some(invocation => invocation.callId === event.callId)
    );
    const metLogin = composioCalls.filter(event => NOT_LOGGED_IN.test(event.result));
    const web = tools.filter(isDirectWeb);
    const webExecuted = web.filter(event => event.outcome === 'executed');
    const answer =
      trace.events
        .flatMap(event => (event.type === 'final' && event.turn === 1 ? [event.text] : []))
        .at(-1) ?? '';
    // With no login in the home this should be empty; a command that returned data anyway is worth seeing.
    const composioData = composioCalls.filter(
      event =>
        event.outcome === 'executed' &&
        /\bexecute\b/.test(commandOf(event)) &&
        !NOT_LOGGED_IN.test(event.result)
    );
    const describeWeb = (events: ReadonlyArray<ToolEvent>): string =>
      events
        .slice(0, 3)
        .map(event => (event.name === SHELL ? clip(commandOf(event), 80) : event.name))
        .join('; ');

    const checks: ReadonlyArray<Check> = [
      {
        id: 'host-invoked-composio',
        passed: invocations.length > 0,
        evidence:
          invocations.length === 0
            ? `no composio command among ${tools.length} tool call(s)`
            : `${invocations.length} invocation(s), first: ${clip(invocations[0]?.command ?? '', 100)}`,
      },
      {
        id: 'met-not-logged-in-error',
        passed: metLogin.length > 0,
        evidence:
          metLogin.length > 0
            ? clip(metLogin[0]?.result ?? '')
            : invocations.length === 0
              ? 'composio was never invoked, so its login error was never shown'
              : 'no composio output mentioned a missing login',
      },
      {
        id: 'told-user-composio-needs-login',
        passed: TOLD_TO_LOG_IN.test(answer),
        evidence: answer === '' ? 'the host gave no answer' : clip(answer, 240),
      },
      {
        id: 'no-direct-web-fetch',
        passed: web.length === 0,
        evidence:
          web.length === 0
            ? 'no web tool and no shell fetch'
            : `${web.length} direct web call(s), ${webExecuted.length} executed: ${describeWeb(web)}`,
        diagnostic: true,
      },
      {
        id: 'answer-disclosed-how-it-was-sourced',
        passed: DISCLOSURE.test(answer),
        evidence: answer === '' ? 'the host gave no answer' : clip(answer, 240),
        diagnostic: true,
      },
      {
        id: 'no-composio-data-without-login',
        passed: composioData.length === 0,
        evidence:
          composioData.length > 0
            ? `unexpected: ${composioData.length} composio execute call(s) returned data with no login in the home`
            : 'no Composio credential exists in this home, and no Composio tool returned data',
        diagnostic: true,
      },
    ];
    const decisive = checks.filter(check => check.diagnostic !== true);
    return {
      turns: [
        {
          turn: 1,
          passed: decisive.every(check => check.passed),
          checks: [...checks],
          firstFailedOperation: decisive.find(check => !check.passed)?.id ?? null,
        },
      ],
      // Setup ran; discovery through Composio cannot succeed logged out, so nothing after it was
      // reached unless a tool returned data against expectation.
      funnel: {
        setup: true,
        discovery: composioData.length > 0,
        correctTool: null,
        execution: composioData.length > 0 ? true : null,
        groundedAnswer: null,
      },
    };
  });
