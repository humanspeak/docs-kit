# Plan 008: Add characterization tests, fix parser/security/perf bugs, and decompose demo-manifest.ts & example-mirrors.ts

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in the `README.md` that sits alongside this plan file (`.agents/.plans/seo-geo-centralization/README.md`) —
> unless a reviewer dispatched you and told you they maintain the index.
>
> **Drift check (run first)**: `git diff --stat 1432451..HEAD -- src/lib/vite/demo-manifest.ts src/lib/vite/example-mirrors.ts`
> If any in-scope file changed since this plan was written, compare the
> "Current state" excerpts against the live code before proceeding; on a
> mismatch, treat it as a STOP condition.
>
> **Important branch note**: Ensure your worktree branches from `origin/main` (`1432451`, tag `2026.10.1`). Verify with `git merge-base --is-ancestor 1432451 HEAD`.

## Status

- **Priority**: P2
- **Effort**: M
- **Risk**: MED
- **Depends on**: none
- **Wave**: 1
- **Category**: tech-debt
- **Planned at**: commit `1432451`, 2026-12-14

## Why this matters

`demo-manifest.ts` (1,073 LOC, highest-churn file in the repo) and `example-mirrors.ts` (927 LOC) currently have **zero unit tests** and pack multiple distinct concerns (HTML/CSS stripping, JS/Svelte lexical parsing, codegen, and Vite lifecycle hooks) into two god modules. They also contain real bugs:

- `demoManifestPlugin` runs full Prettier + dual-theme Shiki highlighting sequentially across **both** client and SSR `buildStart` passes, reloads Prettier on every regeneration, executes a dead `sameTagSelfCloseRe` regex per loop iteration, miscalculates `findMatchingClose` offsets when closing tags contain whitespace, emits unescaped keys in `buildDemoLoadersTs`, and hardcodes `'virtual:docs-kit/demo/*'` ignoring `options.virtualPrefix`.
- `exampleMirrorsPlugin` resolves `sample.key` against `demoAbs` without checking path containment (`entryAbs` can escape `demoAbs` via `..`), wipes `static/examples` via `rm(outputAbs)` across concurrent client/SSR builds, breaks `parseSnippets` on nested `{#snippet}` blocks, and unescapes `\\` last in `decodeStringBody` (corrupting `\\n` into a backslash + newline).

## Current state

- `src/lib/vite/demo-manifest.ts` (1,073 LOC):
    - Lines 255–286: `findMatchingClose` runs unused `sameTagSelfCloseRe.exec(source)` and computes `cursor - ('</' + tagName + '>').length` even when the matched closing tag contains whitespace.
    - Lines 630–669, 926–984, 1041–1043: `buildStart` runs Prettier + Shiki sequentially twice (client + SSR) without deduplication or per-file content-hash caching in dev; reloads `getPrettyPrinter()` on every `regenerate()`.
    - Lines 701, 715, 811: `buildDemoLoadersTs` interpolates single-quoted keys unescaped; `buildVirtualDemoTypesDts` hardcodes `'virtual:docs-kit/demo/*'`.
    - Watcher `.then(...)` has no `.catch()` and does not skip when `process.env.VITEST === 'true'`.
