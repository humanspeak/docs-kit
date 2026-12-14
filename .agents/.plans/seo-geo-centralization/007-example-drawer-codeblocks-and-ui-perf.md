# Plan 007: Fix ExampleV2/CodeReferenceV2 lazy loading and inert drawer, enhanceCodeBlocks UTF-8/leaks, Admonition deep imports, TOC scroll, and fetchGitHubStats

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in the `README.md` that sits alongside this plan file (`.agents/.plans/seo-geo-centralization/README.md`) —
> unless a reviewer dispatched you and told you they maintain the index.
>
> **Drift check (run first)**: `git diff --stat 1432451..HEAD -- src/lib/components/ExampleV2.svelte src/lib/components/CodeReferenceV2.svelte src/lib/actions/enhanceCodeBlocks.ts src/lib/components/AdmonitionV2.svelte src/lib/components/Admonition.svelte src/lib/components/TableOfContentsV2.svelte src/lib/scripts/fetch-github-stats.ts`
> If any in-scope file changed since this plan was written, compare the
> "Current state" excerpts against the live code before proceeding; on a
> mismatch, treat it as a STOP condition.
>
> **Important branch note**: Ensure your worktree branches from `origin/main` (`1432451`, tag `2026.10.1`). Verify with `git merge-base --is-ancestor 1432451 HEAD`.

## Status

- **Priority**: P2
- **Effort**: M
- **Risk**: LOW
- **Depends on**: none
- **Wave**: 1
- **Category**: bug
- **Planned at**: commit `1432451`, 2026-12-14

## Why this matters

Several UI correctness and performance bugs affect every consumer site's interactive docs and examples:

1. `ExampleV2` eagerly mounts `CodeReferenceV2` inside a collapsed `height: 0` drawer with `aria-hidden="true"` and no `inert` — so collapsed Copy buttons remain keyboard-focusable, every split virtual demo chunk downloads eagerly on page load, `preload={false}` hangs on `"loading code"` forever, and failed loads cannot recover. Both `CodeReferenceV2` and `enhanceCodeBlocks` also play the green "copied" checkmark before `navigator.clipboard.writeText(...)` resolves.
2. `enhanceCodeBlocks` decodes `data-code` with Latin-1 `atob()` (corrupting UTF-8 arrows/em-dashes/emoji into mojibake), ignores cleanup functions returned by `hover()`/`press()`, leaks `resetTimer` and `requestAnimationFrame` on `destroy()`, and omits `copyBtn.type = 'button'`.
3. `Admonition` and `AdmonitionV2` barrel-import from `@lucide/svelte` instead of `@lucide/svelte/icons/<name>`, bloating dev/SSR module graphs.
4. `TableOfContentsV2.scrollToHeading` always calls `window.scrollTo` even when `getScrollContainer` found an inner scroll container, and leaks pending rAF on cleanup.
5. `fetchGitHubStats` has no request timeout and writes `stars: undefined` if `data.stargazers_count` is missing.

## Current state

- `src/lib/components/CodeReferenceV2.svelte:182-206,274-294`:
    - `copy()` calls `showCopyFeedback(sample.id)` on line 186 BEFORE `await navigator.clipboard.writeText(payload.code)` on line 191.
    - `onMount` only loads when `samplePreload === 'idle'`; when `preload={false}`, nothing triggers `loadSample()` on panel open.
    - Error placeholder says `"try reopening the panel"` with no retry button.
- `src/lib/components/ExampleV2.svelte:341-358`:
    - Renders `{@render codeSnippet()}` unconditionally inside `<MotionDiv aria-hidden={!codeOpen}>` with no `inert` attribute and no lazy mount on first open.
- `src/lib/actions/enhanceCodeBlocks.ts:39-43,82-98,153,167-175,189-208`:
    - `getCode`: `if (encoded) return atob(encoded)` (Latin-1 only, throws on invalid Base64).
    - `wireMotion`: ignores cleanup functions from `hover()` and `press()`, and `resetTimer` is not exposed for `destroy()`.
    - `copyBtn`: missing `copyBtn.type = 'button'`, and calls `playCopySuccess` before `clipboard.writeText` succeeds.
- `src/lib/components/AdmonitionV2.svelte:14` and `src/lib/components/Admonition.svelte:7`:
    - `import { CircleX, TriangleAlert, CircleCheck, StickyNote, Info } from '@lucide/svelte'`.
- `src/lib/components/TableOfContentsV2.svelte:22-28,85-97`:
    - `scrollToHeading` always calls `window.scrollTo`; `onTick` does not store/cancel rAF ID in the `$effect` teardown.
- `src/lib/scripts/fetch-github-stats.ts:24-35`: no `AbortSignal.timeout`, no `typeof data.stargazers_count === 'number'` guard.

## Commands you will need

