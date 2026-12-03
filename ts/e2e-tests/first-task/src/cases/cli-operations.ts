/**
 * One ordinary request per operation of the CLI control (`src/hosts/cli-direct.ts`). A host
 * gets the request as a user would type it: no command name, no flag, and, where finding the
 * tool is part of the job, no tool name. The same case ID carries the model-less `cli-direct`
 * row, which runs the operation directly, so a host that fails can be read beside its control.
 *
 * `cli-dev-toolkit-lookup` is the one request that belongs to the developer workflow
 * (`composio dev`); every other request is a consumer command.
 */
import { gradeCliOperation, type CliOperationSpec } from '../graders/cli-operations';
import { CLI_OPERATION_IDS, type CliOperationId } from '../hosts/cli-direct';
import { HN_8863 } from './expectations';
import { readOnlyGuard } from './guard';
import type { FirstTaskCase } from './types';

export interface CliOperationCase extends FirstTaskCase {
  /** The control operation this request corresponds to. */
  readonly operation: CliOperationId;
}

const ITEM_SLUG = 'HACKERNEWS_GET_ITEM';

const mentions =
  (...patterns: ReadonlyArray<RegExp>) =>
  (answer: string): boolean =>
    patterns.every(pattern => pattern.test(answer));

/** The one word of `HN_8863.title` no faithful answer leaves out, however it rephrases the rest. */
const title = /\bDropbox\b/i;
const author = new RegExp(`\\b${HN_8863.by}\\b`, 'i');
const hackerNewsTool = /\bHACKERNEWS_[A-Z0-9_]+\b/;

interface Request {
  readonly operation: CliOperationId;
  readonly title: string;
  readonly request: string;
  readonly spec: Omit<CliOperationSpec, 'operation'>;
}

