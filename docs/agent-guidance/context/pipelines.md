# CI/CD Pipelines

Reference for all GitHub Actions workflows related to docs.

## Docs Workflows

| Workflow                   | File                              | Trigger                                                                       | What it does                                                                                                                                                                                                                                                                                                                                                |
| -------------------------- | --------------------------------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Update Data**            | `docs-update-data.yml`            | Cron (every 5h), `repository_dispatch` (Apollo deploy), manual                | Fetches toolkits data, both OpenAPI specs (v3.1 + v3.0), generates API index pages for both versions, and meta tools reference. Creates PR via `peter-evans/create-pull-request` targeting `next`. Tracks: `openapi.json`, `openapi-v3.json`, `api-reference/`, `v3/api-reference/`.                                                                        |
| **Sync Connect Clients**   | `docs.sync-connect-clients.yml`   | Cron (daily 8 AM UTC), manual                                                 | Claude Code action syncs client definitions from `ComposioHQ/dashboard` to the `composio-connect/` client pages. Creates PR targeting `next`. Agent instructions: `docs/agent-guidance/agents/connect-clients-sync.md`.                                                                                                                                          |
| **Changelog → Docs**       | `docs.changelog-to-docs.yml`      | Push to `next` (changelog files)                                              | Codex action reads new changelog entries and updates docs pages. Creates PR targeting `next`. Agent instructions: `docs/agent-guidance/agents/changelog-docs-updater.md`.                                                                                                                                                                                   |
| **Docs checks**            | `docs.check.yml`                  | Called by `ci.yml` on PRs, one job per docs scope in `.github/ci-scopes.json` | `test`: static tests, build, integration tests. `typescript-check`: `bun run lint` (oxlint), `bun run types:check`, TypeScript snippet checks, and `bun run build` (validates Twoslash code blocks). `python-snippets`: Python fences against the SDK. `links`: `bun run lint:links` for docs-site links and SDK Markdown file targets and heading anchors. |
| **Check Links (external)** | `docs-check-links.yml`            | Cron (nightly), manual                                                        | Runs `bun run lint:links:external` and opens a tracking issue on failure.                                                                                                                                                                                                                                                                                   |
| **Health Check**           | `docs.health-check.yml`           | Cron                                                                          | Checks the live docs site is responding.                                                                                                                                                                                                                                                                                                                    |
| **Changelog Notification** | `docs.changelog-notification.yml` | Push to `next` (changelog files)                                              | Sends notification when new changelog entries are merged.                                                                                                                                                                                                                                                                                                   |

## SDK/Build Workflows

| Workflow                  | File                           | Trigger                                                               | What it does                                                                                            |
| ------------------------- | ------------------------------ | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| **SDK Reference Drift**   | `docs-sdk-reference-drift.yml` | PR to `next` changing SDK source or generators                        | Regenerates both SDK references and fails if the committed output differs.                              |
| **CI**                    | `ci.yml`                       | Every PR, push to `next`                                              | Calls the path-scoped suites below that the change touches and reports `CI gate`. See `.github/CI.md`.  |
| **TS Build**              | `ts.build.yml`                 | Called by `ci.yml`                                                    | Builds and lints TypeScript packages.                                                                   |
| **TS Test**               | `ts.test.yml`                  | Called by `ci.yml`                                                    | Runs TypeScript tests.                                                                                  |
| **TS E2E**                | `ts.test-e2e.yml`              | PR changes to `ts/`                                                   | Runs E2E tests (Node, Cloudflare, CLI).                                                                 |
| **TS Typecheck**          | `ts.typecheck.yml`             | Called by `ci.yml`                                                    | TypeScript type checking for SDK.                                                                       |
| **SDK Release**           | `sdk.release.yml`              | Release request issue, manual, release PR merge, `sdk-release/*` tags | Plans one release PR, tags it after approval and publishes the PR-built TypeScript and Python packages. |
| **TS Audit**              | `ts.audit.yml`                 | Cron                                                                  | Security audit of npm dependencies.                                                                     |
| **Build CLI Binaries**    | `build-cli-binaries.yml`       | Release                                                               | Builds CLI binaries for distribution.                                                                   |
| **CLI checks**            | `cli.check.yml`                | Called by `ci.yml`                                                    | CLI unit tests and install script unit tests.                                                           |
| **CLI Test Installation** | `cli.test-installation.yml`    | CLI release tags, called by `build-cli-binaries.yml`, manual          | Installs a published CLI release on every supported OS.                                                 |
| **Python Check**          | `py.check.yaml`                | Called by `ci.yml`                                                    | Linting and type checking for Python SDK.                                                               |
| **Python Test**           | `py.test.yml`                  | Called by `ci.yml`                                                    | Runs Python tests.                                                                                      |

## Other Workflows

| Workflow              | File                             | Trigger | What it does                              |
| --------------------- | -------------------------------- | ------- | ----------------------------------------- |
| **Secrets Detection** | `security.secrets-detection.yml` | PR      | Scans for accidentally committed secrets. |
| **Stale**             | `stale.yml`                      | Cron    | Marks stale issues and PRs.               |

## Key Patterns

- **Docs PRs always target `next`**, not `master`
- **Auto-PR workflows** use `peter-evans/create-pull-request` or manual `gh pr create`
- **AI agent workflows** use agent instruction files in `docs/agent-guidance/agents/`
- **Scheduled workflows** that checkout code for `next`-targeted PRs must use `ref: next`
