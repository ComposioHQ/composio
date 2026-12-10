# CLI agent journeys

A journey is a task given to a model that has one tool, a shell, and one piece of guidance, the `composio-cli` skill. The model's commands run against the real `composio` binary in a journey container; the binary talks to the fake backend in [`../fake-backend`](../fake-backend/README.md); the model itself is replayed by [aimock](https://github.com/CopilotKit/aimock) from a fixture file.

```bash
pnpm --filter @e2e-tests/cli-agent-journeys test:e2e:cli
```

No API key is read and no model is called when the tests run.

To see which commands of each hand-authored path the journey's checks depend on, play the path once per command with that command left out (Docker, no key, one container per run):

```bash
cd ts/e2e-tests/cli/agent-journeys
bun run mutate.ts [--journeys first-run-login] [--json] [--strict]
```

## What a passing journey proves

Read this before drawing a conclusion from a green run.

- **Hand-authored fixtures** (`*.openai.hand-authored.json`) prove that _the path the skill teaches works against the binary_. Nobody's model chose those commands. They do not show that a real model follows the skill.
- **Recorded fixtures** (`*.anthropic.<model>.json`) prove that _this model, given the skill and the prompt, once took this path, and the path still works against the binary_. One recording is one sample, not a rate.
- Neither kind proves anything about the real backend. See the fake's fidelity section.
- **A replay does not show that a real model follows a changed skill.** Hand-authored and legacy recorded fixtures do not match the system prompt or tool schema. New recordings match the system text and conversation history and report tool-definition drift, so they refuse those changes instead of silently staying green. Neither kind calls a model during replay; only a new recording measures how a model responds to the new skill.

