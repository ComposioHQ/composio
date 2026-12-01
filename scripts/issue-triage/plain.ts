import { Config, Context, Duration, Effect, Layer, Option, Redacted, Schema } from 'effect';
import { FetchHttpClient, HttpClient } from 'effect/http';
import { PositiveInt } from '../lib/github.ts';
import {
  InvalidResponse,
  MissingApiKey,
  TimedOut,
  Unreachable,
  apiKey,
  decodeJson,
  postJson,
} from './http.ts';

const PLAIN_URL = 'https://core-api.uk.plain.com/graphql/v1';
const BODY_LIMIT = 8000;
/** The "GitHub Public" label type, looked up by external ID so no workspace ID is hardcoded. */
export const PUBLIC_LABEL_EXTERNAL_ID = 'github-public';
export const publicNote = (url: string) =>
  `Replies on this thread are posted publicly on GitHub issue ${url}. No org/project IDs, emails, keys, internal ticket or Linear IDs, PR names/branches or deploy status.`;

/** GraphQL error codes safe to report; Plain's messages can echo credentials or customer data. */
const ReportableCode = Schema.Literals([
  'FORBIDDEN',
  'UNAUTHENTICATED',
  'RATE_LIMITED',
  'BAD_USER_INPUT',
  'GRAPHQL_PARSE_FAILED',
  'GRAPHQL_VALIDATION_FAILED',
  'INTERNAL_SERVER_ERROR',
]);
const isReportable = Schema.is(ReportableCode);

/** Plain refused the operation: a non-2xx status or GraphQL errors. */
export class Rejected extends Schema.TaggedError<Rejected>()('Rejected', {
  status: Schema.Int,
  codes: Schema.Array(ReportableCode),
}) {
  override get message() {
    return `HTTP ${this.status}; ${this.codes.length > 0 ? this.codes.join(', ') : 'unrecognized GraphQL error'}`;
  }
}

/** Plain answered without the customer or thread the mutation should have produced. */
export class NotCreated extends Schema.TaggedError<NotCreated>()('NotCreated', {
  entity: Schema.Literals(['customer', 'thread', 'label', 'note', 'chat']),
  errorType: Schema.optionalKey(Schema.String),
}) {
  override get message() {
    return `no ${this.entity} created (${this.errorType ?? 'no error type'})`;
  }
}

/** Plain customers are keyed by the numeric GitHub user ID, which the issue does not carry. */
export class MissingAuthorId extends Schema.TaggedError<MissingAuthorId>()('MissingAuthorId', {}) {
  override get message() {
    return 'GitHub author ID is unavailable; cannot identify the Plain customer';
  }
}

/** The public label type has to exist in Plain; it is created once in Plain, not by the workflow. */
export class MissingLabelType extends Schema.TaggedError<MissingLabelType>()('MissingLabelType', {}) {
  override get message() {
    return `no Plain label type with external ID ${PUBLIC_LABEL_EXTERNAL_ID}`;
  }
}

export class PlainError extends Schema.TaggedError<PlainError>()('PlainError', {
  operation: Schema.Literals([
    'supportThread',
    'upsertCustomer',
    'createThread',
    'publicLabel',
    'addLabels',
    'threadEntries',
    'createNote',
    'sendCustomerChat',
  ]),
  reason: Schema.Union([
    MissingApiKey,
    TimedOut,
    Unreachable,
    InvalidResponse,
    Rejected,
    NotCreated,
    MissingAuthorId,
    MissingLabelType,
  ]),
}) {
  override get message() {
    return `Plain API request failed during ${this.operation} (${this.reason.message}).`;
  }
}

export type PlainOperation = PlainError['operation'];

export const PlainIssue = Schema.Struct({
  owner: Schema.String,
  repo: Schema.String,
  number: PositiveInt,
  title: Schema.String,
  body: Schema.String,
  createdAt: Schema.String,
  htmlUrl: Schema.String,
  // Identity comes only from the numeric GitHub user ID; public profile fields (email, name) are never used.
  author: Schema.Struct({ login: Schema.String, id: Schema.optionalKey(Schema.Number) }),
});
export type PlainIssue = typeof PlainIssue.Type;

export interface PlainComment {
  readonly url: string;
  readonly body: string;
  readonly login: string;
  readonly userId: number;
  readonly createdAt: string;
}

const Thread = Schema.Struct({
  id: Schema.NonEmptyString,
  ref: Schema.optionalKey(Schema.NullOr(Schema.String)),
  channel: Schema.String,
  customer: Schema.Struct({ id: Schema.NonEmptyString }),
});
export type PlainThread = typeof Thread.Type;
const MutationError = Schema.optionalKey(Schema.NullOr(Schema.Struct({ type: Schema.optionalKey(Schema.String) })));

