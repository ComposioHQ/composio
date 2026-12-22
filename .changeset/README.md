# Release notes

Include a Changeset when a PR changes published SDK or CLI behavior. Use `pnpm changeset`
and select each affected TypeScript package or `@composio/python-sdk` for Python.
One note can cover both SDKs. Recommend `patch`, `minor`, or `major` and describe the
user-visible change. Python core and all supported providers release together.
The private Python marker is versioned by Changesets and never published to npm.

## CLI notes

The CLI ships as GitHub Release binaries, not through SDK releases. A CLI note targets
only `@composio/cli`, and its file name starts with `cli-` (a prefix reserved for CLI notes).
Changes to the private workspace packages compiled into the binary, such as
`@composio/cli-keyring`, need a CLI note too:

```md
---
'@composio/cli': patch
---

`composio execute` accepts `--account instant_account`.
```

SDK releases and canaries leave CLI notes pending, and the CLI version comes from its
release tags, not from this note. After a stable CLI release, the changelog PR files the
notes it shipped under that version in `ts/packages/cli/CHANGELOG.md` and the docs
changelog, then deletes them.

## Exemptions

Docs, tests and internal tooling need no note. If a change under SDK or CLI source has
no public effect, explain it in the PR description:

```html
<!-- sdk-release-note-exempt: Explain why this change has no published behavior. -->
```

The SDK release issue form prepares one release PR from protected `next`. A writer
who did not request the release approves its final head after the candidate checks
pass, and a person merges it. See `ts/docs/internal/release.md`.