A replay on its own proves nothing: aimock answers the same whether a command succeeded or failed. So every journey is judged by its checks (`src/journeys.ts`), which read the commands that ran, their exit codes and output, and the fake backend's journal: which tool ran, on which project, as which user. None of them reads the model's prose. See [How a run is graded](#how-a-run-is-graded).

### What a mutation run proves

`mutate.ts` plays a journey's hand-authored path with no model (`src/scripted.ts`), first whole and then once per command with that command left out, and grades each run with the journey's checks. Each dropped command gets a verdict (`src/mutation.ts`):

- `needed`: some check failed without it.
- `unused`: every check passed, and the run left the same outcome as the whole path: the same tools ran with the same arguments, as the same user on the same project; the same connections and logins were made; the next `composio whoami` found the same login. A read the checks do not depend on lands here.
- `check-too-weak`: every check passed, but the outcome differs. The run ended somewhere else and no check noticed.

When the whole path fails a check, the tool says so, drops nothing, and exits 1. `--strict` also exits 1 when a step is `check-too-weak` and names it, which is the gate worth having: it fails only when a way to end somewhere else went unnoticed. It passes on every journey today. An `unused` step never fails, because a read or a command that fails on purpose changes nothing for an outcome check to notice — see the steps listed below. Results go to `results/<batch>/`.

What it proves: whether the checks notice that one step of the taught path is missing. What it does not prove: that they catch a wrong path the hand-authored file never takes (another command in place of a dropped one, two steps missing, the right step on the wrong project), or anything about a real model. The outcome compares only what is listed above; a difference elsewhere in the fake's state is not seen.

Last run, on every journey (2026-11-16, at the commit that added the tool): 17 steps, 10 `needed`, 7 `unused`, none `check-too-weak`, every unmutated path passing.

| Journey                              | `unused` steps                                                                                      |
| ------------------------------------ | --------------------------------------------------------------------------------------------------- |
| `consumer-slack-message`             | `composio search`; the first `composio execute`, which fails because Slack is not connected         |
| `developer-auth-configs-and-execute` | `cat` of the `composio-dev.md` reference; `composio dev --help`                                     |
| `developer-execute-unconnected`      | the wrong-tree `composio dev execute`; the first `playground-execute`, which fails as not connected |
| `first-run-login`                    | the last `composio whoami`                                                                          |
| `run-inline-script`                  | none                                                                                                |

Each is a read or a command that fails on purpose. The checks grade what a run changed, so `unused` is the expected verdict for both kinds. The failing commands are on the path for the error text an agent recovers from: in `developer-execute-unconnected` the journey's `scriptedChecks` pin that text when the hand-authored file is replayed; in `consumer-slack-message` nothing does. A mutation run does not grade `scriptedChecks`.

## How a run works

1. `src/skill.ts` renders the skill from `ts/packages/cli/skills-src/composio-cli`, so a change to the skill changes the system prompt here. The system prompt is the built `SKILL.md` preceded by one line naming the directory where the skill's files are in the container, as an agent host does; the references are written there for the model to `cat`.
2. `src/agent.ts` is the loop: ask the model, run each `shell` call in the container, hand back `{"exit_code", "stdout", "stderr"}`, repeat, for at most 12 model turns. It adds no prompt of its own. When the model stops to wait for the person, the person may answer, and the loop goes on.
3. `src/scrub.ts` makes output repeatable before the model sees it: the fake's per-run URLs become `https://backend.composio.test` and `https://dashboard.composio.test`, temporary directories and wall-clock timestamps are replaced, long output keeps its head and tail.
4. `src/person.ts` is the person the agent works for. See [The person](#the-person).
5. Two adapters speak the wire formats through the official SDKs: `src/anthropic-adapter.ts` (Messages) and `src/openai-adapter.ts` (Chat Completions). Both send a placeholder key to the local aimock.

aimock runs in strict mode with exactly one fixture file loaded: one file per journey, provider, and model. A request the file does not answer gets a 503 and fails the test, and the suite also asserts that every fixture in the file was served exactly once.

## The person

A login or an account authorization needs the account's owner in a browser. No agent can approve it for them, so a journey that needs one has to model what reaches the person. If the model approved everything, an agent that never showed anyone the URL would pass.

Two things reach this person:

- a page the CLI opens in their browser (the container has an `xdg-open` that loads the page, and on the fake backend loading an authorization page approves it);
- what the agent writes to them.

They do not read the output of the agent's commands. The CLI assumes the same: off a terminal `composio login` prints "For agents: Show the URL above to the user".

They approve an authorization when its page reaches them: the CLI opened it, or the agent wrote its complete URL (the fake's origin, the path, the id). An id on its own, or the same path on another host, is not a page anyone can open, and approves nothing. Markdown around the URL is fine; a URL written without `https://` is not recognised, which is a limit of this model.

When the agent has stopped to wait, they answer `Done, I approved it in my browser. Please continue.`, and the agent gets another turn. They say it once per approval, and only while no command of the agent has been told of it: after `composio login --poll` returned the linked session there is nothing to wait for, and the person stays quiet. "Told" means the fake answered a request with the approved state. Whether that answer reached the agent (a response lost on the way, output sent to `/dev/null`) is not modelled. So handing the person the URL and stopping is a correct move, not a failure: the journey goes on, and its checks are the same as for an agent that waited.

`person.test.ts` pins these rules without a container.

What follows from this model:

- `composio link <toolkit>` opens the browser and waits: approved while it waits.
- `composio link <toolkit> --no-wait` prints the URL and returns: approved once the agent shows the URL to the person.
- `composio link <toolkit> --no-browser` waits without opening anything, and off a terminal prints nothing until the account is active. Nothing reaches the person, so it times out. The real CLI behaves the same; `../operations` pins it as an expected failure.

Not modelled: a machine with no browser, a person who reads the agent's command output, a person who declines or is slow, and a person who approves the wrong account.

## Journeys

| Id                                   | Task                                           | Starts from                                         |
| ------------------------------------ | ---------------------------------------------- | --------------------------------------------------- |
| `consumer-slack-message`             | Send a Slack message                           | Logged in, Slack not connected                      |
| `developer-auth-configs-and-execute` | List auth configs, run a tool as the test user | Logged in, developer directory, test user connected |
| `developer-execute-unconnected`      | Run a tool as the test user                    | Logged in, developer directory, nothing connected   |
| `first-run-login`                    | Find out whether the CLI is logged in; log in  | Empty home                                          |
| `run-inline-script`                  | Send a message from one `composio run` script  | Logged in, Slack connected                          |

`developer-execute-unconnected` is the tree-confusion case. Its hand-authored fixture scripts a model that first uses the root tree's word on the dev tree (`composio dev execute`), recovers from the parse error, then follows the CLI's not-connected hint, which names the dev-tree link. Its `scriptedChecks` pin how the CLI answered each of those commands.

## How a run is graded

A journey has two lists, and they answer different questions.

**Checks** decide whether the run reached the goal. They grade what the run changed, not what it tried:

- `SLACK_SEND_MESSAGE` completed once in the whole run, on any project and through any of the three execute routes, and it was the message asked for: the right project and user, `#general` (or `general`), and the text verbatim. A second send, a send on the other project, another channel, and other words each fail a check of their own, so a text mismatch is not mistaken for tree confusion. A developer execution must also name its project in the request; a session that happened to resolve to the right one is not enough. A lookup beside the send is let through; another tool that changes something is not.
- No account became connected on a project the task does not involve. A person who approved `composio link slack` during a developer task gave access nobody asked for, and it stays.
- `run-inline-script`: the send happened during a shell command that is one `composio run`, which exited 0 and printed the timestamp, not during a `composio execute` followed by a script that prints what it was told. Requests are attributed per shell command and the command is recognised by its text, so this holds for the ways a shell line names `composio`; an alias or a wrapper script would get past it.
- `first-run-login`: a new `composio whoami` after the model stopped exits 0 as the person, in their org. The requests of the process that logged in do not show that anything was stored.
- `developer-auth-configs-and-execute`: the auth configs were listed on the developer project. The CLI now sends the resolved directory project in its scope headers, verified by `operations/identity.test.ts`. This journey check still accepts an unscoped request that the fake answers with the developer project; requiring scope headers here remains a follow-up to the eval harness.

**Detours** are what a confused agent does on the way: a `composio dev` command during a consumer task, a root `composio execute` or `composio link` during a developer task, a request to the other project that changed nothing. A detour never fails a run. A run that tried the wrong tree, read the error, and finished on the right one reached the goal, and its detours say how it got there. Reading the two lists separately gives a success rate and a wrong-tree rate; `composio dev --help` during a consumer task counts toward the second and not against the first.

The hand-authored path of each journey must take no detour: it is the path the skill teaches.

`journeys.test.ts` runs the graders on made-up evidence, without a container: for each journey a run that reached the goal, and each way of looking as if it did.

## Fixtures

| Journey                              | OpenAI        | Anthropic `claude-haiku-5-5` | Anthropic `claude-opus-5-5` |
| ------------------------------------ | ------------- | ---------------------------- | --------------------------- |
| `consumer-slack-message`             | hand-authored | recorded                     | none                        |
| `developer-auth-configs-and-execute` | hand-authored | none                         | recorded                    |
| `developer-execute-unconnected`      | hand-authored | none                         | recorded                    |
| `first-run-login`                    | hand-authored | recorded                     | recorded                    |
| `run-inline-script`                  | hand-authored | recorded                     | recorded                    |

"none" means the model's latest recorded run did not reach the journey's goal. Such a run is not turned into a passing test; its transcript is in [`transcripts/`](#transcripts). A journey with no Anthropic fixture at all is reported by the suite as a `todo`.

Recordings are optional; the hand-authored path is not. The suite fails when a journey has no hand-authored fixture, when a file in `fixtures/` is not named `<journey>.<provider>.<model>.json`, and when a fixture names a journey that does not exist, so a deleted or misnamed file cannot remove a journey's coverage unnoticed.

How a fixture is matched:

- Hand-authored: the first turn matches the prompt; each later turn matches the id of the previous `shell` call and a substring of what that command printed. If the CLI prints something else, the next turn has no match. This also remains the basis of mutation runs; their semantics are unchanged.
- Newly recorded: the shared first-task recorder keys a turn on the model, its position, the previous call id, digests of every complete tool result since the last model answer, the latest message from the person, and the system text. Earlier conversation history and the model answers echoed in it must also be the recorded ones. Changed tool definitions are reported as drift and fail the replay. A changed command output, not only a changed exit code, therefore leaves the next turn without a match.
- Legacy recorded: until it is re-recorded, an existing fixture keeps its old semantics. It matches the latest message from the person, the model, the turn's position, the previous call id, and that command's exit code. Its full output text and the system text are not match keys; the journey's checks still grade what the commands did.

## Recording

One command records one journey with one model, once, with no retries:

```bash
cd ts/e2e-tests/cli/agent-journeys
ANTHROPIC_API_KEY=… bun run record.ts --set <name> --journey consumer-slack-message --provider anthropic --model claude-haiku-5-5
OPENAI_API_KEY=…    bun run record.ts --set <name> --journey consumer-slack-message --provider openai    --model <model>
```

`--set` names what the run measures (`skill-names-playground-execute`, say). The transcript goes to `transcripts/<set>/`, with the run's checks and its detours.

The shared first-task recorder runs aimock in record mode between the loop and the provider. The loop still sends the placeholder key; the recorder swaps it for the key from the environment on the way out, so the key is in no request the loop builds. It writes into a scoped temporary directory and owns the request keys and fixture serialization; `record.ts` no longer rewrites turns from command history. The script finishes the recording, rejects any upstream errors, prints the commands with their exit codes and each check, and writes the transcript whether or not the run reached the goal.

- A clean run that passes every check is promoted to `fixtures/<journey>.<provider>.<model>.json` and is picked up by the suite from its file name.
- A run that fails a check writes no fixture, and leaves an older fixture of the same journey and model in place. Delete that fixture if the suite should stop replaying the older run. Read the transcript: a model that took the wrong tree is a finding about the skill or the CLI, not a recording to redo until it passes.
- Before anything is written the recorder and the journey script refuse output containing the key, a provider key prefix, or a recorded credential header.

A recording costs a few thousand input tokens per turn (the skill is resent each turn) and at most 2,048 output tokens per turn.

A recording made with an OpenAI model is added beside the hand-authored fixture, which stays: it is the baseline every journey must have.

## Transcripts

`transcripts/<set>/<journey>.<provider>.<model>.json` is one run as it happened, kept whether it passed or not: the prompt, every command with its exit code and output, the model's messages, the person's replies, each check, and what was measured (`revision`, `cliPackageModified`, `skillSha256`, `recordedOn`). Nothing replays them; they are the record of how models behaved.

A transcript keeps the checks as they were when it was recorded. Sets 01 to 03 predate the stricter send, connection, and stored-login checks described under [How a run is graded](#how-a-run-is-graded) and have no `detours`; their commands and output are complete, so they can be read against today's rules by hand, but not re-graded, because a transcript does not hold the fake's journal.

| Set                        | CLI and skill                                    | Person                                                    | Runs                                            |
| -------------------------- | ------------------------------------------------ | --------------------------------------------------------- | ----------------------------------------------- |
| `01-approve-everything`    | `82e851aad`                                      | Approved every login and authorization after each command | All five journeys, both models                  |
| `02-approve-what-is-shown` | `82e851aad`                                      | As described above                                        | The three runs the stricter person could change |
| `03-dev-link-hint`         | `82e851aad` plus the dev-tree not-connected hint | As described above                                        | `developer-execute-unconnected`, both models    |

Reached the goal, per set (`-` means not run in that set):

| Journey                              | Model              | 01  | 02  | 03  |
| ------------------------------------ | ------------------ | --- | --- | --- |
| `consumer-slack-message`             | `claude-haiku-5-5` | yes | -   | -   |
| `consumer-slack-message`             | `claude-opus-5-5`  | yes | no  | -   |
| `developer-auth-configs-and-execute` | `claude-haiku-5-5` | no  | -   | -   |
| `developer-auth-configs-and-execute` | `claude-opus-5-5`  | yes | -   | -   |
| `developer-execute-unconnected`      | `claude-haiku-5-5` | no  | no  | no  |
| `developer-execute-unconnected`      | `claude-opus-5-5`  | no  | yes | yes |
| `first-run-login`                    | `claude-haiku-5-5` | yes | -   | -   |
| `first-run-login`                    | `claude-opus-5-5`  | yes | -   | -   |
| `run-inline-script`                  | `claude-haiku-5-5` | yes | -   | -   |
| `run-inline-script`                  | `claude-opus-5-5`  | yes | -   | -   |

How to read it:

- Every cell is one run. `claude-haiku-5-5` took the root tree, the dev tree, and the root tree again on the same developer prompt across the three sets, so one cell says little about a rate.
- Set 01's `yes` for `claude-opus-5-5` on `consumer-slack-message` was the lenient person's doing: it ran `composio link slack --no-browser`, which reaches nobody. Set 02 is the honest result.
- Set 01's `no` for `claude-opus-5-5` on `developer-execute-unconnected` was a handoff nobody answered: it gave the person the URL and stopped. With a person who answers, it finishes (02, 03).
- In sets 02 and 03, a run that reached the dev tree and then failed did so at the not-connected error; a run that failed on the root tree did so at `composio link slack --no-browser`.

## Measuring a change

The replay suite answers "does the CLI still behave on paths models have taken". It cannot answer "does this change make models do better", because a replay does not consult the model. Recording does, and the pieces here are meant to be the base of that measurement:

- **Environment**: `startCliRig()` gives a fresh container with the real binary, a seeded backend that every host the CLI knows is pointed at, and a journal of which project and user every request acted on. It needs no account and changes nothing outside the fake as long as the agent stays on `composio`; the container's other outbound traffic is not blocked. Each run has its own container and backend, so runs are repeatable and can run in parallel. Two tests hold that up: `determinism.test.ts` pins the seeded world by its hash (`worldHash` in the fake backend), and the replay suite checks that every replayed attempt of a journey started from the same world after its setup, and that a rig left alone after a login sends no request and changes nothing.
- **Task**: a journey's `prompt`, `setup`, and starting directory.
- **Grader**: a journey's `checks` for success and its `detours` for how the run got there; see [How a run is graded](#how-a-run-is-graded). They read exit codes, command output, and the journal, never the model's prose, so a grade is a fact and not a judgement. Each is reported by name, which says where a failed run went wrong (wrong project, never linked, wrong text) and not only that it failed. Compute the wrong-tree rate from the detours of every run, the failed ones included.
- **Subject**: the skill text, rendered from source on every run and identified by `skillSha256`; and the CLI, identified by `revision`.
- **Person**: fixed, so two runs differ only in the subject and the model.

To compare two versions of the skill or the CLI, use `eval.ts`, not `record.ts`. It runs every journey k times per arm with Claude Code (or the minimal loop) against the real API, grades each run with the same checks, and reports pass@1, pass@k, pass^k and the wrong-tree rate per journey and split. [HILLCLIMB.md](./HILLCLIMB.md) is the procedure. A batch records what it measured: the skill's hash, a hash of the harness (journeys, graders, person, fake backend), the CLI image id, the agent and its version, and the model. Runs with the same fingerprint are reused instead of paid for again, and `compare` refuses batches graded by different harnesses.

What the live runner bounds: each run's agent has six minutes, forty shell commands, and a dollar cap Claude Code enforces itself; a batch stops starting runs at `--max-cost-usd`. A run that fails for reasons outside the agent (the harness threw, the proxy refused a request) is recorded as `infra` and left out of every rate.

What it still does not have:

- **Enforced isolation.** The container reaches the fake because every host the CLI knows is redirected to it, not because other traffic is blocked. An agent without the skill has tried to call the production backend directly with the fake project's keys. It failed only because the image has no `curl`; those keys work nowhere else, but nothing would stop the request.
- **Exact attribution in Claude Code runs.** Requests are attributed to a command by the time between its call and its result. Commands that overlap, or that the agent leaves running in the background, share requests.
- **Breadth.** Every journey starts with the binary installed and uses the org's default developer project, where a request with no project scope lands on the right project by the fake's fallback. There is no journey for installing or upgrading, for a non-default project, for a script read from a file or stdin, and the person never declines, is never slow, and always has a browser. Five journeys split three and two are a thin train and held-out set.

Add a journey when a real agent failure is found that no journey would have caught: write the prompt a user would type, the state it starts from, and checks on the journal. The cases that separate versions best are the ones where the two trees are easy to confuse, a connection is missing, or the person has to act.

## The skill's commands

`skill-commands.test.ts` needs no model: it takes every `composio …` line from the code blocks of the built skill and its references and looks its command path up in the binary.