const ThreadLookup = Schema.Struct({
  threadsByExternalId: Schema.Struct({ edges: Schema.Array(Schema.Struct({ node: Thread })) }),
});
const CustomerUpsert = Schema.Struct({
  upsertCustomer: Schema.Struct({
    customer: Schema.optionalKey(Schema.NullOr(Schema.Struct({ id: Schema.NonEmptyString }))),
    error: MutationError,
  }),
});
const ThreadCreation = Schema.Struct({
  createThread: Schema.Struct({ thread: Schema.optionalKey(Schema.NullOr(Thread)), error: MutationError }),
});
const LabelTypeLookup = Schema.Struct({
  labelTypeByExternalId: Schema.NullOr(Schema.Struct({ id: Schema.NonEmptyString })),
});
const LabelsAdded = Schema.Struct({ addLabels: Schema.Struct({ error: MutationError }) });
const Actor = Schema.Struct({ machineUserId: Schema.optionalKey(Schema.NonEmptyString) });
const EntryTexts = Schema.Struct({
  pageInfo: Schema.Struct({ hasNextPage: Schema.Boolean, endCursor: Schema.NullOr(Schema.String) }),
  edges: Schema.Array(
    Schema.Struct({
      node: Schema.Struct({
        actor: Actor,
        createdBy: Schema.NullOr(Actor),
        entry: Schema.Struct({
          __typename: Schema.String,
          noteText: Schema.optionalKey(Schema.String),
          chatText: Schema.optionalKey(Schema.NullOr(Schema.String)),
        }),
      }),
    })
  ),
});
const ThreadEntries = Schema.Struct({
  myMachineUser: Schema.Struct({ id: Schema.NonEmptyString }),
  thread: Schema.NullOr(Schema.Struct({ timelineEntries: EntryTexts })),
});
const NoteCreation = Schema.Struct({
  createNote: Schema.Struct({ note: Schema.optionalKey(Schema.NullOr(Schema.Struct({ id: Schema.String }))), error: MutationError }),
});
const ChatSent = Schema.Struct({
  sendCustomerChat: Schema.Struct({ chat: Schema.optionalKey(Schema.NullOr(Schema.Struct({ id: Schema.String }))), error: MutationError }),
});

// Read loosely: a GraphQL error response can null out any field, and its codes must survive that.
const Envelope = Schema.Struct({ data: Schema.optionalKey(Schema.Unknown), errors: Schema.optionalKey(Schema.Unknown) });
const ErrorCodes = Schema.Array(
  Schema.Struct({
    extensions: Schema.optionalKey(Schema.NullOr(Schema.Struct({ code: Schema.optionalKey(Schema.Unknown) }))),
  })
);
const reportableCodes = (errors: unknown) =>
  Option.match(Schema.decodeUnknownOption(ErrorCodes)(errors), {
    onNone: () => [],
    onSome: list => [...new Set(list.flatMap(error => error.extensions?.code ?? []).filter(isReportable))],
  });

const QUERIES: Record<PlainOperation, string> = {
  supportThread:
    'query supportThread($externalId: ID!) { threadsByExternalId(externalId: $externalId, first: 1) { edges { node { id ref channel customer { id } } } } }',
  upsertCustomer:
    'mutation upsertCustomer($input: UpsertCustomerInput!) { upsertCustomer(input: $input) { result customer { id } error { message type code } } }',
  createThread:
    'mutation createThread($input: CreateThreadInput!) { createThread(input: $input) { thread { id ref channel customer { id } } error { message type code } } }',
  publicLabel: 'query publicLabel($externalId: ID!) { labelTypeByExternalId(externalId: $externalId) { id } }',
  addLabels:
    'mutation addLabels($input: AddLabelsInput!) { addLabels(input: $input) { error { message type code } } }',
  // The note and the issue body are the first entries; a new comment is among the last.
  threadEntries: `query threadEntries($threadId: ID!, $after: String) {
    myMachineUser { id }
    thread(threadId: $threadId) {
      timelineEntries(first: 100, after: $after, filters: { entryTypes: [NOTE, CHAT] }) {
        pageInfo { hasNextPage endCursor }
        edges {
          node {
            actor { ... on MachineUserActor { machineUserId } }
            createdBy { ... on MachineUserActor { machineUserId } }
            entry { __typename ... on NoteEntry { noteText: text } ... on ChatEntry { chatText: text } }
          }
        }
      }
    }
  }`,
  createNote:
    'mutation createNote($input: CreateNoteInput!) { createNote(input: $input) { note { id } error { message type code } } }',
  sendCustomerChat:
    'mutation sendCustomerChat($input: SendCustomerChatInput!) { sendCustomerChat(input: $input) { chat { id } error { message type code } } }',
};

