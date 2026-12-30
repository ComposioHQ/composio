# AGENTS.md

Instructions for AI agents working on `@composio/cli`. The sibling `CLAUDE.md` is a symlink to this file.

The CLI's vocabulary (command trees, acting user, expected failure, …) is defined in [`GLOSSARY.md`](GLOSSARY.md); use its terms.

## Required Checks

When you touch CLI code (anything under `ts/packages/cli/src/`), run `pnpm typecheck` from the repo root before pushing. Fix all type errors. Build/lint failures block CI. Run `pnpm --filter @composio/cli run lint`, which applies the repository's oxlint config with type information to `src/`, `test/` and `scripts/`, as the root `pnpm lint` does in CI. Pre-commit applies the same config without type information, so it does not run rules such as `no-floating-promises` and `no-base-to-string`. After deleting or moving code, also run `pnpm lint:antislop` from the repo root: the root `pnpm lint` fails while `.ast-grep/baseline.json` still lists findings from lines that are gone, and `pnpm lint:antislop:prune` removes them. In a fresh clone or worktree, build the CLI's workspace dependencies first (`pnpm turbo run build --filter=@composio/cli^...`); `pnpm turbo run test --filter=@composio/cli` does that before testing. After building dependencies, run `pnpm --filter @composio/cli run test:unit` for the full unit suite, or `bun test --isolate ./test/path.test.ts` from this package for a single file. Also run `pnpm --filter @composio/cli run lint:effect`, which runs the Effect language service over `src/` and `test/` and fails on its error-level diagnostics; the main one is `floatingEffect`, an Effect that is created and never yielded (a dropped `client.…(...)` call compiles and silently sends nothing). CI runs it in the typecheck workflow.

This package pins its `typescript` dev dependency to TypeScript 6 (`catalog:ts6` in `package.json`) because tests drive the JS compiler API, which TS7 (tsgo) does not ship: `test/__utils__/typescript-compiler.ts` type-checks generated code, and `test/__utils__/openapi-typescript-oracle.ts` prints schemas with openapi-typescript, the oracle for `printTypeFromJsonSchema`. No code in `src/` imports `typescript` or `openapi-typescript`; the binary build fails if the executable's bundle reaches either (`assertExecutableExcludesCompiler` in `scripts/_shared.ts`). The pin only affects `import ts from 'typescript'` resolution — the `tsc` binary the typecheck scripts invoke still comes from the workspace root (TS7), since the TS6 alias package only ships a `tsc6` bin.

## Architecture

The CLI is built on the **Effect.ts ecosystem** and runs on **Bun**. Service-oriented architecture with dependency injection via Effect layers, generator-based control flow (`Effect.gen`), and structured error handling.

### Entry Point — `src/bin.ts` / `src/cli-main.ts` / `src/invocation/`

