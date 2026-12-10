/**
 * The checks that existed before this suite, and what becomes of each. One row per check:
 * the user-visible failure it catches and whether it is retained as is, extended, replaced
 * or retired. `file` and `contains` tie a row to the code it describes, so a row about a
 * check that was renamed or deleted fails test/examples-existing-checks.test.ts.
 * Rendered to examples/existing-checks.md by `examples update`.
 */
export const DECISIONS = ['retain', 'extend', 'replace', 'retire'] as const;
export type Decision = (typeof DECISIONS)[number];

export interface ExistingCheck {
  readonly area: string;
  readonly check: string;
  /** Repository-relative file that implements the check. */
  readonly file: string;
  /** Text that file must contain for the row to still describe it; null checks existence only. */
  readonly contains: string | null;
  /** The failure a user would see if this check did not exist. */
  readonly catches: string;
  readonly decision: Decision;
  readonly reason: string;
}

export const EXISTING_CHECKS: ReadonlyArray<ExistingCheck> = [
  {
    area: 'CLI agent journeys',
    check: 'e2e: the rig is idle before a journey',
    file: 'ts/e2e-tests/cli/agent-journeys/e2e.test.ts',
    contains: "describe('the rig'",
    catches: "Background requests would be graded as the agent's",
    decision: 'retain',
    reason: 'Attribution of every request to a command depends on it.',
  },
  {
    area: 'CLI agent journeys',
    check: 'e2e: the fixture set matches the journeys',
    file: 'ts/e2e-tests/cli/agent-journeys/e2e.test.ts',
    contains: 'has no fixture for a journey that does not exist',
    catches: 'A deleted or misnamed fixture silently drops a journey from replay',
    decision: 'extend',
    reason: 'Fixture names carry no host or SDK entry point; first-task bundles key on both.',
  },
  {
    area: 'CLI agent journeys',
    check: 'e2e: replays every recorded turn, and nothing else',
    file: 'ts/e2e-tests/cli/agent-journeys/e2e.test.ts',
    contains: 'replays every recorded turn, and nothing else',
    catches: 'The CLI exit code or output diverges from a recorded path',
    decision: 'extend',
    reason:
      'The match ignores the system prompt, tool schema and recorded output, so a recording survives a changed skill; first-task replay hashes them.',
  },
  {
    area: 'CLI agent journeys',
    check: 'e2e: every command reached the container',
    file: 'ts/e2e-tests/cli/agent-journeys/e2e.test.ts',
    contains: 'ran at least one command, and every command reached the container',
    catches: 'A replay that never touched the binary passes',
    decision: 'retain',
    reason: 'Cheap proof that the real binary ran.',
  },
  {
    area: 'CLI agent journeys',
    check: 'e2e: reached the goal',
    file: 'ts/e2e-tests/cli/agent-journeys/e2e.test.ts',
    contains: 'reached the goal',
    catches:
      'The task is not done: no send, a double send, the wrong project, user, channel or text, a stray connection, a login not stored',
    decision: 'retain',
    reason:
      'This is the completed-task grader for the connected-account journeys this suite excludes.',
  },
  {
    area: 'CLI agent journeys',
    check: 'e2e: took no detour',
    file: 'ts/e2e-tests/cli/agent-journeys/e2e.test.ts',
    contains: 'took no detour',
    catches: 'A taught path leaves its command tree',
    decision: 'retain',
    reason: 'Only check that separates consumer commands from composio dev.',
  },
  {
    area: 'CLI agent journeys',
    check: 'e2e: scripted checks on CLI replies',
    file: 'ts/e2e-tests/cli/agent-journeys/e2e.test.ts',
    contains: 'the CLI answered each scripted command as described',
    catches: 'Recovery text regresses (unknown subcommand, the dev-tree link hint)',
    decision: 'extend',
    reason:
      'One of five journeys pins error text; first-task adds a bad-argument and unknown-tool recovery case.',
  },
  {
    area: 'CLI agent journeys',
    check: 'e2e: attempt isolation',
    file: 'ts/e2e-tests/cli/agent-journeys/e2e.test.ts',
    contains: 'started every attempt of a journey from the same world',
    catches: 'Runs start from different worlds, so rates are not comparable',
    decision: 'retain',
    reason: 'Precondition for any repeated-trial figure.',
  },
  {
    area: 'CLI agent journeys',
    check: 'journeys.test.ts: grader mutation cases',
    file: 'ts/e2e-tests/cli/agent-journeys/journeys.test.ts',
    contains: null,
    catches: 'The grader passes a do-nothing agent or a wrong outcome',
    decision: 'retain',
    reason: 'Planted-fault proof for each journey check; grows with each journey.',
  },
  {
    area: 'CLI agent journeys',
    check: 'person.test.ts: the simulated person',
    file: 'ts/e2e-tests/cli/agent-journeys/person.test.ts',
    contains: null,
    catches: 'An agent passes without ever showing the user the approval URL',
    decision: 'extend',
    reason: 'Declining, slow and no-browser users are not modelled.',
  },
  {
    area: 'CLI agent journeys',
    check: 'skill-commands.test.ts',
    file: 'ts/e2e-tests/cli/agent-journeys/skill-commands.test.ts',
    contains: null,
    catches: 'The skill teaches a command path the binary does not have',
    decision: 'extend',
    reason:
      'Checks paths in the skill only; first-task checks every documented composio command and its flags against --help and runs the safe ones.',
  },
  {
    area: 'CLI agent journeys',
    check: 'determinism.test.ts',
    file: 'ts/e2e-tests/cli/agent-journeys/determinism.test.ts',
    contains: null,
    catches: 'The seeded fake world drifts between runs',
    decision: 'retain',
    reason: 'Recordings are only comparable on a pinned seed.',
  },
  {
    area: 'CLI agent journeys',
    check: 'metrics.test.ts',
    file: 'ts/e2e-tests/cli/agent-journeys/metrics.test.ts',
    contains: null,
    catches: 'A wrong pass@k, pass^k or confidence interval is reported',
    decision: 'retain',
    reason: 'The same formulas are reused by the first-task report.',
  },
  {
    area: 'CLI agent journeys',
    check: 'batch.test.ts',
    file: 'ts/e2e-tests/cli/agent-journeys/batch.test.ts',
    contains: null,
    catches:
      'Infrastructure failures counted in rates; stale runs reused; batches from different harnesses compared',
    decision: 'extend',
    reason: 'The run fingerprint has no host or SDK entry point dimension.',
  },
  {
    area: 'CLI agent journeys',
    check: 'model-proxy.test.ts',
    file: 'ts/e2e-tests/cli/agent-journeys/model-proxy.test.ts',
    contains: null,
    catches: 'The provider key or an unlisted model is reachable from the agent container',
    decision: 'extend',
    reason: 'Anthropic only, two models; first-task proxies cover four providers.',
  },
  {
    area: 'CLI agent journeys',
    check: 'mutation.test.ts',
    file: 'ts/e2e-tests/cli/agent-journeys/mutation.test.ts',
    contains: null,
    catches: 'A mutation verdict (needed, unused, check-too-weak) is wrong',
    decision: 'retain',
    reason: 'Guards the tool that finds weak checks.',
  },
  {
    area: 'CLI agent journeys',
    check: 'mutate.ts --strict',
    file: 'ts/e2e-tests/cli/agent-journeys/mutate.ts',
    contains: null,
    catches: 'A check passes a run that ended somewhere else',
    decision: 'extend',
    reason: 'Manual and single-drop; not run in CI.',
  },
  {
    area: 'CLI agent journeys',
    check: 'eval.ts live batches',
    file: 'ts/e2e-tests/cli/agent-journeys/eval.ts',
    contains: null,
    catches: 'A real agent fails the journey or never finds the skill',
    decision: 'extend',
    reason:
      'Claude Code only, manual, unscheduled; first-task adds codex, agy and pi on a weekly schedule.',
  },
  {
    area: 'CLI agent journeys',
    check: 'recorded Anthropic fixtures',
    file: 'ts/e2e-tests/cli/agent-journeys/src/fixtures.ts',
    contains: null,
    catches: 'A model-chosen command path stops working',
    decision: 'replace',
    reason:
      'One sample each, recorded before the current skill; re-record as first-task bundles versioned by source hash, model, host and schema.',
  },
  {
    area: 'Examples harness',
    check: 'run.mjs sweep over examples-manifest.json',
    file: 'harness/run.mjs',
    contains: 'sweep',
    catches: 'An example program crashes, times out or calls a denied tool',
    decision: 'extend',
    reason:
      'Green means exit 0; nothing checks which tool ran or what it returned. first-task plans assert the call, the data and the answer.',
  },
  {
    area: 'Examples harness',
    check: 'parity.mjs baseline vs candidate traces',
    file: 'harness/parity.mjs',
    contains: 'parityGreen',
    catches: 'A candidate client stops calling a backend route the baseline calls, or adds one',
    decision: 'extend',
    reason:
      'Two empty traces agree; require a non-empty trace with the expected calls before comparing.',
  },
  {
    area: 'Examples harness',
    check: 'run.mjs neg: garbage-credential controls',
    file: 'harness/run.mjs',
    contains: 'negative controls',
    catches: 'An example swallows an authentication failure and exits 0',
    decision: 'retain',
    reason: 'The only check that an example can go red at all.',
  },
  {
    area: 'Examples harness',
    check: 'run.mjs selftest',
    file: 'harness/run.mjs',
    contains: 'selftest: PASS',
    catches: 'The harness reports a failing example as green, or records no trace',
    decision: 'retain',
    reason: 'Runs before every sweep.',
  },
  {
    area: 'Examples harness',
    check: 'llm-mock default fixtures',
    file: 'harness/llm-mock/fixtures/default.json',
    contains: 'HACKERNEWS_GET_USER',
    catches: 'An example cannot complete a tool loop without a provider key',
    decision: 'replace',
    reason:
      'Four first-match fixtures ending in a catch-all, so a missed request can never surface; replace with strict per-case recordings.',
  },
  {
    area: 'Examples harness',
    check: 'trace denylist',
    file: 'harness/trace/register.mjs',
    contains: 'BLOCKED',
    catches: 'A sweep sends real email from the shared test account',
    decision: 'retain',
    reason: 'Still needed wherever connected-account examples run.',
  },
  {
    area: 'Examples harness',
    check: 'backend-url.mjs',
    file: 'harness/backend-url.mjs',
    contains: null,
    catches: 'The project key is sent to a URL that is not a bare https origin',
    decision: 'retain',
    reason: 'first-task proves the effective origin separately, through its proxies.',
  },
  {
    area: 'Examples harness',
    check: 'examples-provision.mjs',
    file: 'scripts/examples-provision.mjs',
    contains: null,
    catches: 'Examples run against a project that lacks the connected accounts they need',
    decision: 'extend',
    reason:
      'A missing Gmail, GitHub or Slack grant stops the whole sweep, the 40 entries that need none included; fail only the entries that need the grant.',
  },
  {
    area: 'Examples harness',
    check: 'manifest-sweep baseline and candidate comparison',
    file: '.github/workflows/e2e.first-task.live.yml',
    contains: 'manifest_client_tarball_url',
    catches: 'Any manifest example breaks against staging',
    decision: 'replace',
    reason:
      'The scheduled mock sweep, provisioning, narrowed reruns, live models, and candidate tarball/wheel comparison all run in this one job; the legacy examples-live.yml workflow is deleted.',
  },
  {
    area: 'Examples harness',
    check: 'ts.examples-nightly.yml manual provider fallback',
    file: '.github/workflows/ts.examples-nightly.yml',
    contains: 'workflow_dispatch',
    catches: 'The mastra or openai example fails live against staging',
    decision: 'retire',
    reason:
      'Daily source runs moved to the weekly examples job, and the no-LLM smoke scripts run in ts.examples.yml on same-repo pull requests; manual dispatch remains a fallback.',
  },
  {
    area: 'Examples harness',
    check: 'ts.examples.yml',
    file: '.github/workflows/ts.examples.yml',
    contains: 'typecheck:examples',
    catches: 'An example program stops compiling or linting against the workspace packages',
    decision: 'retain',
    reason:
      'Keyless and on every pull request; first-task adds the same check against published packages.',
  },
  {
    area: 'Examples harness',
    check: 'python integration tests',
    file: 'python/composio/integration_test/test_mcp.py',
    contains: 'test_list_mcp_configs',
    catches: 'An SDK namespace or session option stops round-tripping against the backend',
    decision: 'retain',
    reason: 'Covers MCP and session options no published example exercises.',
  },
  {
    area: 'Docs checks',
    check: 'check-code-examples.ts',
    file: 'docs/scripts/check-code-examples.ts',
    contains: null,
    catches:
      'A page shows one language only, an empty tab, or an API example with no SDK counterpart',
    decision: 'retain',
    reason: 'Structure rules; the first-task inventory reuses its extractor.',
  },
  {
    area: 'Docs checks',
    check: 'Twoslash at docs build',
    file: 'docs/source.config.ts',
    contains: 'transformerTwoslash',
    catches: 'A TypeScript snippet in docs, examples or toolkits does not type-check',
    decision: 'extend',
    reason:
      'Type-checks against the workspace build, and the reference and changelog collections have no transformer; first-task checks against published packages.',
  },
  {
    area: 'Docs checks',
    check: 'check-typescript-snippets.ts',
    file: 'docs/scripts/check-typescript-snippets.ts',
    contains: null,
    catches:
      'A standalone TypeScript snippet in api-overviews, reference or .md does not type-check',
    decision: 'extend',
    reason: 'Covers 26 snippets and injects a composio binding on an undefined name.',
  },
  {
    area: 'Docs checks',
    check: 'check-docs-reference',
    file: 'scripts/docs-reference-check/main.ts',
    contains: null,
    catches: 'The generated TypeScript SDK reference drifts from the package',
    decision: 'retain',
    reason: 'Also run against release candidates.',
  },
  {
    area: 'Docs checks',
    check: 'check-python-snippets.ts',
    file: 'docs/scripts/check-python-snippets.ts',
    contains: null,
    catches: 'A Python snippet has a syntax error or misuses the SDK',
    decision: 'extend',
    reason:
      'Type-checks against local SDK source with a prelude, so a snippet can pass while the published release lacks the API it uses.',
  },
  {
    area: 'Docs checks',
    check: 'check-api-snippets.ts',
    file: 'docs/scripts/check-api-snippets.ts',
    contains: null,
    catches:
      'A curl example names a route, auth header, version or body the OpenAPI document does not have',
    decision: 'retain',
    reason:
      'No request is sent; live curl examples stay excluded here because they name the production URL.',
  },
  {
    area: 'Docs checks',
    check: 'LLM endpoint tests',
    file: 'docs/tests/integration/llm-endpoints.test.ts',
    contains: null,
    catches: '/llms.txt, /llms-index.txt, /llms-full.txt or a .md page is missing or malformed',
    decision: 'retain',
    reason: 'Needs a built docs server, which this suite does not start.',
  },
  {
    area: 'Docs checks',
    check: 'semantic parity tests',
    file: 'docs/tests/integration/semantic-parity.test.ts',
    contains: null,
    catches: 'A fact on the HTML page is absent from its Markdown or llms-full.txt projection',
    decision: 'retain',
    reason: 'The reason the inventory holds LLM text as projections instead of separate bytes.',
  },
  {
    area: 'Docs checks',
    check: 'package-install Markdown test',
    file: 'docs/tests/integration/package-install-markdown.test.ts',
    contains: null,
    catches: 'An install command is lost when a page is served as Markdown',
    decision: 'retain',
    reason: 'PackageInstall components are not held as bytes in the inventory.',
  },
  {
    area: 'Docs checks',
    check: 'docs-agent-eval.yml',
    file: '.github/workflows/docs-agent-eval.yml',
    contains: 'run-docs-tests',
    catches: 'A fresh agent following the proposed docs fails its task',
    decision: 'retain',
    reason:
      'A different reader journey, labelled and informational; its engine is in a private repository.',
  },
  {
    area: 'Docs checks',
    check: 'SDK candidate docs check',
    file: '.github/workflows/sdk.release.candidates.yml',
    contains: null,
    catches: 'A release candidate breaks a documented snippet',
    decision: 'retain',
    reason: 'The only docs check that runs against the artifact about to ship.',
  },
];

const cell = (text: string): string => text.replaceAll('|', '\\|');

export const renderExistingChecks = (
  checks: ReadonlyArray<ExistingCheck> = EXISTING_CHECKS
): string => {
  const out: Array<string> = ['# Existing checks: what each catches, and its disposition', ''];

  out.push(
    'Generated by `bun run src/bin.ts update` from src/existing-checks.ts. Do not edit.',
    ''
  );
  out.push(
    '| Decision | Checks |',
    '| --- | --- |',
    ...DECISIONS.map(
      decision => `| ${decision} | ${checks.filter(item => item.decision === decision).length} |`
    ),
    ''
  );

  for (const area of [...new Set(checks.map(item => item.area))]) {
    out.push(`## ${area}`, '');
    out.push(
      '| Check | Where | User-visible failure it catches | Decision | Why |',
      '| --- | --- | --- | --- | --- |'
    );

    for (const item of checks.filter(candidate => candidate.area === area)) {
      out.push(
        `| ${cell(item.check)} | \`${item.file}\` | ${cell(item.catches)} | ${item.decision} | ${cell(item.reason)} |`
      );
    }

    out.push('');
  }

  return out.join('\n');
};