| Purpose        | Command                                                                                                                  | Expected on success |
| -------------- | ------------------------------------------------------------------------------------------------------------------------ | ------------------- |
| Build          | `pnpm run build`                                                                                                         | exit 0              |
| Typecheck      | `pnpm run check`                                                                                                         | exit 0, 0 errors    |
| Targeted tests | `pnpm run build && node --test src/lib/actions/enhance-code-blocks.test.mjs src/lib/scripts/fetch-github-stats.test.mjs` | all pass            |
| Full tests     | `pnpm run test`                                                                                                          | all pass            |
| Lint           | `trunk check`                                                                                                            | exit 0, 0 issues    |

## Scope

**In scope** (the only files you should modify):

- `src/lib/components/ExampleV2.svelte`
- `src/lib/components/CodeReferenceV2.svelte`
- `src/lib/actions/enhanceCodeBlocks.ts`
- `src/lib/actions/enhance-code-blocks.test.mjs` (create)
- `src/lib/components/AdmonitionV2.svelte`
- `src/lib/components/Admonition.svelte`
- `src/lib/components/TableOfContentsV2.svelte`
- `src/lib/scripts/fetch-github-stats.ts`
- `src/lib/scripts/fetch-github-stats.test.mjs` (create)

**Out of scope** (do NOT touch, even though they look related):

- `src/lib/components/TableOfContents.svelte` and `src/lib/components/Example.svelte` — dead V1 components scheduled for retirement in Plan 013.
- `src/lib/components/BlogPostV2.svelte` — owned by Plan 006.

## Git workflow

- Branch: `advisor/007-example-drawer-codeblocks-ui-perf` (from `origin/main` `1432451`)
- Commit per logical unit; conventional commits (e.g. `fix(actions): decode UTF-8 data-code and clean up enhanceCodeBlocks`, `fix(examples): defer CodeReferenceV2 mount until open and add inert`).
- Do NOT push or open a PR unless the operator instructed it.

## Steps

### Step 1: Write failing reproduction tests for `enhanceCodeBlocks` UTF-8 decoding and `fetchGitHubStats`

1. Create `src/lib/actions/enhance-code-blocks.test.mjs` testing an exported pure helper `decodeBase64Utf8(encoded: string): string | null`:
    - Decodes Base64 of `'const arrow = "→ — café 🚀"'` back to `'const arrow = "→ — café 🚀"'` (plain `atob()` produces mojibake!).
    - Returns `null` (does not throw) on malformed Base64 `'!!!not-base64!!!'`.
2. Create `src/lib/scripts/fetch-github-stats.test.mjs`:
    - Mock `globalThis.fetch` returning `{ ok: true, json: async () => ({}) }` (missing `stargazers_count`) and assert `fetchGitHubStats` falls back to `fallbackStars` (a finite number) instead of writing `stars: undefined`.
    - Mock `fetch` inspecting `init.signal` and assert an `AbortSignal` timeout is passed.
    - Clean up temporary `outputPath` with `t.after(() => rm(...))`.

**Verify**: `pnpm run build && node --test src/lib/actions/enhance-code-blocks.test.mjs src/lib/scripts/fetch-github-stats.test.mjs` → FAILS (`decodeBase64Utf8` missing / `stars` is `undefined` / no `signal` passed).

### Step 2: Fix `src/lib/actions/enhanceCodeBlocks.ts` and `src/lib/scripts/fetch-github-stats.ts`

1. In `src/lib/actions/enhanceCodeBlocks.ts`:
    - Export `decodeBase64Utf8(encoded: string): string | null` using `new TextDecoder().decode(Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0)))` inside `try/catch` returning `null` on failure.
    - Update `getCode(block)` to use `decodeBase64Utf8(encoded) ?? block.querySelector('pre')?.textContent ?? ''`.
    - Set `copyBtn.type = 'button'`.
    - In the click handler, `await navigator.clipboard.writeText(code)` FIRST and call `playCopySuccess()` only on success (inside `try`, no false positive on catch or missing clipboard).
    - Capture the cleanup functions returned by `hover()` and `press()`, plus a `dispose()` method on `wireMotion` that clears `resetTimer`, and track all cleanups + `rafId` in an array invoked inside the action's `destroy()`.
2. In `src/lib/scripts/fetch-github-stats.ts`:
    - Pass `signal: AbortSignal.timeout(10_000)` to `fetch`.
    - Validate `typeof data?.stargazers_count === 'number' && Number.isFinite(data.stargazers_count)` before writing; otherwise fall back to `fallbackStars` with a warning.

**Verify**: `pnpm run build && node --test src/lib/actions/enhance-code-blocks.test.mjs src/lib/scripts/fetch-github-stats.test.mjs` → all PASS.

### Step 3: Fix `ExampleV2.svelte` and `CodeReferenceV2.svelte`

