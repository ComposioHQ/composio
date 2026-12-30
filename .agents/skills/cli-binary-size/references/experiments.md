# CLI binary size experiments

Measurements of the standalone `composio` executable, newest first. All sizes are darwin-arm64 unless a row says otherwise. MiB is 1024², MB is 1000². Add a dated entry for every new measurement, including the ones that did not help.

## How to reproduce

- Size report: `pnpm --filter @composio/cli size:report [--all] [--json]`.
- Bun canary without installing it: download `https://registry.npmjs.org/@oven/bun-<platform>-<arch>/-/bun-<platform>-<arch>-<version>.tgz` (find canary versions with `npm view @oven/bun-darwin-aarch64 versions`), extract it, and call `package/bin/bun`. Check `bun build --help` for `--trim`, `--aot`, `--explain` and `--trim-locales`; the pinned Bun in `mise.lock` may not have them.
- `Bun.build` takes the same modes as `compile: { outfile, target, trim, aot, aotExplain: 'trim' }`; the trim report arrives in `result.logs`.
- Perry, an unsigned third-party compiler, so only in a disposable VM or container: `gh release download v0.5.1665 -R PerryTS/perry -p 'perry-macos-aarch64.tar.gz*'`. `shasum -a 256 -c` against the release's own checksum file catches a corrupt download, not a tampered release. Compile the fully minified release bundle (`perry compile <bundle.js> --platform bun`).

## 2026-12-30 — PR #5587 vs `next` (`71011ef12`), Bun 1.5.0 with `--trim`

Both darwin-arm64 builds used `size:report` with the release flags.

| Build    | Bun floor | Executable | CLI code | Companions | Installed | Zip      | .tar.xz  |
| -------- | --------- | ---------- | -------- | ---------- | --------- | -------- | -------- |
| `next`   | 68.2 MiB  | 73.8 MiB   | 5.6 MiB  | 9.7 MiB    | 83.5 MiB  | 34.0 MiB | 21.6 MiB |
| PR #5587 | 68.2 MiB  | 75.7 MiB   | 7.5 MiB  | stubs      | 75.7 MiB  | 32.8 MiB | 20.8 MiB |

## 2026-12-19 — Bun 1.5.0 makes the executable about 40–60% bigger

Same code and release flags, stable Bun `1.4.5+a7733435c` → `1.5.0+9749a871a`, `size:report --all`. The CLI's own code does not change (5.4 MiB on every target); the Bun floor does.

| Target          | Executable (MiB)     | Zip (MiB)          | .tar.xz (MiB)      |
| --------------- | -------------------- | ------------------ | ------------------ |
| darwin-aarch64  | 90.5 → 138.5 (+53%)  | 42.2 → 69.2 (+64%) | 27.2 → 44.7 (+64%) |
| darwin-x64      | 99.1 → 149.1 (+50%)  | 45.2 → 73.0 (+62%) | 32.2 → 52.5 (+63%) |
| linux-x64       | 109.6 → 159.1 (+45%) | 52.7 → 79.8 (+52%) | 38.8 → 58.5 (+51%) |
| linux-aarch64   | 109.6 → 143.3 (+31%) | 52.5 → 76.4 (+46%) | 35.9 → 52.1 (+45%) |
| windows-x64     | 115.4 → 160.4 (+39%) | 55.6 → 81.6 (+47%) | 41.2 → 59.9 (+45%) |
| windows-aarch64 | 101.0 → 147.6 (+46%) | 50.5 → 77.7 (+54%) | 35.4 → 53.0 (+50%) |