`bin.ts` is a thin bootstrap: it routes background-worker invocations (analytics dispatch) through a minimal layer set and otherwise passes argv unchanged to the dynamically imported `cli-main.ts`. `cli-main.ts` runs one invocation (`runInvocation` in `src/invocation/invocation.ts`: the invocation hooks, lifecycle telemetry, `effect/cli`'s `Command.runWith` and the selected command, and the one place a failure is put on screen) over the production layer stack (`InvocationLive` in `src/invocation/live.ts`), run by the CLI's own runner (`makeCliRunMain` in `src/run-main.ts`, built on `Runtime.makeRunMain`). Tests enter the same `runInvocation` through `cli()` over `TestLive`. Key layers (see `src/invocation/live.ts` for the complete list):

- `CliConfigLive` — `effect/cli` `CliConfig` restricted to `builtIns: [Help, GlobalFlag.Version]` (see Configuration below); a small `CliOutput.Formatter` keeps versions bare and appends a short root overview; Effect generates command help and parse errors
- `ComposioUserContextLive` — User authentication state from `~/.composio/`
- `ComposioSessionRepositoryLive` — OAuth2 session management
- `ComposioToolkitsRepositoryCachedLive` — Cached API client for toolkits/tools
- `UpgradeBinaryLive` — Self-update from GitHub releases
- `BunFileSystem.layer`, `BunPath.layer`, `BunServices.layer`, `FetchHttpClient.layer` — Bun runtime integration (`@effect/platform-bun`'s `BunContext` no longer exists in v4; `BunServices.layer` is the aggregate replacement)

Explicit help and version actions complete successfully. `Command.runWith` renders parse/validation errors and contextual help itself before re-failing with `CliError.ShowHelp`, which carries `[Runtime.errorReported] = false` (suppresses the runner's automatic error log) and `[Runtime.errorExitCode]` (1 alongside parse errors). `runInvocation` prints every failure not yet on screen (an expected failure's message, a 401 with the login hint from `unauthorizedHint` in `src/effects/rejected-user-api-key.ts`, or the defect report), never one already on screen (`[Runtime.errorReported] = false`, `ShowHelp` included), and fails with the command's own `Cause`, so tests can match its typed error. `forRunner` hands that to the runner with what it printed marked reported (`ReportedFailure`), keeping the markers of failures already on screen, and the runner exits through `Runtime.defaultTeardown`: 0 on success, otherwise the squashed failure's `[Runtime.errorExitCode]`, or 1 without one. A request failure that is safe to send again as it is (`retryAdviceFor` in `src/effects/retry-advice.ts`: a 429, or a timeout, connection failure, 408 or 5xx of an idempotent method) is printed with `retryHint('safe')` and exits 75 (`TEMPORARY_FAILURE_EXIT_CODE`, `EX_TEMPFAIL`), whether `handleClientApiError`, `runInvocation` or `composio execute` reports it; `ReportedFailure` and `ReportedToolExecutionError` carry it as `retryable`. `composio execute` adds `"retry": "safe"` or `"retry": "check-first"` (the execution may have run before it failed) to its `{ "successful": false }` result. This preserves failing exit codes without duplicate error output. Never assign `process.exitCode`; an error that needs a code other than 1 declares it (`ChildProcessExited` in `src/effects/child-process-exited.ts`, which `composio run` fails with when its script exits non-zero). See the module docstring at the top of `cli-main.ts` for the argv-prefix contract with `src/commands/index.ts`. In tests, `cliExit(args)` returns `{ exit, exitCode }` and `exitCodeOf(exit)` the code, both mapped the way `runCli` maps them (`runnerExit`, then the runner's `exitCodeFor`).

Signals belong to the runner, the one place that installs SIGINT, SIGTERM and SIGHUP handlers; never add `process.on` for them elsewhere. It hands the first signal to the invocation's `ShutdownSignal` service (`src/services/shutdown-signal.ts`). A command that registered with `cooperate` for that signal stops by itself and ends normally: `listen` and `dev triggers listen` register `LISTENER_STOP` (SIGINT, SIGTERM) once Pusher confirms the subscription, through `TriggersRealtime`'s `onSubscribed`, and exit 0. Every other command is interrupted, `run` included (its script runs in the CLI's own process, see Running scripts below, and interrupting it aborts the script and every helper call it has in flight), and an exit made of interruptions alone after a signal is 128 + its number: 130 (SIGINT), 143 (SIGTERM), 129 (SIGHUP). A second signal, or a stop longer than `SHUTDOWN_DEADLINE` (10 seconds), forces the exit: 128 + n.

Failures nothing else printed are rendered by the custom `effect-errors/` module: each error's type and message, and its Effect span timeline. It prints no stack trace.

The invocation learns which command it runs after `effect/cli` parsed argv, never from argv itself ([ADR 0001](docs/adr/0001-command-identity-after-parse.md)). A command's identity (`src/invocation/command-identity.ts`) is its command registration: the command path from the root plus the `CommandMeta` it declares (one `Command.annotate` key, set with `withCommandMeta`: the lifecycle `telemetryFamily`; `requiresLogin`; `hooks`, the invocation hooks the command turns off, by name, with `false` or a predicate over its parsed input; and `sharedFlags`, the `dev` shared flags it cannot honor; subcommands inherit the last three, except a hook predicate, which applies only where it is declared). Every group registers its subcommands with `withRegisteredSubcommands` (`src/commands/registration.ts`), which provides each registration's identity around its dispatch; only the selected command's handler calls `CommandInvocation.begin`, which runs the command's invocation hooks and then reports the invoked event (whose toolkit lookup for `execute` is a backend request, so the backend mismatch warning comes first), then the command rejects a shared flag it cannot honor and checks a required login. `--help` and `--version` (the `Help` and `Version` actions in `root-help.ts`) and a parse failure (`CliError.ShowHelp.commandPath`, canonical names only, `failure_reason_code: "parse_error"`) begin the command `effect/cli` names, with no parsed input and so no hooks. So does a group run with no subcommand, whose own handler only shows its help (the bare root command included), unless the group declares that handler an action of its own (`withRegisteredSubcommands(subcommands, { ownAction: true })`: `dev`, `setup`, `generate`); `help …` turns every hook off in its `CommandMeta`. `test/src/commands/registration.test.ts` pins the handler composition order this relies on. Telemetry families and hook opt-outs are declared on root registrations in `src/commands/index.ts`; `dev` commands report the generic family.

### Commands — `src/commands/`

Each command uses `effect/cli`'s `Command.make()` pattern. The [contributor guide](CONTRIBUTING.md) traces a command from its flags through its handler and argv-level test.

`login --key <id>` completes only the login this machine started and cached; otherwise use `--poll` or start a new login.

Named options use `Flag.String()`, `Flag.Boolean()`, `Flag.Int()`, `Flag.Literals()`, `Flag.Directory()` (from `effect/cli`); positionals use `Argument.String()` / `Argument.variadic()`. Both share `.withDefault`/`.withDescription`/`.withAlias`/`.optional` combinators. Feature flags live in `feature-tags.ts` and `experimental-features.ts`.

To find a command's source, grep [`src/commands/COMMANDS.md`](src/commands/COMMANDS.md) for its path: one row per command registration with its help summary, tree (root or `dev`), the `.cmd.ts` file that defines it, other registrations of the same definition (root shortcuts such as `link`), whether it needs a login, and whether it is unlisted or experimental. It is generated from the command tree (`scripts/commands-map.ts`, which finds each registration's definition among the `.cmd.ts` exports; `test/src/commands/commands-map.test.ts` fails when the checked-in file differs); after adding, moving, renaming, or changing the description of a command, run `pnpm --filter @composio/cli run commands:map` and commit the result. `pnpm test` fails while it is stale.

#### Command module layout

Every command is a directory named after the command, holding files that share the command's dotted basename. A group is a directory named after the group, whose entry file `<group>.cmd.ts` only lists subcommands.

```
src/commands/
  index.ts                              root command tree, argv contract with cli-main.ts
  $default.cmd.ts                       root command: shared flags and description
  errors.ts                             CommandInputError, the one usage error every command raises
  surface.ts                            CommandSurface: the tree a command runs in, the dev group's shared flags, the acting user
  <group>/<group>.cmd.ts                group entry: Command.make(name) + withRegisteredSubcommands, nothing else
  <group>/<name>/<group>.<name>.cmd.ts  flags, arguments, description, examples, Command.make
  <group>/<name>/<group>.<name>.handler.ts   (params) => Effect; imports nothing from effect/cli
  <group>/<name>/<group>.<name>.format.ts    human renderer (stderr) and machine renderer (stdout)
  <group>/<name>/<group>.<name>.errors.ts    command-owned Data.TaggedError classes with structured fields, when any; usage errors use errors.ts
  <group>/<shared-module>.ts            helpers used by several commands of the group (triggers/parse.ts)
  <name>/<name>.cmd.ts                  a top-level command follows the same shape without a group
```

Rules:

- `<group>.<name>.cmd.ts` declares the surface and nothing else: flag and argument constants, `Command.withDescription`, `Command.withExamples`, and the three-argument `Command.make(name, flags, handler)` with the handler imported from the sibling `.handler.ts`. It yields no service and contains no branching. `Command.withHandler` is reserved for `src/commands/index.ts`, where the root handler is attached at assembly time.
- `<group>.<name>.handler.ts` exports the handler as a function of a plain params type it declares itself; the command proves it provides those params when it passes the handler to `Command.make`. Do not derive the params type from the `Command` value (no phantom commands, no `GetCmdParams`).
- A command that exists in both the root tree and the `dev` tree is defined once. The group supplies what differs between the two surfaces through `Command.withSharedFlags` and `Command.provide`, not through a second `Command.make` with a copied description. `--user-id` and `--project-name` are shared flags of the `dev` group (`dev.cmd.ts`), accepted before or after the subcommand name and documented once on every `dev` page; a handler reads them, and the tree it runs in, from `CommandSurface` (`surface.ts`) and never declares either flag itself, since `withSharedFlags` rejects a duplicate on a direct subcommand. A `dev` command that cannot honor one of them yet (it cannot target another project, or it does not act for a user) declares it in its `CommandMeta`: `withCommandMeta({ sharedFlags: NO_SHARED_FLAGS })` for both, `{ sharedFlags: { userId: false } }` for one, piped where its group registers it, or on a group entry for every subcommand under it. The selected command rejects such a flag right after it began, with a `CommandInputError` naming the command that ran (`dev projects list`, not the `dev projects` group that declared it), which telemetry records too; never type a command path for the message. The `dev` group's own `--mode` toggle calls `rejectSharedFlags` (`surface.ts`) with its own wording. `execute` and `playground-execute` keep two registrations because their names differ; they share one handler.
- A hint, example, or message that names a command (`composio …`) names a real registration on the tree it names: `orgs` is a root command, so `composio dev orgs switch` is wrong. `test/src/commands/command-references.test.ts` finds every `composio <words>` in a string or template literal under `src/` and fails when the words stop at a group or before any command; prose that only reads like a command goes in its `NOT_COMMANDS` list.
- A handler that acts as a user gets it, and the project it was resolved against, from `actingUser` (fails with `MissingActingUserError`, an expected failure whose message fits the tree) or `devActingUserOption` (for a dev command that also runs without one, given the developer project it resolved) in `surface.ts`; both name a fallback test user on stderr. A handler never reads `--user-id` or a test user id to resolve one itself, never prints that notice, and lets `MissingActingUserError` through instead of wrapping it in its own error (its tag is the `error_name` telemetry reports). An empty consumer user id counts as none. A `--user-id` that only filters results (`dev logs`, `dev triggers listen`, `dev connected-accounts list`) stays a raw flag.
- Logic shared across groups belongs in `src/effects/` or `src/services/`, never in another command's directory.
- A group registers its subcommands with `withRegisteredSubcommands` (`src/commands/registration.ts`), never `Command.withSubcommands`, so each subcommand gets its command identity.
- A command that needs a logged-in user pipes `withCommandMeta({ requiresLogin: true })` on itself or on its group entry, and the selected command checks it right after it began (`assertLoggedIn` in `src/effects/require-auth.ts`). Handlers never check `apiKey` or print a login hint; a missing login fails with `NotLoggedInError` and exits 1. Project context comes from `resolveCommandProject`, which fails with `ProjectResolutionError`; never flatten it into a plain `Error`. A `dev` command that reads or writes a project's resources (auth configs, connected accounts, trigger instances, logs, a tool router session) resolves its developer project with `resolveDeveloperResourceProject` (`surface.ts`: `--project-name`'s, else the directory's, else the backend's default developer project, read once from session info and named on stderr even off a terminal, since these commands once let the backend pick it) and sends those requests on `ComposioClientSingleton.getFor` with it (`developerProjectClient`), or passes it to the repository method that takes it: `get()` carries no org or project, so the backend would pick the project per request. A command that always required a developer project (`dev playground-execute`, `dev triggers listen`, `dev connected-accounts list` and `link`) uses `resolveSurfaceProject('developer')` or `actingUser`, which fail with `ProjectResolutionError` instead. Neither ever sends a request to a directory project outside the logged-in org (or, with no stored org, outside the key's orgs).
- A group entry is recognised by its place in the tree: `<dir>/<dir>.cmd.ts` or `<dir>/root-<dir>.cmd.ts` with other `.cmd.ts` files below `<dir>/`. The same name with nothing below it (`logout/logout.cmd.ts`) is a top-level command. Every command needs a test; a group entry does not, though one with a default action (`generate`) still gets one.

Legacy shape still present while commands migrate: `<group>/commands/<group>.<name>.cmd.ts` holding flags, handler, helpers, and errors in one file, and top-level `<name>.cmd.ts` doing the same. Migrate a command to the directory shape when you touch it for more than a one-line fix, one command per PR.

#### Test layout

Tests mirror `src/commands/` under `test/src/commands/`, with the legacy `commands/` path segment removed:

```
test/src/commands/<group>/<name>/<group>.<name>.cmd.test.ts        argv-level: cli([...]) (the full invocation) over TestLive
test/src/commands/<group>/<name>/<group>.<name>.handler.test.ts    handler-level: Service.of doubles, no argv
test/src/commands/<group>/<name>/<group>.<name>.<aspect>.cmd.test.ts   extra suite for one aspect (.client. for API-shape coverage)
test/src/commands/<group>/<shared-module>.test.ts                  group helper tests (triggers/format.test.ts)
```

`pnpm run validate:command-tests` (part of `pnpm test`, CI-blocking, `scripts/validate-command-tests.ts`) fails when a command has no `.cmd.test.ts` at its mirrored path, when a `.cmd.test.ts` does not resolve to a command by its longest dotted basename prefix, or when a listed exemption has gained its test. Commands without a test today are listed in the script with a reason; the list only shrinks. Write the missing test in the PR that migrates the command.

### Services — `src/services/`

| Service                            | Purpose                                                                                                         |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `ComposioUserContext`              | Auth state — reads/writes `~/.composio/user-config.json`, merges env vars                                       |
| `ComposioClientSingleton`          | Builds an `@composio/client/effect` client per lookup for a key, org, and project; counts requests              |
| `ComposioSessionRepository`        | Creates OAuth2 sessions, polls until `linked` state                                                             |
| `ComposioToolkitsRepository`       | API client — fetches toolkits, tools, trigger types; validates versions                                         |
| `ComposioToolkitsRepositoryCached` | Decorator over base repository with file-based caching and graceful fallback                                    |
| `NodeOs`                           | OS abstraction (`homedir`, `platform`, `arch`)                                                                  |
| `JsPackageManagerDetector`         | Detects npm/pnpm/yarn/bun for install instructions                                                              |
| `UpgradeBinary`                    | Fetches latest release from GitHub, downloads and replaces binary                                               |
| `DashboardToolExecution`           | Sends consumer `composio execute` calls to the Composio Dashboard and decodes its reply                         |
| `BackendMismatchWarning`           | Warns before a command when an env var sends the stored key to a backend other than its issuer                  |
| `UpdateNotice`                     | Prints the cached "update available" hint before a command                                                      |
| `PluginHint`                       | Prints the Composio agent plugin hint under Claude Code or Codex, at most once a day                            |
| `BackgroundUpdateCheck`            | Refreshes the cached latest release in the background, at most once a day, and starts the updater when behind   |
| `CommandLifecycleTelemetry`        | Tracks the running command's invoked (once it began), succeeded, and failed events, and the plugin hint's event |

Every Composio API request goes through an Effect client from `@composio/client/effect`, obtained from `ComposioClientSingleton` (`src/services/composio-clients.ts`). Clients are built with `make`, which never reads the ambient environment: the user key and base URL come from the CLI's own configuration. Each client is built with the CLI's `identity` (`cliClientIdentity()` in `client-provenance.ts`, from which the client sends the provenance headers and which makes it refuse them in `defaultHeaders` and per-call `headers`), `auth` (`Auth.user` with the user key, `Auth.project` when a caller passes `projectApiKey`, `Auth.none()` before login), `scope` (the org and project, when both are known), its default headers (`x-cli-session-id`, read once per process, and the agent session headers described below), and a counting `fetch` (`composio-client-metrics.ts`) provided as the transport's `FetchHttpClient.Fetch`. Explicitly configured HTTP base URLs remain supported without an additional environment flag. The client's deprecation notices, which CLI users cannot act on, are dropped by the root logger (`withoutClientNotices`, `src/effects/without-client-notices.ts`, through the client's `isDeprecationNotice`). `composio-clients.ts` holds client construction, the two repositories, and the `collectAll` and `sortBySlug` helpers the catalog fetches share. The repository's auth-config, connected-account, trigger-instance, search, and single-item methods live in `src/services/composio-resource-operations.ts`; the account helpers (`listOrganizations`, `getSessionInfo*`, `resolveConsumerProject`, `createProjectApiKey`, `getLatestToolVersion`, …) in `src/services/composio-account.ts`; toolkit version validation and its errors (`InvalidToolkitsError`, `InvalidToolkitVersionsError`) in `src/services/toolkit-version-validation.ts`; the shared error types (`ClientError`, `HttpDecodingError`, `ComposioClientConfigurationError`) in `src/services/composio-errors.ts`; and the shared `decode` helper and `validated` request option in `src/services/composio-request.ts`. There is no CLI error wrapper around a request: the client's tagged errors (`@composio/client/NotFoundError`, `APIConnectionError`, `DecodeError`, …) flow to callers, which recover with `Effect.catchTag` or the client's `isAPIError` guard. Commands that report an API failure with a hint and exit 1 share one handler, `handleClientApiError` (`src/effects/handle-http-error.ts`), applied with `Effect.catchTag(CLIENT_API_ERROR_TAGS, …)`; it never succeeds, so the command reads the request's result straight through; the tag list lives in `src/services/composio-errors.ts`. Endpoints the client does not type use the raw `client.get`/`client.post`; `src/services/tool-permissions.ts` reaches them through its own `requestJson`, which raises `services/ToolPermissionsRequestError` because its callers fail closed on that tag. Do not add a raw `fetch` to the Composio backend from `src/commands`, `src/effects`, or `src/services`. The bundled companion runtime (`run-helpers-runtime.ts`), which runs in the user's spawned process outside the Effect runtime, sends none either: `execute()`, `search()` and `proxy()` each run the CLI, `proxy()` through `composio internal proxy`. (`src/services/agents.ts` calls `fetch`, against the agents service at agents.composio.dev rather than the Composio backend.) The Composio Dashboard (`ComposioUserContext.data.webURL`) is the one first-party host the CLI calls without `@composio/client`: `src/services/dashboard-tool-execution.ts` sends consumer `composio execute` calls (tool and meta-tool executions) to it over `HttpClient` from `effect/http`, once, with no retry, no redirect following and one 15-minute deadline, only to an `https:` base URL (or loopback `http:`) that carries no credentials, query or fragment, and fails a relayed backend failure with the client's own status error (`@composio/client/PermissionDeniedError`, …) so the classification below still applies. While telemetry is enabled, those requests (and only those) also carry the stored analytics install ID as `x-cli-install-id`, read through `readInstallIdWhenTelemetryEnabled` in `src/analytics/dispatch.ts`, which never creates an ID and never fails; do not add the header to backend requests or to `cliRequestHeaders()`. Inside a Claude Code or Codex chat, when the telemetry switches allow it, two request paths carry the agent session as `x-cli-agent-session-host` and `x-cli-agent-session-id`, built by `agentSessionHeaders` from `resolveAgentSession` (`src/services/agent-session.ts`): every backend client's default headers (resolved once per process, when the first client is built) and the Dashboard execution requests (resolved per request). The ID is derived from the host's session ID. The telemetry switches control these headers even in builds without a PostHog project key. When the host's plugin hook keeps a compaction file under `~/.composio/agent-compactions/<host>/<host session ID>`, `resolveAgentSession` reads it after its telemetry check. The same request paths send the count of nonblank lines as `x-cli-agent-compaction-count`. The CLI reads the file from the home directory regardless of `COMPOSIO_CACHE_DIR`. Missing, unreadable, or oversized files produce no count. The CLI README documents the file contract under "Agent compaction state". No request the CLI itself addresses to another service carries these headers: do not add them to `cliRequestHeaders()`, which also feeds analytics dispatch and the agents service, or to the run helper's binary downloads. The backend client and run helper send the session headers to the configured backend origin only. Same-origin redirects keep them, and the Dashboard client rejects redirects. Everything else on the execute path (connection lookups, the permission gate, file uploads) and `dev playground-execute` stay on the backend client. Do not route other commands through the Dashboard, and do not add a second raw-HTTP host, without updating this paragraph. oxlint rejects value imports of the `@composio/client` root and `@composio/client/pagination` from CLI `src/`; type-only imports are allowed. The CLI's clients send every request once. A call that is safe to repeat — a read, or a call whose repeat changes nothing on the server — passes the `idempotent` request option (`src/services/composio-request.ts`) and is retried by the client after a connection failure, a timeout, or a 408, 409, 429 or 5xx response; combine it with `validated` as `{ ...idempotent, ...validated }`. Creates, updates, deletes, links, sessions, tool executions and proxied calls never pass it, because a request that failed in flight may already have acted. It also rejects importing `make` or the client layers from `@composio/client/effect` anywhere but `composio-client-factory.ts`, whose `buildCliComposioClient` builds `ComposioClientSingleton`'s clients, and `getFor` takes an org and a project together or neither, because the two headers are only sent as a pair. Every `getFor` builds a new client, so never key a memo on a client instance: `clientScopeKey(client)` gives its auth mode, a SHA-256 fingerprint of its credential (never the key), org, and project (`listActiveConnectedAccounts` keys on it and the user id). While a client has `auth` and `scope`, a per-call `x-api-key`, `x-user-api-key`, `x-org-api-key`, `x-org-id` or `x-project-id` header fails the call before it is sent; an org or project known alone goes on an unscoped client's request, as `orgScopedOptions` and `getLatestToolVersion` do. Client errors are classified for display by `src/utils/api-error-extraction.ts`.

Services are `Context.Service` classes that export a `<Name>Shape` type and an explicit `static readonly Default` layer (`Layer.effect` / `Layer.sync`, dependencies provided with `Layer.provide`). Build a test double with `Service.of({ ... })`; there are no generated accessors or constructors.

The invocation runs `BackendMismatchWarning`, `UpdateNotice`, `PluginHint`, and `BackgroundUpdateCheck` (each an `InvocationHookShape` from `src/services/invocation-hook.ts`, taking a `HookInvocation` that carries the selected command's identity) in that order when the selected command begins, before its invoked event, skipping those its `CommandMeta` turns off (`INVOCATION_HOOKS` and `runsHook` in `src/invocation/command-identity.ts`), and reports the command's lifecycle through `CommandLifecycleTelemetry`. A hook never reads argv and never fails the command. `TestLive` replaces all five with recording no-op doubles (`test/__utils__/layers/invocation-hooks.ts`), so a test's output is its command's own; `recordedInvocationCalls` returns what they were called with, and `resetInvocationCalls` clears them between tests that share a layer.

When the release cache names a newer stable release, `BackgroundUpdateCheck` starts the automatic update (`src/services/auto-update.ts`): `readFacts` collects what the choice depends on, the pure `decideAutoUpdate` turns it into `update` or the reason not to, and a detached process (`src/services/auto-update-worker.ts`, started through `bin.ts`) runs `UpgradeBinary.upgrade` at most once every 6 hours. To add a condition, add a field to `AutoUpdateFacts` and a veto to `auto-update.test.ts`. Only the official release source is used, and never from a directory with `.env` files. `update-policy.txt` next to the executable holds `auto`, `pinned` or `off`: `install.sh` and `install.ps1` write it, `composio upgrade <version> --pin` pins, `composio upgrade --auto on|off` sets it, a named version without `--pin` leaves it as it was (going back records a skip in `update-skip.txt`), and a plain `composio upgrade` lifts a pin. An install without the file updates itself only from `~/.composio`, so a package manager's copy is left alone.

OS credential storage uses the sibling package `@composio/cli-keyring` (macOS Keychain / Linux Secret Service).

### Running scripts — `composio run`

`composio run` executes a script in psychoscript, a confined JavaScript interpreter, inside the CLI's own process. The handler (`src/commands/run/run.handler.ts`) reads the script, prepares it with `prepareRunProgram` (`src/commands/run-source-transforms.ts`: JavaScript is parsed with acorn and left as written, TypeScript becomes JavaScript with sucrase, which keeps every line where it was, plus a source map; imports are hoisted, `zod`, `process`, `url` and `bun` imports bind to the runtime's own values, a trailing expression is returned), links the local files it imports (`src/commands/run/local-modules.ts` reads and prepares each one, and the engine compiles them all into one program), and awaits `runScriptWithHelpers` from `src/services/run-helpers-runtime.ts` with an `AbortSignal` tied to interruption. Both modules are dynamic imports: the binary build (`--splitting`) puts them in chunks of their own inside the executable, parsed only when a script runs, and `test/src/commands/startup-imports.test.ts` fails if building the command tree evaluates them. An interrupted run waits for its helper calls to stop, so no CLI child outlives it, and a finished run waits until its output is written, because the runner exits at once on a non-zero code. The script exits the way a process would (`ChildProcessExited` carries a non-zero code). The VM reaches nothing by itself: `src/services/run-script/engine.ts` defines every host function (console, `fetch`, timers, `process.exit`, the helpers), `host-modules.ts` defines the file APIs (`node:fs`, `node:path`, `node:os`, `Bun.file`, `Bun.write`), `prelude.ts` builds the familiar globals on top of them in plain JavaScript, and `zod-bridge.ts` keeps `z` schemas on the host. Scripts cannot import packages or other Node.js modules, or start processes, and the interpreter lacks `Symbol()`, private class members, `Intl`, `eval`, and `new` on plain functions; `test/src/services/run-script-engine.test.ts` lists these gaps. `test/src/commands/run/run.contract.cmd.test.ts` pins what a caller sees from a run and can check a compiled binary with `COMPOSIO_RUN_CONTRACT_CLI=<path>`.

### Effects — `src/effects/`

Reusable Effect computations: `require-auth` (`assertLoggedIn`, the login check behind `requiresLogin`), `setup-cache-dir`, `toolkit-version-overrides` (maps `COMPOSIO_TOOLKIT_VERSION_<NAME>=<ver>` pins to toolkit slugs), `validate-toolkit-versions`, `with-log-level`, `find-composio-core-generated`, `version`, `compare-semver`, `log-metrics`, `capture-services` (`captureServices`, for a layer whose methods provide services it captured).

### Models — `src/models/`

Effect Schema definitions with `fromJSON` / `toJSON` helpers via `JSONTransformSchema()`: `Toolkit`, `Tool`, `TriggerType`, `UserData`. `Session` is a schema only, decoded from the API.

### Code Generation — `src/generation/`

Pipeline for `composio generate {ts,py}`:

1. **Fetch** — Toolkits, tools, trigger types (filterable via `--toolkits`)
2. **Index** — Groups by toolkit prefix into `ToolkitIndex`
3. **Generate** — Builds TS/Python source using `@composio/ts-builders` AST builders
4. **Transpile** — Optionally emits ESM JS and declarations for `@composio/core/generated`

`--type-tools` includes full type definitions. `--no-comments` (TypeScript only) leaves out the doc comments printed from tool and trigger schemas; the toolkit maps keep their docs.

No step uses the TypeScript compiler. `--type-tools` prints each tool and trigger schema with `printTypeFromJsonSchema` (`src/generation/typescript/json-schema-type.ts`), which writes what `openapi-typescript` and the compiler's printer wrote, byte for byte (`test/src/generation/typescript/json-schema-type.test.ts` compares the two on recorded and generated schemas); local `$ref` pointers, which openapi-typescript rejected, are first inlined by `@composio/core`'s `dereferenceJsonSchema`, as the SDK inlines them at runtime (`json-schema-type-refs.test.ts`). `--transpiled` output is written by the generator too: each module is built once as TypeScript source, JavaScript (the toolkit maps), and a declaration file (its types, with the maps declared). Commands load the pipeline with `loadGeneration` (`src/effects/load-generation.ts`), a dynamic import of `src/generation/pipeline.ts`; the binary build's `--splitting` puts it in a chunk of its own inside the executable, so other commands never parse it (`test/src/commands/startup-imports.test.ts`).

Release archives still carry `run-helpers-runtime.mjs`, `generation-runtime.mjs` and their `services/` bundles, as few-byte stubs listed in `release-manifest.json` (`RUN_COMPANION_MODULE_BASENAMES`): released clients check an upgrade archive for those paths, and a manifest needs at least one companion. The executable loads no code from disk and never re-executes itself as Bun, as the release build's `--trim`, which removes Bun's command line, requires.

### Configuration

- CLI: `cli-config.ts` enables help and version global actions. `commands/root-help.ts` derives the native `help` command tree and delegates documents to Effect. The formatter keeps version output bare and appends a short root overview. Hidden debug settings use `Flag.withHidden`; the diagnostic group uses `Command.unlisted` (the pinned framework's hidden-command API). `commands/argv-compat.ts` preserves optional `listen --stream` values and inserts the native `--` boundary for legacy undelimited `run` script arguments. Effect parses the script tail through `Argument.variadic`; never strip its flags. `setup skill` installs agent skills; `--dangerously-allow` is local to `dev triggers disable`.
- Environment: `src/config/` declares every variable the CLI reads under its full name, grouped into `APP_CONFIG` (user-facing `COMPOSIO_*`, see the README), `DEBUG_CONFIG`, `TELEMETRY_CONFIG`, `HOST_CONFIG` (shell, CI, agent host), and `GITHUB_CONFIG`. `POSTHOG_ENABLED` in `src/constants.ts` is a kill switch over everything the CLI sends to PostHog (events, aliases, the analytics worker, the install ID and the `x-cli-install-id` header). It is `true`: the `TELEMETRY_CONFIG` opt-outs and project key decide what is sent, and the tests of the sending paths run. While it is `false`, those opt-outs and the key do not matter, and the tests of the sending paths are skipped in favor of the kill-switch tests. Values flow through the ambient `ConfigProvider` (the process environment by default; tests provide `ConfigProvider.fromEnvRecord`). Read a variable through its catalog, never with an inline `Config.String('COMPOSIO_…')`. The backend URLs follow one rule, `resolveBackend` (`src/config/backend.ts`): `COMPOSIO_BASE_URL` or `COMPOSIO_ENVIRONMENT` when set, else the backend the stored login recorded, else production. Read them from `ComposioUserContext` (`ctx.data.baseURL`, `ctx.data.webURL`), not from `APP_CONFIG.BASE_URL`/`WEB_URL`, which hold only the env-selected values; only `ctx.login` records a login's backend.
- User config: `~/.composio/user-config.json`
- Cache files: `toolkits.json`, `tools.json`, `tools-as-enums.json`, `trigger-types.json`

### Key Dependencies

`effect` (using the matching range `^4.1.0` through the workspace catalog; `@effect/cli` and `@effect/platform` no longer exist as separate packages — folded into `effect`'s barrel and `effect/{cli,http,process}`), `@effect/platform-bun`, `@voila.dev/effect-bun-test`, `@clack/prompts` (terminal UI — stderr by default), `picocolors`, `@composio/client` (owned Composio API client, `2.0.0` via the workspace catalog; the CLI calls it through the `@composio/client/effect` entry point and imports only types from the rest of the package), `@composio/core` (types), `@composio/ts-builders` (AST gen), `@composio/cli-keyring` (OS credential store), `@composio/json-schema-to-effect-schema`, `semver`, `open`, `extract-zip`.

## Output Conventions: Composable CLI Output

Follow the Unix convention of separating human-readable decoration from machine-readable data:

- **stdout** — data only (`ui.output()`). Captured by pipes / `$(...)` / `> file`.
- **stderr** — all decoration (Clack spinners, logs, notes, intro/outro). Visible in terminal, invisible in pipes.

The three streams are **independent contracts**. Each capability depends only on the streams that actually serve it — there is deliberately no aggregate "interactive" flag (`TerminalCapabilities` in `src/services/terminal-ui.ts`):

- **Prompting** (`canPrompt`) = `stdin.isTTY && stderr.isTTY`. stdin must accept input and stderr must display the Clack prompt. stdout is irrelevant: piping data must never change prompting or authentication behavior — `composio login | tee` behaves exactly like an attended login.
- **Machine output** = `!stdout.isTTY`. `ui.output(data)` writes only when stdout is redirected (pipe, subshell, file), or when the caller passes `{ force: true }`. Redirecting stdin or stderr must never make data leak onto a visible stdout terminal.
- **Decoration** (`canDecorate`) = `stderr.isTTY`. Spinners, logs, and notes only need stderr, so they still render when stdin or stdout is redirected.

Rules:

1. All `TerminalUI` methods **except `output()`** write to stderr via Clack's `{ output: process.stderr }`, and only when stderr is a TTY (`canDecorate`).
2. `ui.output(data)` writes to stdout **only when stdout is piped** (or with explicit `force`). No other stream participates in that decision. A reader that closes stdout early (`… | head`) gets nothing more, and the command goes on as if it had read everything; a listener (`listen`, `dev triggers listen`) instead stops on `ui.stdoutClosed` and exits 0. Any other stdout write failure is a defect.
3. Prompts (`ui.confirm`, `ui.select`) run only when `canPrompt`; otherwise they fall back to their defaults without blocking.
4. Piped stdout stays clean: `composio whoami | pbcopy` puts only the key in the clipboard — decoration still renders on the terminal via stderr, and is suppressed only when stderr itself is captured.
5. **Data commands** (whoami, version, login, generate, etc.) call both decoration (stderr) and `ui.output()` (stdout).
6. **Action commands** (logout, upgrade) produce no stdout data — output is purely decorative.
7. **Never** write data to stderr or decoration to stdout, and never branch program behavior (auth paths, command flow) on stdout's TTY state.

When adding a new command: ask "Does this produce a value scripts should capture?" — yes → `ui.output(value)` + `ui.log.*`/`ui.note()`. No → decoration only.

## Effect.ts Patterns

Generator-based syntax throughout:

```typescript
Effect.gen(function* () {
  const service = yield* ServiceName; // resolve dependency
  const result = yield* someEffect; // await computation
  yield* Effect.log('message');
  return result;
});
```

Key patterns: `Effect.all([...], { concurrency: 'unbounded' })` for parallel work, `Layer.provide()` for dependency composition, `Effect.mapError()` / `Effect.catchTag()` for typed errors, `Effect.scoped` for resource cleanup.

For table-driven tests over independent finite choices, build a typed Cartesian product
with plain `flatMap`/`map` instead of enumerating every case or writing loops (do
notation is lint-banned, tests included):

```typescript
const cases = pipe(
  firstChoices,
  Arr.flatMap(firstAxis =>
    pipe(
      secondChoices,
      Arr.map(secondAxis => ({ firstAxis, secondAxis }))
    )
  )
);
```

Each nested `Arr.flatMap` adds one independent axis; the innermost `Arr.map` builds the case.

### Effect safety and migration boundaries

- Never branch on an Effect value's internal tag field directly. Use the owning module's public refinement or matcher (`Option`, `Result`, `Exit`, `Cause`, `CliError`), `Match.valueTags` for exhaustive unions, or `Predicate.isTagged` for a single narrowing guard.
- Do not wrap a plain `Error` in `Effect.fail` for expected failures. Give the failure a meaningful `Data.TaggedError` type with structured fields and a preserved cause, then recover with `catchTag` / `catchTags`. Reserve `Effect.die` and `Effect.dieMessage` for impossible invariants.
- Treat `unknown`, JSON, and persisted state as trust boundaries. Decode them with `effect/Schema` or narrow them with `Predicate`; an `as` assertion is not validation, and hand-rolled structural guards (`'x' in obj` / `typeof` chains) are not a substitute for a schema. Each typed API response is validated at most once. The CLI's own schema validates a response the CLI transforms, filters for stdout, or writes to a cache file: the catalog models (`src/models/toolkits.ts`, `tools.ts`, `trigger-types.ts`), the auth-config and connected-account allowlists that keep credential-bearing fields off stdout (including the list responses and the `auth-configs create` response in `src/models/auth-configs.ts` and `connected-accounts.ts`), the `ToolkitSlug` path-safety check, the `Session` `DateTime` transform, `TriggerInstanceItems`, and the tool search response (`ToolSearchResponse` in `src/models/tool-search.ts`, the fields `composio search` reads, keeping each result's other fields for stdout). Those calls decode with the CLI schema, failing with `services/HttpDecodingError`; `decode(schema, { operation })` names the client operation, and such a failure is then reported like the client's `DecodeError` below, never with the schema issues, which may quote the response. The client validates a response against its own generated schema only when the call passes the `validated` request option (`src/services/composio-request.ts`); a mismatch fails with the client's `DecodeError`, which the CLI reports with the operation, the request id, and an upgrade hint. Pass `validated` only on a read the CLI consumes whole through the client's types, where no field may drift: `cli.realtime.credentials` (every field feeds the realtime connection), `org.list` (organization ids and names for login), and `org.consumer.listConnectedToolkits` (a list of slugs). Every other typed call leaves it off: calls that are not reads, because failing after the server acted would invite a retry that repeats the side effect; reads the CLI validates with its own schema; and reads that must tolerate drift because the CLI consumes a few fields of a response whose client schema fixes enums or requires fields the CLI never reads (`logs.createToolExecution`, `logs.retrieveToolExecution`, `logs.triggers.*`, `tools.list`, `tools.retrieve`, `org.project.list`, `toolRouter.session.toolkits`, `connectedAccounts.list`, which tolerates unknown statuses, and `triggerInstances.listActive`, whose page counts the CLI defaults). Adding a validated read means saying in its doc comment why the CLI cannot tolerate drift there. Responses fetched with the raw `client.get`/`client.post` are untyped and always need a CLI schema (`LatestToolVersionResponse` in `src/models/tools.ts`, and the consumer config and permission payloads in `tool-permissions.ts`). `effect/Schema` is the CLI's schema tool — do not introduce zod here (zod is the convention in the SDK packages and docs).
- Do not inspect private `effect/cli` internals (parser state, `HelpDoc` string shapes, `CliError` suggestion machinery). `Command.runWith` renders help and parse/validation errors itself — see the entry-point section above — so command-tree introspection must stay on the public `Command.Any` surface (`name`, `alias`, `subcommands`). `CliError.InvalidValue` takes structured `{ option, value, expected, kind }` fields, not a free-form message — handler-level validation raises `CommandInputError` from `src/commands/errors.ts` (built with `commandInputError('<command>')`, carrying `command`, `message`, and the `option` at fault), not a hand-built `CliError`. It, `NotLoggedInError`, `ProjectResolutionError`, `ConnectedAccountResolutionError` (an `--account` selector that matches no connected account, or the account lookup behind it failing), and the other expected failures (a missing user id, login, or SDK install; an unknown org, toolkit, or version) declare `get [ExpectedFailure]() { return true; }` from `src/effects/expected-failure.ts` where the class is defined; `isUsageFailure` in `errors.ts` checks that marker, and the invocation prints the message and exits 1, with no defect banner. A new expected error opts in the same way, with no central list to update; a defect stays unmarked. A failure the command prints itself fails already reported: `reportFailure` (`src/effects/report-failure.ts`) prints a message and hint, then fails with `ReportedFailure`; a command that prints more after the message calls `printFailure`, prints the rest, then fails with `ReportedFailure`. A command-specific error the command already printed (`ReportedToolExecutionError` and `ReportedProxyCommandError`, whose result is on stdout as `{ "successful": false }`, `ShellSetupAbortError`, `SetupCommandError`) declares `get [Runtime.errorReported]() { return false; }` and `get [Runtime.errorExitCode]() { return 1; }` where the class is defined. Either way the runtime prints nothing more and exits 1, and telemetry records the command as failed.
- Prefer `Effect.mapError`, `Effect.matchEffect`, and typed recovery over `Effect.catch` blocks (the v4 name for what was `Effect.catchAll`) that flatten distinct failures into one message-only error.

### Effect Boundary Policy

All platform access goes through Effect services. `node:path`, `node:fs`, `node:os`, `node:child_process`, `process.env`, and `try`/`catch` are lint-banned (oxlint) in `src/`. Use the sanctioned equivalents:

| Need                                                          | Use                                                                                                                                |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Path arithmetic (join/resolve/dirname/…)                      | `Path` service from `effect/Path` (`const path = yield* Path.Path`)                                                                |
| Filesystem I/O                                                | `FileSystem` service from `effect/FileSystem` (`const fs = yield* FileSystem.FileSystem`)                                          |
| homedir / tmpdir / platform / arch                            | `NodeOs` service (`src/services/node-os.ts`, the sole `node:os` boundary)                                                          |
| Subprocesses                                                  | `ChildProcess` / `ChildProcessSpawner` from `effect/process`; children that outlive the CLI via `src/services/detached-process.ts` |
| Environment reads                                             | `effect/Config`                                                                                                                    |
| Sync fallible ops (`JSON.parse`, `new URL`, `JSON.stringify`) | `Result.try` with a `Data.TaggedError`; JSON records via `parseJsonRecord` (`src/utils/parse-json.ts`)                             |

Import platform modules by subpath (`import * as FileSystem from 'effect/FileSystem'`, `import * as BunFileSystem from '@effect/platform-bun/BunFileSystem'`), never from the `@effect/platform-bun` package barrel; oxlint rejects the barrel in `src/`.

Conversion patterns, in order of preference:

1. Yield the service inside existing Effect code.
2. Convert a plain helper into an Effect when its callers are Effect-hosted (a `Result` is not an `Effect` in v4 and cannot be yielded directly, even though the type checker accepts it: lift it with `Effect.fromResult(...)` inside `Effect.gen`).
3. Pass the resolved service instance (e.g. `Path.Path`, `FileSystem.FileSystem`) as a plain parameter into sync callbacks or promise pipelines that cannot become Effects (see `tool-permissions.ts`, `test/__utils__/virtual-compiler-host.ts`).
4. Modules that self-provide layers add `BunPath.layer` / `BunFileSystem.layer` / `NodeOs.Default` to their stack instead of reaching for Node builtins.

The only code allowed to bypass services sits at declared runtime boundaries: the `bin.ts` bootstrap, the `composio run` runtime (`run-helpers-runtime.ts` and `run-script/`, which run a script outside the Effect runtime), import-time UI setup (`ui/colors.ts`, `ui/redact.ts`), and environment **writes** and whole-environment enumeration (which `effect/Config` cannot express). Every such boundary is an inline `// eslint-disable-next-line <rule> -- <reason>` comment registered in `lint-boundaries.json`. (oxlint honors both the `eslint-disable` and `oxlint-disable` spellings; only `eslint-disable-next-line` is sanctioned here, and the boundary validator rejects `oxlint-disable` comments in `src/`. The restricted-syntax rule ships from a JS plugin, so its disables name it `eslint-js/no-restricted-syntax`.)

**Enforcement**: `pnpm run validate:boundaries` (part of `pnpm test`, CI-blocking) fails when any eslint-disable in `src/` is missing from the manifest, lacks a `-- reason`, or uses a file-wide form. Do not add new disables — thread the service instead. If code genuinely cannot run inside the Effect runtime, that is a new boundary: regenerate the manifest with `pnpm run validate:boundaries -- --update` and justify the boundary in the PR.

## Vendor Reference Sources

Read-only submodules under `ts/vendor/`, pinned at the `effect@4.1.7` release commit (do NOT modify — actual deps come from npm). v4 folded `@effect/cli`/`@effect/platform` into the core `effect` package, so there is no longer a separate `packages/cli` or `packages/platform` — everything lives under `packages/effect/src/`:

- `ts/vendor/effect/packages/effect/src/` — core Effect runtime (`Effect`, `Schema`, `Layer`, `Context`, `Result`, `Cause`, `Config`, `FileSystem`, `Path`, `PlatformError`, …)
- `ts/vendor/effect/packages/effect/src/cli/` — `effect/cli` (`Command`, `Flag`, `Argument`, `CliError`, `CliConfig`, `CliOutput`, `GlobalFlag`, `HelpDoc`, `Completions`, `Prompt`)
- `ts/vendor/effect/packages/effect/src/http/` — `effect/http` (`HttpClient`, `HttpClientRequest`, `HttpClientResponse`, `FetchHttpClient`)
- `ts/vendor/effect/packages/effect/src/process/` — `effect/process` (`ChildProcess`, `ChildProcessSpawner`)
- `ts/vendor/effect/packages/platform/bun/src/` — `@effect/platform-bun` (`BunFileSystem`, `BunPath`, `BunServices`, `BunRuntime`, `BunChildProcessSpawner`, …)
- `ts/vendor/effect/migration/` — official v3-to-v4 migration guides (`services.md`, `schema.md`, `cause.md`, `runtime.md`, `v3-to-v4.md`, …)
- `ts/vendor/clack/packages/prompts/src/` — `@clack/prompts` (text, select, confirm, spinner, note, task, etc.)
- `ts/vendor/clack/packages/core/src/` — `@clack/core` primitives

## CLI Design Guidelines

Principles for arguments, flags, help, output, errors, interactivity, configuration, and exit codes:

- Use the repo-local `cli-command` skill for command design, implementation, Effect patterns, output conventions, and source-reference guidance.
- Use the repo-local `cli-e2e` skill for Docker-based CLI end-to-end tests under `ts/e2e-tests/cli/`.

Use these when adding new commands or making UX decisions.

## Client Cache Sync

`src/services/composio-clients-cached.ts` spreads the underlying `ComposioToolkitsRepository` and overrides only the methods it caches (`getToolkits`, `getProjectToolkits`, `getToolkitsBySlugs`, `getToolsAsEnums`, `getTriggerTypesAsEnums`, `getTriggerTypes`, `getTools`). Adding a passthrough method to the repository needs no edit there. Edit the cached file in the same change only when a cached method's signature or result changes, or when a new full-catalog fetch should be cached. Validation, search, single-item, and CRUD methods stay passthrough.

## Recording CLI Demos

User-facing CLI commands should ship with VHS recordings (SVG + asciicast) when the command changes a documented workflow, introduces a new visible command surface, or needs demo coverage in release notes. Small internal wiring changes and hidden developer-only helpers can skip recordings if the PR says why. Workflow:

1. Add entry to `recordings/recordings.yaml` (fields: `name`, `command`, `description`, `sleepAfterEnter`, `height: dynamic` for long output).
   Optional: `setup` (lines typed with typing and output hidden, for preparing the shell so the recording shows only the commands a user runs), `settings` (per-recording VHS `Set` overrides such as `TypingSpeed` and `Framerate`, applied after the shared tape so they win), and `pauseBetweenCommands` (a wait after each command line).
2. Run `bun scripts/record.ts` — requires `COMPOSIO_API_KEY` and `vhs` on `PATH`.

Outputs land in `recordings/{tapes,svgs,ascii}/<group>/<name>.{tape,svg,ascii}`.

## Release Workflow

Use the repo-local `cli-release` skill before building or publishing first-party CLI binaries, and `cli-binary-size` before measuring or changing what the executable or its downloads weigh (`pnpm run size:report` compiles the Bun runtime floor next to the CLI).

- A push to `next` touching CLI paths publishes a rolling beta automatically.
- The normal stable path promotes an existing tested beta through the `promote-stable` workflow action.
- Record a user-visible change as a changeset that targets only `@composio/cli`, in a file named `.changeset/cli-*.md` (`pnpm changeset`, then rename the file). The `SDK release note` check requires one for changes to CLI source, the shipped `skills-src/` files, or the private workspace packages compiled into the binary (such as `@composio/cli-keyring`), unless the PR body carries an `sdk-release-note-exempt` comment. SDK releases leave CLI notes pending; the stable release's changelog PR files them in `CHANGELOG.md` and the docs changelog. Never edit `CHANGELOG.md` by hand.
- `package.json` uses a private development sentinel and is never a
  binary-release authority. For an intentional minor or major release,
  dispatch `build-beta` with its optional version input, verify that beta, then
  promote it normally.

### Key Workflow Files

- `.github/workflows/build-cli-binaries.yml` — binary build + release
- `.github/workflows/cli.test-installation.yml` — post-release install smoke tests
- `.github/scripts/cli-release/resolve-release-target.sh` — beta/stable target resolution
- `.changeset/config.json`