const truncate = (text: string) => (text.length > BODY_LIMIT ? `${text.slice(0, BODY_LIMIT)}\n\n[truncated]` : text);
const issueHeader = (url: string) => `GitHub issue routed as support: ${url}`;
const commentHeader = (url: string) => `GitHub comment: ${url}`;

const threadText = (issue: PlainIssue) => {
  const body = issue.body || '_No issue body provided._';
  return [
    issueHeader(issue.htmlUrl),
    `Reporter: @${issue.author.login || 'unknown'}`,
    '',
    'Issue body:',
    truncate(body),
  ].join('\n');
};

const commentText = (comment: PlainComment) =>
  [
    commentHeader(comment.url),
    `Author: @${comment.login} · ${comment.createdAt}`,
    '',
    truncate(comment.body || '_No comment body._'),
  ].join('\n');

export class Plain extends Context.Service<
  Plain,
  {
    readonly forward: (issue: PlainIssue, comments?: readonly PlainComment[]) => Effect.Effect<PlainThread, PlainError>;
  }
>()('issue-triage/Plain') {
  static readonly make = (key: Option.Option<Redacted.Redacted>, timeout: Duration.Input = '30 seconds') =>
    Effect.gen(function* () {
      const client = yield* HttpClient.HttpClient;
      const graphql = <S extends Schema.Top>(operation: PlainOperation, variables: unknown, data: S) =>
        Effect.gen(function* () {
          const answer = yield* postJson(
            PLAIN_URL,
            yield* apiKey('PLAIN_API_KEY', key),
            { query: QUERIES[operation], variables },
            timeout
          );
          const envelope = yield* decodeJson(Envelope, answer);
          if (answer.status < 200 || answer.status >= 300 || envelope.errors !== undefined)
            return yield* new Rejected({ status: answer.status, codes: reportableCodes(envelope.errors) });
          return (yield* Schema.decodeUnknownEffect(data)(envelope.data).pipe(
            Effect.mapError(() => new InvalidResponse({ status: answer.status }))
          )) as S['Type'];
        }).pipe(
          Effect.mapError(reason => new PlainError({ operation, reason })),
          Effect.provideService(HttpClient.HttpClient, client)
        );

      const findOrCreate = Effect.fnUntraced(function* (issue: PlainIssue) {
        const externalId = `github:${issue.owner}/${issue.repo}:issues/${issue.number}`;
        const existing = yield* graphql('supportThread', { externalId }, ThreadLookup);
        const [reused] = existing.threadsByExternalId.edges;
        if (reused) return reused.node;

        // Checked after the lookup so an existing thread is still reused when identity data is missing.
        const userId = yield* Schema.decodeUnknownEffect(PositiveInt)(issue.author.id).pipe(
          Effect.mapError(() => new PlainError({ operation: 'upsertCustomer', reason: new MissingAuthorId() }))
        );
        const login = issue.author.login || 'unknown';
        const customerExternalId = `github:user-id:${userId}`;
        const { upsertCustomer } = yield* graphql(
          'upsertCustomer',
          {
            input: {
              identifier: { externalId: customerExternalId },
              onCreate: {
                fullName: login,
                shortName: login,
                // Unverified, ID-only placeholder in a reserved TLD; it never matches a real dashboard customer.
                email: { email: `${userId}@github-user.invalid`, isVerified: false },
                externalId: customerExternalId,
              },
              onUpdate: {},
            },
          },
          CustomerUpsert
        );
        if (!upsertCustomer.customer)
          return yield* notCreated('upsertCustomer', 'customer', upsertCustomer.error?.type);

        const { createThread } = yield* graphql(
          'createThread',
          {
            input: {
              title: `🌐 PUBLIC · [GitHub #${issue.number}] ${issue.title}`,
              customerIdentifier: { customerId: upsertCustomer.customer.id },
              externalId,
              // The issue and its comments arrive as the customer's chat messages.
              channel: 'CHAT',
            },
          },
          ThreadCreation
        );
        if (!createThread.thread) return yield* notCreated('createThread', 'thread', createThread.error?.type);
        return createThread.thread;
      });

      const entries = Effect.fnUntraced(function* (threadId: string) {
        const notes: string[] = [];
        const chats: string[] = [];
        let after: string | null = null;
        while (true) {
          const page: typeof ThreadEntries.Type = yield* graphql('threadEntries', { threadId, after }, ThreadEntries);
          const { myMachineUser, thread } = page;
          if (thread === null)
            return yield* new PlainError({ operation: 'threadEntries', reason: new InvalidResponse({ status: 200 }) });
          const { edges, pageInfo } = thread.timelineEntries;
          for (const { node: { actor, createdBy, entry } } of edges) {
            if (entry.__typename === 'NoteEntry' && entry.noteText !== undefined) notes.push(entry.noteText);
            // Forwarded chats are attributed to the reporter. Use the writer when Plain recorded it.
            if (entry.__typename === 'ChatEntry' && (createdBy ?? actor).machineUserId === myMachineUser.id && entry.chatText != null)
              chats.push(entry.chatText);
          }
          if (!pageInfo.hasNextPage) return { notes, chats };
          if (!pageInfo.endCursor || pageInfo.endCursor === after)
            return yield* new PlainError({ operation: 'threadEntries', reason: new InvalidResponse({ status: 200 }) });
          after = pageInfo.endCursor;
        }
      });

      const sendChat = Effect.fnUntraced(function* (thread: PlainThread, text: string, timestamp: string) {
        const input = { customerId: thread.customer.id, threadId: thread.id, text, timestamp };
        const { sendCustomerChat } = yield* graphql('sendCustomerChat', { input }, ChatSent);
        if (!sendCustomerChat.chat) return yield* notCreated('sendCustomerChat', 'chat', sendCustomerChat.error?.type);
      });

      const addNote = Effect.fnUntraced(function* (thread: PlainThread, text: string) {
        const input = { customerId: thread.customer.id, threadId: thread.id, text };
        const { createNote } = yield* graphql('createNote', { input }, NoteCreation);
        if (!createNote.note) return yield* notCreated('createNote', 'note', createNote.error?.type);
      });

      /**
       * Every thread is labeled public, carries the warning note, and starts with the issue body.
       * Each step is checked first, so a retry finishes a thread an earlier run left half set up.
       */
      const forward = Effect.fnUntraced(function* (issue: PlainIssue, comments: readonly PlainComment[] = []) {
        const thread = yield* findOrCreate(issue);
        const { labelTypeByExternalId: label } = yield* graphql(
          'publicLabel',
          { externalId: PUBLIC_LABEL_EXTERNAL_ID },
          LabelTypeLookup
        );
        if (!label) return yield* new PlainError({ operation: 'publicLabel', reason: new MissingLabelType() });
        // Plain skips a label the thread already has.
        const { addLabels } = yield* graphql('addLabels', { input: { threadId: thread.id, labelTypeIds: [label.id] } }, LabelsAdded);
        if (addLabels.error) return yield* notCreated('addLabels', 'label', addLabels.error.type);

        const { notes, chats } = yield* entries(thread.id);
        const note = publicNote(issue.htmlUrl);
        if (!notes.some(text => text.trim() === note)) yield* addNote(thread, note);
        const isBody = (text: string) =>
          text.split('\n', 1)[0] === issueHeader(issue.htmlUrl) ||
          (text.startsWith('GitHub issue opened by @') && text.split('\n')[2] === `<${issue.htmlUrl}>`);
        // Legacy API threads were created with their body in the same mutation.
        if (thread.channel === 'CHAT' && !chats.some(isBody))
          yield* sendChat(thread, threadText(issue), issue.createdAt);
        const headers = new Set([...chats, ...notes].map(text => text.split('\n', 1)[0]?.trim()));
        for (const comment of comments) {
          const header = commentHeader(comment.url);
          if (headers.has(header)) continue;
          const text = commentText(comment);
          if (thread.channel === 'CHAT' && comment.userId === issue.author.id)
            yield* sendChat(thread, text, comment.createdAt);
          else yield* addNote(thread, text);
          headers.add(header);
        }
        return thread;
      });
      return Plain.of({ forward });
    });

  static readonly layer = Layer.effect(
    Plain,
    Effect.flatMap(Config.option(Config.Redacted('PLAIN_API_KEY')), key => Plain.make(key))
  ).pipe(Layer.provide(FetchHttpClient.layer));
}

const notCreated = (operation: PlainOperation, entity: NotCreated['entity'], errorType: string | undefined) =>
  Effect.fail(
    new PlainError({ operation, reason: new NotCreated(errorType === undefined ? { entity } : { entity, errorType }) })
  );