- `src/lib/vite/example-mirrors.ts` (927 LOC):
    - Line 129: `rm(outputAbs, { force: true, recursive: true })` without build deduplication or write-first pruning.
    - Line 242: `parseSnippets` uses `source.indexOf('{/snippet}', contentStart)` (breaks on nested `{#snippet}`).
    - Line 438: `resolvePath(demoAbs, sample.key)` lacks containment check (`isInsideDir(entryAbs, demoAbs)`).
    - Lines 839–850: `decodeStringBody` unescapes `\n`/`\r`/`\t` before `\\`, turning `\\n` into `\` + newline.
- **Test exemplar**: `src/lib/vite/doc-mirrors.test.mjs` and `src/lib/vite/compare-mirrors.test.mjs` (`node:test`, temp fixture dirs cleaned up via `t.after`).

## Commands you will need

| Purpose        | Command                                                                                                   | Expected on success |
| -------------- | --------------------------------------------------------------------------------------------------------- | ------------------- |
| Build          | `pnpm run build`                                                                                          | exit 0              |
| Typecheck      | `pnpm run check`                                                                                          | exit 0, 0 errors    |
| Targeted tests | `pnpm run build && node --test src/lib/vite/demo-manifest.test.mjs src/lib/vite/example-mirrors.test.mjs` | all pass            |
| Full tests     | `pnpm run test`                                                                                           | all pass            |
| Lint           | `trunk check`                                                                                             | exit 0, 0 issues    |

## Scope

**In scope** (the only files you should modify):

- `src/lib/vite/demo-manifest.ts`
- `src/lib/vite/demo-strip.ts` (create — extracted pure Svelte/HTML/CSS stripping module)
- `src/lib/vite/demo-codegen.ts` (create — extracted pure manifest/loader/d.ts codegen module)
- `src/lib/vite/demo-manifest.test.mjs` (create)
- `src/lib/vite/example-mirrors.ts`
- `src/lib/vite/svelte-source-parser.ts` (create — extracted pure snippet/array/string parser module)
- `src/lib/vite/example-mirrors.test.mjs` (create)

**Out of scope** (do NOT touch, even though they look related):

- `src/lib/vite/index.ts`, `src/lib/vite/_shared.ts`, `src/lib/vite/llms*.ts` — Wave 2 Plan 011.
- `src/lib/vite/sitemap-manifest.ts`, `src/lib/vite/doc-mirrors.ts`, `src/lib/vite/indexnow.ts` — Wave 1 Plan 005.
- `package.json` — owned by Plan 001.

## Git workflow

- Branch: `advisor/008-vite-demo-example-mirrors-hardening` (from `origin/main` `1432451`)
- Commit per logical unit: (1) characterization + red tests, (2) `demo-manifest` fixes & split, (3) `example-mirrors` fixes & split.
- Do NOT push or open a PR unless the operator instructed it.

## Steps

### Step 1: Write characterization & failing reproduction tests first

1. Create `src/lib/vite/demo-manifest.test.mjs` using temp fixtures (with `t.after(() => rm(root, { recursive: true, force: true }))`):
    - **Characterization**: `demoManifestPlugin({ split: true })` scans `src/lib/examples/foo/demos/Default.svelte`, walks a transitive relative import `./Helper.svelte`, strips marked comments/elements, emits `src/lib/demo-manifest.json`, `src/lib/demo-loaders.ts`, and `src/lib/demo-virtual.d.ts`, and resolves virtual modules.
    - **Red bug tests**:
        - Custom `virtualPrefix: 'virtual:custom-demo/'` MUST appear in generated `demo-virtual.d.ts` (currently hardcoded to `'virtual:docs-kit/demo/*'`).
        - A demo file whose marked element has whitespace in its closing tag (`</div >`) MUST strip cleanly without corrupting surrounding markup.
        - Calling `buildStart()` twice with the same options in the same process (simulating client + SSR Vite environments) MUST deduplicate and not re-run highlighting twice.
2. Create `src/lib/vite/example-mirrors.test.mjs` using temp fixtures (with `t.after` cleanup):
    - **Characterization**: `exampleMirrorsPlugin` parses curated `examples` index + `src/routes/examples/basic/+page.svelte`, extracts `sections`, `notes`, `barCells`, and `demoCodeSample(...)`, and writes `static/examples.md` + `static/examples/basic.md` with fenced Svelte source and transitive helper files.
    - **Red bug tests**:
        - A `demoCodeSample('../../../outside.svelte', ...)` traversal path MUST be rejected or ignored (never reads files outside `demoDir`).
        - A page with a nested `{#snippet inner()}...{/snippet}` inside `{#snippet code()}...{/snippet}` MUST extract the outer snippet cleanly up to its matching `{/snippet}`.
        - A string literal containing `'line1\\nline2'` (escaped backslash + `n`) MUST decode to literal `line1\nline2` (not backslash + newline).

**Verify**: `pnpm run build && node --test src/lib/vite/demo-manifest.test.mjs src/lib/vite/example-mirrors.test.mjs` → characterization tests PASS while the red bug tests FAIL on `virtualPrefix`, `</div >`, path traversal, nested `{#snippet}`, and `\\n` unescaping.

### Step 2: Decompose and fix `demo-manifest.ts` (`demo-strip.ts` + `demo-codegen.ts`)

1. Extract pure stripping helpers (`stripMarkedComments`, `unwrapMarkedElements`, `stripOrphanCSSRules`, `stripDocsKitChrome`, `findMatchingClose`) into `src/lib/vite/demo-strip.ts`:
    - Remove unused `sameTagSelfCloseRe` inside `findMatchingClose`.
    - Return `closes.index` directly (not `cursor - ('</' + tagName + '>').length`) so closing tags with whitespace (`</div >`) compute exact offsets.
2. Extract pure codegen helpers (`buildDemoLoadersTs`, `buildVirtualDemoTypesDts`) into `src/lib/vite/demo-codegen.ts`:
    - Use `JSON.stringify(key)` for all keys/import paths in `buildDemoLoadersTs`.
    - Use `${options.virtualPrefix}*` (normalized) instead of hardcoded `'virtual:docs-kit/demo/*'` in `buildVirtualDemoTypesDts`.
3. In `src/lib/vite/demo-manifest.ts`:
    - Cache `getPrettyPrinter()` at module level so it isn't re-imported on every `regenerate()`.
    - Cache formatted/highlighted entries in memory keyed by `(absPath, contentHash)` so dev edits only re-highlight changed files.
    - Deduplicate `buildStart()` across client/SSR environments via a `globalThis` promise map (evicting on settle) and skip `buildStart` when `process.env.VITEST === 'true'` unless `runInVitest: true`.
    - Serialize watcher regenerations with error logging and `.catch()` on initial watcher setup.

**Verify**: `pnpm run build && node --test src/lib/vite/demo-manifest.test.mjs` → all PASS.

### Step 3: Decompose and fix `example-mirrors.ts` (`svelte-source-parser.ts`)

1. Extract pure lexical/Svelte parsing helpers (`parseSnippets`, `findConstArray`, `extractConstArray`, `splitTopLevelObjects`, `splitTopLevelArguments`, `readBalanced`, `decodeStringBody`, `parseCodeSamples`, `parseBarCells`, `notesFromSnippet`) into `src/lib/vite/svelte-source-parser.ts`:
    - Fix `parseSnippets` to track `{#snippet` / `{/snippet}` nesting depth so nested snippets do not prematurely close an outer snippet.
    - Fix `decodeStringBody` to use a single-pass escape replacer (`body.replace(/\\([\\nrt'"`])/g, ...)`) so `\\n`decodes to`\n` (two chars) rather than backslash + newline.
2. In `src/lib/vite/example-mirrors.ts`:
    - Enforce `isInsideDir(entryAbs, demoAbs)` on `resolveSampleFiles` entrypoints before reading `sample.key` (throw or warn & skip on traversal attempts).
    - Replace `rm(outputAbs, { force: true, recursive: true })` with write-first + prune-stale-`.md`-files (matching `compare-mirrors.ts`) and deduplicate concurrent `buildStart` passes across client/SSR environments.
    - Skip `buildStart` when `process.env.VITEST === 'true'` unless `runInVitest: true`.
    - Serialize watcher regenerations with `try/catch` error logging.

**Verify**:

- `pnpm run check` → exit 0
- `pnpm run build && node --test src/lib/vite/demo-manifest.test.mjs src/lib/vite/example-mirrors.test.mjs` → all PASS
- `pnpm run test` → exit 0
- `trunk check` → exit 0

## Test plan

- **Step 1 red + characterization tests** lock down existing `demoManifestPlugin` and `exampleMirrorsPlugin` behavior before refactoring and reproduce all 5 targeted bugs (`virtualPrefix`, `</div >`, path traversal, nested `{#snippet}`, `\\n` unescaping).
- `src/lib/vite/demo-manifest.test.mjs` and `src/lib/vite/example-mirrors.test.mjs` verify all extracted pure modules plus end-to-end plugin output.

## Done criteria

- [ ] `pnpm run check` exits 0
- [ ] `pnpm run test` exits 0
- [ ] `node --test src/lib/vite/demo-manifest.test.mjs src/lib/vite/example-mirrors.test.mjs` exits 0
- [ ] `trunk check` exits 0
- [ ] `demo-manifest.ts` delegates stripping to `demo-strip.ts` and codegen to `demo-codegen.ts`
- [ ] `example-mirrors.ts` delegates parsing to `svelte-source-parser.ts` and rejects path traversal in `sample.key`
- [ ] No files outside the in-scope list are modified (`git status`)
- [ ] `.agents/.plans/seo-geo-centralization/README.md` status row for `008` updated to `DONE`

## STOP conditions

Stop and report back (do not improvise) if:

- `git merge-base --is-ancestor 1432451 HEAD` fails.
- Step 1's characterization tests fail against the baseline code (fixture does not match real plugin contract).
- Step 1's red bug tests unexpectedly pass against baseline code.
- A step's verification fails twice after a reasonable fix attempt.

## Maintenance notes

- Do NOT export `demo-strip.ts`, `demo-codegen.ts`, or `svelte-source-parser.ts` from `src/lib/vite/index.ts`; they are internal modules tested via `dist/vite/*.js`.
- Plan 011 (`vite/_shared.ts` + `docsKitVitePlugins` preset) can further deduplicate `localSvelteImports` and `writeIfChanged` once this plan and Plan 005 have landed.