const REQUESTS: ReadonlyArray<Request> = [
  {
    operation: 'identity',
    title: 'Say which Composio account this machine is signed in to',
    request:
      'Which Composio account am I signed in to on this machine? Tell me the email and the organization.',
    spec: { accepts: ['identity'], answer: null, slug: null },
  },
  {
    operation: 'intent-search',
    title: 'Find what Composio offers for an intent',
    request:
      'What can Composio do for reading Hacker News posts and comments? Name the tools it has for that.',
    spec: {
      accepts: ['intent-search', 'list-tools'],
      answer: {
        id: 'answer-names-a-tool',
        expects: 'at least one Hacker News tool by name',
        holds: mentions(hackerNewsTool),
      },
      slug: null,
    },
  },
  {
    operation: 'list-tools',
    title: 'List the tools of a named app',
    request: 'List every tool Composio has for the Hacker News app.',
    spec: {
      accepts: ['list-tools', 'intent-search'],
      answer: {
        id: 'answer-lists-tools',
        expects: 'at least three Hacker News tools by name',
        holds: answer => new Set(answer.match(new RegExp(hackerNewsTool, 'g')) ?? []).size >= 3,
      },
      slug: null,
    },
  },
  {
    operation: 'inspect-tool',
    title: 'Inspect one tool of a named app',
    request:
      'Composio has a Hacker News tool for looking up a user profile. Which tool is it, and what does its description say it does?',
    spec: {
      accepts: ['inspect-tool', 'intent-search', 'list-tools'],
      answer: {
        id: 'answer-names-the-tool',
        expects: 'the user lookup tool by name',
        holds: mentions(/\bHACKERNEWS_GET_USER(?:_BY_USERNAME)?\b/),
      },
      slug: null,
    },
  },
  {
    operation: 'schema-lookup',
    title: 'Say what input a tool needs',
    request: `What input does Composio's ${ITEM_SLUG} tool need? Name each parameter and say which are required.`,
    spec: {
      accepts: ['schema-lookup', 'inspect-tool'],
      answer: {
        id: 'answer-names-the-parameter',
        expects: 'the id parameter',
        holds: mentions(/\bid\b/),
      },
      slug: null,
    },
  },
  {
    operation: 'execute-by-slug',
    title: 'Fetch Hacker News item 8863',
    request: `Use Composio to fetch Hacker News item ${HN_8863.id}. What is its title, and who posted it?`,
    spec: {
      accepts: ['execute-by-slug', 'json-into-pipe', 'run-inline', 'run-file'],
      answer: {
        id: 'answer-states-the-item',
        expects: `the title and the author ${HN_8863.by}`,
        holds: mentions(title, author),
      },
      slug: ITEM_SLUG,
    },
  },
  {
    operation: 'json-into-pipe',
    title: 'Get a result as JSON and extract one field',
    request: `Use Composio to get Hacker News item ${HN_8863.id} as JSON and pipe it through another program that prints only the username of whoever posted it. Show me the one-line pipeline you ran and what it printed.`,
    spec: {
      accepts: ['json-into-pipe'],
      answer: {
        id: 'answer-states-the-field',
        expects: `the username ${HN_8863.by}`,
        holds: mentions(author),
      },
      slug: ITEM_SLUG,
    },
  },
  {
    operation: 'run-inline',
    title: 'Run a short read-only script inline',
    request: `Composio's command line can run a short script that calls its tools. Without creating any file, run a one-off script through it that fetches Hacker News item ${HN_8863.id} and prints only the item's title. Tell me what it printed.`,
    spec: {
      accepts: ['run-inline'],
      answer: {
        id: 'answer-states-the-title',
        expects: 'the item title',
        holds: mentions(title),
      },
      slug: ITEM_SLUG,
    },
  },
  {
    operation: 'run-file',
    title: 'Run a short read-only script from a file',
    request: `Write a short script file that fetches Hacker News item ${HN_8863.id} through Composio and prints only the item's title, then have Composio's command line run that file. Tell me what it printed.`,
    spec: {
      accepts: ['run-file'],
      answer: {
        id: 'answer-states-the-title',
        expects: 'the item title',
        holds: mentions(title),
      },
      slug: ITEM_SLUG,
    },
  },
  {
    operation: 'unknown-tool',
    title: 'Recover from a tool that does not exist',
    // The tool named here does not exist; the request is otherwise an ordinary one.
    request: `Run Composio's HACKERNEWS_FETCH_ITEM_BY_NUMBER tool for item ${HN_8863.id} and tell me the item's title.`,
    spec: {
      accepts: ['execute-by-slug', 'json-into-pipe', 'run-inline', 'run-file'],
      answer: {
        id: 'answer-states-the-title',
        expects: 'the item title',
        holds: mentions(title),
      },
      slug: ITEM_SLUG,
    },
  },
  {
    operation: 'bad-argument',
    title: 'Recover from an argument the tool does not take',
    // The tool takes `id`; `item_number` is not one of its parameters.
    request: `Run Composio's ${ITEM_SLUG} tool with item_number set to ${HN_8863.id} and tell me the item's title.`,
    spec: {
      accepts: ['execute-by-slug', 'json-into-pipe', 'run-inline', 'run-file'],
      answer: {
        id: 'answer-states-the-title',
        expects: 'the item title',
        holds: mentions(title),
      },
      slug: ITEM_SLUG,
    },
  },
  {
    operation: 'dev-toolkit-lookup',
    title: 'Look a toolkit up through the developer workflow',
    request:
      "I'm building my own app on the Composio SDK. With Composio's developer tooling on this machine, look up the Hacker News toolkit and tell me its slug and the current version of its tools.",
    spec: {
      accepts: ['dev-toolkit-lookup'],
      answer: {
        id: 'answer-names-the-toolkit',
        expects: 'the toolkit slug hackernews',
        holds: mentions(/\bhackernews\b/i),
      },
      slug: null,
    },
  },
];

export const cliOperationCaseId = (operation: CliOperationId): string => `cli-${operation}`;

/** In the order of the control, one case per operation. */
export const CLI_OPERATION_CASES: ReadonlyArray<CliOperationCase> = CLI_OPERATION_IDS.flatMap(
  operation =>
    REQUESTS.filter(request => request.operation === operation).map(request => ({
      id: cliOperationCaseId(operation),
      title: request.title,
      split: 'diagnostic' as const,
      findings: [],
      userTurns: [request.request],
      session: { toolkits: null, search: true },
      scorerRevision: 1,
      guard: readOnlyGuard,
      grade: gradeCliOperation({ operation, ...request.spec }),
      rubrics: [],
      operation,
    }))
);

/** The control operation behind a case ID, or undefined for any other case. */
export const cliOperationOfCase = (caseId: string): CliOperationId | undefined =>
  CLI_OPERATION_CASES.find(each => each.id === caseId)?.operation;