The release flags now include `--trim`: on darwin-arm64 the executable is 73.7 MiB (33.9 MiB zip, 21.6 MiB .tar.xz), smaller than with 1.4.5. With `bun build --compile`, `--trim` removes only the Bun command line, so user scripts keep every Bun API ([Bun docs](https://bun.com/docs/compiler/size)). `composio run` no longer re-executes the CLI as Bun (`BUN_BE_BUN`): it starts the CLI again with a hidden flag and imports the script.

## 2026-12-02 — PR #5587 stacked on the archive pilot

With Bun `1.4.5+a7733435c` and depth-zero ESM bytecode on macOS ARM64, the packaged in-process CLI weighs 41.0 MiB as ZIP and 27.0 MiB as tar.xz. The compiled `run` contract passed 40/40. The stable 0.6.5 binary upgraded to the ZIP and the candidate reinstalled from tar.xz, then passed `--version` and `run`.

## 2026-12-02 — Unix archive pilot, Bun 1.4.5

The macOS ARM64 release build uses stable Bun `1.4.5+a7733435c` with `--compile --production --splitting --bytecode --format=esm --bytecode-depth=0`. The executable is 90.3 MiB. The same release tree weighs 42.1 MiB as ZIP and 27.8 MiB as tar.xz, about 34% less to download.

Bun 1.4.5 rejects ESM bytecode without `--compile` because the compiled module graph carries the import/export metadata. Depth must be a non-negative integer. In a one-line compile probe, adding `--trim` or `--aot` left the output byte-identical to the default, even with exit status zero. [Pinned Bun argument validation](https://github.com/oven-sh/bun/blob/bun-v1.4.5/src/runtime/cli/Arguments.rs#L2563-L2590)

## 2026-12-02 — PR #5587 vs `next` (`b68c6d08d`), pinned Bun 1.4.4

Both darwin-arm64 builds used the release flags from `executableBuildArgs`.

| Build    | Bun floor | Executable | CLI payload above floor | Companions | Installed | Zip      | .tar.xz  |
| -------- | --------- | ---------- | ----------------------- | ---------- | --------- | -------- | -------- |
| `next`   | 85.0 MiB  | 87.2 MiB   | 2.2 MiB                 | 9.7 MiB    | 96.9 MiB  | 41.3 MiB | 26.4 MiB |
| PR #5587 | 85.0 MiB  | 88.4 MiB   | 3.4 MiB                 | 477 bytes  | 88.4 MiB  | 39.9 MiB | 25.4 MiB |

The interpreter and TypeScript source transforms add about 1.2 MiB to the executable. Removing the companion bundles saves 8.4 MiB installed and 1.4 MiB compressed as zip. The published 0.6.5 macOS ARM64 archive is 41.3 MiB. The compiled candidate passed all 40 script contract cases, and the published 0.6.5 binary upgraded to an archive from this branch. The workflows docs list the script differences found by running the same scripts on both builds.

## 2026-11-26 — `composio run` in-process, Bun 1.4.4 and canary 1.4.6

With `composio run` executing scripts inside the CLI and no code loaded from disk:

| Build              | Executable | Companions | Installed | Zip      | .tar.xz  |
| ------------------ | ---------- | ---------- | --------- | -------- | -------- |
| Bun 1.4.4 (pinned) | 88.5 MiB   | stubs      | 88.5 MiB  | 39.9 MiB | 25.4 MiB |
| canary `--trim`    | 70.6 MiB   | stubs      | 70.6 MiB  | —        | —        |

The `composio run` contract suite (`COMPOSIO_RUN_CONTRACT_CLI`) passed 40/40 against both builds, and 0.6.4 upgraded to the pinned-Bun archive.

## 2026-11-26 — size report on `next`, Bun 1.4.4

| Floor (Bun alone) | Executable | CLI code | Companions | Installed | Zip      | .tar.xz  | 0.6.4 release zip |
| ----------------- | ---------- | -------- | ---------- | --------- | -------- | -------- | ----------------- |
| 85.0 MiB          | 87.2 MiB   | 2.2 MiB  | 11.1 MiB   | 98.3 MiB  | 41.5 MiB | 26.6 MiB | 41.6 MiB          |

The CLI's own code is about 2.5% of the executable. The companions are the TypeScript compiler (`generation-runtime.mjs`, about 9.9 MiB) and the `composio run` helpers (about 1.2 MiB).

## 2026-11-26 — Bun canary 1.4.6, with `composio run` running in-process

Bun canary `@oven/bun-darwin-aarch64@1.4.5-canary.20261125.1` (`bun --revision`: `1.4.6-canary.1+0966e99d8`). Built from the change in https://github.com/ComposioHQ/composio/pull/5587, where `composio run` executes scripts in an embedded interpreter instead of re-executing the CLI as Bun, and no code loads from disk. The `--aot` rows also used a build plugin that stops zod from generating code at runtime; that plugin changes nothing without `--aot`.

| Build                                        | Hello world | CLI     |
| -------------------------------------------- | ----------- | ------- |
| Bun 1.4.4 (pinned)                           | 85 MiB      | 88 MiB  |
| canary, no trim                              | 132 MiB     | 135 MiB |
| canary `--trim`                              | 67 MiB      | 70 MiB  |
| canary `--trim --trim-locales=en`, linux-x64 | —           | 81 MiB  |
| canary `--trim`, linux-x64                   | —           | 86 MiB  |
| canary `--aot --trim`                        | 23 MiB      | 97 MiB  |

- Plain `--trim` drops Bun's own tooling (installer, bundler, test runner), whatever the program does: Bun reported 67.4 MB trimmed for the CLI, and both programs lost about 65 MiB against the canary's untrimmed build. The untrimmed canary is larger than Bun 1.4.4, so against the pinned Bun the saving is 18 MiB.
- A trimmed or AOT executable has no Bun command line, so re-executing the CLI as Bun (`BUN_BE_BUN=1`, which `composio run` relied on in CLI 0.6.5) fails.
- `--aot --trim` trims almost nothing for the CLI. `--explain=trim` names one site at a time where its analysis gives up. Patching the sites in the first six items below with a throwaway `Bun.build` plugin (`onLoad` string rewrites) saved only 1.3 MiB (98.4 → 97.1 MiB); the last item lists what the report still named:
  - `effect/dist/Redactable.js`: `globalThis[currentFiberTypeId]` (a constant declared below its use); also in `internal/effect.js` and `http/UrlParams.js`
  - `effect/dist/internal/effect.js`: `process.getBuiltinModule("node:async_hooks")`
  - `@composio/client` `detectRuntime`: `globalThis` passed to callbacks from an array, then `versions[key]`
  - `@composio/core` `hasCustomGlobalDispatcher`: `globalThis[symbol]` over an array of symbols
  - `pusher-js/dist/node/pusher.js`: `f.call(context || global)` and its webpack CommonJS wrapper
  - `src/invocation/command-identity.ts`: `meta.hooks[hook]`, then calling the result
  - remaining, not fixable from the CLI: `crypto.randomUUID()` reported as `new Function`, `effect/dist/Data.js` `cases[value._tag](value)`, and sites inside Bun's own `node:repl` and `node:worker_threads`
- `@composio/core` was bundled twice, from `ts/packages/core/src` and `ts/packages/core/dist`.

## 2026-11-26 — Perry 0.5.1665, same branch

- Compiling the release-minified bundle with `--platform bun` took about 21 minutes and 10 GB of memory and produced a 96.7 MB executable, larger than Bun's.
- An unminified bundle miscompiles `semver` (`Comparator.parse` reads `re[t.COMPARATOR]` as undefined); full minification avoids it.
- Working: `--version`, `--help`, parse-error exit codes, `composio run` inline and `--file` (TypeScript, `fetch`, exit codes).
- Broken: logged-in commands (`search`) hang with no output; `Bun.spawn` throws "not supported by Perry" (`node:child_process` works).
- Startup 105 ms against 89 ms for the Bun build. A 15-line program using `child_process` and the network compiles to 13.1 MB.

## 2026-11-19 — startup and archives, Bun 1.4.4

Hyperfine medians, warm cache.

| Build                                | Size        | `--version` |
| ------------------------------------ | ----------- | ----------- |
| no bytecode                          | 87.2 MiB    | 119 ms      |
| `--bytecode`                         | 97.7 MiB    | 47 ms       |
| `--bytecode` with `--bytecode-order` | 97.7 MiB    | 47 ms       |
| `--bytecode-depth=1` / `0`           | 93 / 89 MiB | 59 / 80 ms  |

- `--compile-jit-policy` 2, 4 and 8 made no difference. `--no-compile-autoload-dotenv` saved about 5 ms.
- Where a bytecode `--version` spends its time: Bun runtime about 10 ms, `bin.ts` imports 11 ms, `cli-main` module init 16 ms, the command about 9 ms.
- The 102.4 MB bytecode executable: Bun 89.2 MB (JavaScriptCore and Bun machine code 76.7 MB), 2.3 MB of minified JavaScript, 10.9 MB of bytecode (about 4.7× the JavaScript).
- Archives of that executable alone: zip 46.8 MB, `zstd -19` 34.7 MB, `xz -9e` 30.1 MB.
- Marking `@composio/core` external shrank the JavaScript from 2.31 to 1.59 MB and the executable from 102.4 to 99.6 MB.
- Bun 1.4.5-canary.1: `--aot` started in 28–30 ms at 88 MiB, but could not act as Bun or load companion modules from disk; bytecode builds got worse (144 MiB, 51 ms).
- Perry 0.5.1665: 77 MB, 8-minute build, 100–120 ms startup; network requests hung and `composio run` could not load its companion modules.