1. In `src/lib/components/ExampleV2.svelte`:
    - Track `let hasOpenedCode = $state(false)` and flip `hasOpenedCode = true` when `toggleCode()` opens the panel (and optionally on pointerenter/focus of the code toggle button to keep animation instant).
    - Render `{#if hasOpenedCode}{@render codeSnippet()}{/if}` inside `.dk-ex-code-panel` so collapsed drawers do NOT eagerly mount all `CodeReferenceV2` instances or fetch split demo chunks before the user interacts.
    - Add `inert={!codeOpen}` on `<MotionDiv class="dk-ex-code-shell" ... aria-hidden={!codeOpen} inert={!codeOpen}>` so hidden buttons are never keyboard-focusable.
2. In `src/lib/components/CodeReferenceV2.svelte`:
    - When mounted (now triggered on drawer open in `ExampleV2`, or immediately if mounted standalone), load lazy samples even when `samplePreload === false` (treat `preload: 'idle'` as idle-scheduled preload and `preload: false` as immediate load-on-mount once visible, OR trigger `loadSample(sample)` in `$effect` on mount whenever a sample has no payload/error yet — document clearly so `preload={false}` never hangs forever!).
    - In `copy()`, await `navigator.clipboard.writeText(payload.code)` BEFORE calling `showCopyFeedback(sample.id)`, only showing copied feedback if write succeeded.
    - In the error placeholder (`dk-coderef-placeholder`), add a working `<button type="button" onclick={() => retrySample(sample)}>retry</button>` that clears the error state for that sample and calls `loadSample(sample)` again.

**Verify**: `pnpm run check` → exit 0, 0 errors.

### Step 4: Deep-import Lucide icons in `Admonition*` and fix `TableOfContentsV2.svelte`

1. In `src/lib/components/AdmonitionV2.svelte` and `src/lib/components/Admonition.svelte`:
    - Replace `import { CircleX, TriangleAlert, CircleCheck, StickyNote, Info } from '@lucide/svelte'` with individual deep imports (`@lucide/svelte/icons/circle-x`, `triangle-alert`, `circle-check`, `sticky-note`, `info`), matching `HeaderV2.svelte` and `ExampleV2.svelte`.
2. In `src/lib/components/TableOfContentsV2.svelte`:
    - In `scrollToHeading(id)`: detect `const container = getScrollContainer(element)`; if `container === window`, call `window.scrollTo({ top: element.getBoundingClientRect().top + window.scrollY - 20, behavior: 'smooth' })`, otherwise compute `const containerRect = container.getBoundingClientRect(); container.scrollTo({ top: container.scrollTop + element.getBoundingClientRect().top - containerRect.top - 20, behavior: 'smooth' })`.
    - In `$effect`: store `let rafId: number | null = null` when scheduling `requestAnimationFrame` in `onTick`, and call `if (rafId !== null) cancelAnimationFrame(rafId)` inside the teardown return function.

**Verify**:

- `pnpm run check` → exit 0
- `pnpm run test` → exit 0
- `node --test src/lib/actions/enhance-code-blocks.test.mjs src/lib/scripts/fetch-github-stats.test.mjs` → all pass
- `trunk check` → exit 0

## Test plan

- **Step 1 red tests** pin UTF-8 Base64 decoding (`decodeBase64Utf8`) and `fetchGitHubStats` timeout + missing `stargazers_count` fallback.
- Component fixes in `ExampleV2`, `CodeReferenceV2`, `Admonition*`, and `TableOfContentsV2` are verified via `pnpm run check` (Svelte 5 + TypeScript 6 compiler), `pnpm run test`, and `grep` checks confirming zero `@lucide/svelte` root barrel imports and presence of `inert={!codeOpen}`.

## Done criteria

- [ ] `pnpm run check` exits 0
- [ ] `pnpm run test` exits 0
- [ ] `node --test src/lib/actions/enhance-code-blocks.test.mjs src/lib/scripts/fetch-github-stats.test.mjs` exits 0
- [ ] `trunk check` exits 0
- [ ] `grep -rn "from '@lucide/svelte'" src/lib/components/Admonition*.svelte` returns no matches
- [ ] `grep -rn "inert={!codeOpen}" src/lib/components/ExampleV2.svelte` returns a match
- [ ] No files outside the in-scope list are modified (`git status`)
- [ ] `.agents/.plans/seo-geo-centralization/README.md` status row for `007` updated to `DONE`

## STOP conditions

Stop and report back (do not improvise) if:

- `git merge-base --is-ancestor 1432451 HEAD` fails.
- Step 1's reproduction tests pass before any source edits.
- Any `@lucide/svelte/icons/*` deep path fails `svelte-check` (check exact icon filename in `node_modules/@lucide/svelte/dist/icons/`).
- A step's verification fails twice after a reasonable fix attempt.

## Maintenance notes

- Deferring `{@render codeSnippet()}` until `hasOpenedCode` works seamlessly with `bind:offsetHeight={codeContentHeight}` in `ExampleV2.svelte` because Svelte updates `codeContentHeight` reactively when the panel mounts and when Shiki HTML resolves.
- `Admonition.svelte` (v1) will be retired in Plan 013; fixing its barrel import here ensures zero penalty while v1 still ships.
